package com.econz.crm.campaign;

import org.springframework.data.jpa.repository.EntityGraph;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.stereotype.Repository;

import java.util.Optional;
import java.util.UUID;

@Repository
public interface CampaignLinkRepository extends JpaRepository<CampaignLink, UUID> {

    Optional<CampaignLink> findByCampaignEmailIdAndUrlHash(UUID campaignEmailId, String urlHash);

    @EntityGraph(attributePaths = "campaignEmail")
    Optional<CampaignLink> findWithEmailById(UUID id);
}
