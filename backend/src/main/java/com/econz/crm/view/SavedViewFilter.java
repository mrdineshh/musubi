package com.econz.crm.view;

import jakarta.persistence.*;
import lombok.*;

import java.util.UUID;

/**
 * A single filter condition inside a SavedViewFilterGroup.
 *
 * propertyKey is either:
 *   • A standard entity field name, e.g. "industry", "lifecycleStage", "annualRevenue"
 *   • "__cp_<internalName>" for a custom property, e.g. "__cp_priority_score"
 *   • "__CURRENT_USER_OWNER__" (system sentinel) — resolved at query time to owner.id = actorId
 *   • "__UNASSIGNED_OWNER__"  (system sentinel) — resolved at query time to owner IS NULL
 *   • "__UNASSIGNED_TEAM__"   (system sentinel) — resolved at query time to assignedTeam IS NULL
 *
 * value is a JSON-encoded string:
 *   • Single text/number: "\"Customer\"" or "10000000"
 *   • Array for multi-value operators (is_any_of): "[\"Customer\",\"Opportunity\"]"
 *   • Date range for between: "{\"from\":\"2025-01-01\",\"to\":\"2025-12-31\"}"
 *   • null for is_known / is_unknown operators
 */
@Entity
@Table(name = "crm_view_filters")
@Getter
@Setter
@NoArgsConstructor
@AllArgsConstructor
@Builder
public class SavedViewFilter {

    @Id
    @GeneratedValue(strategy = GenerationType.UUID)
    private UUID id;

    @ManyToOne(fetch = FetchType.LAZY, optional = false)
    @JoinColumn(name = "view_id", nullable = false)
    private SavedView view;

    @ManyToOne(fetch = FetchType.LAZY, optional = false)
    @JoinColumn(name = "filter_group_id", nullable = false)
    private SavedViewFilterGroup filterGroup;

    @Column(name = "property_key", nullable = false, length = 255)
    private String propertyKey;

    /**
     * Operator key. Supported values per data type:
     *
     * TEXT:    equals | not_equals | contains | not_contains | starts_with | ends_with | is_known | is_unknown
     * NUMBER:  equals | not_equals | gt | gte | lt | lte | between | is_known | is_unknown
     * DATE:    before | after | between | today | yesterday | this_week | this_month | this_year | is_known | is_unknown
     * ENUM:    is_any_of | is_none_of | is_known | is_unknown
     * BOOLEAN: is_true | is_false
     * USER:    is | is_any_of | is_not | is_unknown
     */
    @Column(name = "operator", nullable = false, length = 50)
    private String operator;

    /** JSON-encoded value. Null for is_known / is_unknown operators. */
    @Column(name = "value", columnDefinition = "TEXT")
    private String value;

    @Column(name = "filter_order", nullable = false)
    @Builder.Default
    private int filterOrder = 0;
}
