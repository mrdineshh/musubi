package com.econz.crm.user;

import com.econz.crm.rbac.Role;
import jakarta.persistence.*;
import lombok.*;
import org.hibernate.annotations.CreationTimestamp;
import org.hibernate.annotations.UpdateTimestamp;

import java.time.LocalDateTime;
import java.util.UUID;

@Entity
@Table(name = "users")
@Getter
@Setter
@NoArgsConstructor
@AllArgsConstructor
@Builder
public class User {

    @Id
    @GeneratedValue(strategy = GenerationType.UUID)
    private UUID id;

    /**
     * Firebase UID is nullable to support pre-created user accounts.
     * An administrator can create a user account with email only.
     * The firebase_uid is populated on the user's first successful OAuth sign-in.
     */
    @Column(name = "firebase_uid", nullable = true, unique = true, length = 128)
    private String firebaseUid;

    @Column(nullable = false, length = 255)
    private String email;

    @Column(length = 255)
    private String name;

    @Column(name = "profile_picture", columnDefinition = "TEXT")
    private String profilePicture;

    @Column(name = "phone", length = 50)
    private String phone;

    @Column(name = "job_role", length = 255)
    private String jobRole;

    @Column(name = "location", length = 255)
    private String location;

    /**
     * The role assigned to this user, which determines their permissions.
     * Loaded eagerly so permission checks within the same request
     * do not trigger additional queries.
     */
    @ManyToOne(fetch = FetchType.EAGER)
    @JoinColumn(name = "role_id")
    private Role role;

    /**
     * False when an administrator has deactivated the account: the person is blocked from signing in, while their record and
     * everything pointing at it stay. The column was dropped by V68 and added again by V79; it defaults to true.
     */
    @Column(name = "is_active", nullable = false)
    @Builder.Default
    private boolean active = true;

    @CreationTimestamp
    @Column(name = "created_at", nullable = false, updatable = false)
    private LocalDateTime createdAt;

    @UpdateTimestamp
    @Column(name = "updated_at", nullable = false)
    private LocalDateTime updatedAt;

    /** Refuses to give this person anything new (records, a team, an approval) while their account is deactivated. */
    public void requireActive() {
        if (!active) {
            throw new IllegalArgumentException(getDisplayName() + " is deactivated. Choose someone else, or activate the account first.");
        }
    }

    public String getDisplayName() {
        return (name != null && !name.isBlank()) ? name : email;
    }
}
