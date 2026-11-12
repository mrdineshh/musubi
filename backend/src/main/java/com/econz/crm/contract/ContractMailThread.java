package com.econz.crm.contract;

import jakarta.persistence.*;
import lombok.Getter;
import lombok.NoArgsConstructor;
import lombok.Setter;
import org.hibernate.annotations.CreationTimestamp;

import java.time.LocalDateTime;
import java.util.UUID;

/** A Gmail conversation started by the signing process, in the mailbox of the person who sent the contract. */
@Entity
@Table(name = "contract_mail_threads")
@Getter
@Setter
@NoArgsConstructor
public class ContractMailThread {

    @Id
    @GeneratedValue(strategy = GenerationType.UUID)
    private UUID id;

    @Column(name = "user_id", nullable = false)
    private UUID userId;

    @Column(name = "gmail_thread_id", nullable = false, length = 100)
    private String gmailThreadId;

    @CreationTimestamp
    @Column(name = "created_at", nullable = false, updatable = false)
    private LocalDateTime createdAt;
}
