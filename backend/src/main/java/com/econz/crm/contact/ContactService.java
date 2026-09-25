package com.econz.crm.contact;

import com.econz.crm.access.RecordAccessService;
import com.econz.crm.audit.AuditLogService;
import com.econz.crm.common.exception.DuplicateResourceException;
import com.econz.crm.common.exception.ForbiddenException;
import com.econz.crm.common.exception.RelationshipConflictException;
import com.econz.crm.common.exception.ResourceNotFoundException;
import com.econz.crm.company.Company;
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
import lombok.RequiredArgsConstructor;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.util.*;

@Service
@RequiredArgsConstructor
public class ContactService {

    private final ContactRepository contactRepository;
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

    // ─── Create ──────────────────────────────────────────────────────────────

    @Transactional
    public ContactResponse create(ContactCreateRequest req, User actor) {
        Company company = companyService.findOrThrow(req.getCompanyId());
        checkEmailDuplicate(req.getEmail(), null);

        // Resolve owner: explicit selection > default to actor
        User owner = resolveOwner(req.getOwnerId(), actor);
        Team assignedTeam = resolveAssignedTeam(req.getAssignedTeamId(), actor);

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
        return ContactResponse.from(c, actor, recordAccessService, rbacService);
    }

    @Transactional(readOnly = true)
    public Page<ContactResponse> getAll(String search, UUID companyId,
                                        String lifecycleStage, String leadStatus, String ownerId, String teamId, User actor, Pageable pageable) {
        UUID ownerUuid = parseOwnerFilter(ownerId);
        boolean filterUnassigned = "unassigned".equalsIgnoreCase(ownerId);
        UUID teamUuid = parseTeamFilter(teamId);
        boolean filterUnassignedTeam = "unassigned".equalsIgnoreCase(teamId);

        boolean canSeeAll, canSeeOwned, canSeeCreated, canSeeShared, canSeeTeam;
        if (rbacService.isAdmin(actor)) {
            canSeeAll = true; canSeeOwned = true; canSeeCreated = true;
            canSeeShared = true; canSeeTeam = true;
        } else {
            UserVisibilityConfig cfg = visibilityConfigRepository.findByUserId(actor.getId())
                    .orElse(visibilityService.buildDefaultConfig(actor));
            canSeeAll = cfg.isCanSeeAll();
            canSeeOwned = cfg.isCanSeeOwned();
            canSeeCreated = cfg.isCanSeeCreated();
            canSeeShared = cfg.isCanSeeShared();
            canSeeTeam = cfg.isCanSeeTeam();
        }

        return contactRepository.findAllVisibilityScoped(
                actor.getId(),
                canSeeAll, canSeeOwned, canSeeCreated, canSeeShared, canSeeTeam,
                blankToNull(search), companyId, blankToNull(lifecycleStage),
                blankToNull(leadStatus),
                ownerUuid, filterUnassigned,
                teamUuid, filterUnassignedTeam,
                pageable
        ).map(c -> ContactResponse.from(c, actor, recordAccessService, rbacService));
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
            checkEmailDuplicate(req.getEmail(), id);
            contact.setEmail(normalizeEmail(req.getEmail()));
        }
        if (req.getCompanyId() != null && !req.getCompanyId().equals(contact.getCompany().getId())) {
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
        contactRepository.delete(contact);
        outboxService.appendEvent(
                CrmEventType.CONTACT_DELETED, "CONTACT", id,
                actor.getId(),
                java.util.Map.of("deletedId", id.toString()));
        auditLogService.log(actor, "CONTACT_DELETED", "CONTACT", id,
                "Contact deleted: " + contactName + " (" + contactEmail + ")",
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
            if (!explicitOwner.isActive()) {
                throw new IllegalStateException("Cannot assign an inactive user as owner: " + explicitOwner.getEmail());
            }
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
            throw new IllegalStateException("Cannot assign an inactive team: " + team.getName());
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
