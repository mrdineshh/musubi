package com.econz.crm.notification;

import jakarta.persistence.*;
import lombok.Getter;
import lombok.NoArgsConstructor;
import lombok.Setter;

import java.io.Serializable;
import java.util.UUID;

/** A user's choice for one notification type. Absent means on. */
@Entity
@Table(name = "notification_preferences")
@IdClass(NotificationPreference.Key.class)
@Getter
@Setter
@NoArgsConstructor
public class NotificationPreference {

    @Id
    @Column(name = "user_id")
    private UUID userId;

    @Id
    @Column(length = 40)
    private String type;

    @Column(nullable = false)
    private boolean enabled;

    public NotificationPreference(UUID userId, String type, boolean enabled) {
        this.userId = userId;
        this.type = type;
        this.enabled = enabled;
    }

    public record Key(UUID userId, String type) implements Serializable {}
}
