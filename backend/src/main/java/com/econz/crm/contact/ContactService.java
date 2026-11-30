package com.econz.crm.contact;

import com.econz.crm.access.RecordAccessService;
import com.econz.crm.audit.AuditLogService;
import com.econz.crm.common.exception.DuplicateResourceException;
import com.econz.crm.common.exception.ForbiddenException;
import com.econz.crm.common.exception.RelationshipConflictException;
import com.econz.crm.common.exception.ResourceNotFoundException;
import com.econz.crm.company.Company;
import com.econz.crm.company.CompanyRepository;
import com.econz.crm.company.CompanyService;
import com.econz.crm.contact.dto.ContactCreateRequest;
import com.econz.crm.contact.dto.ContactResponse;
import com.econz.crm.contact.dto.ContactUpdateRequest;
import com.econz.crm.event.CrmEventType;
import com.econz.crm.outbox.OutboxService;
import com.econz.crm.ownership.OwnershipService;
import com.econz.crm.rbac.RbacService;
import com.econz.crm.team.Team;
import com.econz.crm.team.TeamMemberRepository;
import com.econz.crm.team.TeamRepository;
import com.econz.crm.user.User;
import com.econz.crm.user.UserRepository;
import com.econz.crm.user.UserVisibilityConfig;
import com.econz.crm.user.UserVisibilityConfigRepository;
import com.econz.crm.user.UserVisibilityService;
import com.econz.crm.view.SavedView;
import com.econz.crm.view.SavedViewAccessService;
import com.econz.crm.view.SavedViewService;
import com.econz.crm.view.ViewFilterExecutor;
import lombok.RequiredArgsConstructor;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.domain.Specification;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.util.*;


@Service
@RequiredArgsConstructor
public class ContactService {

    private final ContactRepository contactRepository;
    private final CompanyRepository companyRepository;
    private final CompanyService companyService;
    private final TeamRepository teamRepository;
    private final TeamMemberRepository teamMemberRepository;
    private final JdbcTemplate jdbcTemplate;
    private final OutboxService outboxService;
    private final OwnershipService ownershipService;
    private final UserRepository userRepository;
    private final RbacService rbacService;
    private final RecordAccessService recordAccessService;
    private final UserVisibilityConfigRepository visibilityConfigRepository;
    private final UserVisibilityService visibilityService;
    private final AuditLogService auditLogService;
    private final SavedViewService savedViewService;
    private final SavedViewAccessService savedViewAccessService;
    private final ViewFilterExecutor viewFilterExecutor;
    private final com.econz.crm.campaign.EmailSuppressionRepository suppressionRepository;
    private final com.econz.crm.campaign.CampaignContactRepository campaignMembers;
    private final com.econz.crm.contract.AccountManagerAssigner accountManagerAssigner;
    private final InternalContactPolicy internalContacts;

    // ─── Create ──────────────────────────────────────────────────────────────

    @Transactional
    public ContactResponse create(ContactCreateRequest req, User actor) {
        // Ground rule, checked first so nothing (not even a company) is created for an internal address.
        internalContacts.requireExternal(req.getEmail());
        // Resolve owner: explicit selection > default to actor
        User owner = resolveOwner(req.getOwnerId(), actor);
        Team assignedTeam = resolveAssignedTeam(req.getAssignedTeamId(), actor);

        Company company = req.getCompanyId() != null ? companyService.findOrThrow(req.getCompanyId()) : null;
        if (company == null && req.getCompanyName() != null && !req.getCompanyName().isBlank()) {
            String name = req.getCompanyName().trim();
            String domain = req.getCompanyDomain() != null && !req.getCompanyDomain().isBlank()
                    ? req.getCompanyDomain().trim().toLowerCase().replaceAll("^https?://", "").replaceAll("/.*$", "")
                    : null;
            company = companyRepository.findByCompanyNameIgnoreCase(name).orElse(null);
            if (company == null && domain != null && !domain.isBlank()) {
                company = companyRepository.findByDomainIgnoreCase(domain).orElse(null);
            }
            if (company == null) {
                Company c = Company.builder()
                        .companyName(name)
                        .domain(domain)
                        .owner(owner)
                        .createdBy(actor)
                        .build();
                company = companyRepository.save(c);
                accountManagerAssigner.assign(company, null, actor, false);
            } else if (company.getDomain() == null && domain != null && !domain.isBlank()) {
                company.setDomain(domain);
                companyRepository.save(company);
            }
        }
        checkEmailDuplicate(req.getEmail(), null);

        Contact contact = Contact.builder()
                .firstName(req.getFirstName().trim())
                .lastName(req.getLastName().trim())
                .email(normalizeEmail(req.getEmail()))
                .phone(req.getPhone())
                .mobilePhone(req.getMobilePhone())
                .jobTitle(req.getJobTitle())
                .company(company)
                .lifecycleStage(req.getLifecycleStage())
                .leadStatus(req.getLeadStatus())
                .address(req.getAddress())
                .city(req.getCity())
                .stateRegion(req.getStateRegion())
                .country(req.getCountry())
                .postalCode(req.getPostalCode())
                .timeZone(req.getTimeZone())
                .owner(owner)
                .assignedTeam(assignedTeam)
                .createdBy(actor)
                .updatedBy(actor)
                .build();

        Contact saved = contactRepository.save(contact);
        // Record initial ownership in history
        ownershipService.recordInitialOwnership("CONTACT", saved.getId(), owner, actor);
        ContactResponse response = ContactResponse.from(saved);
        outboxService.appendEvent(
                CrmEventType.CONTACT_CREATED, "CONTACT", response.getId(),
                actor.getId(),
                java.util.Map.of("email", response.getEmail(),
                        "firstName", response.getFirstName(),
                        "lastName", response.getLastName()));
        auditLogService.log(actor, "CONTACT_CREATED", "CONTACT", saved.getId(),
                "Contact created: " + saved.getFirstName() + " " + saved.getLastName() + " (" + saved.getEmail() + ")",
                null,
                java.util.Map.of("email", saved.getEmail(), "firstName", saved.getFirstName(),
                        "lastName", saved.getLastName(),
                        "ownerId", owner.getId().toString()),
                null);
        return response;
    }

    // ─── Read ─────────────────────────────────────────────────────────────────

    @Transactional(readOnly = true)
    public ContactResponse getById(UUID id, User actor) {
        Contact c = findOrThrow(id);
        if (!rbacService.isAdmin(actor) && !recordAccessService.canViewContact(actor, c)) {
            throw new ForbiddenException("You do not have access to this contact.");
        }
        ContactResponse response = ContactResponse.from(c, actor, recordAccessService, rbacService);
        markUnsubscribed(List.of(response));
        return response;
    }

    @Transactional(readOnly = true)
    public Page<ContactResponse> getAll(String search, UUID companyId,
                                        String lifecycleStage, String leadStatus,
                                        String ownerId, String teamId,
                                        UUID viewId, User actor, Pageable pageable) {
        UUID ownerUuid = parseOwnerFilter(ownerId);
        boolean filterUnassigned = "unassigned".equalsIgnoreCase(ownerId);
        UUID teamUuid = parseTeamFilter(teamId);
        boolean filterUnassignedTeam = "unassigned".equalsIgnoreCase(teamId);

        boolean canSeeAll, canSeeOwned, canSeeCreated, canSeeShared, canSeeTeam;
        if (rbacService.isAdmin(actor)) {
            canSeeAll = true; canSeeOwned = true; canSeeCreated = true;
            canSeeShared = true; canSeeTeam = true;
        } else {
            UserVisibilityConfig cfg = visibilityService.effectiveConfig(actor);
            canSeeAll = cfg.isCanSeeAll();
            canSeeOwned = cfg.isCanSeeOwned();
            canSeeCreated = cfg.isCanSeeCreated();
            canSeeShared = cfg.isCanSeeShared();
            canSeeTeam = cfg.isCanSeeTeam();
        }

        if (viewId == null) {
            Page<ContactResponse> page = contactRepository.findAllVisibilityScoped(
                    actor.getId(),
                    canSeeAll, canSeeOwned, canSeeCreated, canSeeShared, canSeeTeam,
                    blankToNull(search), companyId, blankToNull(lifecycleStage),
                    blankToNull(leadStatus),
                    ownerUuid, filterUnassigned,
                    teamUuid, filterUnassignedTeam,
                    pageable
            ).map(c -> ContactResponse.from(c, actor, recordAccessService, rbacService));
            markUnsubscribed(page.getContent());
            return page;
        }

        SavedView view = savedViewService.findOrThrow(viewId);
        if (!savedViewAccessService.canReadView(actor, view)) {
            throw new ForbiddenException("You do not have access to this view.");
        }

        final boolean fCanSeeAll = canSeeAll, fCanSeeOwned = canSeeOwned,
            fCanSeeCreated = canSeeCreated, fCanSeeShared = canSeeShared, fCanSeeTeam = canSeeTeam;
        final UUID actorId = actor.getId();

        Specification<Contact> visibilitySpec = (root, query, cb) -> {
            if (fCanSeeAll) return cb.conjunction();
            var orParts = new java.util.ArrayList<jakarta.persistence.criteria.Predicate>();
            if (fCanSeeOwned)   orParts.add(cb.equal(root.get("owner").get("id"), actorId));
            if (fCanSeeCreated) orParts.add(cb.equal(root.get("createdBy").get("id"), actorId));
            if (fCanSeeShared) {
                var sub = query.subquery(com.econz.crm.sharing.RecordUserShare.class);
                var rus = sub.from(com.econz.crm.sharing.RecordUserShare.class);
                sub.select(rus).where(cb.equal(rus.get("objectType"), "CONTACT"),
                    cb.equal(rus.get("recordId"), root.get("id")),
                    cb.equal(rus.get("user").get("id"), actorId));
                orParts.add(cb.exists(sub));
            }
            if (fCanSeeTeam) {
                var sub = query.subquery(com.econz.crm.sharing.RecordTeamAccess.class);
                var rta = sub.from(com.econz.crm.sharing.RecordTeamAccess.class);
                var tm = sub.from(com.econz.crm.team.TeamMember.class);
                sub.select(rta).where(cb.equal(rta.get("objectType"), "CONTACT"),
                    cb.equal(rta.get("recordId"), root.get("id")),
                    cb.equal(tm.get("team").get("id"), rta.get("team").get("id")),
                    cb.equal(tm.get("user").get("id"), actorId),
                    cb.isTrue(rta.get("team").get("isActive")));
                orParts.add(cb.exists(sub));
            }
            if (orParts.isEmpty()) return cb.disjunction();
            return cb.or(orParts.toArray(new jakarta.persistence.criteria.Predicate[0]));
        };

        Specification<Contact> viewSpec = viewFilterExecutor.buildSpec(view, "CONTACT", actor.getId());
        Specification<Contact> urlSpec = (root, query, cb) -> {
            var preds = new java.util.ArrayList<jakarta.persistence.criteria.Predicate>();
            if (search != null && !search.isBlank()) {
                String p = "%" + search.toLowerCase() + "%";
                preds.add(cb.or(cb.like(cb.lower(root.get("firstName")), p),
                                cb.like(cb.lower(root.get("lastName")), p),
                                cb.like(cb.lower(root.get("email")), p),
                                cb.like(cb.lower(cb.concat(cb.concat(root.get("firstName"), " "), root.get("lastName"))), p)));
            }
            if (companyId != null)     preds.add(cb.equal(root.get("company").get("id"), companyId));
            if (lifecycleStage != null) preds.add("__none__".equals(lifecycleStage)
                ? cb.or(cb.isNull(root.get("lifecycleStage")), cb.equal(root.get("lifecycleStage"), ""))
                : cb.equal(root.get("lifecycleStage"), lifecycleStage));
            if (leadStatus != null)    preds.add(cb.equal(root.get("leadStatus"), leadStatus));
            if (filterUnassigned)      preds.add(cb.isNull(root.get("owner")));
            else if (ownerUuid != null) preds.add(cb.equal(root.get("owner").get("id"), ownerUuid));
            if (filterUnassignedTeam)  preds.add(cb.isNull(root.get("assignedTeam")));
            else if (teamUuid != null)  preds.add(cb.equal(root.get("assignedTeam").get("id"), teamUuid));
            return preds.isEmpty() ? cb.conjunction()
                : cb.and(preds.toArray(new jakarta.persistence.criteria.Predicate[0]));
        };

        Page<ContactResponse> viewPage = contactRepository.findAll(visibilitySpec.and(viewSpec).and(urlSpec), pageable)
            .map(c -> ContactResponse.from(c, actor, recordAccessService, rbacService));
        markUnsubscribed(viewPage.getContent());
        return viewPage;
    }

    /** Flags the contacts whose address has unsubscribed from campaign emails, with one lookup for the whole list. */
    private void markUnsubscribed(List<ContactResponse> contacts) {
        Set<String> addresses = new HashSet<>();
        for (ContactResponse r : contacts) {
            if (r.getEmail() != null && !r.getEmail().isBlank()) addresses.add(r.getEmail().trim().toLowerCase());
        }
        Set<String> suppressed = addresses.isEmpty() ? Set.of() : new HashSet<>(suppressionRepository.findSuppressed(addresses));
        for (ContactResponse r : contacts) {
            r.setUnsubscribedFromCampaigns(r.getEmail() != null && suppressed.contains(r.getEmail().trim().toLowerCase()));
        }
    }

    @Transactional(readOnly = true)
    public List<Contact> getForExport(String search, UUID companyId,
                                      String lifecycleStage, String leadStatus,
                                      String ownerId, String teamId,
                                      UUID viewId, String sort, String direction, User actor) {
        UUID ownerUuid = parseOwnerFilter(ownerId);
        boolean filterUnassigned = "unassigned".equalsIgnoreCase(ownerId);
        UUID teamUuid = parseTeamFilter(teamId);
        boolean filterUnassignedTeam = "unassigned".equalsIgnoreCase(teamId);

        boolean canSeeAll, canSeeOwned, canSeeCreated, canSeeShared, canSeeTeam;
        if (rbacService.isAdmin(actor)) {
            canSeeAll = true; canSeeOwned = true; canSeeCreated = true;
            canSeeShared = true; canSeeTeam = true;
        } else {
            UserVisibilityConfig cfg = visibilityService.effectiveConfig(actor);
            canSeeAll = cfg.isCanSeeAll();
            canSeeOwned = cfg.isCanSeeOwned();
            canSeeCreated = cfg.isCanSeeCreated();
            canSeeShared = cfg.isCanSeeShared();
            canSeeTeam = cfg.isCanSeeTeam();
        }

        final boolean fCanSeeAll = canSeeAll, fCanSeeOwned = canSeeOwned,
            fCanSeeCreated = canSeeCreated, fCanSeeShared = canSeeShared, fCanSeeTeam = canSeeTeam;
        final UUID actorId = actor.getId();

        Specification<Contact> visibilitySpec = (root, query, cb) -> {
            if (fCanSeeAll) return cb.conjunction();
            var orParts = new java.util.ArrayList<jakarta.persistence.criteria.Predicate>();
            if (fCanSeeOwned)   orParts.add(cb.equal(root.get("owner").get("id"), actorId));
            if (fCanSeeCreated) orParts.add(cb.equal(root.get("createdBy").get("id"), actorId));
            if (fCanSeeShared) {
                var sub = query.subquery(com.econz.crm.sharing.RecordUserShare.class);
                var rus = sub.from(com.econz.crm.sharing.RecordUserShare.class);
                sub.select(rus).where(cb.equal(rus.get("objectType"), "CONTACT"),
                    cb.equal(rus.get("recordId"), root.get("id")),
                    cb.equal(rus.get("user").get("id"), actorId));
                orParts.add(cb.exists(sub));
            }
            if (fCanSeeTeam) {
                var sub = query.subquery(com.econz.crm.sharing.RecordTeamAccess.class);
                var rta = sub.from(com.econz.crm.sharing.RecordTeamAccess.class);
                var tm = sub.from(com.econz.crm.team.TeamMember.class);
                sub.select(rta).where(cb.equal(rta.get("objectType"), "CONTACT"),
                    cb.equal(rta.get("recordId"), root.get("id")),
                    cb.equal(tm.get("team").get("id"), rta.get("team").get("id")),
                    cb.equal(tm.get("user").get("id"), actorId),
                    cb.isTrue(rta.get("team").get("isActive")));
                orParts.add(cb.exists(sub));
            }
            if (orParts.isEmpty()) return cb.disjunction();
            return cb.or(orParts.toArray(new jakarta.persistence.criteria.Predicate[0]));
        };

        Specification<Contact> urlSpec = (root, query, cb) -> {
            var preds = new java.util.ArrayList<jakarta.persistence.criteria.Predicate>();
            if (search != null && !search.isBlank()) {
                String p = "%" + search.toLowerCase() + "%";
                preds.add(cb.or(cb.like(cb.lower(root.get("firstName")), p),
                                cb.like(cb.lower(root.get("lastName")), p),
                                cb.like(cb.lower(root.get("email")), p),
                                cb.like(cb.lower(cb.concat(cb.concat(root.get("firstName"), " "), root.get("lastName"))), p)));
            }
            if (companyId != null)     preds.add(cb.equal(root.get("company").get("id"), companyId));
            if (lifecycleStage != null) preds.add("__none__".equals(lifecycleStage)
                ? cb.or(cb.isNull(root.get("lifecycleStage")), cb.equal(root.get("lifecycleStage"), ""))
                : cb.equal(root.get("lifecycleStage"), lifecycleStage));
            if (leadStatus != null)    preds.add(cb.equal(root.get("leadStatus"), leadStatus));
            if (filterUnassigned)      preds.add(cb.isNull(root.get("owner")));
            else if (ownerUuid != null) preds.add(cb.equal(root.get("owner").get("id"), ownerUuid));
            if (filterUnassignedTeam)  preds.add(cb.isNull(root.get("assignedTeam")));
            else if (teamUuid != null)  preds.add(cb.equal(root.get("assignedTeam").get("id"), teamUuid));
            return preds.isEmpty() ? cb.conjunction()
                : cb.and(preds.toArray(new jakarta.persistence.criteria.Predicate[0]));
        };

        Specification<Contact> combined = visibilitySpec.and(urlSpec);
        if (viewId != null) {
            SavedView view = savedViewService.findOrThrow(viewId);
            if (!savedViewAccessService.canReadView(actor, view)) {
                throw new ForbiddenException("You do not have access to this view.");
            }
            Specification<Contact> viewSpec = viewFilterExecutor.buildSpec(view, "CONTACT", actor.getId());
            combined = combined.and(viewSpec);
        }

        org.springframework.data.domain.Sort sortObj = com.econz.crm.common.pagination.PageableUtils.buildSort(sort, direction);
        return contactRepository.findAll(combined, sortObj);
    }

    @Transactional(readOnly = true)
    public List<ContactResponse> getByCompanyId(UUID companyId) {
        return getByCompanyId(companyId, null);
    }

    @Transactional(readOnly = true)
    public List<ContactResponse> getByCompanyId(UUID companyId, User actor) {
        companyService.findOrThrow(companyId); // 404 if company not found
        return contactRepository.findByCompanyId(companyId)
                .stream().map(c -> ContactResponse.from(c, actor, recordAccessService, rbacService)).toList();
    }

    // ─── Update ───────────────────────────────────────────────────────────────

    @Transactional
    public ContactResponse update(UUID id, ContactUpdateRequest req, User actor) {
        Contact contact = findOrThrow(id);

        // Enforce edit access
        if (!rbacService.isAdmin(actor) && !recordAccessService.canEditContact(actor, contact)) {
            throw new ForbiddenException("You do not have permission to edit this contact.");
        }

        if (req.getFirstName() != null) {
            if (req.getFirstName().isBlank()) throw new IllegalArgumentException("First name cannot be blank.");
            contact.setFirstName(req.getFirstName().trim());
        }
        if (req.getLastName() != null) {
            if (req.getLastName().isBlank()) throw new IllegalArgumentException("Last name cannot be blank.");
            contact.setLastName(req.getLastName().trim());
        }
        if (req.getEmail() != null) {
            // Ground rule: an address may not be changed TO an internal one (an unchanged legacy address is left alone).
            if (!normalizeEmail(req.getEmail()).equalsIgnoreCase(contact.getEmail())) internalContacts.requireExternal(req.getEmail());
            checkEmailDuplicate(req.getEmail(), id);
            contact.setEmail(normalizeEmail(req.getEmail()));
        }
        UUID currentCompanyId = contact.getCompany() != null ? contact.getCompany().getId() : null;
        if (req.getCompanyId() != null && !req.getCompanyId().equals(currentCompanyId)) {
            // Block company change if contact is linked to any deals
            boolean inDeals = isContactInDeals(id);
            if (inDeals) {
                throw new RelationshipConflictException(
                    "Cannot change company for this contact: the contact is associated with one or more deals. " +
                    "Remove the contact from all deals first.");
            }
            contact.setCompany(companyService.findOrThrow(req.getCompanyId()));
        }
        if (req.getPhone() != null)          contact.setPhone(req.getPhone());
        if (req.getMobilePhone() != null)    contact.setMobilePhone(req.getMobilePhone());
        if (req.getJobTitle() != null)       contact.setJobTitle(req.getJobTitle());
        if (req.getLifecycleStage() != null) contact.setLifecycleStage(req.getLifecycleStage());
        if (req.getLeadStatus() != null)     contact.setLeadStatus(req.getLeadStatus());
        if (req.getAddress() != null)        contact.setAddress(req.getAddress());
        if (req.getCity() != null)           contact.setCity(req.getCity());
        if (req.getStateRegion() != null)    contact.setStateRegion(req.getStateRegion());
        if (req.getCountry() != null)        contact.setCountry(req.getCountry());
        if (req.getPostalCode() != null)     contact.setPostalCode(req.getPostalCode());
        if (req.getTimeZone() != null)       contact.setTimeZone(req.getTimeZone());

        // Team assignment: Sales Representatives cannot change team
        if (!rbacService.isSalesRepresentative(actor)) {
            if (Boolean.TRUE.equals(req.getUnassignTeam())) {
                contact.setAssignedTeam(null);
            } else if (req.getAssignedTeamId() != null) {
                contact.setAssignedTeam(resolveAssignedTeam(req.getAssignedTeamId(), actor));
            }
        }

        contact.setUpdatedBy(actor);

        Contact updatedContact = contactRepository.save(contact);
        ContactResponse response = ContactResponse.from(updatedContact);
        outboxService.appendEvent(
                CrmEventType.CONTACT_UPDATED, "CONTACT", response.getId(),
                actor.getId(),
                java.util.Map.of("email", response.getEmail()));
        auditLogService.log(actor, "CONTACT_UPDATED", "CONTACT", id,
                "Contact updated: " + updatedContact.getFirstName() + " " + updatedContact.getLastName() + " (" + updatedContact.getEmail() + ")",
                null, null, null);
        return response;
    }

    // ─── Delete ───────────────────────────────────────────────────────────────

    /** The campaigns a contact is in. Names only for campaigns the user may see; the rest are just counted. */
    public record CampaignImpact(List<String> campaigns, int others) {}

    @Transactional(readOnly = true)
    public CampaignImpact campaignImpact(UUID id, User actor) {
        Contact contact = findOrThrow(id);
        if (!rbacService.isAdmin(actor) && !recordAccessService.canViewContact(actor, contact)) {
            throw new ForbiddenException("You do not have access to this contact.");
        }
        boolean mayListCampaigns = rbacService.hasPermission(actor, "campaign.view");
        List<String> visible = new ArrayList<>();
        int others = 0;
        for (var link : campaignMembers.findByContactIdOrderByAddedAtDesc(id)) {
            if (mayListCampaigns && recordAccessService.canViewCampaign(actor, link.getCampaign())) {
                visible.add(link.getCampaign().getName());
            } else {
                others++;
            }
        }
        return new CampaignImpact(visible, others);
    }

    @Transactional
    public void delete(UUID id, User actor) {
        Contact contact = findOrThrow(id);

        if (isContactInDeals(id)) {
            throw new RelationshipConflictException(
                "Cannot delete contact: it is associated with one or more deals. " +
                "Remove the contact from all deals first.");
        }

        String contactName = contact.getFirstName() + " " + contact.getLastName();
        String contactEmail = contact.getEmail();
        // The audience rows go with the contact (database cascade), so the people deleting see it in the log.
        List<String> campaignNames = campaignMembers.findByContactIdOrderByAddedAtDesc(id).stream()
                .map(l -> l.getCampaign().getName()).toList();
        contactRepository.delete(contact);
        outboxService.appendEvent(
                CrmEventType.CONTACT_DELETED, "CONTACT", id,
                actor.getId(),
                java.util.Map.of("deletedId", id.toString()));
        auditLogService.log(actor, "CONTACT_DELETED", "CONTACT", id,
                "Contact deleted: " + contactName + " (" + contactEmail + ")"
                        + (campaignNames.isEmpty() ? "" : "; removed from campaign(s): " + String.join(", ", campaignNames)),
                java.util.Map.of("id", id.toString(), "name", contactName, "email", contactEmail),
                null, null);
    }

    // ─── Helpers ──────────────────────────────────────────────────────────────

    public Contact findOrThrow(UUID id) {
        return contactRepository.findById(id)
                .orElseThrow(() -> ResourceNotFoundException.of("Contact", "id", id));
    }

    private User resolveOwner(UUID ownerId, User actor) {
        if (ownerId != null) {
            if (ownerId.equals(actor.getId())) {
                return actor;
            }
            rbacService.requirePermission(actor, "contact.assign_owner");
            User explicitOwner = userRepository.findById(ownerId)
                    .orElseThrow(() -> new ResourceNotFoundException("User not found: " + ownerId));
            explicitOwner.requireActive();
            // Gap 3: SALES_MANAGER can only assign ownership to members of their managed teams
            if (rbacService.isSalesManager(actor)) {
                boolean isManagedTeamMember = teamRepository
                        .findActiveByManagerId(actor.getId(), null)
                        .stream()
                        .anyMatch(t -> teamMemberRepository.existsByTeamIdAndUserId(t.getId(), explicitOwner.getId()));
                if (!isManagedTeamMember) {
                    throw new ForbiddenException(
                            "As a Sales Manager, you can only assign ownership to members of your managed teams.");
                }
            }
            return explicitOwner;
        }

        return actor;
    }

    private UUID parseOwnerFilter(String ownerId) {
        if (ownerId == null || ownerId.isBlank() || "unassigned".equalsIgnoreCase(ownerId)) return null;
        try { return UUID.fromString(ownerId); } catch (IllegalArgumentException e) { return null; }
    }

    private UUID parseTeamFilter(String teamId) {
        if (teamId == null || teamId.isBlank() || "unassigned".equalsIgnoreCase(teamId)) return null;
        try { return UUID.fromString(teamId); } catch (IllegalArgumentException e) { return null; }
    }

    private Team resolveAssignedTeam(UUID teamId, User actor) {
        if (teamId == null) return null;
        // Gap 1: SALES_REPRESENTATIVE cannot assign records to any team
        if (rbacService.isSalesRepresentative(actor)) {
            throw new ForbiddenException("Sales representatives cannot assign records to teams.");
        }
        Team team = teamRepository.findById(teamId)
                .orElseThrow(() -> new ResourceNotFoundException("Team not found: " + teamId));
        if (!team.isActive()) {
            throw new RelationshipConflictException("Cannot assign an inactive team: " + team.getName());
        }
        if (rbacService.isSalesManager(actor) && !team.getManager().getId().equals(actor.getId())) {
            throw new ForbiddenException("You can only assign records to teams you manage.");
        }
        return team;
    }

    private void checkEmailDuplicate(String email, UUID excludeId) {
        String normalized = normalizeEmail(email);
        boolean exists = (excludeId == null)
                ? contactRepository.existsByEmailIgnoreCase(normalized)
                : contactRepository.existsByEmailIgnoreCaseAndIdNot(normalized, excludeId);
        if (exists) {
            throw new DuplicateResourceException(
                "A contact with email '" + normalized + "' already exists.");
        }
    }

    private boolean isContactInDeals(UUID contactId) {
        Integer count = jdbcTemplate.queryForObject(
            "SELECT COUNT(*) FROM deal_contacts WHERE contact_id = ?",
            Integer.class, contactId);
        return count != null && count > 0;
    }

    private String normalizeEmail(String email) {
        return email != null ? email.trim().toLowerCase() : null;
    }

    private String blankToNull(String s) {
        return (s == null || s.isBlank()) ? null : s;
    }
}
