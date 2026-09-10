package com.econz.crm.rbac;

import jakarta.persistence.*;
import lombok.*;

import java.util.UUID;

@Entity
@Table(name = "permissions")
@Getter
@Setter
@NoArgsConstructor
@AllArgsConstructor
@Builder
public class Permission {

    @Id
    @GeneratedValue(strategy = GenerationType.UUID)
    private UUID id;

    @Column(nullable = false, unique = true, length = 100)
    private String name;

    @Column(length = 255)
    private String description;

    /**
     * Logical grouping of the permission (e.g. COMPANY, CONTACT, DEAL, ADMIN).
     */
    @Column(nullable = false, length = 50)
    private String module;
}
