package com.econz.crm.deal;

import com.econz.crm.company.Company;
import com.econz.crm.team.Team;
import com.econz.crm.user.User;
import jakarta.persistence.*;
import lombok.*;
import org.hibernate.annotations.CreationTimestamp;
import org.hibernate.annotations.UpdateTimestamp;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.util.ArrayList;
import java.util.List;
import java.util.UUID;

@Entity
@Table(name = "deals")
@Getter
@Setter
@NoArgsConstructor
@AllArgsConstructor
@Builder
public class Deal {

    @Id
    @GeneratedValue(strategy = GenerationType.UUID)
    private UUID id;

    @Column(name = "deal_name", nullable = false, length = 255)
    private String dealName;

    @Column(precision = 19, scale = 2)
    private BigDecimal amount;

    @Column(length = 100)
    private String pipeline;

    @Column(name = "deal_stage", length = 100)
    private String dealStage;

    @Column(name = "close_date")
    private LocalDate closeDate;

    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "deal_owner_id")
    private User dealOwner;

    @Column(name = "deal_type", length = 100)
    private String dealType;

    @Column(name = "top_line", precision = 19, scale = 2)
    private BigDecimal topLine;

    @Column(name = "bottom_line", precision = 19, scale = 2)
    private BigDecimal bottomLine;

    @Column(length = 10)
    private String currency;

    @Column(columnDefinition = "TEXT")
    private String description;

    @ManyToOne(fetch = FetchType.LAZY, optional = false)
    @JoinColumn(name = "company_id", nullable = false)
    private Company company;

    @OneToMany(mappedBy = "deal", cascade = CascadeType.ALL, orphanRemoval = true)
    @Builder.Default
    private List<DealContact> dealContacts = new ArrayList<>();

    @CreationTimestamp
    @Column(name = "created_at", nullable = false, updatable = false)
    private LocalDateTime createdAt;

    @UpdateTimestamp
    @Column(name = "updated_at", nullable = false)
    private LocalDateTime updatedAt;

    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "created_by")
    private User createdBy;

    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "updated_by")
    private User updatedBy;

    /**
     * The team this deal is assigned to for visibility and access purposes.
     * Independent of dealOwner — both may be set simultaneously.
     */
    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "assigned_team_id")
    private Team assignedTeam;

    /** When a draft order was made automatically for this deal (it entered Negotiation); a deal gets one only once. */
    @Column(name = "contract_draft_created_at")
    private java.time.LocalDateTime contractDraftCreatedAt;
}
