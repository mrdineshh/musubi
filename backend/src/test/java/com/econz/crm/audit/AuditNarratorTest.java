package com.econz.crm.audit;

import com.econz.crm.audit.AuditNarrator.Group;
import com.econz.crm.audit.AuditNarrator.Named;
import com.econz.crm.audit.AuditNarrator.Story;
import org.junit.jupiter.api.Test;

import java.util.HashMap;
import java.util.Map;
import java.util.UUID;

import static org.junit.jupiter.api.Assertions.*;

/** The audit log told in plain words. The entries here are shaped like the real ones. */
class AuditNarratorTest {

    private final UUID campaignId = UUID.fromString("ccbe4e11-c250-488b-93e9-cd8afbb28f11");
    private final UUID contactId = UUID.randomUUID();
    private final UUID userId = UUID.fromString("a95b916c-56dd-467a-b285-49eba14b457b");
    private final UUID companyId = UUID.fromString("0f9e7cb0-697b-4c57-833e-b9c49de3be4c");
    private final Map<UUID, Named> known = new HashMap<>();

    AuditNarratorTest() {
        known.put(campaignId, new Named("CAMPAIGN", "Enterprise Sales"));
        known.put(contactId, new Named("CONTACT", "Asha Rao"));
        known.put(userId, new Named("USER", "Ratnesh Singh"));
        known.put(companyId, new Named("COMPANY", "Fin Labs Corporation"));
    }

    private Story tell(String action, String type, UUID record, String description, String metadata) {
        return AuditNarrator.tell(action, type, record, description, metadata, known::get);
    }

    private static String call(String method, String path, int status) {
        return "{\"path\": \"" + path + "\", \"method\": \"" + method + "\", \"status\": " + status + "}";
    }

    @Test
    void openingARecordNamesTheRecord() {
        String path = "/api/v1/campaigns/" + campaignId;
        Story s = tell("RECORD_VIEWED", "CAMPAIGNS", campaignId, "GET " + path, call("GET", path, 200));

        assertEquals("Opened the campaign “Enterprise Sales”", s.summary());
        assertEquals("Opened", s.kind());
        assertEquals(Group.OPENED, s.group());
        assertEquals("Campaign", s.targetType());
        assertEquals("Enterprise Sales", s.targetName());
        assertEquals("/campaigns/" + campaignId, s.route());
    }

    @Test
    void aRecordThatIsGoneIsSaidSo() {
        UUID gone = UUID.randomUUID();
        String path = "/api/v1/contacts/" + gone;
        Story s = tell("RECORD_VIEWED", "CONTACTS", gone, "GET " + path, call("GET", path, 200));

        assertEquals("Opened a contact that no longer exists", s.summary());
        assertNull(s.targetName());
        assertNull(s.route());
    }

    @Test
    void knownRequestsAreToldInWords() {
        String approve = "/api/v1/campaigns/" + campaignId + "/journey/approve";
        assertEquals("Approved sending for the campaign “Enterprise Sales”",
                tell("REQUEST_CREATE", "CAMPAIGNS", campaignId, "POST " + approve, call("POST", approve, 200)).summary());

        String status = "/api/v1/campaigns/" + campaignId + "/status";
        Story changed = tell("REQUEST_UPDATE", "CAMPAIGNS", campaignId, "PUT " + status, call("PUT", status, 200));
        assertEquals("Changed the status of the campaign “Enterprise Sales”", changed.summary());
        assertEquals(Group.REQUESTS, changed.group());
        assertEquals("Changed", changed.kind());

        String access = "/api/v1/admin/extension-access/" + userId;
        assertEquals("Changed browser extension access for Ratnesh Singh",
                tell("REQUEST_UPDATE", "EXTENSION_ACCESS", userId, "PUT " + access, call("PUT", access, 200)).summary());

        assertEquals("Asked Gemini to write an email",
                tell("REQUEST_CREATE", "AI", null, "POST /api/v1/ai/email-draft", call("POST", "/api/v1/ai/email-draft", 200)).summary());
    }

    @Test
    void anUnknownRequestIsStillReadable() {
        Story s = tell("REQUEST_UPDATE", "SOME_AREA", null, "PUT /api/v1/some-area/thing", call("PUT", "/api/v1/some-area/thing", 200));
        assertEquals("Changed something in some area", s.summary());
        assertEquals("Changed", s.kind());
        assertEquals("Used some area", tell("REQUEST_CREATE", "SOME_AREA", null, "POST /x", call("POST", "/api/v1/x", 200)).summary());
    }

    @Test
    void aRefusedRequestSaysSoAndLooksRefused() {
        String path = "/api/v1/campaigns/" + campaignId + "/status";
        Story refused = tell("REQUEST_UPDATE", "CAMPAIGNS", campaignId, "PUT " + path, call("PUT", path, 403));
        assertEquals("Changed the status of the campaign “Enterprise Sales” (it was refused)", refused.summary());
        assertEquals("Refused", refused.kind());
        assertEquals("removed", refused.tone());

        assertEquals("Failed", tell("REQUEST_UPDATE", "CAMPAIGNS", campaignId, "PUT " + path, call("PUT", path, 500)).kind());
    }

    @Test
    void theServicesDescriptionsAreTidied() {
        assertEquals("Updated the contact “Asha Rao”",
                tell("CONTACT_UPDATED", "CONTACT", contactId, "Contact updated: Asha Rao (asha@example.com)", null).summary());
        assertEquals("Deleted the contact “Anthony McMahon”",
                tell("CONTACT_DELETED", "CONTACT", UUID.randomUUID(), "Contact deleted: Anthony McMahon (a@example.com)", null).summary());
        assertEquals("Logged a call: Follow Up Call",
                tell("ACTIVITY_CREATED", "ACTIVITY", null, "Activity created: [CALL] Follow Up Call", null).summary());
        assertEquals("Logged an email",
                tell("ACTIVITY_CREATED", "ACTIVITY", null, "Activity created: [EMAIL] ", null).summary());
        assertEquals("Deleted a note: hello",
                tell("ACTIVITY_DELETED", "ACTIVITY", null, "Activity deleted: [NOTE] hello", null).summary());
        assertEquals("The background job “calendar reconciliation” ran",
                tell("SYSTEM_JOB_RUN", "SYSTEM", null, "System job ran: calendar-reconciliation", null).summary());
    }

    @Test
    void idsInADescriptionBecomeNames() {
        String description = "Permission override removed: 'activity.create' for user " + userId;
        Story s = tell("USER_PERMISSION_OVERRIDE_REMOVED", "USER", userId, description, null);
        assertEquals("Permission override removed: 'activity.create' for user Ratnesh Singh", s.summary());

        Story share = tell("RECORD_USER_SHARE_GRANTED", "COMPANY", companyId,
                "User share granted on COMPANY " + companyId + " to user Sujeeth Kumar (s@example.com) - canEdit=true", null);
        assertEquals("User share granted on company “Fin Labs Corporation” to user Sujeeth Kumar (s@example.com) - canEdit=true", share.summary());

        Story gone = tell("TEAM_MEMBER_REMOVED", "TEAM", null, "Member removed from team Sales: user " + UUID.randomUUID(), null);
        assertEquals("Member removed from team Sales: user someone or something that no longer exists", gone.summary());
    }

    @Test
    void technicalWordsBecomeWords() {
        assertEquals("NDA-IN-2026-0001: Draft to Cancelled",
                tell("CONTRACT_STATUS_CHANGED", "CONTRACT", null, "NDA-IN-2026-0001: Draft -> Cancelled", null).summary());
        assertEquals("Campaign \"Enterprise Sales Campaign\" is now paused",
                tell("CAMPAIGN_STATUS_CHANGED", "CAMPAIGN", null, "Campaign \"Enterprise Sales Campaign\" is now PAUSED", null).summary());
    }

    @Test
    void thePillFollowsWhatWasDone() {
        assertEquals("Added", tell("CONTACT_CREATED", "CONTACT", null, "Contact created: A", null).kind());
        assertEquals("Added", tell("RECORD_USER_SHARE_GRANTED", "COMPANY", null, "x", null).kind());
        assertEquals("Removed", tell("CAMPAIGN_AUDIENCE_REMOVED", "CAMPAIGN", null, "x", null).kind());
        assertEquals("Removed", tell("GOOGLE_DISCONNECTED", "USER", null, "x", null).kind());
        assertEquals("Changed", tell("DEAL_STAGE_CHANGED", "DEAL", null, "x", null).kind());
        assertEquals("Added", tell("CAMPAIGN_SENDING_APPROVED", "CAMPAIGN", null, "x", null).kind());
        assertEquals("System", tell("SYSTEM_JOB_RUN", "SYSTEM", null, "System job ran: a", null).kind());
        assertEquals("Assistant", tell("ASSISTANT_RESPONSE", "AI", null, "Assistant response generated", null).kind());
    }

    @Test
    void everyActionBelongsToOneGroup() {
        assertEquals(Group.OPENED, AuditNarrator.groupOf("RECORD_VIEWED"));
        assertEquals(Group.REQUESTS, AuditNarrator.groupOf("REQUEST_DELETE"));
        assertEquals(Group.SYSTEM, AuditNarrator.groupOf("SYSTEM_JOB_FAILED"));
        assertEquals(Group.SYSTEM, AuditNarrator.groupOf("AUDIT_LOG_PURGED"));
        assertEquals(Group.ACCESS, AuditNarrator.groupOf("USER_PERMISSION_OVERRIDE_SET"));
        assertEquals(Group.ACCESS, AuditNarrator.groupOf("RECORD_TEAM_ACCESS_GRANTED"));
        assertEquals(Group.ACCESS, AuditNarrator.groupOf("GOOGLE_CONNECTED"));
        assertEquals(Group.CHANGES, AuditNarrator.groupOf("CONTACT_UPDATED"));
        assertEquals(Group.CHANGES, AuditNarrator.groupOf("CAMPAIGN_STATUS_CHANGED"));
        assertEquals(Group.CHANGES, AuditNarrator.groupOf(null));
    }

    @Test
    void aTargetIsFoundInTheDescriptionWhenTheEntryHasNoRecordId() {
        Story s = tell("COMPANY_ACCOUNT_TEAM_UPDATED", "COMPANY", null, "Account team updated for " + companyId, null);
        assertEquals("Company", s.targetType());
        assertEquals("Fin Labs Corporation", s.targetName());
        assertEquals("/companies/" + companyId, s.route());
    }

    @Test
    void anEntryWithNothingKnownStillReads() {
        Story s = tell("SOMETHING_NEW", null, null, null, null);
        assertEquals("", s.summary());
        assertEquals("Changed", s.kind());
        assertNull(s.targetType());
    }
}
