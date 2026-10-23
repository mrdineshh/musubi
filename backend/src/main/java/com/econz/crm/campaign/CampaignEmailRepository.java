package com.econz.crm.campaign;

import org.springframework.data.jpa.repository.EntityGraph;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;
import org.springframework.stereotype.Repository;

import java.util.Collection;
import java.util.List;
import java.util.Optional;
import java.util.UUID;

@Repository
public interface CampaignEmailRepository extends JpaRepository<CampaignEmail, UUID> {

    @EntityGraph(attributePaths = "sender")
    List<CampaignEmail> findByCampaignIdOrderByPositionAscCreatedAtAsc(UUID campaignId);

    @EntityGraph(attributePaths = "sender")
    Optional<CampaignEmail> findByIdAndCampaignId(UUID id, UUID campaignId);

    long countByCampaignId(UUID campaignId);

    /** One row per campaign: [campaignId, email count]. */
    @Query("SELECT e.campaign.id, COUNT(e) FROM CampaignEmail e WHERE e.campaign.id IN :ids GROUP BY e.campaign.id")
    List<Object[]> countByCampaignIds(@Param("ids") Collection<UUID> ids);

    @Query("SELECT COALESCE(MAX(e.position), -1) FROM CampaignEmail e WHERE e.campaign.id = :campaignId")
    int maxPosition(@Param("campaignId") UUID campaignId);
}
