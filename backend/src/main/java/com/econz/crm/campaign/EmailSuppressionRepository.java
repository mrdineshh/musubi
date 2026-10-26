package com.econz.crm.campaign;

import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;
import org.springframework.stereotype.Repository;

import java.util.Collection;
import java.util.List;

@Repository
public interface EmailSuppressionRepository extends JpaRepository<EmailSuppression, String> {

    long countByCampaignIdAndReason(java.util.UUID campaignId, EmailSuppression.Reason reason);

    /** The subset of the given lower-cased addresses that is suppressed. */
    @Query("SELECT s.email FROM EmailSuppression s WHERE s.email IN :emails")
    List<String> findSuppressed(@Param("emails") Collection<String> emails);
}
