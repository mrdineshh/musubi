package com.econz.crm.view;

import com.econz.crm.user.User;
import jakarta.persistence.*;
import lombok.*;

import java.util.UUID;

/**
 * Per-user personalisation of saved view tabs for one object type.
 *
 * Tracks:
 *   is_default — the view that opens when the user navigates to the page.
 *   is_pinned  — whether the tab is visible in the tab strip.
 *   pin_order  — ordering of pinned tabs.
 *
 * One row per (user, objectType, view) — enforced by UNIQUE constraint.
 */
@Entity
@Table(name = "user_view_preferences",
       uniqueConstraints = @UniqueConstraint(
           name = "uq_uvp_user_object_view",
           columnNames = {"user_id", "object_type", "view_id"}
       ))
@Getter
@Setter
@NoArgsConstructor
@AllArgsConstructor
@Builder
public class UserViewPreference {

    @Id
    @GeneratedValue(strategy = GenerationType.UUID)
    private UUID id;

    @ManyToOne(fetch = FetchType.LAZY, optional = false)
    @JoinColumn(name = "user_id", nullable = false)
    private User user;

    @Column(name = "object_type", nullable = false, length = 20)
    private String objectType;

    @ManyToOne(fetch = FetchType.LAZY, optional = false)
    @JoinColumn(name = "view_id", nullable = false)
    private SavedView view;

    @Column(name = "is_default", nullable = false)
    @Builder.Default
    private boolean isDefault = false;

    @Column(name = "is_pinned", nullable = false)
    @Builder.Default
    private boolean isPinned = true;

    @Column(name = "pin_order", nullable = false)
    @Builder.Default
    private int pinOrder = 0;
}
