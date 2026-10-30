package com.econz.crm.campaign;

import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;
import org.springframework.stereotype.Repository;

import java.util.Collection;
import java.util.List;
import java.util.Optional;
import java.util.UUID;

@Repository
public interface CampaignEmailAttachmentRepository extends JpaRepository<CampaignEmailAttachment, UUID> {

    /** Rows of [emailId, id, fileName, contentType, sizeBytes], oldest first. No file bytes are read. */
    @Query("""
            SELECT a.campaignEmailId, a.id, a.fileName, a.contentType, a.sizeBytes
            FROM CampaignEmailAttachment a WHERE a.campaignEmailId IN :emailIds
            ORDER BY a.createdAt, a.id
            """)
    List<Object[]> infoByEmailIds(@Param("emailIds") Collection<UUID> emailIds);

    /** The files with their bytes, for sending. */
    List<CampaignEmailAttachment> findByCampaignEmailIdOrderByCreatedAtAscIdAsc(UUID campaignEmailId);

    Optional<CampaignEmailAttachment> findByIdAndCampaignEmailId(UUID id, UUID campaignEmailId);

    long countByCampaignEmailId(UUID campaignEmailId);

    @Query("SELECT COALESCE(SUM(a.sizeBytes), 0) FROM CampaignEmailAttachment a WHERE a.campaignEmailId = :emailId")
    long totalBytes(@Param("emailId") UUID emailId);

    @Modifying
    @Query("DELETE FROM CampaignEmailAttachment a WHERE a.id = :id AND a.campaignEmailId = :emailId")
    int deleteOne(@Param("id") UUID id, @Param("emailId") UUID emailId);
}
