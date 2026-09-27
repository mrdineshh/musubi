package com.econz.crm.view;

import com.econz.crm.rbac.RbacService;
import com.econz.crm.team.TeamMemberRepository;
import com.econz.crm.user.User;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * Centralised access evaluation for SavedViews.
 *
 * View access is completely independent of record access:
 *   • canReadView  — user can open/use this view
 *   • canEditView  — user can update filter/column/sort config, rename, share
 *   • canDeleteView — user can delete this view
 *
 * These checks control access to the VIEW DEFINITION only.
 * They never affect which CRM records the user can see.
 */
@Service
@RequiredArgsConstructor
public class SavedViewAccessService {

    private final RbacService rbacService;
    private final TeamMemberRepository teamMemberRepository;
    private final SavedViewShareRepository shareRepository;

    // ─── Read ──────────────────────────────────────────────────────────────────

    /**
     * Returns true if the user can read (open/use) this view.
     *
     * Grant if ANY of:
     *   • isAdmin(user)
     *   • user is the creator
     *   • sharingLevel = EVERYONE
     *   • sharingLevel = TEAM or CUSTOM AND user matches a share row
     */
    @Transactional(readOnly = true)
    public boolean canReadView(User user, SavedView view) {
        if (user == null || !user.isActive()) return false;
        if (rbacService.isAdmin(user)) return true;
        if (view.getCreatedBy().getId().equals(user.getId())) return true;
        return switch (view.getSharingLevel()) {
            case "EVERYONE" -> true;
            case "TEAM", "CUSTOM" -> hasShareRow(user, view);
            default -> false;  // PRIVATE — only creator, handled above
        };
    }

    // ─── Edit ──────────────────────────────────────────────────────────────────

    /**
     * Returns true if the user can edit (rename / update filters / columns / sort / sharing) this view.
     *
     * Grant if:
     *   • isAdmin(user)  — admin can edit any view
     *   • user is the creator
     */
    @Transactional(readOnly = true)
    public boolean canEditView(User user, SavedView view) {
        if (user == null || !user.isActive()) return false;
        if (rbacService.isAdmin(user)) return true;
        return view.getCreatedBy().getId().equals(user.getId());
    }

    // ─── Delete ────────────────────────────────────────────────────────────────

    /**
     * Returns true if the user can delete this view.
     *
     * System views (is_system = true) may only be deleted by SUPER_ADMIN.
     * Regular views follow the same rules as canEditView.
     */
    @Transactional(readOnly = true)
    public boolean canDeleteView(User user, SavedView view) {
        if (user == null || !user.isActive()) return false;
        if (view.isSystem()) {
            return rbacService.isSuperAdmin(user);
        }
        return canEditView(user, view);
    }

    // ─── Helpers ───────────────────────────────────────────────────────────────

    /**
     * Checks crm_view_shares for a direct user-row or a team-row
     * where the user is a member.
     */
    private boolean hasShareRow(User user, SavedView view) {
        return shareRepository.findByViewId(view.getId()).stream().anyMatch(share -> {
            if ("USER".equals(share.getShareType())) {
                return share.getUser() != null && share.getUser().getId().equals(user.getId());
            }
            if ("TEAM".equals(share.getShareType())) {
                return share.getTeam() != null && share.getTeam().isActive()
                    && teamMemberRepository.existsByTeamIdAndUserId(share.getTeam().getId(), user.getId());
            }
            return false;
        });
    }
}
