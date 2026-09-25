package com.econz.crm.user;

import com.econz.crm.audit.AuditLogService;
import com.econz.crm.common.exception.ForbiddenException;
import com.econz.crm.common.exception.ResourceNotFoundException;
import com.econz.crm.rbac.RbacService;
import com.econz.crm.user.dto.UpdateVisibilityRequest;
import com.econz.crm.user.dto.UserVisibilityConfigResponse;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.util.UUID;

@Service
@RequiredArgsConstructor
@Slf4j
public class UserVisibilityService {

    private final UserVisibilityConfigRepository visibilityConfigRepository;
    private final UserRepository userRepository;
    private final RbacService rbacService;
    private final AuditLogService auditLogService;

    // ─── Get ─────────────────────────────────────────────────────────────────

    @Transactional(readOnly = true)
    public UserVisibilityConfigResponse getVisibilityConfig(UUID targetUserId, User actor) {
        User target = userRepository.findById(targetUserId)
                .orElseThrow(() -> new ResourceNotFoundException("User not found: " + targetUserId));

        // Anyone can read their own config. Admin can read any user's config.
        if (!rbacService.isAdmin(actor) && !actor.getId().equals(targetUserId)) {
            throw new ForbiddenException("You can only view your own visibility configuration.");
        }

        UserVisibilityConfig cfg = visibilityConfigRepository.findByUserId(targetUserId)
                .orElse(buildDefaultConfig(target));

        boolean adminLocked = rbacService.isAdmin(target);
        return toResponse(cfg, adminLocked);
    }

    // ─── Update ───────────────────────────────────────────────────────────────

    @Transactional
    public UserVisibilityConfigResponse updateVisibilityConfig(
            UUID targetUserId, UpdateVisibilityRequest req, User actor) {

        // Only Admin / Super Admin may update visibility configs
        if (!rbacService.isAdmin(actor)) {
            throw new ForbiddenException(
                    "Only administrators can configure user visibility settings.");
        }

        User target = userRepository.findById(targetUserId)
                .orElseThrow(() -> new ResourceNotFoundException("User not found: " + targetUserId));

        // Admin/Super Admin visibility cannot be modified — backend guard
        if (rbacService.isAdmin(target)) {
            throw new ForbiddenException(
                    "Admin and Super Admin visibility cannot be modified. They always have access to all records.");
        }

        UserVisibilityConfig cfg = visibilityConfigRepository.findByUserId(targetUserId)
                .orElse(UserVisibilityConfig.builder().userId(targetUserId).build());

        cfg.setCanSeeCreated(req.canSeeCreated());
        cfg.setCanSeeOwned(req.canSeeOwned());
        cfg.setCanSeeShared(req.canSeeShared());
        cfg.setCanSeeTeam(req.canSeeTeam());
        cfg.setCanSeeAll(req.canSeeAll());
        cfg.setUpdatedBy(actor);

        UserVisibilityConfig saved = visibilityConfigRepository.save(cfg);
        log.info("Visibility config updated: targetUser={} by={}", target.getEmail(), actor.getEmail());
        auditLogService.log(actor, "USER_VISIBILITY_UPDATED", "USER", targetUserId,
                "Visibility config updated for user " + target.getDisplayName() + " (" + target.getEmail() + ")",
                null,
                java.util.Map.of(
                        "canSeeAll", String.valueOf(req.canSeeAll()),
                        "canSeeOwned", String.valueOf(req.canSeeOwned()),
                        "canSeeCreated", String.valueOf(req.canSeeCreated()),
                        "canSeeShared", String.valueOf(req.canSeeShared()),
                        "canSeeTeam", String.valueOf(req.canSeeTeam())),
                null);
        return toResponse(saved, false);
    }

    // ─── Seed on user creation ────────────────────────────────────────────────

    /**
     * Called by AdminService.createUser() to seed a default visibility config
     * for a newly created user. Idempotent — does nothing if row already exists.
     */
    @Transactional
    public void seedDefaultConfig(User user) {
        if (visibilityConfigRepository.existsByUserId(user.getId())) return;
        UserVisibilityConfig cfg = buildDefaultConfig(user);
        visibilityConfigRepository.save(cfg);
    }

    // ─── Helpers ──────────────────────────────────────────────────────────────

    /**
     * Builds a transient (unsaved) default UserVisibilityConfig based on the user's role.
     * Used both for seeding and as a fallback when no row exists yet.
     */
    public UserVisibilityConfig buildDefaultConfig(User user) {
        String roleName = user.getRole() != null ? user.getRole().getName() : "";
        boolean isAdmin    = "SUPER_ADMIN".equalsIgnoreCase(roleName) || "ADMIN".equalsIgnoreCase(roleName);
        boolean isManager  = "SALES_MANAGER".equalsIgnoreCase(roleName);
        boolean isRep      = "SALES_REPRESENTATIVE".equalsIgnoreCase(roleName);

        return UserVisibilityConfig.builder()
                .userId(user.getId())
                .canSeeCreated(isAdmin || isManager || isRep)
                .canSeeOwned(true)
                .canSeeShared(true)
                .canSeeTeam(isAdmin || isManager)
                .canSeeAll(isAdmin)
                .build();
    }

    private UserVisibilityConfigResponse toResponse(UserVisibilityConfig cfg, boolean adminLocked) {
        return new UserVisibilityConfigResponse(
                cfg.getUserId(),
                cfg.isCanSeeCreated(),
                cfg.isCanSeeOwned(),
                cfg.isCanSeeShared(),
                cfg.isCanSeeTeam(),
                cfg.isCanSeeAll(),
                adminLocked,
                cfg.getUpdatedAt()
        );
    }
}
