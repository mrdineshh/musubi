package com.econz.crm.campaign;

import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;
import org.springframework.stereotype.Repository;

import java.util.List;
import java.util.UUID;

@Repository
public interface CampaignStepEntryRepository extends JpaRepository<CampaignStepEntry, UUID> {

    boolean existsByCampaignIdAndMemberIdAndStepIndex(UUID campaignId, UUID memberId, int stepIndex);

    /** The positions of the journey that at least one contact has reached. */
    @Query("SELECT DISTINCT e.stepIndex FROM CampaignStepEntry e WHERE e.campaignId = :campaignId")
    List<Integer> enteredSteps(@Param("campaignId") UUID campaignId);

    /** Rows of [stepIndex, number of audience members that reached it]. */
    @Query("SELECT e.stepIndex, COUNT(e) FROM CampaignStepEntry e WHERE e.campaignId = :campaignId GROUP BY e.stepIndex")
    List<Object[]> countsByStep(@Param("campaignId") UUID campaignId);
}
