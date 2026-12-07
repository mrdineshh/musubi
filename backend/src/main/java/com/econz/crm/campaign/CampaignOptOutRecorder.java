package com.econz.crm.campaign;

import com.econz.crm.activity.ActivityService;
import com.econz.crm.activity.ActivityType;
import com.econz.crm.activity.dto.ActivityCreateRequest;
import com.econz.crm.association.ObjectType;
import com.econz.crm.association.dto.AssociationRef;
import com.econz.crm.audit.AuditLogService;
import com.econz.crm.contact.Contact;
import com.econz.crm.contact.ContactRepository;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;

import java.util.List;
import java.util.Map;
import java.util.Set;

/**
 * Leaves a trace when someone unsubscribes from campaign email: an audit entry for the campaign, and a note on the
 * timeline of every CRM contact with that address, so the team can see why that person stopped receiving campaigns.
 * Never fails the unsubscribe itself.
 */
@Service
@RequiredArgsConstructor
@Slf4j
public class CampaignOptOutRecorder {

    private final ContactRepository contacts;
    private final ActivityService activityService;
    private final AuditLogService auditLogService;

    /** Its own transaction: if writing the note fails, the unsubscribe that triggered it must still go through. */
    @Transactional(propagation = Propagation.REQUIRES_NEW)
    public void unsubscribed(String address, Campaign campaign) {
        unsubscribed(address, campaign.getId(), campaign.getName());
    }

    /**
     * The same for a link whose campaign may have been deleted since: then campaignId is null and the name is the one
     * the campaign had when the email was sent.
     */
    @Transactional(propagation = Propagation.REQUIRES_NEW)
    public void unsubscribed(String address, java.util.UUID campaignId, String campaignName) {
        String name = campaignName == null || campaignName.isBlank() ? "a deleted campaign" : campaignName;
        try {
            List<Contact> matches = contacts.findByEmailLowerIn(Set.of(address.toLowerCase()));
            auditLogService.log(null, "CAMPAIGN_UNSUBSCRIBED", "CAMPAIGN", campaignId,
                    "A recipient of the campaign \"" + name + "\" unsubscribed from campaign emails",
                    null, null,
                    Map.of("address", CampaignUnsubscribeController.mask(address), "crmContacts", matches.size()));
            for (Contact contact : matches) {
                activityService.create(ActivityCreateRequest.builder()
                        .activityType(ActivityType.NOTE)
                        .subject("Unsubscribed from campaign emails")
                        .body("Used the unsubscribe link in the campaign \"" + name + "\". "
                                + "No more campaign emails will be sent to " + address + ". "
                                + "One-to-one emails are not affected.")
                        .associations(List.of(AssociationRef.builder()
                                .objectType(ObjectType.CONTACT)
                                .recordId(contact.getId())
                                .associationType("ACTIVITY_TO_CONTACT")
                                .build()))
                        .build(), null);
            }
        } catch (Exception e) {
            log.warn("[Campaign] Could not record the unsubscribe of a recipient of campaign {}: {}", campaignId, e.getMessage());
        }
    }
}
