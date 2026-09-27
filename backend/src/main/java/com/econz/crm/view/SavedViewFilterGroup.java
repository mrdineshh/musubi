package com.econz.crm.view;

import jakarta.persistence.*;
import lombok.*;

import java.util.ArrayList;
import java.util.List;
import java.util.UUID;

/**
 * A group of filter conditions that are ANDed together.
 * Multiple groups on the same view are ORed.
 *
 * Example:
 *   Group 0: lifecycleStage = Customer AND annualRevenue > 10,000,000
 *   Group 1: lifecycleStage = Opportunity AND annualRevenue > 20,000,000
 *   Result: (Group 0 conditions) OR (Group 1 conditions)
 */
@Entity
@Table(name = "crm_view_filter_groups")
@Getter
@Setter
@NoArgsConstructor
@AllArgsConstructor
@Builder
public class SavedViewFilterGroup {

    @Id
    @GeneratedValue(strategy = GenerationType.UUID)
    private UUID id;

    @ManyToOne(fetch = FetchType.LAZY, optional = false)
    @JoinColumn(name = "view_id", nullable = false)
    private SavedView view;

    @Column(name = "group_order", nullable = false)
    @Builder.Default
    private int groupOrder = 0;

    @OneToMany(mappedBy = "filterGroup", cascade = CascadeType.ALL, orphanRemoval = true)
    @OrderBy("filterOrder ASC")
    @Builder.Default
    private List<SavedViewFilter> filters = new ArrayList<>();
}
