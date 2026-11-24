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
import com.econz.crm.sharing.RecordTeamAccess;
import com.econz.crm.sharing.RecordTeamAccessRepository;
import com.econz.crm.sharing.RecordUserShare;
import com.econz.crm.sharing.RecordUserShareRepository;
import com.econz.crm.team.TeamMemberRepository;
import com.econz.crm.user.User;
import com.econz.crm.user.UserVisibilityConfig;
import com.econz.crm.user.UserVisibilityConfigRepository;
import com.econz.crm.user.UserVisibilityService;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.util.List;
import java.util.Optional;
import java.util.UUID;

/**
 * Centralised record-level access evaluation.
 *
 * ─── Access model (5-step formula) ───────────────────────────────────────────
 *
 * STEP 1 — Admin / Super Admin absolute bypass
 *   SUPER_ADMIN or ADMIN → GRANT unconditionally for all actions.
 *   user_visibility_config is NEVER read for admin actors.
 *
 * STEP 2 — Core permission gate
 *   Actor must hold the role permission for the action:
 *     VIEW     → {type}.view
 *     EDIT     → {type}.edit
 *     ACTIVITY → activity.view
 *
 * STEP 3 — Determine which visibility paths are available
 *   Read actor's user_visibility_config (fallback to role defaults if row absent):
 *     a. OWNED:   canSeeOwned=true  AND record.owner == actor
 *     b. CREATED: canSeeCreated=true AND record.createdBy == actor
 *     c. ALL:     canSeeAll=true
 *     d. TEAM:    canSeeTeam=true  AND ∃ record_team_access row for a team actor belongs to
 *     e. SHARED:  canSeeShared=true AND ∃ record_user_shares row for actor
 *
 * STEP 4 — Determine action allowance per path
 *   OWNED / CREATED / ALL → action permitted if core permission satisfied (Step 2).
 *   TEAM   → also requires record_team_access.canEdit / canActivity flag.
 *   SHARED → also requires record_user_shares.canEdit / canActivity flag.
 *
 * STEP 5 — Grant if ANY path grants the action.
 *
 * ─── record_team_access is the SOLE source of truth ──────────────────────────
 *   assigned_team_id on records is for display / assignment UI only.
 *   It does NOT independently grant access. No legacy fallback.
 *
 * ─── Activity access ─────────────────────────────────────────────────────────
 *   Activity access requires valid access (VIEW or ACTIVITY) on at least one
 *   directly associated CRM record.
 *   Orphaned activities (no associations) → inaccessible to non-admins.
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
    private final RecordTeamAccessRepository recordTeamAccessRepo;
    private final RecordUserShareRepository recordUserShareRepo;
    private final UserVisibilityConfigRepository visibilityConfigRepo;
    private final UserVisibilityService visibilityService;
    private final AssociationRepository associationRepository;
    private final CompanyRepository companyRepository;
    private final ContactRepository contactRepository;
    private final DealRepository dealRepository;

    // ─── Internal action enum ─────────────────────────────────────────────────

    private enum Action { VIEW, EDIT, ACTIVITY }

    // ─── Public API — Company ─────────────────────────────────────────────────

    /**
     * Returns true if the actor may VIEW this company.
     * Replaces the old canAccessCompany() — all callers that read company data use this.
     */
    @Transactional(readOnly = true)
    public boolean canViewCompany(User actor, Company company) {
        return evaluate(actor, Action.VIEW, "COMPANY",
                company.getId(), owner(company), creator(company));
    }

    /**
     * Returns true if the actor may EDIT this company.
     * Used by update / delete operations.
     */
    @Transactional(readOnly = true)
    public boolean canEditCompany(User actor, Company company) {
        return evaluate(actor, Action.EDIT, "COMPANY",
                company.getId(), owner(company), creator(company));
    }

    /**
     * Returns true if the actor may see/add activities on this company via the ACTIVITY flag.
     * Used by ActivityService when resolving access via associated records.
     */
    @Transactional(readOnly = true)
    public boolean canActivityOnCompany(User actor, Company company) {
        return evaluate(actor, Action.ACTIVITY, "COMPANY",
                company.getId(), owner(company), creator(company));
    }

    // Backward-compat alias — many call sites use canAccessCompany; redirect to canViewCompany.
    @Transactional(readOnly = true)
    public boolean canAccessCompany(User actor, Company company) {
        return canViewCompany(actor, company);
    }

    // ─── Public API — Contact ─────────────────────────────────────────────────

    @Transactional(readOnly = true)
    public boolean canViewContact(User actor, Contact contact) {
        return evaluate(actor, Action.VIEW, "CONTACT",
                contact.getId(), owner(contact), creator(contact));
    }

    @Transactional(readOnly = true)
    public boolean canEditContact(User actor, Contact contact) {
        return evaluate(actor, Action.EDIT, "CONTACT",
                contact.getId(), owner(contact), creator(contact));
    }

    @Transactional(readOnly = true)
    public boolean canActivityOnContact(User actor, Contact contact) {
        return evaluate(actor, Action.ACTIVITY, "CONTACT",
                contact.getId(), owner(contact), creator(contact));
    }

    /** Backward-compat alias. */
    @Transactional(readOnly = true)
    public boolean canAccessContact(User actor, Contact contact) {
        return canViewContact(actor, contact);
    }

    // ─── Public API — Deal ────────────────────────────────────────────────────

    @Transactional(readOnly = true)
    public boolean canViewDeal(User actor, Deal deal) {
        return evaluate(actor, Action.VIEW, "DEAL",
                deal.getId(), deal.getDealOwner(), creator(deal));
    }

    @Transactional(readOnly = true)
    public boolean canEditDeal(User actor, Deal deal) {
        return evaluate(actor, Action.EDIT, "DEAL",
                deal.getId(), deal.getDealOwner(), creator(deal));
    }

    @Transactional(readOnly = true)
    public boolean canActivityOnDeal(User actor, Deal deal) {
        return evaluate(actor, Action.ACTIVITY, "DEAL",
                deal.getId(), deal.getDealOwner(), creator(deal));
    }

    /** Backward-compat alias. */
    @Transactional(readOnly = true)
    public boolean canAccessDeal(User actor, Deal deal) {
        return canViewDeal(actor, deal);
    }

    // ─── Public API — Activity ────────────────────────────────────────────────

    /**
     * Activity access: actor must have VIEW or ACTIVITY path access to at least one
     * directly associated CRM record. Orphaned activities → denied to non-admins.
     */
    @Transactional(readOnly = true)
    public boolean canAccessActivity(User actor, Activity activity) {
        if (actor == null) return false;
        if (rbacService.isAdmin(actor)) return true;

        List<Association> associations =
                associationRepository.findByFromObjectTypeAndFromRecordId(ObjectType.ACTIVITY, activity.getId());
        if (associations.isEmpty()) return false;
        for (Association assoc : associations) {
            if (hasAccessViaAssociation(actor, assoc)) return true;
        }
        return false;
    }

    /**
     * Activity access through ONE record: the record whose timeline is being read. The actor needs the activity right on that
     * record itself (owner / creator / team / share with the activity flag, or the role's scope). Having the activity right on
     * some other record the activity is linked to does not count here.
     */
    @Transactional(readOnly = true)
    public boolean canActivityOnRecord(User actor, ObjectType type, UUID recordId) {
        if (actor == null) return false;
        if (rbacService.isAdmin(actor)) return true;
        return switch (type) {
            case COMPANY -> companyRepository.findById(recordId).map(c -> canActivityOnCompany(actor, c)).orElse(false);
            case CONTACT -> contactRepository.findById(recordId).map(c -> canActivityOnContact(actor, c)).orElse(false);
            case DEAL -> dealRepository.findById(recordId).map(d -> canActivityOnDeal(actor, d)).orElse(false);
            default -> false;
        };
    }

    /** Convenience: canAccessActivity by activity ID. */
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

    // ─── Public API — Campaign ────────────────────────────────────────────────

    /** True if the actor may VIEW this campaign (campaign.view plus owned / created / all / team / shared). */
    @Transactional(readOnly = true)
    public boolean canViewCampaign(User actor, com.econz.crm.campaign.Campaign campaign) {
        return evaluate(actor, Action.VIEW, "CAMPAIGN", campaign.getId(), campaign.getOwner(), campaign.getCreatedBy());
    }

    // ─── Public API — Contract ────────────────────────────────────────────────

    /** True if the actor may VIEW this contract (contract.view plus owned / created / all / team / shared). */
    @Transactional(readOnly = true)
    public boolean canViewContract(User actor, com.econz.crm.contract.Contract contract) {
        return evaluate(actor, Action.VIEW, "CONTRACT", contract.getId(), contract.getOwner(), contract.getCreatedBy());
    }

    /** True if the actor may EDIT this contract (contract.edit plus the same visibility paths). */
    @Transactional(readOnly = true)
    public boolean canEditContract(User actor, com.econz.crm.contract.Contract contract) {
        return evaluate(actor, Action.EDIT, "CONTRACT", contract.getId(), contract.getOwner(), contract.getCreatedBy());
    }

    // ─── Core 5-step evaluation engine ───────────────────────────────────────

    private boolean evaluate(User actor, Action action, String type,
                              UUID recordId, User owner, User creator) {
        // Guard
        if (actor == null) return false;

        // STEP 1 — Admin bypass (SUPER_ADMIN or ADMIN)
        if (rbacService.isAdmin(actor)) return true;

        // STEP 2 — Core permission gate
        String corePerm = switch (action) {
            case VIEW     -> type.toLowerCase() + ".view";
            case EDIT     -> type.toLowerCase() + ".edit";
            case ACTIVITY -> "activity.view";
        };
        if (!rbacService.hasPermission(actor, corePerm)) return false;
        // Activities on a deal are part of the deal: someone who cannot see deals does not see them through activities.
        if (action == Action.ACTIVITY && "DEAL".equals(type) && !rbacService.hasPermission(actor, "deal.view")) return false;

        // STEP 3 + 4 + 5 — Visibility paths
        UserVisibilityConfig cfg = visibilityService.effectiveConfig(actor);

        // a. OWNED path — no extra restriction, core perm already satisfied
        if (cfg.isCanSeeOwned() && isOwner(actor, owner)) return true;

        // b. CREATED path — no extra restriction
        if (cfg.isCanSeeCreated() && isCreator(actor, creator)) return true;

        // c. ALL path — no extra restriction
        if (cfg.isCanSeeAll()) return true;

        // d. TEAM path — record_team_access is the SOLE source of truth (no legacy fallback)
        if (cfg.isCanSeeTeam()) {
            List<RecordTeamAccess> entries = recordTeamAccessRepo
                    .findByObjectTypeAndRecordId(type, recordId);
            for (RecordTeamAccess rta : entries) {
                if (!rta.getTeam().isActive()) continue;
                if (!teamMemberRepository.existsByTeamIdAndUserId(rta.getTeam().getId(), actor.getId())) continue;
                boolean flagOk = switch (action) {
                    case VIEW     -> rta.isCanView();      // always true by DB constraint
                    case EDIT     -> rta.isCanEdit();
                    case ACTIVITY -> rta.isCanActivity();
                };
                if (flagOk) return true;
            }
            // NOTE: No fallback to assigned_team_id. record_team_access is authoritative.
        }

        // e. SHARED path
        if (cfg.isCanSeeShared()) {
            Optional<RecordUserShare> share = recordUserShareRepo
                    .findByObjectTypeAndRecordIdAndUserId(type, recordId, actor.getId());
            if (share.isPresent()) {
                boolean flagOk = switch (action) {
                    case VIEW     -> share.get().isCanView();   // always true by DB constraint
                    case EDIT     -> share.get().isCanEdit();
                    case ACTIVITY -> share.get().isCanActivity();
                };
                if (flagOk) return true;
            }
        }

        return false;
    }

    // ─── Activity helpers ─────────────────────────────────────────────────────

    private boolean hasAccessViaAssociation(User actor, Association assoc) {
        UUID recordId = assoc.getToRecordId();
        return switch (assoc.getToObjectType()) {
            case COMPANY -> {
                Optional<Company> co = companyRepository.findById(recordId);
                yield co.isPresent() && canActivityOnCompany(actor, co.get());
            }
            case CONTACT -> {
                Optional<Contact> ct = contactRepository.findById(recordId);
                yield ct.isPresent() && canActivityOnContact(actor, ct.get());
            }
            case DEAL -> {
                Optional<Deal> d = dealRepository.findById(recordId);
                yield d.isPresent() && canActivityOnDeal(actor, d.get());
            }
            default -> false;
        };
    }

    // ─── Identity helpers ─────────────────────────────────────────────────────

    private boolean isOwner(User actor, User owner) {
        return owner != null && owner.getId().equals(actor.getId());
    }

    private boolean isCreator(User actor, User creator) {
        return creator != null && creator.getId().equals(actor.getId());
    }

    // Entity-specific owner/creator extractors

    private User owner(Company c)  { return c.getOwner(); }
    private User creator(Company c) { return c.getCreatedBy(); }

    private User owner(Contact c)   { return c.getOwner(); }
    private User creator(Contact c) { return c.getCreatedBy(); }

    private User creator(Deal d)    { return d.getCreatedBy(); }
}
