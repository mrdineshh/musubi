package com.econz.crm.sharing;

import com.econz.crm.user.User;
import jakarta.persistence.*;
import lombok.*;
import org.hibernate.annotations.CreationTimestamp;
import org.hibernate.annotations.UpdateTimestamp;

import java.time.LocalDateTime;
import java.util.UUID;

/**
 * Represents individual user share permissions on a specific CRM record.
 *
 * Rules (enforced at service layer AND via DB CHECK constraint):
 *   - can_view is ALWAYS TRUE and cannot be set to false.
 *   - can_edit and can_activity are independent optional flags.
 *   - Only ADMIN, SUPER_ADMIN, or the record's Primary Owner may create/update/delete.
 *   - The record creator has NO special sharing authority unless also the Primary Owner.
 */
@Entity
@Table(name = "record_user_shares")
@Getter
@Setter
@NoArgsConstructor
@AllArgsConstructor
@Builder
public class RecordUserShare {

    @Id
    @GeneratedValue(strategy = GenerationType.UUID)
    private UUID id;

    @Column(name = "object_type", nullable = false, length = 50)
    private String objectType;  // COMPANY | CONTACT | DEAL

    @Column(name = "record_id", nullable = false)
    private UUID recordId;

    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "user_id", nullable = false)
    private User user;  // the user being granted access

    /** Optional label for this share, e.g. "Collaborator", "Reviewer". */
    @Column(name = "share_title", length = 100)
    private String shareTitle;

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
