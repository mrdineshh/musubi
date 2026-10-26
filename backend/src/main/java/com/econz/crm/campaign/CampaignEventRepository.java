package com.econz.crm.campaign;

import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;
import org.springframework.stereotype.Repository;

import java.util.Collection;
import java.util.List;
import java.util.UUID;

@Repository
public interface CampaignEventRepository extends JpaRepository<CampaignEvent, UUID> {

    boolean existsBySendIdAndType(UUID sendId, CampaignEvent.Type type);

    boolean existsBySendIdAndTypeAndOccurredAtAfter(UUID sendId, CampaignEvent.Type type, java.time.LocalDateTime after);

    boolean existsBySendIdAndTypeIn(UUID sendId, Collection<CampaignEvent.Type> types);

    /** True when this contact replied to any email of the campaign. */
    @Query("SELECT COUNT(e) > 0 FROM CampaignEvent e WHERE e.campaign.id = :campaignId AND e.send.contact.id = :contactId AND e.type = 'REPLY'")
    boolean hasReplied(@Param("campaignId") UUID campaignId, @Param("contactId") UUID contactId);

    /** Rows of [campaignId, type, distinct sends with that event]. */
    @Query("SELECT e.campaign.id, e.type, COUNT(DISTINCT e.send.id) FROM CampaignEvent e WHERE e.campaign.id IN :ids GROUP BY e.campaign.id, e.type")
    List<Object[]> uniqueByCampaign(@Param("ids") Collection<UUID> ids);

    /** Rows of [campaignId, distinct sends opened]. A click counts as an open: the pixel may have been blocked. */
    @Query("SELECT e.campaign.id, COUNT(DISTINCT e.send.id) FROM CampaignEvent e WHERE e.campaign.id IN :ids AND e.type IN :openTypes GROUP BY e.campaign.id")
    List<Object[]> openedByCampaign(@Param("ids") Collection<UUID> ids, @Param("openTypes") Collection<CampaignEvent.Type> openTypes);

    /** Rows of [campaignEmailId, type, distinct sends with that event]. */
    @Query("SELECT e.campaignEmail.id, e.type, COUNT(DISTINCT e.send.id) FROM CampaignEvent e WHERE e.campaignEmail.id IN :ids GROUP BY e.campaignEmail.id, e.type")
    List<Object[]> uniqueByEmail(@Param("ids") Collection<UUID> ids);

    /** Rows of [campaignEmailId, distinct sends opened]. */
    @Query("SELECT e.campaignEmail.id, COUNT(DISTINCT e.send.id) FROM CampaignEvent e WHERE e.campaignEmail.id IN :ids AND e.type IN :openTypes GROUP BY e.campaignEmail.id")
    List<Object[]> openedByEmail(@Param("ids") Collection<UUID> ids, @Param("openTypes") Collection<CampaignEvent.Type> openTypes);

    /** Rows of [contactId, type, distinct sends with that event, latest event]. */
    @Query("SELECT e.send.contact.id, e.type, COUNT(DISTINCT e.send.id), MAX(e.occurredAt) FROM CampaignEvent e WHERE e.campaign.id = :campaignId GROUP BY e.send.contact.id, e.type")
    List<Object[]> contactEngagement(@Param("campaignId") UUID campaignId);

    /** Rows of [contactId, distinct sends opened]; a click counts as an open. */
    @Query("SELECT e.send.contact.id, COUNT(DISTINCT e.send.id) FROM CampaignEvent e WHERE e.campaign.id = :campaignId AND e.type IN :openTypes GROUP BY e.send.contact.id")
    List<Object[]> openedByContact(@Param("campaignId") UUID campaignId, @Param("openTypes") Collection<CampaignEvent.Type> openTypes);

    /** Rows of [contactId, url] for every link a contact clicked. */
    @Query("SELECT DISTINCT e.send.contact.id, l.url FROM CampaignEvent e JOIN e.link l WHERE e.campaign.id = :campaignId AND e.type = 'CLICK'")
    List<Object[]> clickedLinksByContact(@Param("campaignId") UUID campaignId);

    /** Rows of [sendId, type, first time] for the events of one email. */
    @Query("SELECT e.send.id, e.type, MIN(e.occurredAt) FROM CampaignEvent e WHERE e.campaignEmail.id = :emailId GROUP BY e.send.id, e.type")
    List<Object[]> perSendForEmail(@Param("emailId") UUID emailId);

    /** Rows of [sendId, url] for every link clicked in one email. */
    @Query("SELECT DISTINCT e.send.id, l.url FROM CampaignEvent e JOIN e.link l WHERE e.campaignEmail.id = :emailId AND e.type = 'CLICK'")
    List<Object[]> clickedLinksForEmail(@Param("emailId") UUID emailId);

    /** Rows of [url, distinct sends that clicked, total clicks] for one email, most clicked first. */
    @Query("""
            SELECT l.url, COUNT(DISTINCT e.send.id), COUNT(e)
            FROM CampaignEvent e JOIN e.link l
            WHERE e.campaignEmail.id = :emailId AND e.type = 'CLICK'
            GROUP BY l.url ORDER BY COUNT(e) DESC
            """)
    List<Object[]> topLinksForEmail(@Param("emailId") UUID emailId, Pageable pageable);

    /** Rows of [url, distinct sends that clicked, total clicks], most clicked first. */
    @Query("""
            SELECT l.url, COUNT(DISTINCT e.send.id), COUNT(e)
            FROM CampaignEvent e JOIN e.link l
            WHERE e.campaign.id = :campaignId AND e.type = 'CLICK'
            GROUP BY l.url ORDER BY COUNT(e) DESC
            """)
    List<Object[]> topLinks(@Param("campaignId") UUID campaignId, Pageable pageable);
}
