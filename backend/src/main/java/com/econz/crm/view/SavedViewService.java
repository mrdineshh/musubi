package com.econz.crm.view;

import com.econz.crm.audit.AuditLogService;
import com.econz.crm.common.exception.ForbiddenException;
import com.econz.crm.common.exception.ResourceNotFoundException;
import com.econz.crm.rbac.RbacService;
import com.econz.crm.team.Team;
import com.econz.crm.team.TeamRepository;
import com.econz.crm.user.User;
import com.econz.crm.user.UserRepository;
import com.econz.crm.view.dto.*;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.util.*;

/**
 * CRUD, clone, share, and preference management for SavedViews.
 *
 * Security contract (enforced here):
 *   • canReadView  → SavedViewAccessService
 *   • canEditView  → SavedViewAccessService
 *   • canDeleteView → SavedViewAccessService
 *   • view.manage permission required to create (all roles have this by V21 seed)
 *   • view.manage permission required; admins also see and edit every view
 *
 * Record access is NEVER affected here. This service manages view definitions only.
 */
@Service
@RequiredArgsConstructor
@Slf4j
public class SavedViewService {

    private final SavedViewRepository viewRepository;
    private final UserViewPreferenceRepository preferenceRepository;
    private final SavedViewAccessService accessService;
    private final RbacService rbacService;
    private final AuditLogService auditLogService;
    private final UserRepository userRepository;
    private final TeamRepository teamRepository;

    // ─── List ─────────────────────────────────────────────────────────────────

    @Transactional(readOnly = true)
    public List<SavedViewResponse> list(String objectType, User actor) {
        rbacService.requirePermission(actor, "view.manage");
        List<SavedView> views = rbacService.isAdmin(actor)
            ? viewRepository.findByObjectTypeOrderByIsSystemDescCreatedAtAsc(objectType)
            : viewRepository.findAccessibleByObjectType(objectType, actor.getId());

        Map<UUID, UserViewPreference> prefMap = new HashMap<>();
        preferenceRepository.findByUserIdAndObjectTypeOrderByPinOrderAsc(actor.getId(), objectType)
            .forEach(p -> prefMap.put(p.getView().getId(), p));

        return views.stream()
            .map(v -> SavedViewResponse.from(v, prefMap.get(v.getId()), null))
            .toList();
    }

    // ─── Get single ───────────────────────────────────────────────────────────

    @Transactional(readOnly = true)
    public SavedViewResponse getById(UUID id, User actor) {
        SavedView view = findOrThrow(id);
        if (!accessService.canReadView(actor, view)) {
            throw new ForbiddenException("You do not have access to this view.");
        }
        UserViewPreference pref = preferenceRepository
            .findByUserIdAndObjectTypeAndViewId(actor.getId(), view.getObjectType(), id)
            .orElse(null);
        return SavedViewResponse.from(view, pref, null);
    }

    // ─── Create ───────────────────────────────────────────────────────────────

    @Transactional
    public SavedViewResponse create(SavedViewCreateRequest req, User actor) {
        rbacService.requirePermission(actor, "view.manage");

        String sharingLevel = req.sharingLevel() != null ? req.sharingLevel() : "PRIVATE";

        SavedView view = SavedView.builder()
            .objectType(req.objectType().toUpperCase())
            .name(req.name().trim())
            .isSystem(false)
            .sharingLevel(sharingLevel)
            .sortField(req.sortField())
            .sortDirection(req.sortDirection() != null ? req.sortDirection() : "desc")
            .createdBy(actor)
            .updatedBy(actor)
            .filterGroups(new ArrayList<>())
            .columns(new ArrayList<>())
            .shares(new ArrayList<>())
            .build();

        applyFilterGroups(view, req.filterGroups());
        applyColumns(view, req.columns());
        applyShares(view, req.shares(), sharingLevel);

        view = viewRepository.save(view);

        UserViewPreference pref = preferenceRepository.save(UserViewPreference.builder()
            .user(actor)
            .objectType(view.getObjectType())
            .view(view)
            .isPinned(true)
            .pinOrder(99)
            .isDefault(false)
            .build());

        auditLogService.log(actor, "VIEW_CREATED", "VIEW", view.getId(),
            "View created: " + view.getName(),
            null,
            Map.of("name", view.getName(), "objectType", view.getObjectType(), "sharingLevel", sharingLevel),
            null);

        return SavedViewResponse.from(view, pref, null);
    }

    // ─── Update ───────────────────────────────────────────────────────────────

    @Transactional
    public SavedViewResponse update(UUID id, SavedViewUpdateRequest req, User actor) {
        SavedView view = findOrThrow(id);
        if (!accessService.canEditView(actor, view)) {
            throw new ForbiddenException("You do not have permission to edit this view.");
        }

        if (req.name() != null && !req.name().isBlank()) {
            view.setName(req.name().trim());
        }
        if (req.sharingLevel() != null) {
            view.setSharingLevel(req.sharingLevel());
        }
        if (req.sortField() != null) {
            view.setSortField(req.sortField());
        }
        if (req.sortDirection() != null) {
            view.setSortDirection(req.sortDirection());
        }
        view.setUpdatedBy(actor);

        if (req.filterGroups() != null) {
            applyFilterGroups(view, req.filterGroups());
        }
        if (req.columns() != null) {
            applyColumns(view, req.columns());
        }
        if (req.shares() != null) {
            applyShares(view, req.shares(), view.getSharingLevel());
        }

        view = viewRepository.save(view);

        auditLogService.log(actor, "VIEW_UPDATED", "VIEW", id,
            "View updated: " + view.getName(), null, null, null);

        UserViewPreference pref = preferenceRepository
            .findByUserIdAndObjectTypeAndViewId(actor.getId(), view.getObjectType(), id)
            .orElse(null);

        return SavedViewResponse.from(view, pref, null);
    }

    // ─── Delete ───────────────────────────────────────────────────────────────

    @Transactional
    public void delete(UUID id, User actor) {
        SavedView view = findOrThrow(id);
        if (!accessService.canDeleteView(actor, view)) {
            throw new ForbiddenException(view.isSystem()
                ? "System views can only be deleted by Super Admin."
                : "You do not have permission to delete this view.");
        }
        String name = view.getName();
        viewRepository.delete(view);
        auditLogService.log(actor, "VIEW_DELETED", "VIEW", id,
            "View deleted: " + name,
            Map.of("name", name, "objectType", view.getObjectType()),
            null, null);
    }

    // ─── Clone ────────────────────────────────────────────────────────────────

    @Transactional
    public SavedViewResponse clone(UUID id, User actor) {
        SavedView source = findOrThrow(id);
        if (!accessService.canReadView(actor, source)) {
            throw new ForbiddenException("You do not have access to this view.");
        }

        SavedView copy = SavedView.builder()
            .objectType(source.getObjectType())
            .name("Copy of " + source.getName())
            .isSystem(false)
            .sharingLevel("PRIVATE")  // clones are always private initially
            .sortField(source.getSortField())
            .sortDirection(source.getSortDirection())
            .createdBy(actor)
            .updatedBy(actor)
            .filterGroups(new ArrayList<>())
            .columns(new ArrayList<>())
            .shares(new ArrayList<>())
            .build();

        // Deep copy filter groups
        for (SavedViewFilterGroup srcGroup : source.getFilterGroups()) {
            SavedViewFilterGroup newGroup = SavedViewFilterGroup.builder()
                .view(copy)
                .groupOrder(srcGroup.getGroupOrder())
                .filters(new ArrayList<>())
                .build();
            for (SavedViewFilter srcFilter : srcGroup.getFilters()) {
                newGroup.getFilters().add(SavedViewFilter.builder()
                    .view(copy)
                    .filterGroup(newGroup)
                    .propertyKey(srcFilter.getPropertyKey())
                    .operator(srcFilter.getOperator())
                    .value(srcFilter.getValue())
                    .filterOrder(srcFilter.getFilterOrder())
                    .build());
            }
            copy.getFilterGroups().add(newGroup);
        }

        // Deep copy columns
        for (SavedViewColumn srcCol : source.getColumns()) {
            copy.getColumns().add(SavedViewColumn.builder()
                .view(copy)
                .propertyKey(srcCol.getPropertyKey())
                .displayOrder(srcCol.getDisplayOrder())
                .build());
        }

        copy = viewRepository.save(copy);

        UserViewPreference pref = preferenceRepository.save(UserViewPreference.builder()
            .user(actor)
            .objectType(copy.getObjectType())
            .view(copy)
            .isPinned(true)
            .pinOrder(99)
            .isDefault(false)
            .build());

        auditLogService.log(actor, "VIEW_CLONED", "VIEW", copy.getId(),
            "View cloned from: " + source.getName(),
            null,
            Map.of("sourceId", id.toString(), "newName", copy.getName()),
            null);

        return SavedViewResponse.from(copy, pref, null);
    }

    // ─── Set Default ──────────────────────────────────────────────────────────

    @Transactional
    public void setDefault(UUID viewId, String objectType, User actor) {
        SavedView view = findOrThrow(viewId);
        if (!accessService.canReadView(actor, view)) {
            throw new ForbiddenException("You do not have access to this view.");
        }
        // Clear any existing default for this user+objectType
        preferenceRepository.clearDefaultFor(actor.getId(), objectType);

        UserViewPreference pref = preferenceRepository
            .findByUserIdAndObjectTypeAndViewId(actor.getId(), objectType, viewId)
            .orElse(UserViewPreference.builder()
                .user(actor)
                .objectType(objectType)
                .view(view)
                .isPinned(true)
                .pinOrder(0)
                .build());
        pref.setDefault(true);
        preferenceRepository.save(pref);
        auditLogService.log(actor, "VIEW_DEFAULT_SET", "VIEW", viewId,
                "Default " + objectType + " view set: " + view.getName(), null, null, null);
    }

    // ─── Manage Sharing ───────────────────────────────────────────────────────

    @Transactional
    public SavedViewResponse updateSharing(UUID id, String sharingLevel,
                                           List<SavedViewShareRequest> shares, User actor) {
        SavedView view = findOrThrow(id);
        if (!accessService.canEditView(actor, view)) {
            throw new ForbiddenException("You do not have permission to change sharing for this view.");
        }
        view.setSharingLevel(sharingLevel);
        view.setUpdatedBy(actor);
        applyShares(view, shares, sharingLevel);
        view = viewRepository.save(view);

        auditLogService.log(actor, "VIEW_SHARING_CHANGED", "VIEW", id,
            "View sharing changed: " + view.getName(),
            null,
            Map.of("sharingLevel", sharingLevel),
            null);

        UserViewPreference pref = preferenceRepository
            .findByUserIdAndObjectTypeAndViewId(actor.getId(), view.getObjectType(), id)
            .orElse(null);

        return SavedViewResponse.from(view, pref, null);
    }

    // ─── User Preferences ─────────────────────────────────────────────────────

    @Transactional(readOnly = true)
    public List<SavedViewResponse> getPreferencesForUser(String objectType, User actor) {
        List<UserViewPreference> prefs =
            preferenceRepository.findByUserIdAndObjectTypeOrderByPinOrderAsc(actor.getId(), objectType);
        return prefs.stream()
            .filter(p -> accessService.canReadView(actor, p.getView()))
            .map(p -> SavedViewResponse.from(p.getView(), p, null))
            .toList();
    }

    @Transactional
    public void updatePreference(UUID viewId, String objectType, boolean isPinned, int pinOrder, User actor) {
        SavedView view = findOrThrow(viewId);
        if (!accessService.canReadView(actor, view)) {
            throw new ForbiddenException("You do not have access to this view.");
        }
        UserViewPreference pref = preferenceRepository
            .findByUserIdAndObjectTypeAndViewId(actor.getId(), objectType, viewId)
            .orElse(UserViewPreference.builder()
                .user(actor)
                .objectType(objectType)
                .view(view)
                .isDefault(false)
                .build());
        pref.setPinned(isPinned);
        pref.setPinOrder(pinOrder);
        preferenceRepository.save(pref);
    }

    // ─── Helpers ──────────────────────────────────────────────────────────────

    public SavedView findOrThrow(UUID id) {
        return viewRepository.findById(id)
            .orElseThrow(() -> new ResourceNotFoundException("Saved view not found: " + id));
    }

    private void applyFilterGroups(SavedView view, List<FilterGroupDto> groupDtos) {
        if (view.getFilterGroups() == null) {
            view.setFilterGroups(new ArrayList<>());
        } else {
            view.getFilterGroups().clear();
        }
        if (groupDtos == null) return;
        int groupOrder = 0;
        for (FilterGroupDto groupDto : groupDtos) {
            SavedViewFilterGroup group = SavedViewFilterGroup.builder()
                .view(view)
                .groupOrder(groupOrder++)
                .filters(new ArrayList<>())
                .build();
            int filterOrder = 0;
            if (groupDto.conditions() != null) {
                for (FilterConditionDto cond : groupDto.conditions()) {
                    SavedViewFilter filter = SavedViewFilter.builder()
                        .view(view)
                        .filterGroup(group)
                        .propertyKey(cond.propertyKey())
                        .operator(cond.operator())
                        .value(cond.value())
                        .filterOrder(filterOrder++)
                        .build();
                    group.getFilters().add(filter);
                }
            }
            view.getFilterGroups().add(group);
        }
    }

    private void applyColumns(SavedView view, List<String> keys) {
        if (view.getColumns() == null) {
            view.setColumns(new ArrayList<>());
        } else {
            view.getColumns().clear();
        }
        if (keys == null) return;
        int order = 0;
        for (String key : keys) {
            view.getColumns().add(SavedViewColumn.builder()
                .view(view).propertyKey(key).displayOrder(order++).build());
        }
    }

    private void applyShares(SavedView view, List<SavedViewShareRequest> shares, String sharingLevel) {
        if (view.getShares() == null) {
            view.setShares(new ArrayList<>());
        } else {
            view.getShares().clear();
        }
        if (shares == null || (!sharingLevel.equals("TEAM") && !sharingLevel.equals("CUSTOM"))) return;
        for (SavedViewShareRequest s : shares) {
            SavedViewShare share = SavedViewShare.builder()
                .view(view)
                .shareType(s.shareType())
                .build();
            if ("USER".equals(s.shareType()) && s.userId() != null) {
                User u = userRepository.findById(s.userId())
                    .orElseThrow(() -> new ResourceNotFoundException("User not found: " + s.userId()));
                share.setUser(u);
            } else if ("TEAM".equals(s.shareType()) && s.teamId() != null) {
                Team t = teamRepository.findById(s.teamId())
                    .orElseThrow(() -> new ResourceNotFoundException("Team not found: " + s.teamId()));
                share.setTeam(t);
            }
            view.getShares().add(share);
        }
    }
}
