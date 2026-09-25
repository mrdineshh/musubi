package com.econz.crm.user;

import jakarta.persistence.*;
import lombok.*;
import org.hibernate.annotations.UpdateTimestamp;

import java.time.LocalDateTime;
import java.util.UUID;

/**
 * Per-user visibility configuration — determines which categories of CRM records
 * this user can access at all (before record-level access restrictions apply).
 *
 * Managed by Admin / Super Admin only.
 *
 * For ADMIN and SUPER_ADMIN users: this row exists for completeness but is
 * NEVER READ by RecordAccessService — Step 1 (admin bypass) short-circuits first.
 *
 * Default values by role (seeded in V18 migration, also set on user creation):
 *   SUPER_ADMIN / ADMIN      → all five flags = TRUE
 *   SALES_MANAGER            → created, owned, shared, team = TRUE; all = FALSE
 *   SALES_REPRESENTATIVE     → created, owned, shared = TRUE; team, all = FALSE
 *   VIEWER                   → owned, shared = TRUE; created, team, all = FALSE
 */
@Entity
@Table(name = "user_visibility_config")
@Getter
@Setter
@NoArgsConstructor
@AllArgsConstructor
@Builder
public class UserVisibilityConfig {

    /**
     * Uses the user's ID as the primary key (one-to-one with User).
     * On delete cascade handled by the FK in the DB (V18 migration).
     */
    @Id
    @Column(name = "user_id")
    private UUID userId;

    /** Can see records this user personally created (created_by = user). */
    @Column(name = "can_see_created", nullable = false)
    @Builder.Default
    private boolean canSeeCreated = true;

    /** Can see records where this user is the primary owner. */
    @Column(name = "can_see_owned", nullable = false)
    @Builder.Default
    private boolean canSeeOwned = true;

    /** Can see records where a record_user_shares entry exists for this user. */
    @Column(name = "can_see_shared", nullable = false)
    @Builder.Default
    private boolean canSeeShared = true;

    /** Can see records where a record_team_access entry exists for a team this user belongs to. */
    @Column(name = "can_see_team", nullable = false)
    @Builder.Default
    private boolean canSeeTeam = false;

    /** Can see all records in the system — unrestricted visibility. */
    @Column(name = "can_see_all", nullable = false)
    @Builder.Default
    private boolean canSeeAll = false;

    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "updated_by")
    private User updatedBy;

    @UpdateTimestamp
    @Column(name = "updated_at", nullable = false)
    private LocalDateTime updatedAt;
}
