package com.econz.crm.team;

import com.econz.crm.user.User;
import jakarta.persistence.*;
import lombok.*;
import org.hibernate.annotations.UpdateTimestamp;

import java.time.LocalDateTime;
import java.util.UUID;

/**
 * Represents a CRM team. Teams are never permanently deleted — they are soft-deactivated.
 *
 * Key rules (enforced at the service layer):
 *   - Exactly one active SALES_MANAGER is the manager of each team.
 *   - The manager is always a member of the team.
 *   - Team names are globally unique across all statuses (active + inactive).
 *   - Deactivating a team clears the is_primary flag for all members.
 */
@Entity
@Table(name = "teams")
@Getter
@Setter
@NoArgsConstructor
@AllArgsConstructor
@Builder
public class Team {

    @Id
    @GeneratedValue(strategy = GenerationType.UUID)
    private UUID id;

    @Column(nullable = false, length = 150)
    private String name;

    @Column(columnDefinition = "TEXT")
    private String description;

    /**
     * The team manager — always an active SALES_MANAGER.
     * This user is also a member of the team (has a TeamMember row).
     * Changing manager does not remove the previous manager's membership.
     */
    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "manager_user_id", nullable = false)
    private User manager;

    /**
     * When false, this team is inactive. New record assignments to inactive teams
     * are rejected at the service layer. RecordAccessService treats records assigned
     * to an inactive team as if they have no team assignment.
     */
    @Column(name = "is_active", nullable = false)
    @Builder.Default
    private boolean isActive = true;

    @Column(name = "created_at", nullable = false, updatable = false)
    private LocalDateTime createdAt;

    @UpdateTimestamp
    @Column(name = "updated_at", nullable = false)
    private LocalDateTime updatedAt;

    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "created_by")
    private User createdBy;

    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "updated_by")
    private User updatedBy;

    @PrePersist
    protected void onCreate() {
        if (createdAt == null) createdAt = LocalDateTime.now();
        if (updatedAt == null) updatedAt = LocalDateTime.now();
    }
}
