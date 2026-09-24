package com.econz.crm.contact;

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
        return response;
    }

    // ─── Read ─────────────────────────────────────────────────────────────────

    @Transactional(readOnly = true)
    public ContactResponse getById(UUID id, User actor) {
        Contact c = findOrThrow(id);
        return ContactResponse.from(c);
    }

    @Transactional(readOnly = true)
    public Page<ContactResponse> getAll(String search, UUID companyId,
                                        String lifecycleStage, String leadStatus, String ownerId, String teamId, User actor, Pageable pageable) {
        UUID ownerUuid = parseOwnerFilter(ownerId);
        boolean filterUnassigned = "unassigned".equalsIgnoreCase(ownerId);
        UUID teamUuid = parseTeamFilter(teamId);
        boolean filterUnassignedTeam = "unassigned".equalsIgnoreCase(teamId);

        return contactRepository.findAllWithFilters(
                blankToNull(search), companyId, blankToNull(lifecycleStage),
                blankToNull(leadStatus),
                ownerUuid, filterUnassigned,
                teamUuid, filterUnassignedTeam,
                pageable
        ).map(ContactResponse::from);
    }

    @Transactional(readOnly = true)
    public List<ContactResponse> getByCompanyId(UUID companyId) {
        companyService.findOrThrow(companyId); // 404 if company not found
        return contactRepository.findByCompanyId(companyId)
                .stream().map(ContactResponse::from).toList();
    }

    // ─── Update ───────────────────────────────────────────────────────────────

    @Transactional
    public ContactResponse update(UUID id, ContactUpdateRequest req, User actor) {
        Contact contact = findOrThrow(id);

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

        if (Boolean.TRUE.equals(req.getUnassignTeam())) {
            contact.setAssignedTeam(null);
        } else if (req.getAssignedTeamId() != null) {
            contact.setAssignedTeam(resolveAssignedTeam(req.getAssignedTeamId(), actor));
        }

        contact.setUpdatedBy(actor);

        ContactResponse response = ContactResponse.from(contactRepository.save(contact));
        outboxService.appendEvent(
                CrmEventType.CONTACT_UPDATED, "CONTACT", response.getId(),
                actor.getId(),
                java.util.Map.of("email", response.getEmail()));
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

        contactRepository.delete(contact);
        outboxService.appendEvent(
                CrmEventType.CONTACT_DELETED, "CONTACT", id,
                actor.getId(),
                java.util.Map.of("deletedId", id.toString()));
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
