package com.econz.crm.campaign;

import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.stereotype.Repository;

@Repository
public interface CampaignUnsubscribeLinkRepository extends JpaRepository<CampaignUnsubscribeLink, String> {
}
