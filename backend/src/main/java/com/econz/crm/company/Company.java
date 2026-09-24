package com.econz.crm.company;

import com.econz.crm.team.Team;
import com.econz.crm.user.User;
import jakarta.persistence.*;
import lombok.*;
import org.hibernate.annotations.CreationTimestamp;
import org.hibernate.annotations.UpdateTimestamp;

import java.math.BigDecimal;
import java.time.LocalDateTime;
import java.util.UUID;

@Entity
@Table(name = "companies")
@Getter
@Setter
@NoArgsConstructor
@AllArgsConstructor
@Builder
public class Company {

    @Id
    @GeneratedValue(strategy = GenerationType.UUID)
    private UUID id;

    @Column(name = "company_name", nullable = false, length = 255)
    private String companyName;

    @Column(length = 255)
    private String domain;

    @Column(length = 500)
    private String website;

    @Column(length = 100)
    private String industry;

    @Column(name = "number_of_employees")
    private Long numberOfEmployees;

    @Column(name = "annual_revenue", precision = 19, scale = 2)
    private BigDecimal annualRevenue;

    @Column(length = 50)
    private String phone;

    @Column(length = 500)
    private String address;

    @Column(length = 100)
    private String city;

    @Column(name = "state_region", length = 100)
    private String stateRegion;

    @Column(name = "country_region", length = 100)
    private String countryRegion;

    @Column(name = "postal_code", length = 30)
    private String postalCode;

    @Column(name = "company_type", length = 100)
    private String companyType;

    @Column(name = "lifecycle_stage", length = 100)
    private String lifecycleStage;

    @Column(columnDefinition = "TEXT")
    private String description;

    @Column(name = "linkedin_company_page", length = 500)
    private String linkedinCompanyPage;

    @Column(name = "last_contacted")
    private LocalDateTime lastContacted;

    @CreationTimestamp
    @Column(name = "created_at", nullable = false, updatable = false)
    private LocalDateTime createdAt;

    @UpdateTimestamp
    @Column(name = "updated_at", nullable = false)
    private LocalDateTime updatedAt;

    /**
     * Primary owner of this company — independent of created_by.
     * Nullable: existing records remain valid. New records default to the authenticated user.
     */
    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "owner_id")
    private User owner;

    /**
     * The team this company is assigned to for visibility and access purposes.
     * Independent of owner_id — both may be set simultaneously.
     * Nullable: records without a team assignment are accessible only to their owner and admins.
     * If the assigned team is deactivated, RecordAccessService treats this as if unassigned.
     */
    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "assigned_team_id")
    private Team assignedTeam;

    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "created_by")
    private User createdBy;

    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "updated_by")
    private User updatedBy;
}
