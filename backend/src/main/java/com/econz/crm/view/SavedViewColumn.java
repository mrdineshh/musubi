package com.econz.crm.view;

import jakarta.persistence.*;
import lombok.*;

import java.util.UUID;

/**
 * Stores one column entry for a SavedView.
 * The list (ordered by displayOrder) determines which columns appear
 * in the table and in what order.
 *
 * propertyKey is the same key space as SavedViewFilter.propertyKey
 * (standard field name or __cp_<internalName>).
 */
@Entity
@Table(name = "crm_view_columns")
@Getter
@Setter
@NoArgsConstructor
@AllArgsConstructor
@Builder
public class SavedViewColumn {

    @Id
    @GeneratedValue(strategy = GenerationType.UUID)
    private UUID id;

    @ManyToOne(fetch = FetchType.LAZY, optional = false)
    @JoinColumn(name = "view_id", nullable = false)
    private SavedView view;

    @Column(name = "property_key", nullable = false, length = 255)
    private String propertyKey;

    @Column(name = "display_order", nullable = false)
    @Builder.Default
    private int displayOrder = 0;
}
