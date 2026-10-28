package com.econz.crm.access;

import com.econz.crm.activity.Activity;
import com.econz.crm.company.Company;
import com.econz.crm.contact.Contact;
import com.econz.crm.deal.Deal;
import com.econz.crm.rbac.RbacService;
import com.econz.crm.sharing.RecordTeamAccess;
import com.econz.crm.sharing.RecordUserShare;
import com.econz.crm.team.TeamMember;
import com.econz.crm.user.User;
import com.econz.crm.user.UserVisibilityConfig;
import com.econz.crm.user.UserVisibilityConfigRepository;
import com.econz.crm.user.UserVisibilityService;
import jakarta.persistence.criteria.*;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Component;

import java.util.ArrayList;
import java.util.List;
import java.util.UUID;

/**
 * Utility component that resolves a user's visibility configuration and
 * produces CriteriaBuilder predicates for COMPANY, CONTACT, DEAL, and ACTIVITY
 * queries — enabling the same record-level visibility scoping used in the
 * main list endpoints to be applied in dashboard and report queries.
 *
 * <p>Admin / Super Admin users always receive a pass-through predicate (no restriction).
 * A null user is treated the same as admin (used by legacy export paths in ReportService).
 *
 * <p>Design notes:
 * <ul>
 *   <li>Uses nested IN subqueries for team access (NOT two-root Cartesian joins in subqueries).
 *   <li>Each entity type gets its own typed predicate method — no generic casting needed.
 *   <li>canSeeAll=true returns cb.conjunction() (1=1) — no extra subqueries executed.
 *   <li>OR predicates across visibility flags prevent double-counting from multiple paths.
 * </ul>
 *
 * <p>Usage pattern inside a CriteriaQuery method:
 * <pre>
 *   VisibilityFlags vf = visibilityScopeHelper.resolveFlags(currentUser);
 *   List&lt;Predicate&gt; predicates = new ArrayList&lt;&gt;();
 *   predicates.add(visibilityScopeHelper.companyVisibilityPredicate(cb, cq, root, vf));
 *   // ... add other filters ...
 *   cq.where(predicates.toArray(new Predicate[0]));
 * </pre>
 */
@Component
@RequiredArgsConstructor
public class VisibilityScopeHelper {

    private final UserVisibilityConfigRepository visibilityConfigRepository;
    private final UserVisibilityService visibilityService;
    private final RbacService rbacService;

    // ─────────────────────────────────────────────────────────────────────────
    // Visibility flags value object
    // ─────────────────────────────────────────────────────────────────────────

    public record VisibilityFlags(
            UUID actorId,
            boolean canSeeAll,
            boolean canSeeOwned,
            boolean canSeeCreated,
            boolean canSeeShared,
            boolean canSeeTeam
    ) {}

    /**
     * Resolves the effective visibility flags for the given user.
     *
     * <ul>
     *   <li>null user or Admin/Super Admin → all flags true (unrestricted).
     *   <li>Non-admin → reads UserVisibilityConfig; falls back to role defaults if absent.
     * </ul>
     */
    public VisibilityFlags resolveFlags(User user) {
        if (user == null || rbacService.isAdmin(user)) {
            UUID id = (user != null) ? user.getId() : null;
            return new VisibilityFlags(id, true, true, true, true, true);
        }
        UserVisibilityConfig cfg = visibilityConfigRepository.findByUserId(user.getId())
                .orElse(visibilityService.buildDefaultConfig(user));
        return new VisibilityFlags(
                user.getId(),
                cfg.isCanSeeAll(),
                cfg.isCanSeeOwned(),
                cfg.isCanSeeCreated(),
                cfg.isCanSeeShared(),
                cfg.isCanSeeTeam()
        );
    }

    // ─────────────────────────────────────────────────────────────────────────
    // Entity-specific predicate builders
    // ─────────────────────────────────────────────────────────────────────────

    /**
     * Company visibility predicate.
     * Ownership field: {@code company.owner}
     * Created-by field: {@code company.createdBy}
     */
    public Predicate companyVisibilityPredicate(
            CriteriaBuilder cb, AbstractQuery<?> cq, Root<Company> root, VisibilityFlags vf) {
        if (vf.canSeeAll()) return cb.conjunction();
        return buildVisibilityOr(cb, cq, root, vf, "owner", "createdBy", "COMPANY");
    }

    /**
     * Contact visibility predicate.
     * Ownership field: {@code contact.owner}
     * Created-by field: {@code contact.createdBy}
     */
    public Predicate contactVisibilityPredicate(
            CriteriaBuilder cb, AbstractQuery<?> cq, Root<Contact> root, VisibilityFlags vf) {
        if (vf.canSeeAll()) return cb.conjunction();
        return buildVisibilityOr(cb, cq, root, vf, "owner", "createdBy", "CONTACT");
    }

    /**
     * Deal visibility predicate.
     * Deals use {@code dealOwner} (not {@code owner}) as the primary ownership field.
     * Created-by field: {@code deal.createdBy}
     */
    public Predicate dealVisibilityPredicate(
            CriteriaBuilder cb, AbstractQuery<?> cq, Root<Deal> root, VisibilityFlags vf) {
        if (vf.canSeeAll()) return cb.conjunction();
        return buildVisibilityOr(cb, cq, root, vf, "dealOwner", "createdBy", "DEAL");
    }

    /**
     * Campaign visibility predicate.
     * Ownership field: {@code campaign.owner}; created-by field: {@code campaign.createdBy}.
     */
    public Predicate campaignVisibilityPredicate(
            CriteriaBuilder cb, AbstractQuery<?> cq, Root<com.econz.crm.campaign.Campaign> root, VisibilityFlags vf) {
        if (vf.canSeeAll()) return cb.conjunction();
        return buildVisibilityOr(cb, cq, root, vf, "owner", "createdBy", "CAMPAIGN");
    }

    /**
     * Activity visibility predicate.
     *
     * <p>Activities have no owner or team sharing in this system.
     * Access to an activity requires access to at least one associated CRM record
     * (enforced per-record by {@link RecordAccessService}).
     *
     * <p>For aggregate dashboard/report queries (where per-row association walking is
     * too expensive), we scope activities by {@code createdBy} for non-admin users.
     * This is consistent with how ActivityRepository handles report queries.
     */
    public Predicate activityVisibilityPredicate(
            CriteriaBuilder cb, Root<Activity> root, VisibilityFlags vf) {
        if (vf.canSeeAll()) return cb.conjunction();

        List<Predicate> orClauses = new ArrayList<>();

        // Activities are created by the user who logged them.
        // canSeeOwned or canSeeCreated both apply to "my activities".
        if (vf.canSeeOwned() || vf.canSeeCreated()) {
            orClauses.add(cb.equal(root.get("createdBy").get("id"), vf.actorId()));
        }

        if (orClauses.isEmpty()) {
            return cb.disjunction(); // no applicable flags → nothing visible
        }
        return cb.or(orClauses.toArray(new Predicate[0]));
    }

    /**
     * {@link #activityVisibilityPredicate} for dashboard and report counts: also leaves out emails sent by a campaign.
     * Those are bulk sends with their own analytics; counted here they would drown out the one-to-one email numbers.
     * They still show on the contact's timeline.
     */
    public Predicate reportableActivityPredicate(
            CriteriaBuilder cb, Root<Activity> root, VisibilityFlags vf) {
        return cb.and(activityVisibilityPredicate(cb, root, vf), cb.isNull(root.get("campaignId")));
    }

    // ─────────────────────────────────────────────────────────────────────────
    // Core visibility OR predicate builder
    // ─────────────────────────────────────────────────────────────────────────

    /**
     * Builds the top-level OR predicate combining all enabled visibility paths.
     *
     * @param ownerField     JPQL field name for the record owner (e.g. "owner", "dealOwner")
     * @param createdByField JPQL field name for the creator (always "createdBy")
     * @param objectType     Record type string used in sharing tables ("COMPANY", "CONTACT", "DEAL")
     */
    private <T> Predicate buildVisibilityOr(
            CriteriaBuilder cb, AbstractQuery<?> cq,
            Root<T> root, VisibilityFlags vf,
            String ownerField, String createdByField, String objectType) {

        List<Predicate> orClauses = new ArrayList<>();

        // a. OWNED path: record.owner.id == actorId
        //    owner may be null for unassigned records → null != actorId → won't match
        if (vf.canSeeOwned()) {
            orClauses.add(cb.equal(root.get(ownerField).get("id"), vf.actorId()));
        }

        // b. CREATED path: record.createdBy.id == actorId
        if (vf.canSeeCreated()) {
            orClauses.add(cb.equal(root.get(createdByField).get("id"), vf.actorId()));
        }

        // c. SHARED path: EXISTS(record_user_shares WHERE record_id=? AND user_id=actorId)
        if (vf.canSeeShared()) {
            orClauses.add(cb.exists(buildUserShareSubquery(cb, cq, root, objectType, vf.actorId())));
        }

        // d. TEAM path: EXISTS(record_team_access WHERE record_id=? AND team_id IN
        //                      (SELECT team_id FROM team_members WHERE user_id=actorId)
        //                      AND team.is_active=true)
        if (vf.canSeeTeam()) {
            orClauses.add(cb.exists(buildTeamAccessSubquery(cb, cq, root, objectType, vf.actorId())));
        }

        if (orClauses.isEmpty()) {
            return cb.disjunction(); // no flags enabled → nothing visible
        }
        return cb.or(orClauses.toArray(new Predicate[0]));
    }

    // ─────────────────────────────────────────────────────────────────────────
    // Subquery builders
    // ─────────────────────────────────────────────────────────────────────────

    /**
     * Builds an EXISTS subquery for individual record sharing:
     * <pre>
     * EXISTS (
     *   SELECT 1 FROM record_user_shares rus
     *   WHERE rus.object_type = :objectType
     *     AND rus.record_id   = entity.id
     *     AND rus.user_id     = :actorId
     * )
     * </pre>
     */
    private <T> Subquery<Long> buildUserShareSubquery(
            CriteriaBuilder cb, AbstractQuery<?> cq,
            Root<T> entityRoot, String objectType, UUID actorId) {

        Subquery<Long> sub = cq.subquery(Long.class);
        Root<RecordUserShare> rusRoot = sub.from(RecordUserShare.class);
        sub.select(cb.literal(1L)).where(
                cb.equal(rusRoot.get("objectType"), objectType),
                cb.equal(rusRoot.get("recordId"), entityRoot.get("id")),
                cb.equal(rusRoot.get("user").get("id"), actorId)
        );
        return sub;
    }

    /**
     * Builds an EXISTS subquery for team-level record access using a safe nested IN:
     * <pre>
     * EXISTS (
     *   SELECT 1 FROM record_team_access rta
     *   WHERE rta.object_type = :objectType
     *     AND rta.record_id   = entity.id
     *     AND rta.team_id IN (
     *           SELECT tm.team_id FROM team_members tm
     *           WHERE tm.user_id = :actorId
     *         )
     *     AND rta.team.is_active = true
     * )
     * </pre>
     *
     * <p>Uses a nested IN subquery rather than two roots in the outer subquery
     * to avoid a Cartesian product. This mirrors the JPQL approach used in
     * the repository-layer visibility queries.
     */
    private <T> Subquery<Long> buildTeamAccessSubquery(
            CriteriaBuilder cb, AbstractQuery<?> cq,
            Root<T> entityRoot, String objectType, UUID actorId) {

        Subquery<Long> sub = cq.subquery(Long.class);
        Root<RecordTeamAccess> rtaRoot = sub.from(RecordTeamAccess.class);

        // Inner subquery: get all team IDs the actor is a member of
        Subquery<UUID> memberTeamSubq = sub.subquery(UUID.class);
        Root<TeamMember> tmRoot = memberTeamSubq.from(TeamMember.class);
        memberTeamSubq.select(tmRoot.get("team").get("id"))
                .where(cb.equal(tmRoot.get("user").get("id"), actorId));

        sub.select(cb.literal(1L)).where(
                cb.equal(rtaRoot.get("objectType"), objectType),
                cb.equal(rtaRoot.get("recordId"), entityRoot.get("id")),
                rtaRoot.get("team").get("id").in(memberTeamSubq),
                cb.isTrue(rtaRoot.get("team").get("isActive"))
        );
        return sub;
    }
}
