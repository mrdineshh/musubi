package com.econz.crm.contract;

import jakarta.persistence.*;
import lombok.Getter;
import lombok.NoArgsConstructor;
import lombok.Setter;

import java.util.UUID;

/** Level 1 of the product catalogue. */
@Entity
@Table(name = "product_categories")
@Getter
@Setter
@NoArgsConstructor
public class ProductCategory {

    @Id
    @GeneratedValue(strategy = GenerationType.UUID)
    private UUID id;

    @Column(nullable = false, length = 200)
    private String name;

    @Column(nullable = false)
    private boolean active = true;

    @Column(nullable = false)
    private int position;

    /** The annexures the category's products bring to an order agreement (template text; empty for none). */
    @Column(name = "annexure_text", columnDefinition = "TEXT")
    private String annexureText;
}
