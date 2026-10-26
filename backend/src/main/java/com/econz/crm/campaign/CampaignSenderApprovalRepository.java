package com.econz.crm.campaign;

import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.stereotype.Repository;

import java.util.List;
import java.util.UUID;

@Repository
public interface CampaignSenderApprovalRepository extends JpaRepository<CampaignSenderApproval, UUID> {

    List<CampaignSenderApproval> findByCampaignId(UUID campaignId);

    boolean existsByCampaignIdAndUserId(UUID campaignId, UUID userId);
}
