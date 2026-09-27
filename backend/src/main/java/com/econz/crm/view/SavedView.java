package com.econz.crm.view;

import com.econz.crm.user.User;
import jakarta.persistence.*;
import lombok.*;
import org.hibernate.annotations.CreationTimestamp;
import org.hibernate.annotations.UpdateTimestamp;

import java.time.LocalDateTime;
import java.util.ArrayList;
import java.util.List;
import java.util.UUID;

/**
 * Persisted Saved View definition.
 *
 * A view encapsulates:
 *   - the object type it applies to (COMPANY | CONTACT | DEAL)
 *   - filter groups (ORed) containing filter conditions (ANDed)
 *   - column configuration (ordered list of property keys)
 *   - sort field and direction
 *   - a sharing level and optional share rows
 *
 * Security contract:
 *   A SavedView NEVER grants record access. It only filters the records
 *   that the current user is already authorised to see via RecordAccessService
 *   and the existing visibility-scoped repository queries.
 */
@Entity
@Table(name = "crm_views")
@Getter
@Setter
@NoArgsConstructor
@AllArgsConstructor
@Builder
public class SavedView {

    @Id
    @GeneratedValue(strategy = GenerationType.UUID)
    private UUID id;

    /** COMPANY | CONTACT | DEAL */
    @Column(name = "object_type", nullable = false, length = 20)
    private String objectType;

    @Column(nullable = false, length = 255)
    private String name;

    /**
     * System views are seeded and may only be deleted by SUPER_ADMIN.
     * Regular users cannot modify a system view but may clone it.
     */
    @Column(name = "is_system", nullable = false)
    @Builder.Default
    private boolean isSystem = false;

    /**
     * PRIVATE   — only the creator can access.
     * EVERYONE  — all users who can access the object type.
     * TEAM      — members of teams listed in crm_view_shares.
     * CUSTOM    — specific users/teams listed in crm_view_shares.
     */
    @Column(name = "sharing_level", nullable = false, length = 20)
    @Builder.Default
    private String sharingLevel = "PRIVATE";

    /** JPA field name used for sorting. Null means default sort (createdAt DESC). */
    @Column(name = "sort_field", length = 255)
    private String sortField;

    @Column(name = "sort_direction", length = 10)
    @Builder.Default
    private String sortDirection = "desc";

    // ─── Filter groups ────────────────────────────────────────────────────────

    @OneToMany(mappedBy = "view", cascade = CascadeType.ALL, orphanRemoval = true)
    @OrderBy("groupOrder ASC")
    @Builder.Default
    private List<SavedViewFilterGroup> filterGroups = new ArrayList<>();

    // ─── Column config ────────────────────────────────────────────────────────

    @OneToMany(mappedBy = "view", cascade = CascadeType.ALL, orphanRemoval = true)
    @OrderBy("displayOrder ASC")
    @Builder.Default
    private List<SavedViewColumn> columns = new ArrayList<>();

    // ─── Sharing rows (active for TEAM / CUSTOM sharingLevel) ────────────────

    @OneToMany(mappedBy = "view", cascade = CascadeType.ALL, orphanRemoval = true)
    @Builder.Default
    private List<SavedViewShare> shares = new ArrayList<>();

    // ─── Audit ────────────────────────────────────────────────────────────────

    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "created_by", nullable = false)
    private User createdBy;

    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "updated_by")
    private User updatedBy;

    @CreationTimestamp
    @Column(name = "created_at", nullable = false, updatable = false)
    private LocalDateTime createdAt;

    @UpdateTimestamp
    @Column(name = "updated_at", nullable = false)
    private LocalDateTime updatedAt;
}
