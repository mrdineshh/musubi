package com.econz.crm.sharing;

import com.econz.crm.team.Team;
import com.econz.crm.user.User;
import jakarta.persistence.*;
import lombok.*;
import org.hibernate.annotations.CreationTimestamp;
import org.hibernate.annotations.UpdateTimestamp;

import java.time.LocalDateTime;
import java.util.UUID;

/**
 * Represents team-level access permissions on a specific CRM record.
 *
 * Rules (enforced at service layer AND via DB CHECK constraint):
 *   - can_view is ALWAYS TRUE and cannot be set to false.
 *   - can_edit and can_activity are independent optional flags.
 *   - Only ADMIN, SUPER_ADMIN, or SALES_MANAGER (for teams they manage) may create/update/delete.
 *   - Primary Owner has NO authority over team-level access.
 *   - Inactive teams cannot be assigned.
 */
@Entity
@Table(name = "record_team_access")
@Getter
@Setter
@NoArgsConstructor
@AllArgsConstructor
@Builder
public class RecordTeamAccess {

    @Id
    @GeneratedValue(strategy = GenerationType.UUID)
    private UUID id;

    @Column(name = "object_type", nullable = false, length = 50)
    private String objectType;  // COMPANY | CONTACT | DEAL

    @Column(name = "record_id", nullable = false)
    private UUID recordId;

    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "team_id", nullable = false)
    private Team team;

    /**
     * Always TRUE — enforced by DB CHECK constraint and backend validation.
     * Cannot be set to false under any circumstance.
     */
    @Column(name = "can_view", nullable = false)
    @Builder.Default
    private boolean canView = true;

    @Column(name = "can_edit", nullable = false)
    @Builder.Default
    private boolean canEdit = false;

    @Column(name = "can_activity", nullable = false)
    @Builder.Default
    private boolean canActivity = false;

    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "granted_by", nullable = false)
    private User grantedBy;

    @CreationTimestamp
    @Column(name = "created_at", nullable = false, updatable = false)
    private LocalDateTime createdAt;

    @UpdateTimestamp
    @Column(name = "updated_at", nullable = false)
    private LocalDateTime updatedAt;
}
