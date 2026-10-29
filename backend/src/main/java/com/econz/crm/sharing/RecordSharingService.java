package com.econz.crm.sharing;

import com.econz.crm.common.exception.ForbiddenException;
import com.econz.crm.common.exception.ResourceNotFoundException;
import com.econz.crm.access.RecordAccessService;
import com.econz.crm.company.Company;
import com.econz.crm.audit.AuditLogService;
import com.econz.crm.company.CompanyRepository;
import com.econz.crm.contact.Contact;
import com.econz.crm.contact.ContactRepository;
import com.econz.crm.deal.Deal;
import com.econz.crm.deal.DealRepository;
import com.econz.crm.rbac.RbacService;
import com.econz.crm.sharing.dto.*;
import com.econz.crm.team.Team;
import com.econz.crm.team.TeamRepository;
import com.econz.crm.user.User;
import com.econz.crm.user.UserRepository;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.util.List;
import java.util.UUID;

@Service
@RequiredArgsConstructor
@Slf4j
public class RecordSharingService {

    private final RecordTeamAccessRepository teamAccessRepo;
    private final RecordUserShareRepository userShareRepo;
    private final TeamRepository teamRepository;
    private final UserRepository userRepository;
    private final CompanyRepository companyRepository;
    private final ContactRepository contactRepository;
    private final DealRepository dealRepository;
    private final RbacService rbacService;
    private final RecordAccessService recordAccessService;
    private final AuditLogService auditLogService;
    private final com.econz.crm.notification.NotificationService notificationService;

    // ─── Read ─────────────────────────────────────────────────────────────────

    @Transactional(readOnly = true)
    public SharingInfoResponse getSharingInfo(String objectType, UUID recordId, User actor) {
        String type = normalizeType(objectType);
        assertCanViewRecord(actor, type, recordId);
        List<TeamAccessSummary> teams = teamAccessRepo
                .findByObjectTypeAndRecordId(type, recordId)
                .stream()
                .map(this::toTeamSummary)
                .toList();

        List<UserShareSummary> users = userShareRepo
                .findByObjectTypeAndRecordId(type, recordId)
                .stream()
                .map(this::toUserSummary)
                .toList();

        return new SharingInfoResponse(teams, users);
    }

    // ─── Team Access ──────────────────────────────────────────────────────────

    /**
     * Add or update team access on a record.
     * Allowed: SUPER_ADMIN, ADMIN (any active team), SALES_MANAGER (managed teams only).
     * Primary Owner and record creator are explicitly excluded.
     */
    @Transactional
    public TeamAccessSummary addOrUpdateTeamAccess(
            String objectType, UUID recordId, AddTeamAccessRequest req, User actor) {

        String type = normalizeType(objectType);
        assertRecordExists(type, recordId);
        assertCanManageTeamAccess(actor, req.teamId());

        Team team = teamRepository.findById(req.teamId())
                .orElseThrow(() -> new ResourceNotFoundException("Team not found: " + req.teamId()));

        RecordTeamAccess rta = teamAccessRepo
                .findByObjectTypeAndRecordIdAndTeamId(type, recordId, req.teamId())
                .orElse(RecordTeamAccess.builder()
                        .objectType(type)
                        .recordId(recordId)
                        .team(team)
                        .grantedBy(actor)
                        .build());

        // canView is ALWAYS TRUE — enforced here and by DB constraint
        rta.setCanView(true);
        rta.setCanEdit(req.canEdit());
        rta.setCanActivity(req.canActivity());
        rta.setGrantedBy(actor);

        RecordTeamAccess saved = teamAccessRepo.save(rta);
        log.info("Team access set: type={} recordId={} teamId={} by={}", type, recordId, req.teamId(), actor.getEmail());
        auditLogService.log(actor, "RECORD_TEAM_ACCESS_GRANTED", type, recordId,
                "Team access granted on " + type + " " + recordId + " to team " + team.getName() +
                        " (canEdit=" + req.canEdit() + ", canActivity=" + req.canActivity() + ")",
                null,
                java.util.Map.of("teamId", req.teamId().toString(), "teamName", team.getName(),
                        "canEdit", String.valueOf(req.canEdit()),
                        "canActivity", String.valueOf(req.canActivity())),
                null);
        return toTeamSummary(saved);
    }

    @Transactional
    public TeamAccessSummary updateTeamAccess(
            String objectType, UUID recordId, UUID teamId, UpdateTeamAccessRequest req, User actor) {

        String type = normalizeType(objectType);
        assertCanManageTeamAccess(actor, teamId);

        RecordTeamAccess rta = teamAccessRepo
                .findByObjectTypeAndRecordIdAndTeamId(type, recordId, teamId)
                .orElseThrow(() -> new ResourceNotFoundException(
                        "Team access entry not found for team: " + teamId));

        // canView always stays TRUE
        rta.setCanView(true);
        rta.setCanEdit(req.canEdit());
        rta.setCanActivity(req.canActivity());
        rta.setGrantedBy(actor);

        RecordTeamAccess saved = teamAccessRepo.save(rta);
        auditLogService.log(actor, "RECORD_TEAM_ACCESS_UPDATED", type, recordId,
                "Team access updated on " + type + " " + recordId + " for team " + teamId +
                        " (canEdit=" + req.canEdit() + ", canActivity=" + req.canActivity() + ")",
                null, null, null);
        return toTeamSummary(saved);
    }

    @Transactional
    public void removeTeamAccess(String objectType, UUID recordId, UUID teamId, User actor) {
        String type = normalizeType(objectType);
        assertCanManageTeamAccess(actor, teamId);

        if (!teamAccessRepo.existsByObjectTypeAndRecordIdAndTeamId(type, recordId, teamId)) {
            throw new ResourceNotFoundException("Team access entry not found for team: " + teamId);
        }
        teamAccessRepo.deleteByObjectTypeAndRecordIdAndTeamId(type, recordId, teamId);
        log.info("Team access removed: type={} recordId={} teamId={} by={}", type, recordId, teamId, actor.getEmail());
        auditLogService.log(actor, "RECORD_TEAM_ACCESS_REVOKED", type, recordId,
                "Team access revoked on " + type + " " + recordId + " from team " + teamId,
                java.util.Map.of("teamId", teamId.toString()),
                null, null);
    }

    // ─── Individual User Shares ────────────────────────────────────────────────

    /**
     * Add or update an individual user share on a record.
     * Allowed: SUPER_ADMIN, ADMIN, Primary Owner.
     * Record creator is NOT allowed unless they are also the current Primary Owner.
     */
    @Transactional
    public UserShareSummary addOrUpdateUserShare(
            String objectType, UUID recordId, AddUserShareRequest req, User actor) {

        String type = normalizeType(objectType);
        assertRecordExists(type, recordId);
        assertCanManageUserShares(actor, type, recordId);

        User targetUser = userRepository.findById(req.userId())
                .orElseThrow(() -> new ResourceNotFoundException("User not found: " + req.userId()));

        if (!targetUser.isActive()) {
            throw new IllegalArgumentException("Cannot share a record with an inactive user: " + targetUser.getEmail());
        }

        // Cannot share with the record's primary owner — they already have full access
        User owner = getCurrentOwner(type, recordId);
        if (owner != null && owner.getId().equals(req.userId())) {
            throw new IllegalArgumentException("Cannot share a record with its own primary owner.");
        }

        RecordUserShare share = userShareRepo
                .findByObjectTypeAndRecordIdAndUserId(type, recordId, req.userId())
                .orElse(RecordUserShare.builder()
                        .objectType(type)
                        .recordId(recordId)
                        .user(targetUser)
                        .grantedBy(actor)
                        .build());

        // canView is ALWAYS TRUE
        share.setCanView(true);
        share.setCanEdit(req.canEdit());
        share.setCanActivity(req.canActivity());
        share.setShareTitle(req.shareTitle());
        share.setGrantedBy(actor);

        RecordUserShare saved = userShareRepo.save(share);
        log.info("User share set: type={} recordId={} userId={} by={}", type, recordId, req.userId(), actor.getEmail());
        auditLogService.log(actor, "RECORD_USER_SHARE_GRANTED", type, recordId,
                "User share granted on " + type + " " + recordId + " to user " + targetUser.getDisplayName() +
                        " (" + targetUser.getEmail() + ") - canEdit=" + req.canEdit() + ", canActivity=" + req.canActivity(),
                null,
                java.util.Map.of("userId", req.userId().toString(), "userName", targetUser.getDisplayName(),
                        "userEmail", targetUser.getEmail(),
                        "canEdit", String.valueOf(req.canEdit()),
                        "canActivity", String.valueOf(req.canActivity())),
                null);
        String label = notificationService.labelFor(type, recordId);
        notificationService.notify(targetUser, actor, com.econz.crm.notification.NotificationService.Draft.of(
                com.econz.crm.notification.NotificationType.RECORD_SHARED, type,
                "A " + type.toLowerCase() + " was shared with you",
                actor.getDisplayName() + " shared " + type.toLowerCase() + " \"" + label + "\" with you"
                        + (req.canEdit() ? " (can edit)." : " (view only)."),
                recordId, label, com.econz.crm.notification.NotificationService.linkFor(type, recordId)));
        return toUserSummary(saved);
    }

    @Transactional
    public UserShareSummary updateUserShare(
            String objectType, UUID recordId, UUID userId, UpdateUserShareRequest req, User actor) {

        String type = normalizeType(objectType);
        assertCanManageUserShares(actor, type, recordId);

        RecordUserShare share = userShareRepo
                .findByObjectTypeAndRecordIdAndUserId(type, recordId, userId)
                .orElseThrow(() -> new ResourceNotFoundException(
                        "Share entry not found for user: " + userId));

        // canView always stays TRUE
        share.setCanView(true);
        share.setCanEdit(req.canEdit());
        share.setCanActivity(req.canActivity());
        share.setShareTitle(req.shareTitle());
        share.setGrantedBy(actor);

        RecordUserShare saved = userShareRepo.save(share);
        auditLogService.log(actor, "RECORD_USER_SHARE_UPDATED", type, recordId,
                "User share updated on " + type + " " + recordId + " for user " + userId +
                        " (canEdit=" + req.canEdit() + ", canActivity=" + req.canActivity() + ")",
                null, null, null);
        return toUserSummary(saved);
    }

    @Transactional
    public void removeUserShare(String objectType, UUID recordId, UUID userId, User actor) {
        String type = normalizeType(objectType);
        assertCanManageUserShares(actor, type, recordId);

        if (!userShareRepo.existsByObjectTypeAndRecordIdAndUserId(type, recordId, userId)) {
            throw new ResourceNotFoundException("Share entry not found for user: " + userId);
        }
        userShareRepo.deleteByObjectTypeAndRecordIdAndUserId(type, recordId, userId);
        log.info("User share removed: type={} recordId={} userId={} by={}", type, recordId, userId, actor.getEmail());
        auditLogService.log(actor, "RECORD_USER_SHARE_REVOKED", type, recordId,
                "User share revoked on " + type + " " + recordId + " from user " + userId,
                java.util.Map.of("userId", userId.toString()),
                null, null);
    }

    // ─── Authorization helpers ────────────────────────────────────────────────

    /** Sharing details are visible only to users who may view the record itself. */
    private void assertCanViewRecord(User actor, String type, UUID recordId) {
        boolean canView = switch (type) {
            case "COMPANY" -> recordAccessService.canViewCompany(actor, companyRepository.findById(recordId)
                    .orElseThrow(() -> new ResourceNotFoundException(type + " not found: " + recordId)));
            case "CONTACT" -> recordAccessService.canViewContact(actor, contactRepository.findById(recordId)
                    .orElseThrow(() -> new ResourceNotFoundException(type + " not found: " + recordId)));
            case "DEAL"    -> recordAccessService.canViewDeal(actor, dealRepository.findById(recordId)
                    .orElseThrow(() -> new ResourceNotFoundException(type + " not found: " + recordId)));
            default        -> throw new IllegalArgumentException("Unknown object type: " + type);
        };
        if (!canView) throw new ForbiddenException("You do not have access to this record.");
    }

    /**
     * Individual user shares: only SUPER_ADMIN, ADMIN, or the record's Primary Owner.
     * The record CREATOR has no authority unless they are also the Primary Owner.
     */
    private void assertCanManageUserShares(User actor, String type, UUID recordId) {
        if (rbacService.isAdmin(actor)) return;

        User owner = getCurrentOwner(type, recordId);
        boolean isOwner = owner != null && owner.getId().equals(actor.getId());
        if (!isOwner) {
            throw new ForbiddenException(
                    "Only administrators or the record's primary owner can manage individual sharing.");
        }
    }

    /**
     * Team-level access: only SUPER_ADMIN, ADMIN (any active team), or SALES_MANAGER (managed teams only).
     * Primary Owner and record creator are explicitly excluded.
     */
    private void assertCanManageTeamAccess(User actor, UUID teamId) {
        if (rbacService.isSuperAdmin(actor) || rbacService.isAdmin(actor)) {
            validateTeamIsActive(teamId);
            return;
        }
        if (rbacService.isSalesManager(actor)) {
            validateTeamIsActive(teamId);
            if (!teamRepository.existsByIdAndManagerId(teamId, actor.getId())) {
                throw new ForbiddenException(
                        "Sales Managers can only assign teams they manage.");
            }
            return;
        }
        throw new ForbiddenException(
                "Only administrators or Sales Managers can manage team-level record access.");
    }

    private void validateTeamIsActive(UUID teamId) {
        Team team = teamRepository.findById(teamId)
                .orElseThrow(() -> new ResourceNotFoundException("Team not found: " + teamId));
        if (!team.isActive()) {
            throw new IllegalArgumentException("Inactive teams cannot be assigned: " + team.getName());
        }
    }

    // ─── Record / owner resolution ────────────────────────────────────────────

    private void assertRecordExists(String type, UUID recordId) {
        boolean exists = switch (type) {
            case "COMPANY" -> companyRepository.existsById(recordId);
            case "CONTACT" -> contactRepository.existsById(recordId);
            case "DEAL"    -> dealRepository.existsById(recordId);
            default        -> throw new IllegalArgumentException("Unknown object type: " + type);
        };
        if (!exists) throw new ResourceNotFoundException(type + " not found: " + recordId);
    }

    private User getCurrentOwner(String type, UUID recordId) {
        return switch (type) {
            case "COMPANY" -> companyRepository.findById(recordId)
                    .map(Company::getOwner).orElse(null);
            case "CONTACT" -> contactRepository.findById(recordId)
                    .map(Contact::getOwner).orElse(null);
            case "DEAL"    -> dealRepository.findById(recordId)
                    .map(Deal::getDealOwner).orElse(null);
            default -> null;
        };
    }

    // ─── Type normalization ───────────────────────────────────────────────────

    private String normalizeType(String objectType) {
        if (objectType == null) throw new IllegalArgumentException("objectType must not be null");
        String upper = objectType.trim().toUpperCase();
        if (upper.equals("COMPANIES")) upper = "COMPANY";
        if (upper.equals("CONTACTS")) upper = "CONTACT";
        if (upper.equals("DEALS")) upper = "DEAL";
        if (!upper.equals("COMPANY") && !upper.equals("CONTACT") && !upper.equals("DEAL")) {
            throw new IllegalArgumentException("Invalid objectType: " + objectType);
        }
        return upper;
    }

    // ─── Mappers ──────────────────────────────────────────────────────────────

    private TeamAccessSummary toTeamSummary(RecordTeamAccess rta) {
        return new TeamAccessSummary(
                rta.getTeam().getId(),
                rta.getTeam().getName(),
                rta.getTeam().isActive(),
                rta.isCanView(),
                rta.isCanEdit(),
                rta.isCanActivity(),
                rta.getGrantedBy() != null ? rta.getGrantedBy().getDisplayName() : null,
                rta.getCreatedAt()
        );
    }

    private UserShareSummary toUserSummary(RecordUserShare rus) {
        return new UserShareSummary(
                rus.getUser().getId(),
                rus.getUser().getDisplayName(),
                rus.getUser().getEmail(),
                rus.getShareTitle(),
                rus.isCanView(),
                rus.isCanEdit(),
                rus.isCanActivity(),
                rus.getGrantedBy() != null ? rus.getGrantedBy().getDisplayName() : null,
                rus.getCreatedAt()
        );
    }
}
