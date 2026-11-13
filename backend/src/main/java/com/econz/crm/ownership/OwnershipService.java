package com.econz.crm.ownership;

import com.econz.crm.common.exception.ForbiddenException;
import com.econz.crm.common.exception.ResourceNotFoundException;
import com.econz.crm.audit.AuditLogService;
import com.econz.crm.campaign.Campaign;
import com.econz.crm.campaign.CampaignRepository;
import com.econz.crm.company.Company;
import com.econz.crm.company.CompanyRepository;
import com.econz.crm.contact.Contact;
import com.econz.crm.contact.ContactRepository;
import com.econz.crm.contract.Contract;
import com.econz.crm.contract.ContractOwnership;
import com.econz.crm.deal.Deal;
import com.econz.crm.deal.DealRepository;
import com.econz.crm.ownership.dto.*;
import com.econz.crm.rbac.RbacService;
import com.econz.crm.user.User;
import com.econz.crm.user.UserRepository;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.util.*;

/**
 * Manages primary ownership (owner_id) for Companies and Contacts,
 * and deal_owner_id for Deals — normalized as "owner" in all responses.
 *
 * All ownership changes are transactional and recorded in record_owner_history.
 * Supported objectType values: company, contact, deal, campaign, contract (case-insensitive input, stored as UPPER).
 *
 * <p>Campaigns and contracts always have an owner, so they can be handed on but never unassigned. Campaigns go only to admins and
 * Marketing. A contract is owned by whoever created it and only an admin moves it, to an admin or someone who can work on
 * contracts (never Marketing).
 */
@Service
@RequiredArgsConstructor
@Slf4j
public class OwnershipService {

    private static final List<String> VALID_OBJECT_TYPES = List.of("COMPANY", "CONTACT", "DEAL", "CAMPAIGN", "CONTRACT");

    private final CompanyRepository companyRepository;
    private final ContactRepository contactRepository;
    private final DealRepository dealRepository;
    private final CampaignRepository campaignRepository;
    private final UserRepository userRepository;
    private final RecordOwnerHistoryRepository ownerHistoryRepository;
    private final RbacService rbacService;
    private final AuditLogService auditLogService;
    private final com.econz.crm.notification.NotificationService notificationService;
    private final ContractOwnership contractOwnership;

    // ─── Assign / Reassign Owner ──────────────────────────────────────────────

    @Transactional
    public OwnerSummary assignOwner(String objectType, UUID recordId, AssignOwnerRequest req, User actor) {
        String type = validateObjectType(objectType);

        // Security check: Only Super Admin, Admin, the record creator, or the existing primary owner can change/reassign ownership
        User previousOwner = getCurrentOwner(type, recordId);
        User creator = getRecordCreator(type, recordId);

        boolean isAdminOrSuper = rbacService.isSuperAdmin(actor) || rbacService.isAdmin(actor);
        boolean isCreator = creator != null && actor != null && creator.getId().equals(actor.getId());
        boolean isCurrentOwner = previousOwner != null && actor != null && previousOwner.getId().equals(actor.getId());
        // A contract belongs to the person who created it; only an admin moves it (when that person leaves).
        if ("CONTRACT".equals(type) && !isAdminOrSuper) {
            throw new ForbiddenException("A contract stays with the person who created it. Only an administrator can hand it on.");
        }

        if (!isAdminOrSuper && !isCreator && !isCurrentOwner) {
            throw new ForbiddenException(
                    "Only administrators, the record creator, or the current primary owner can change or reassign its ownership.");
        }

        User newOwner = null;
        requireOwnerForCampaign(type, req.getOwnerId() != null);

        if (req.getOwnerId() != null) {
            newOwner = userRepository.findById(req.getOwnerId())
                    .orElseThrow(() -> new ResourceNotFoundException("User not found: " + req.getOwnerId()));
            if (!newOwner.isActive()) {
                throw new IllegalStateException("Cannot assign an inactive user as owner: " + newOwner.getEmail());
            }
            requireCanOwn(type, newOwner);
        }

        String changeReason = req.getChangeReason() != null ? req.getChangeReason() : "Owner update";

        // Apply ownership change
        switch (type) {
            case "COMPANY" -> {
                Company c = companyRepository.findById(recordId)
                        .orElseThrow(() -> new ResourceNotFoundException("Company not found: " + recordId));
                c.setOwner(newOwner);
                c.setUpdatedBy(actor);
                companyRepository.save(c);
            }
            case "CONTACT" -> {
                Contact ct = contactRepository.findById(recordId)
                        .orElseThrow(() -> new ResourceNotFoundException("Contact not found: " + recordId));
                ct.setOwner(newOwner);
                ct.setUpdatedBy(actor);
                contactRepository.save(ct);
            }
            case "DEAL" -> {
                Deal d = dealRepository.findById(recordId)
                        .orElseThrow(() -> new ResourceNotFoundException("Deal not found: " + recordId));
                d.setDealOwner(newOwner);
                d.setUpdatedBy(actor);
                dealRepository.save(d);
            }
            case "CAMPAIGN" -> {
                Campaign cp = campaignRepository.findById(recordId)
                        .orElseThrow(() -> new ResourceNotFoundException("Campaign not found: " + recordId));
                cp.setOwner(newOwner);
                campaignRepository.save(cp);
            }
            case "CONTRACT" -> {
                Contract ct = contractOwnership.require(recordId);
                // A contract out for signature keeps going out from its sender's Gmail, unless that person can no longer send.
                contractOwnership.reassign(ct, previousOwner, newOwner, actor, changeReason,
                        previousOwner != null && !previousOwner.isActive());
            }
        }

        // Record history transactionally
        RecordOwnerHistory history = RecordOwnerHistory.builder()
                .objectType(type)
                .recordId(recordId)
                .previousOwner(previousOwner)
                .newOwner(newOwner)
                .changedBy(actor)
                .changeReason(changeReason)
                .build();
        ownerHistoryRepository.save(history);
        log.info("Ownership changed: type={} record={} prevOwner={} newOwner={} by={}",
                type, recordId,
                previousOwner != null ? previousOwner.getEmail() : "none",
                newOwner != null ? newOwner.getEmail() : "none",
                actor.getEmail());
        auditLogService.log(actor, "OWNERSHIP_CHANGED", type, recordId,
                "Ownership changed on " + type + " " + recordId + ": " +
                        (previousOwner != null ? previousOwner.getDisplayName() : "none") + " -> " +
                        (newOwner != null ? newOwner.getDisplayName() : "unassigned"),
                previousOwner != null ? java.util.Map.of("ownerId", previousOwner.getId().toString(), "ownerEmail", previousOwner.getEmail()) : null,
                newOwner != null ? java.util.Map.of("ownerId", newOwner.getId().toString(), "ownerEmail", newOwner.getEmail()) : null,
                null);

        notifyOwnerChange(type, recordId, previousOwner, newOwner, actor);

        return newOwner != null
                ? new OwnerSummary(newOwner.getId(), newOwner.getDisplayName(), newOwner.getEmail())
                : null;
    }

    /**
     * A renewal Deal follows its company's renewal manager. The system moves it, so the usual "who may reassign" check does not
     * apply; the change is written to the deal's ownership history and the audit log, and both people are told.
     */
    @Transactional
    public void reassignDealToManager(Deal d, User newOwner, User actor, String reason) {
        User previous = d.getDealOwner();
        d.setDealOwner(newOwner);
        d.setUpdatedBy(actor);
        dealRepository.save(d);
        ownerHistoryRepository.save(RecordOwnerHistory.builder().objectType("DEAL").recordId(d.getId())
                .previousOwner(previous).newOwner(newOwner).changedBy(actor).changeReason(reason).build());
        auditLogService.log(actor, "OWNERSHIP_CHANGED", "DEAL", d.getId(),
                "Renewal deal " + d.getDealName() + " moved from " + (previous != null ? previous.getDisplayName() : "nobody")
                        + " to " + newOwner.getDisplayName() + " (" + reason + ")", null, null, null);
        notifyOwnerChange("DEAL", d.getId(), previous, newOwner, actor);
    }

    // ─── Bulk Reassignment ───────────────────────────────────────────────────

    @Transactional
    public BulkReassignResponse bulkReassign(BulkReassignRequest req, User actor) {
        String type = validateObjectType(req.objectType());
        User newOwner = null;
        requireOwnerForCampaign(type, req.newOwnerId() != null);

        if (req.newOwnerId() != null) {
            newOwner = userRepository.findById(req.newOwnerId())
                    .orElseThrow(() -> new ResourceNotFoundException("Target user not found: " + req.newOwnerId()));
            if (!newOwner.isActive()) {
                throw new IllegalStateException("Cannot assign an inactive user: " + newOwner.getEmail());
            }
            requireCanOwn(type, newOwner);
        }

        List<String> summaries = new ArrayList<>();
        List<String> errors = new ArrayList<>();
        int matched = 0;
        int updated = 0;

        String reason = req.changeReason() != null ? req.changeReason() : "Bulk reassignment";

        switch (type) {
            case "COMPANY" -> {
                List<Company> companies;
                if (req.recordIds() != null && !req.recordIds().isEmpty()) {
                    companies = companyRepository.findAllById(req.recordIds());
                } else if (req.currentOwnerId() != null) {
                    companies = companyRepository.findByOwnerId(req.currentOwnerId());
                } else {
                    companies = List.of();
                }

                matched = companies.size();
                for (Company c : companies) {
                    summaries.add(c.getCompanyName() + " (" + c.getId() + ")");
                    if (!req.dryRun()) {
                        User prev = c.getOwner();
                        c.setOwner(newOwner);
                        c.setUpdatedBy(actor);
                        companyRepository.save(c);

                        ownerHistoryRepository.save(RecordOwnerHistory.builder()
                                .objectType("COMPANY")
                                .recordId(c.getId())
                                .previousOwner(prev)
                                .newOwner(newOwner)
                                .changedBy(actor)
                                .changeReason(reason)
                                .build());
                        updated++;
                    }
                }
            }
            case "CONTACT" -> {
                List<Contact> contacts;
                if (req.recordIds() != null && !req.recordIds().isEmpty()) {
                    contacts = contactRepository.findAllById(req.recordIds());
                } else if (req.currentOwnerId() != null) {
                    contacts = contactRepository.findByOwnerId(req.currentOwnerId());
                } else {
                    contacts = List.of();
                }

                matched = contacts.size();
                for (Contact ct : contacts) {
                    summaries.add(ct.getFirstName() + " " + ct.getLastName() + " (" + ct.getId() + ")");
                    if (!req.dryRun()) {
                        User prev = ct.getOwner();
                        ct.setOwner(newOwner);
                        ct.setUpdatedBy(actor);
                        contactRepository.save(ct);

                        ownerHistoryRepository.save(RecordOwnerHistory.builder()
                                .objectType("CONTACT")
                                .recordId(ct.getId())
                                .previousOwner(prev)
                                .newOwner(newOwner)
                                .changedBy(actor)
                                .changeReason(reason)
                                .build());
                        updated++;
                    }
                }
            }
            case "DEAL" -> {
                List<Deal> deals;
                if (req.recordIds() != null && !req.recordIds().isEmpty()) {
                    deals = dealRepository.findAllById(req.recordIds());
                } else if (req.currentOwnerId() != null) {
                    deals = dealRepository.findByDealOwnerId(req.currentOwnerId());
                } else {
                    deals = List.of();
                }

                matched = deals.size();
                for (Deal d : deals) {
                    summaries.add(d.getDealName() + " (" + d.getId() + ")");
                    if (!req.dryRun()) {
                        User prev = d.getDealOwner();
                        d.setDealOwner(newOwner);
                        d.setUpdatedBy(actor);
                        dealRepository.save(d);

                        ownerHistoryRepository.save(RecordOwnerHistory.builder()
                                .objectType("DEAL")
                                .recordId(d.getId())
                                .previousOwner(prev)
                                .newOwner(newOwner)
                                .changedBy(actor)
                                .changeReason(reason)
                                .build());
                        updated++;
                    }
                }
            }
            case "CAMPAIGN" -> {
                List<Campaign> list;
                if (req.recordIds() != null && !req.recordIds().isEmpty()) {
                    list = campaignRepository.findAllById(req.recordIds());
                } else if (req.currentOwnerId() != null) {
                    list = campaignRepository.findByOwnerId(req.currentOwnerId());
                } else {
                    list = List.of();
                }

                matched = list.size();
                for (Campaign cp : list) {
                    summaries.add(cp.getName() + " (" + cp.getId() + ")");
                    if (!req.dryRun()) {
                        User prev = cp.getOwner();
                        cp.setOwner(newOwner);
                        campaignRepository.save(cp);

                        ownerHistoryRepository.save(RecordOwnerHistory.builder()
                                .objectType("CAMPAIGN")
                                .recordId(cp.getId())
                                .previousOwner(prev)
                                .newOwner(newOwner)
                                .changedBy(actor)
                                .changeReason(reason)
                                .build());
                        updated++;
                    }
                }
            }
            case "CONTRACT" -> {
                List<Contract> list;
                if (req.recordIds() != null && !req.recordIds().isEmpty()) {
                    list = contractOwnership.find(req.recordIds());
                } else if (req.currentOwnerId() != null) {
                    list = contractOwnership.ownedBy(req.currentOwnerId());
                } else {
                    list = List.of();
                }

                matched = list.size();
                for (Contract ct : list) {
                    summaries.add(contractOwnership.label(ct) + " (" + ct.getId() + ")");
                    if (!req.dryRun()) {
                        User prev = ct.getOwner();
                        contractOwnership.reassign(ct, prev, newOwner, actor, reason, prev != null && !prev.isActive());
                        ownerHistoryRepository.save(RecordOwnerHistory.builder()
                                .objectType("CONTRACT")
                                .recordId(ct.getId())
                                .previousOwner(prev)
                                .newOwner(newOwner)
                                .changedBy(actor)
                                .changeReason(reason)
                                .build());
                        updated++;
                    }
                }
            }
        }

        if (!req.dryRun() && updated > 0) {
            auditLogService.log(actor, "OWNERSHIP_BULK_REASSIGNED", type, null,
                    "Bulk reassigned " + updated + " " + type.toLowerCase() + "(s) to "
                            + (newOwner != null ? newOwner.getDisplayName() : "unassigned") + " (" + reason + ")",
                    null,
                    java.util.Map.of("objectType", type, "matched", matched, "updated", updated,
                            "newOwner", newOwner != null ? newOwner.getEmail() : "unassigned", "reason", reason),
                    null);
        }
        return new BulkReassignResponse(matched, updated, req.dryRun(), summaries, errors);
    }

    // ─── Ownership Transfer During User Deactivation ──────────────────────────

    @Transactional
    public BulkReassignResponse transferUserOwnership(UUID sourceUserId, OwnershipTransferRequest req, User actor) {
        User sourceUser = userRepository.findById(sourceUserId)
                .orElseThrow(() -> new ResourceNotFoundException("Source user not found: " + sourceUserId));

        User targetUser = null;
        if (req.targetOwnerId() != null) {
            targetUser = userRepository.findById(req.targetOwnerId())
                    .orElseThrow(() -> new ResourceNotFoundException("Target user not found: " + req.targetOwnerId()));
            if (!targetUser.isActive()) {
                throw new IllegalStateException("Cannot transfer ownership to an inactive user: " + targetUser.getEmail());
            }
        }

        // Campaigns go to the target; companies, contacts, deals and contracts go to recordsOwnerId when given, else to the target.
        User recordsTarget = targetUser;
        if (req.recordsOwnerId() != null) {
            recordsTarget = userRepository.findById(req.recordsOwnerId())
                    .orElseThrow(() -> new ResourceNotFoundException("User not found: " + req.recordsOwnerId()));
            if (!recordsTarget.isActive()) {
                throw new IllegalStateException("Cannot transfer ownership to an inactive user: " + recordsTarget.getEmail());
            }
        }

        String reason = req.changeReason() != null && !req.changeReason().isBlank()
                ? req.changeReason()
                : "Ownership transfer upon user deactivation (" + sourceUser.getEmail() + ")";
        // Check everything first so a transfer never moves half of someone's records.
        List<Contract> contracts = contractOwnership.ownedBy(sourceUserId);
        int sales = companyRepository.findByOwnerId(sourceUserId).size() + contactRepository.findByOwnerId(sourceUserId).size()
                + dealRepository.findByDealOwnerId(sourceUserId).size() + contracts.size();
        if (sales > 0 && recordsTarget != null && rbacService.isMarketing(recordsTarget)) {
            throw new IllegalArgumentException(sourceUser.getDisplayName() + " owns " + sales
                    + " compan" + (sales == 1 ? "y, contact, deal or contract" : "ies, contacts, deals or contracts")
                    + ", which Marketing users cannot own. Choose a sales user or an admin for them.");
        }
        if (!contracts.isEmpty() && recordsTarget != null && !rbacService.canOwnContracts(recordsTarget)) {
            throw new IllegalArgumentException(sourceUser.getDisplayName() + " owns " + contracts.size() + " contract"
                    + (contracts.size() == 1 ? "" : "s") + ", and " + recordsTarget.getDisplayName()
                    + " cannot own contracts: only admins and people who can work on contracts can. Choose someone else.");
        }
        if (targetUser != null && !rbacService.canRunCampaigns(targetUser) && !campaignRepository.findByOwnerId(sourceUserId).isEmpty()) {
            throw new IllegalArgumentException(sourceUser.getDisplayName()
                    + " owns campaigns, which only admins and Marketing users can own. Choose an admin or a Marketing user.");
        }

        List<String> summaries = new ArrayList<>();
        int matched = 0;
        int updated = 0;

        // 1. Companies
        List<Company> companies = companyRepository.findByOwnerId(sourceUserId);
        for (Company c : companies) {
            c.setOwner(recordsTarget);
            c.setUpdatedBy(actor);
            companyRepository.save(c);
            ownerHistoryRepository.save(RecordOwnerHistory.builder()
                    .objectType("COMPANY")
                    .recordId(c.getId())
                    .previousOwner(sourceUser)
                    .newOwner(recordsTarget)
                    .changedBy(actor)
                    .changeReason(reason)
                    .build());
            summaries.add("Company: " + c.getCompanyName());
            updated++;
        }
        matched += companies.size();

        // 2. Contacts
        List<Contact> contacts = contactRepository.findByOwnerId(sourceUserId);
        for (Contact ct : contacts) {
            ct.setOwner(recordsTarget);
            ct.setUpdatedBy(actor);
            contactRepository.save(ct);
            ownerHistoryRepository.save(RecordOwnerHistory.builder()
                    .objectType("CONTACT")
                    .recordId(ct.getId())
                    .previousOwner(sourceUser)
                    .newOwner(recordsTarget)
                    .changedBy(actor)
                    .changeReason(reason)
                    .build());
            summaries.add("Contact: " + ct.getFirstName() + " " + ct.getLastName());
            updated++;
        }
        matched += contacts.size();

        // 3. Deals
        List<Deal> deals = dealRepository.findByDealOwnerId(sourceUserId);
        for (Deal d : deals) {
            d.setDealOwner(recordsTarget);
            d.setUpdatedBy(actor);
            dealRepository.save(d);
            ownerHistoryRepository.save(RecordOwnerHistory.builder()
                    .objectType("DEAL")
                    .recordId(d.getId())
                    .previousOwner(sourceUser)
                    .newOwner(recordsTarget)
                    .changedBy(actor)
                    .changeReason(reason)
                    .build());
            summaries.add("Deal: " + d.getDealName());
            updated++;
        }
        matched += deals.size();

        // 4. Campaigns (a campaign always has an owner, so they only move to a real user)
        if (targetUser != null) {
            List<Campaign> campaigns = campaignRepository.findByOwnerId(sourceUserId);
            for (Campaign cp : campaigns) {
                cp.setOwner(targetUser);
                campaignRepository.save(cp);
                ownerHistoryRepository.save(RecordOwnerHistory.builder()
                        .objectType("CAMPAIGN")
                        .recordId(cp.getId())
                        .previousOwner(sourceUser)
                        .newOwner(targetUser)
                        .changedBy(actor)
                        .changeReason(reason)
                        .build());
                summaries.add("Campaign: " + cp.getName());
                updated++;
            }
            matched += campaigns.size();
        }

        // 5. Contracts (a contract always has an owner, so they only move to a real user). One that is out for signature
        //    was sent from the leaving person's Gmail, so its signing emails and reminders move to the new owner too.
        if (recordsTarget != null) {
            for (Contract ct : contracts) {
                contractOwnership.reassign(ct, sourceUser, recordsTarget, actor, reason, true);
                ownerHistoryRepository.save(RecordOwnerHistory.builder()
                        .objectType("CONTRACT")
                        .recordId(ct.getId())
                        .previousOwner(sourceUser)
                        .newOwner(recordsTarget)
                        .changedBy(actor)
                        .changeReason(reason)
                        .build());
                summaries.add("Contract: " + contractOwnership.label(ct));
                updated++;
            }
            matched += contracts.size();
        }

        log.info("Ownership transfer complete: source={} target={} totalTransferred={}",
                sourceUser.getEmail(), targetUser != null ? targetUser.getEmail() : "unassigned", updated);

        auditLogService.log(actor, "OWNERSHIP_TRANSFERRED", "USER", sourceUserId,
                "Transferred " + updated + " record(s) from " + sourceUser.getEmail() + " to "
                        + (targetUser != null ? targetUser.getEmail() : "unassigned"),
                null,
                java.util.Map.of("sourceUser", sourceUser.getEmail(), "targetUser", targetUser != null ? targetUser.getEmail() : "unassigned",
                        "recordsTransferred", updated),
                null);
        return new BulkReassignResponse(matched, updated, false, summaries, List.of());
    }

    // ─── Get Current Owner ────────────────────────────────────────────────────

    /** Tell the new owner they have the record, and the previous owner it has moved on. */
    private void notifyOwnerChange(String type, UUID recordId, User previousOwner, User newOwner, User actor) {
        if (newOwner == null || (previousOwner != null && previousOwner.getId().equals(newOwner.getId()))) return;
        String label = notificationService.labelFor(type, recordId);
        String kind = type.toLowerCase();
        String link = com.econz.crm.notification.NotificationService.linkFor(type, recordId);
        String by = actor != null ? actor.getDisplayName() : "Someone";
        boolean reassigned = previousOwner != null;
        notificationService.notify(newOwner, actor, com.econz.crm.notification.NotificationService.Draft.of(
                reassigned ? com.econz.crm.notification.NotificationType.RECORD_REASSIGNED
                           : com.econz.crm.notification.NotificationType.RECORD_ASSIGNED,
                type, "You now own this " + kind,
                by + " made you the owner of " + kind + " \"" + label + "\".", recordId, label, link));
        if (previousOwner != null) {
            notificationService.notify(previousOwner, actor, com.econz.crm.notification.NotificationService.Draft.of(
                    com.econz.crm.notification.NotificationType.RECORD_REASSIGNED,
                    type, "A " + kind + " was reassigned",
                    by + " reassigned " + kind + " \"" + label + "\" to " + newOwner.getDisplayName() + ".",
                    recordId, label, null));
        }
    }


    @Transactional(readOnly = true)
    public OwnerSummary getOwner(String objectType, UUID recordId) {
        String type = validateObjectType(objectType);
        User owner = getCurrentOwner(type, recordId);
        return owner != null
                ? new OwnerSummary(owner.getId(), owner.getDisplayName(), owner.getEmail())
                : null;
    }

    // ─── Ownership History ────────────────────────────────────────────────────

    @Transactional(readOnly = true)
    public List<RecordOwnerHistoryDto> getOwnershipHistory(String objectType, UUID recordId) {
        String type = validateObjectType(objectType);
        return ownerHistoryRepository
                .findByObjectTypeAndRecordIdOrderByCreatedAtDesc(type, recordId)
                .stream()
                .map(RecordOwnerHistoryDto::from)
                .toList();
    }

    // ─── Record initial ownership (called on Company/Contact creation) ─────────

    @Transactional
    public void recordInitialOwnership(String objectType, UUID recordId, User owner, User actor) {
        if (owner == null) return;
        RecordOwnerHistory history = RecordOwnerHistory.builder()
                .objectType(objectType)
                .recordId(recordId)
                .previousOwner(null)
                .newOwner(owner)
                .changedBy(actor)
                .changeReason("Initial assignment")
                .build();
        ownerHistoryRepository.save(history);
    }

    // ─── Helpers ──────────────────────────────────────────────────────────────

    /**
     * Validates the objectType string (case-insensitive). Returns the canonical upper-case form.
     * Supports both singular and plural forms (e.g. company/companies, contact/contacts, deal/deals).
     */
    public static String validateObjectType(String objectType) {
        if (objectType == null) throw new IllegalArgumentException("Object type must not be null.");
        String upper = objectType.trim().toUpperCase();
        if ("COMPANIES".equals(upper)) upper = "COMPANY";
        if ("CONTACTS".equals(upper)) upper = "CONTACT";
        if ("DEALS".equals(upper)) upper = "DEAL";
        if ("CAMPAIGNS".equals(upper)) upper = "CAMPAIGN";
        if ("CONTRACTS".equals(upper)) upper = "CONTRACT";
        if (!VALID_OBJECT_TYPES.contains(upper)) {
            throw new IllegalArgumentException(
                    "Unsupported object type: '" + objectType + "'. Valid types: company, contact, deal, campaign, contract.");
        }
        return upper;
    }

    /**
     * Campaigns go to admins and Marketing only; contracts to admins and people who can work on contracts;
     * companies, contacts and deals never go to Marketing.
     */
    private void requireCanOwn(String type, User owner) {
        if ("CAMPAIGN".equals(type)) {
            if (!rbacService.canRunCampaigns(owner)) {
                throw new IllegalArgumentException(owner.getDisplayName() + " cannot own a campaign: only admins and Marketing users can.");
            }
        } else if ("CONTRACT".equals(type)) {
            if (!rbacService.canOwnContracts(owner)) {
                throw new IllegalArgumentException(owner.getDisplayName()
                        + " cannot own a contract: only admins and people who can work on contracts can.");
            }
        } else if (rbacService.isMarketing(owner)) {
            throw new IllegalArgumentException("Marketing users cannot own " + type.toLowerCase() + "s: " + owner.getDisplayName() + " works on campaigns.");
        }
    }

    /** A campaign or a contract is never left without an owner. */
    private static void requireOwnerForCampaign(String type, boolean hasOwner) {
        if (!hasOwner && ("CAMPAIGN".equals(type) || "CONTRACT".equals(type))) {
            throw new IllegalArgumentException("A " + type.toLowerCase() + " must have an owner: choose who it goes to.");
        }
    }

    private User getCurrentOwner(String type, UUID recordId) {
        return switch (type) {
            case "COMPANY" -> {
                Company c = companyRepository.findById(recordId)
                        .orElseThrow(() -> new ResourceNotFoundException("Company not found: " + recordId));
                yield c.getOwner();
            }
            case "CONTACT" -> {
                Contact ct = contactRepository.findById(recordId)
                        .orElseThrow(() -> new ResourceNotFoundException("Contact not found: " + recordId));
                yield ct.getOwner();
            }
            case "DEAL" -> {
                Deal d = dealRepository.findById(recordId)
                        .orElseThrow(() -> new ResourceNotFoundException("Deal not found: " + recordId));
                yield d.getDealOwner();
            }
            case "CAMPAIGN" -> {
                Campaign cp = campaignRepository.findById(recordId)
                        .orElseThrow(() -> new ResourceNotFoundException("Campaign not found: " + recordId));
                yield cp.getOwner();
            }
            case "CONTRACT" -> contractOwnership.require(recordId).getOwner();
            default -> null;
        };
    }

    private User getRecordCreator(String type, UUID recordId) {
        return switch (type) {
            case "COMPANY" -> {
                Company c = companyRepository.findById(recordId)
                        .orElseThrow(() -> new ResourceNotFoundException("Company not found: " + recordId));
                yield c.getCreatedBy();
            }
            case "CONTACT" -> {
                Contact ct = contactRepository.findById(recordId)
                        .orElseThrow(() -> new ResourceNotFoundException("Contact not found: " + recordId));
                yield ct.getCreatedBy();
            }
            case "DEAL" -> {
                Deal d = dealRepository.findById(recordId)
                        .orElseThrow(() -> new ResourceNotFoundException("Deal not found: " + recordId));
                yield d.getCreatedBy();
            }
            case "CAMPAIGN" -> {
                Campaign cp = campaignRepository.findById(recordId)
                        .orElseThrow(() -> new ResourceNotFoundException("Campaign not found: " + recordId));
                yield cp.getCreatedBy();
            }
            case "CONTRACT" -> contractOwnership.require(recordId).getCreatedBy();
            default -> null;
        };
    }
}
