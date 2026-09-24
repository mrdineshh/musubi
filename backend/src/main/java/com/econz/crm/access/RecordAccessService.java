package com.econz.crm.access;

import com.econz.crm.activity.Activity;
import com.econz.crm.association.Association;
import com.econz.crm.association.AssociationRepository;
import com.econz.crm.association.ObjectType;
import com.econz.crm.company.Company;
import com.econz.crm.company.CompanyRepository;
import com.econz.crm.contact.Contact;
import com.econz.crm.contact.ContactRepository;
import com.econz.crm.deal.Deal;
import com.econz.crm.deal.DealRepository;
import com.econz.crm.rbac.RbacService;
import com.econz.crm.team.TeamMemberRepository;
import com.econz.crm.user.User;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.util.List;
import java.util.Optional;
import java.util.UUID;

/**
 * Centralised record-level access evaluation for non-admin users.
 *
 * Access model:
 *   SUPER_ADMIN / ADMIN       → always true (unrestricted).
 *   SALES_MANAGER / SALES_REPRESENTATIVE / VIEWER:
 *     Company  → owner == user  OR  assignedTeam is active AND user is member of assignedTeam.
 *     Contact  → same pattern.
 *     Deal     → dealOwner == user  OR  assignedTeam is active AND user is member of assignedTeam.
 *     Activity → user is admin  OR  at least one directly associated record grants access.
 *                Activity creator gets no special access grant.
 *                Orphaned activities (no associations) → inaccessible to non-admins.
 *
 * This service is NOT exposed via HTTP. It is used internally by CompanyService,
 * ContactService, DealService, and ActivityService.
 */
@Service
@RequiredArgsConstructor
@Slf4j
public class RecordAccessService {

    private final RbacService rbacService;
    private final TeamMemberRepository teamMemberRepository;
    private final AssociationRepository associationRepository;
    private final CompanyRepository companyRepository;
    private final ContactRepository contactRepository;
    private final DealRepository dealRepository;

    // ─── Public API ───────────────────────────────────────────────────────────

    /** Returns true if the actor is allowed to access the given Company. */
    @Transactional(readOnly = true)
    public boolean canAccessCompany(User actor, Company company) {
        if (actor == null || !actor.isActive()) return false;
        if (rbacService.isAdmin(actor)) return true;
        if (company.getOwner() != null && company.getOwner().getId().equals(actor.getId())) return true;
        return isTeamMemberOf(actor, company.getAssignedTeam());
    }

    /** Returns true if the actor is allowed to access the given Contact. */
    @Transactional(readOnly = true)
    public boolean canAccessContact(User actor, Contact contact) {
        if (actor == null || !actor.isActive()) return false;
        if (rbacService.isAdmin(actor)) return true;
        if (contact.getOwner() != null && contact.getOwner().getId().equals(actor.getId())) return true;
        return isTeamMemberOf(actor, contact.getAssignedTeam());
    }

    /** Returns true if the actor is allowed to access the given Deal. */
    @Transactional(readOnly = true)
    public boolean canAccessDeal(User actor, Deal deal) {
        if (actor == null || !actor.isActive()) return false;
        if (rbacService.isAdmin(actor)) return true;
        if (deal.getDealOwner() != null && deal.getDealOwner().getId().equals(actor.getId())) return true;
        return isTeamMemberOf(actor, deal.getAssignedTeam());
    }

    /**
     * Returns true if the actor is allowed to access the given Activity.
     *
     * Rule: access requires that the user has valid access to at least one CRM record
     * that is DIRECTLY linked to the activity via the associations table.
     * The activity creator does NOT receive special access.
     * An orphaned activity (no associations) is NOT accessible to non-admins.
     */
    @Transactional(readOnly = true)
    public boolean canAccessActivity(User actor, Activity activity) {
        if (actor == null || !actor.isActive()) return false;
        if (rbacService.isAdmin(actor)) return true;

        List<Association> associations =
                associationRepository.findByFromObjectTypeAndFromRecordId(ObjectType.ACTIVITY, activity.getId());

        if (associations.isEmpty()) {
            // Orphaned activity — not accessible to non-admins
            return false;
        }

        for (Association assoc : associations) {
            if (hasAccessViaAssociation(actor, assoc)) {
                return true;
            }
        }
        return false;
    }

    /**
     * Convenience: canAccessActivity using just the activity ID.
     * Returns false if the activity is not found.
     */
    @Transactional(readOnly = true)
    public boolean canAccessActivityById(User actor, UUID activityId) {
        if (rbacService.isAdmin(actor)) return true;
        List<Association> associations =
                associationRepository.findByFromObjectTypeAndFromRecordId(ObjectType.ACTIVITY, activityId);
        if (associations.isEmpty()) return false;
        for (Association assoc : associations) {
            if (hasAccessViaAssociation(actor, assoc)) return true;
        }
        return false;
    }

    // ─── Internals ────────────────────────────────────────────────────────────

    /**
     * Checks whether the actor has access to the CRM record referenced by the association.
     * Only COMPANY, CONTACT, and DEAL target types are evaluated.
     */
    private boolean hasAccessViaAssociation(User actor, Association assoc) {
        UUID recordId = assoc.getToRecordId();
        return switch (assoc.getToObjectType()) {
            case COMPANY -> {
                Optional<Company> co = companyRepository.findById(recordId);
                yield co.isPresent() && canAccessCompany(actor, co.get());
            }
            case CONTACT -> {
                Optional<Contact> ct = contactRepository.findById(recordId);
                yield ct.isPresent() && canAccessContact(actor, ct.get());
            }
            case DEAL -> {
                Optional<Deal> d = dealRepository.findById(recordId);
                yield d.isPresent() && canAccessDeal(actor, d.get());
            }
            default -> false; // ACTIVITY-to-ACTIVITY or unknown types — not evaluated
        };
    }

    /**
     * Returns true if the actor is an active member of the given team
     * AND the team itself is active.
     * Returns false if the team is null, inactive, or actor is not a member.
     */
    private boolean isTeamMemberOf(User actor, com.econz.crm.team.Team assignedTeam) {
        if (assignedTeam == null) return false;
        if (!assignedTeam.isActive()) return false;
        return teamMemberRepository.existsByTeamIdAndUserId(assignedTeam.getId(), actor.getId());
    }
}
