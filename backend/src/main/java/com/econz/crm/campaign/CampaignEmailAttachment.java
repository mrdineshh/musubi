package com.econz.crm.campaign;

import jakarta.persistence.*;
import lombok.Getter;
import lombok.NoArgsConstructor;
import lombok.Setter;

import java.time.LocalDateTime;
import java.time.ZoneOffset;
import java.util.UUID;

/**
 * A file attached to a campaign email: every send of the email carries it. Read it whole only to send it; lists use
 * {@link CampaignEmailAttachmentRepository#infoByEmailIds} so that showing an email never loads a file.
 */
@Entity
@Table(name = "campaign_email_attachments")
@Getter
@Setter
@NoArgsConstructor
public class CampaignEmailAttachment {

    @Id
    @GeneratedValue(strategy = GenerationType.UUID)
    private UUID id;

    @Column(name = "campaign_email_id", nullable = false, updatable = false)
    private UUID campaignEmailId;

    @Column(name = "file_name", nullable = false, length = 255)
    private String fileName;

    @Column(name = "content_type", nullable = false, length = 150)
    private String contentType;

    @Column(name = "size_bytes", nullable = false)
    private long sizeBytes;

    @Column(nullable = false)
    private byte[] data;

    @Column(name = "created_by")
    private UUID createdBy;

    @Column(name = "created_at", nullable = false, updatable = false)
    private LocalDateTime createdAt = LocalDateTime.now(ZoneOffset.UTC);
}
