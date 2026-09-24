package com.econz.crm.team;

import com.econz.crm.user.User;
import jakarta.persistence.*;
import lombok.*;
import org.hibernate.annotations.UpdateTimestamp;

import java.time.LocalDateTime;
import java.util.UUID;

/**
 * Represents a user's membership in a team.
 *
 * Key rules (enforced at the service layer):
 *   - No is_active field: membership is hard-deleted when a user is removed.
 *   - is_primary=TRUE uniqueness is enforced by a DB partial unique index:
 *       (user_id) WHERE is_primary = TRUE  →  at most one primary per user.
 *   - The team manager always has a TeamMember row.
 *   - The manager's row cannot be deleted without first changing the team manager.
 *   - When a team is deactivated, all is_primary=TRUE rows for that team are cleared.
 */
@Entity
@Table(name = "team_members")
@Getter
@Setter
@NoArgsConstructor
@AllArgsConstructor
@Builder
public class TeamMember {

    @Id
    @GeneratedValue(strategy = GenerationType.UUID)
    private UUID id;

    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "team_id", nullable = false)
    private Team team;

    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "user_id", nullable = false)
    private User user;

    /**
     * True when this team is the user's primary team.
     * At most one row per user can have is_primary=TRUE (enforced by DB index).
     * Cleared automatically when the team is deactivated or the member is removed.
     */
    @Column(name = "is_primary", nullable = false)
    @Builder.Default
    private boolean isPrimary = false;

    /**
     * Timestamp when the user joined this team.
     * Set on creation and not updated thereafter.
     */
    @Column(name = "joined_at", nullable = false, updatable = false)
    private LocalDateTime joinedAt;

    @Column(name = "created_at", nullable = false, updatable = false)
    private LocalDateTime createdAt;

    @UpdateTimestamp
    @Column(name = "updated_at", nullable = false)
    private LocalDateTime updatedAt;

    @PrePersist
    protected void onCreate() {
        LocalDateTime now = LocalDateTime.now();
        if (joinedAt == null) joinedAt = now;
        if (createdAt == null) createdAt = now;
        if (updatedAt == null) updatedAt = now;
    }
}
