package com.econz.crm.home;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.Id;
import jakarta.persistence.Table;
import lombok.Getter;
import lombok.NoArgsConstructor;
import lombok.Setter;

import java.time.LocalDateTime;
import java.util.UUID;

/** One person's Home page choices (V86). Lists are stored as comma-separated codes; see {@link HomePreferenceService}. */
@Entity
@Table(name = "user_home_preferences")
@Getter
@Setter
@NoArgsConstructor
public class HomePreference {

    @Id
    @Column(name = "user_id")
    private UUID userId;

    @Column(name = "section_order", nullable = false, length = 200)
    private String sectionOrder;

    @Column(name = "hidden_sections", nullable = false, length = 200)
    private String hiddenSections = "";

    @Column(name = "quick_actions", nullable = false, length = 300)
    private String quickActions = "";

    @Column(name = "stalled_days", nullable = false)
    private int stalledDays = 14;

    @Column(name = "team_ids", nullable = false, columnDefinition = "TEXT")
    private String teamIds = "";

    @Column(name = "updated_at", nullable = false)
    private LocalDateTime updatedAt;
}
