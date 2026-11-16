package com.econz.crm.contract;

import jakarta.persistence.*;
import lombok.Getter;
import lombok.NoArgsConstructor;
import lombok.Setter;
import org.hibernate.annotations.CreationTimestamp;
import org.hibernate.annotations.UpdateTimestamp;

import java.time.LocalDateTime;
import java.util.UUID;

/**
 * A comment on a contract's agreement, by the customer (through the signing link) or by Econz. A comment without a parent
 * opens a thread about one part of the agreement ({@link #anchorKey}, such as clause 3.2 or a product in Schedule A1, with
 * the words it was about in {@link #quote}); replies point to it. The customer's comments are drafts that only they see
 * until they send the contract back. Econz can also write internal notes the customer never sees.
 */
@Entity
@Table(name = "contract_comments")
@Getter
@Setter
@NoArgsConstructor
public class ContractComment {

    public enum Side { CUSTOMER, ECONZ }

    public enum Status { OPEN, RESOLVED }

    @Id
    @GeneratedValue(strategy = GenerationType.UUID)
    private UUID id;

    @Column(name = "contract_id", nullable = false)
    private UUID contractId;

    /** The thread this replies to; empty for the comment that opens a thread. */
    @Column(name = "parent_id")
    private UUID parentId;

    /** The review round (the contract's review_round) the comment was written in. */
    @Column(nullable = false)
    private int round;

    @Column(name = "anchor_key", length = 160)
    private String anchorKey;

    @Column(name = "anchor_label", length = 200)
    private String anchorLabel;

    @Column(length = 1000)
    private String quote;

    @Column(nullable = false, length = 4000)
    private String body;

    @Enumerated(EnumType.STRING)
    @Column(name = "author_side", nullable = false, length = 10)
    private Side authorSide;

    @Column(name = "author_user_id")
    private UUID authorUserId;

    @Column(name = "author_name", nullable = false, length = 255)
    private String authorName;

    @Column(nullable = false)
    private boolean internal;

    @Column(nullable = false)
    private boolean published = true;

    @Enumerated(EnumType.STRING)
    @Column(nullable = false, length = 10)
    private Status status = Status.OPEN;

    @Column(name = "resolved_by", length = 255)
    private String resolvedBy;

    @Column(name = "resolved_at")
    private LocalDateTime resolvedAt;

    @CreationTimestamp
    @Column(name = "created_at", nullable = false, updatable = false)
    private LocalDateTime createdAt;

    @UpdateTimestamp
    @Column(name = "updated_at", nullable = false)
    private LocalDateTime updatedAt;
}
