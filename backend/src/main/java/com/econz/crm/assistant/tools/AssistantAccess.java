package com.econz.crm.assistant.tools;

import com.econz.crm.access.VisibilityScopeHelper;
import com.econz.crm.access.VisibilityScopeHelper.VisibilityFlags;
import com.econz.crm.association.Association;
import com.econz.crm.association.ObjectType;
import com.econz.crm.company.Company;
import com.econz.crm.contact.Contact;
import com.econz.crm.deal.Deal;
import com.econz.crm.email.EmailThread;
import com.econz.crm.email.EmailThreadAssociation;
import com.econz.crm.email.EmailThreadMailbox;
import com.econz.crm.rbac.RbacService;
import com.econz.crm.sharing.RecordTeamAccess;
import com.econz.crm.sharing.RecordUserShare;
import com.econz.crm.team.TeamMember;
import com.econz.crm.user.User;
import jakarta.persistence.criteria.*;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Component;

import java.util.ArrayList;
import java.util.List;
import java.util.UUID;

/**
 * Row-level access rules, expressed as Criteria predicates, for the entities whose access in the application
 * is not "owner / creator / shared" but derived from other records:
 *
 * <ul>
 *   <li><b>Activities and meetings</b> follow {@code RecordAccessService.canAccessActivity}: a non-admin may see an
 *       activity only through a directly associated Company, Contact or Deal on which they hold the ACTIVITY path
 *       (owned / created / all, or a team / user share that carries the can-activity flag).</li>
 *   <li><b>Email conversations</b> follow {@code EmailThreadAccess.canAccess}: the user's own mailbox, or an
 *       associated Contact / Company / Deal they may view or act on.</li>
 * </ul>
 *
 * Admins and super admins bypass, as everywhere else. The rules are rebuilt here as SQL so they can be applied to
 * aggregate queries; they intentionally mirror (and must be kept in step with) the service-level checks.
 */
@Component
@RequiredArgsConstructor
public class AssistantAccess {

    private final VisibilityScopeHelper visibility;
    private final RbacService rbac;

    // ─── Activities / meetings ───────────────────────────────────────────────

    /**
     * @param activityId the expression holding the activity id of the row being tested
     * @param parent     the query (or subquery) the predicate will be placed in
     */
    public Predicate activityAccessible(CriteriaBuilder cb, AbstractQuery<?> parent, Expression<UUID> activityId,
                                        User user, VisibilityFlags vf) {
        if (rbac.isAdmin(user)) return cb.conjunction();
        if (!rbac.hasPermission(user, "activity.view")) return cb.disjunction();

        Subquery<Long> exists = parent.subquery(Long.class);
        Root<Association> assoc = exists.from(Association.class);

        List<Predicate> viaRecord = new ArrayList<>();
        viaRecord.add(cb.and(
                cb.equal(assoc.get("toObjectType"), ObjectType.DEAL),
                assoc.get("toRecordId").in(recordIds(cb, exists, Deal.class, "DEAL", "dealOwner", vf))));
        viaRecord.add(cb.and(
                cb.equal(assoc.get("toObjectType"), ObjectType.COMPANY),
                assoc.get("toRecordId").in(recordIds(cb, exists, Company.class, "COMPANY", "owner", vf))));
        viaRecord.add(cb.and(
                cb.equal(assoc.get("toObjectType"), ObjectType.CONTACT),
                assoc.get("toRecordId").in(recordIds(cb, exists, Contact.class, "CONTACT", "owner", vf))));

        exists.select(cb.literal(1L)).where(
                cb.equal(assoc.get("fromObjectType"), ObjectType.ACTIVITY),
                cb.equal(assoc.get("fromRecordId"), activityId),
                cb.or(viaRecord.toArray(new Predicate[0])));
        return cb.exists(exists);
    }

    /** Ids of records of one type on which the user holds the ACTIVITY path. */
    private <T> Subquery<UUID> recordIds(CriteriaBuilder cb, AbstractQuery<?> parent, Class<T> type, String objectType,
                                         String ownerField, VisibilityFlags vf) {
        Subquery<UUID> ids = parent.subquery(UUID.class);
        Root<T> r = ids.from(type);
        ids.select(r.get("id")).where(activityPath(cb, ids, r, objectType, ownerField, vf));
        return ids;
    }

    /** Mirrors RecordAccessService.evaluate for the ACTIVITY action (steps 3-5). */
    private <T> Predicate activityPath(CriteriaBuilder cb, AbstractQuery<?> parent, Root<T> root, String objectType,
                                       String ownerField, VisibilityFlags vf) {
        if (vf.canSeeAll()) return cb.conjunction();

        List<Predicate> or = new ArrayList<>();
        if (vf.canSeeOwned()) or.add(cb.equal(root.get(ownerField).get("id"), vf.actorId()));
        if (vf.canSeeCreated()) or.add(cb.equal(root.get("createdBy").get("id"), vf.actorId()));

        if (vf.canSeeShared()) {
            Subquery<Long> share = parent.subquery(Long.class);
            Root<RecordUserShare> rus = share.from(RecordUserShare.class);
            share.select(cb.literal(1L)).where(
                    cb.equal(rus.get("objectType"), objectType),
                    cb.equal(rus.get("recordId"), root.get("id")),
                    cb.equal(rus.get("user").get("id"), vf.actorId()),
                    cb.isTrue(rus.get("canActivity")));
            or.add(cb.exists(share));
        }

        if (vf.canSeeTeam()) {
            Subquery<Long> team = parent.subquery(Long.class);
            Root<RecordTeamAccess> rta = team.from(RecordTeamAccess.class);
            Subquery<UUID> myTeams = team.subquery(UUID.class);
            Root<TeamMember> tm = myTeams.from(TeamMember.class);
            myTeams.select(tm.get("team").get("id")).where(cb.equal(tm.get("user").get("id"), vf.actorId()));
            team.select(cb.literal(1L)).where(
                    cb.equal(rta.get("objectType"), objectType),
                    cb.equal(rta.get("recordId"), root.get("id")),
                    rta.get("team").get("id").in(myTeams),
                    cb.isTrue(rta.get("team").get("isActive")),
                    cb.isTrue(rta.get("canActivity")));
            or.add(cb.exists(team));
        }

        return or.isEmpty() ? cb.disjunction() : cb.or(or.toArray(new Predicate[0]));
    }

    // ─── Email conversations ─────────────────────────────────────────────────

    public Predicate emailThreadAccessible(CriteriaBuilder cb, CriteriaQuery<?> cq, Root<EmailThread> thread,
                                           User user, VisibilityFlags vf) {
        if (rbac.isAdmin(user)) return cb.conjunction();

        List<Predicate> or = new ArrayList<>();

        // Own mailbox
        Subquery<Long> mailbox = cq.subquery(Long.class);
        Root<EmailThreadMailbox> mb = mailbox.from(EmailThreadMailbox.class);
        mailbox.select(cb.literal(1L)).where(
                cb.equal(mb.get("thread").get("id"), thread.get("id")),
                cb.equal(mb.get("user").get("id"), user.getId()));
        or.add(cb.exists(mailbox));

        // Attached to a record the user may view or act on
        Subquery<Long> viaRecord = cq.subquery(Long.class);
        Root<EmailThreadAssociation> ea = viaRecord.from(EmailThreadAssociation.class);
        List<Predicate> byType = new ArrayList<>();
        byType.add(cb.and(cb.equal(ea.get("objectType"), "DEAL"),
                ea.get("recordId").in(viewOrActIds(cb, viaRecord, Deal.class, "DEAL", "dealOwner", "deal.view", user, vf))));
        byType.add(cb.and(cb.equal(ea.get("objectType"), "COMPANY"),
                ea.get("recordId").in(viewOrActIds(cb, viaRecord, Company.class, "COMPANY", "owner", "company.view", user, vf))));
        byType.add(cb.and(cb.equal(ea.get("objectType"), "CONTACT"),
                ea.get("recordId").in(viewOrActIds(cb, viaRecord, Contact.class, "CONTACT", "owner", "contact.view", user, vf))));
        viaRecord.select(cb.literal(1L)).where(
                cb.equal(ea.get("thread").get("id"), thread.get("id")),
                cb.or(byType.toArray(new Predicate[0])));
        or.add(cb.exists(viaRecord));

        return cb.or(or.toArray(new Predicate[0]));
    }

    /** Records the user may VIEW (needs the type's view permission) or act on (needs activity.view). */
    @SuppressWarnings("unchecked")
    private <T> Subquery<UUID> viewOrActIds(CriteriaBuilder cb, AbstractQuery<?> parent, Class<T> type, String objectType,
                                            String ownerField, String viewPermission, User user, VisibilityFlags vf) {
        Subquery<UUID> ids = parent.subquery(UUID.class);
        Root<T> r = ids.from(type);

        List<Predicate> or = new ArrayList<>();
        if (rbac.hasPermission(user, viewPermission)) {
            or.add(switch (objectType) {
                case "DEAL" -> visibility.dealVisibilityPredicate(cb, ids, (Root<Deal>) r, vf);
                case "COMPANY" -> visibility.companyVisibilityPredicate(cb, ids, (Root<Company>) r, vf);
                default -> visibility.contactVisibilityPredicate(cb, ids, (Root<Contact>) r, vf);
            });
        }
        if (rbac.hasPermission(user, "activity.view")) {
            or.add(activityPath(cb, ids, r, objectType, ownerField, vf));
        }
        ids.select(r.get("id")).where(or.isEmpty() ? cb.disjunction() : cb.or(or.toArray(new Predicate[0])));
        return ids;
    }
}
