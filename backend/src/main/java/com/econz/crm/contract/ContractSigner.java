package com.econz.crm.contract;

import jakarta.persistence.*;
import lombok.Getter;
import lombok.NoArgsConstructor;
import lombok.Setter;
import org.hibernate.annotations.CreationTimestamp;

import java.time.LocalDateTime;
import java.util.UUID;

/**
 * One person who must sign: the Head of RevOps for Econz (INTERNAL) and the customer's signing authority (CUSTOMER).
 * The signing link, the emailed code and the signing session are stored only as hashes.
 */
@Entity
@Table(name = "contract_signers")
@Getter
@Setter
@NoArgsConstructor
public class ContractSigner {

    public enum Role { INTERNAL, CUSTOMER }

    public enum Status { PENDING, SIGNED }

    /** DRAWN in the signature box, TYPED as a name, or UPLOADED as an image of the signer's own signature. */
    public enum SignatureType { DRAWN, TYPED, UPLOADED }

    @Id
    @GeneratedValue(strategy = GenerationType.UUID)
    private UUID id;

    @Column(name = "contract_id", nullable = false)
    private UUID contractId;

    @Enumerated(EnumType.STRING)
    @Column(nullable = false, length = 10)
    private Role role;

    @Column(name = "user_id")
    private UUID userId;

    @Column(nullable = false, length = 255)
    private String name;

    @Column(nullable = false, length = 255)
    private String email;

    @Column(length = 255)
    private String designation;

    @Enumerated(EnumType.STRING)
    @Column(nullable = false, length = 10)
    private Status status = Status.PENDING;

    @Column(name = "token_hash", length = 64, columnDefinition = "char(64)")
    private String tokenHash;

    @Column(name = "token_expires_at")
    private LocalDateTime tokenExpiresAt;

    @Column(name = "otp_hash", length = 64, columnDefinition = "char(64)")
    private String otpHash;

    @Column(name = "otp_expires_at")
    private LocalDateTime otpExpiresAt;

    @Column(name = "otp_attempts", nullable = false)
    private int otpAttempts;

    /** Codes emailed since codesWindowStartedAt; capped so a signing link cannot be used to flood an inbox. */
    @Column(name = "codes_sent", nullable = false)
    private int codesSent;

    @Column(name = "codes_window_started_at")
    private LocalDateTime codesWindowStartedAt;

    @Column(name = "session_hash", length = 64, columnDefinition = "char(64)")
    private String sessionHash;

    @Column(name = "session_expires_at")
    private LocalDateTime sessionExpiresAt;

    @Enumerated(EnumType.STRING)
    @Column(name = "signature_type", length = 10)
    private SignatureType signatureType;

    @Column(name = "signature_text", length = 255)
    private String signatureText;

    @Column(name = "signature_png", columnDefinition = "bytea")
    private byte[] signaturePng;

    @Column(name = "signed_at")
    private LocalDateTime signedAt;

    @Column(name = "signed_ip", length = 64)
    private String signedIp;

    @Column(name = "signed_user_agent", length = 500)
    private String signedUserAgent;

    /** SHA-256 of the document the signer was shown and signed. */
    @Column(name = "document_sha256", length = 64, columnDefinition = "char(64)")
    private String documentSha256;

    @Column(name = "last_viewed_at")
    private LocalDateTime lastViewedAt;

    @Column(name = "reminders_sent", nullable = false)
    private int remindersSent;

    @Column(name = "last_reminder_at")
    private LocalDateTime lastReminderAt;

    @CreationTimestamp
    @Column(name = "created_at", nullable = false, updatable = false)
    private LocalDateTime createdAt;
}
