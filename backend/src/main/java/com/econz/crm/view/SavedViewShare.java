package com.econz.crm.view;

import com.econz.crm.team.Team;
import com.econz.crm.user.User;
import jakarta.persistence.*;
import lombok.*;

import java.util.UUID;

/**
 * Explicit sharing row for a SavedView.
 *
 * Active when the view's sharingLevel is TEAM or CUSTOM.
 * Each row targets EITHER a user OR a team — never both.
 *
 * Note: This table is entirely separate from record_user_shares and
 * record_team_access. Sharing a view exposes its query/display configuration
 * only — it NEVER grants CRM record access.
 */
@Entity
@Table(name = "crm_view_shares")
@Getter
@Setter
@NoArgsConstructor
@AllArgsConstructor
@Builder
public class SavedViewShare {

    @Id
    @GeneratedValue(strategy = GenerationType.UUID)
    private UUID id;

    @ManyToOne(fetch = FetchType.LAZY, optional = false)
    @JoinColumn(name = "view_id", nullable = false)
    private SavedView view;

    /** "USER" or "TEAM" */
    @Column(name = "share_type", nullable = false, length = 10)
    private String shareType;

    /** Non-null when shareType = "USER" */
    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "user_id")
    private User user;

    /** Non-null when shareType = "TEAM" */
    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "team_id")
    private Team team;
}
