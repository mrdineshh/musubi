package com.econz.crm.assistant.tools;

import com.econz.crm.assistant.dto.AssistantDtos.PageContext;
import com.econz.crm.campaign.Campaign;
import com.econz.crm.campaign.CampaignAccessGuard;
import com.econz.crm.campaign.CampaignDtos.CampaignAnalytics;
import com.econz.crm.campaign.CampaignDtos.CampaignView;
import com.econz.crm.campaign.CampaignDtos.EmailAnalytics;
import com.econz.crm.campaign.CampaignDtos.RecipientEngagement;
import com.econz.crm.campaign.CampaignService;
import com.econz.crm.campaign.CampaignStatus;
import com.econz.crm.common.exception.ResourceNotFoundException;
import com.econz.crm.rbac.RbacService;
import com.econz.crm.user.User;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;

import java.lang.reflect.Field;
import java.time.LocalDateTime;
import java.util.List;
import java.util.UUID;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.*;

/** The assistant reads campaigns through the same visibility rules as the Campaigns pages. */
class CampaignAssistantTest {

    private final ObjectMapper mapper = new ObjectMapper();
    private final CampaignAccessGuard guard = mock(CampaignAccessGuard.class);
    private final CampaignService campaigns = mock(CampaignService.class);
    private final RbacService rbac = mock(RbacService.class);
    private final CampaignInsightsTool tool = new CampaignInsightsTool(guard, campaigns, rbac, mapper);
    private final User user = User.builder().id(UUID.randomUUID()).name("U").email("u@x.com").build();
    private final UUID id = UUID.randomUUID();
    private ToolContext ctx;

    @BeforeEach
    void setUp() {
        ctx = new ToolContext(user, new PageContext("/campaigns", "campaigns", id.toString()));
        when(rbac.hasPermission(user, "campaign.view")).thenReturn(true);
        when(campaigns.get(id, user)).thenReturn(new CampaignView(id, "New office", null, "Invite clients", CampaignStatus.ACTIVE,
                UUID.randomUUID(), "Pardhesh", null, null, null, 5, 2, 0.5, 0.2, 1L, true, true,
                LocalDateTime.now(), LocalDateTime.now(), 4, 2, false));
        EmailAnalytics e = new EmailAnalytics(UUID.randomUUID(), "Invite", 5, 0, 0, 0, 3, 1, 1, 0.6, 0.2, 0.2);
        when(campaigns.analytics(id)).thenReturn(new CampaignAnalytics(5, 5, 0, 0, 0, 3, 1, 1, 1, 0.6, 0.2, 0.2,
                List.of(e), List.of(), null));
    }

    private RecipientEngagement person(String name, boolean restricted, long opened, long clicked, boolean replied, boolean unsub) {
        return new RecipientEngagement(UUID.randomUUID(), restricted ? null : name, restricted ? null : name + "@x.com", null,
                restricted, 1, opened, clicked, replied, unsub, false, null, null, List.of(), null, null);
    }

    private JsonNode run(String json) throws Exception {
        return tool.execute(mapper.readTree(json), ctx);
    }

    @Test
    void reportsTheCampaignsResultsAndAChartableTable() throws Exception {
        JsonNode out = run("{\"campaignId\":\"" + id + "\"}");
        assertEquals("New office", out.path("campaign").path("name").asText());
        assertEquals(5, out.path("totals").path("sent").asInt());
        assertEquals(60.0, out.path("totals").path("openRate").asDouble());
        assertEquals(40, out.path("campaign").path("journeyProgressPercent").asInt());
        assertEquals("Invite", out.path("perEmail").get(0).path("email").asText());
        assertEquals(List.of("email", "sent", "opened", "clicked", "replied"), ctx.result(out.path("resultId").asText()).columns());
    }

    @Test
    void aCampaignTheUserMayNotSeeIsNotFoundAndNothingElseIsRead() {
        doThrow(ResourceNotFoundException.of("Campaign", "id", id)).when(guard).requireView(user, id);
        ToolException e = assertThrows(ToolException.class, () -> run("{\"campaignId\":\"" + id + "\"}"));
        assertTrue(e.getMessage().contains("visible"));
        verify(campaigns, never()).analytics(any());
    }

    @Test
    void withoutCampaignPermissionTheToolIsHiddenAndRefuses() {
        when(rbac.hasPermission(user, "campaign.view")).thenReturn(false);
        assertFalse(tool.isAvailableTo(user));
        assertThrows(ToolException.class, () -> run("{\"campaignId\":\"" + id + "\"}"));
    }

    @Test
    void listsWhoClickedButLeavesOutContactsTheUserMayNotView() throws Exception {
        when(campaigns.people(id, user)).thenReturn(List.of(
                person("Asha", false, 1, 1, false, false), person("Hidden", true, 1, 1, false, false),
                person("Ravi", false, 1, 0, false, false)));
        JsonNode out = run("{\"campaignId\":\"" + id + "\",\"segment\":\"clicked\"}");
        assertEquals(1, out.path("peopleInSegment").asInt());
        assertEquals("Asha", out.path("people").get(0).path("name").asText());
    }

    @Test
    void notOpenedAndUnsubscribedSegmentsFilterCorrectly() throws Exception {
        when(campaigns.people(id, user)).thenReturn(List.of(
                person("A", false, 0, 0, false, false), person("B", false, 1, 0, false, false),
                person("C", false, 1, 0, false, true)));
        assertEquals(1, run("{\"campaignId\":\"" + id + "\",\"segment\":\"notOpened\"}").path("peopleInSegment").asInt());
        assertEquals("C", run("{\"campaignId\":\"" + id + "\",\"segment\":\"unsubscribed\"}").path("people").get(0).path("name").asText());
    }

    @Test
    void aBadIdOrSegmentIsReportedToTheModelNotCrashed() {
        assertThrows(ToolException.class, () -> run("{\"campaignId\":\"not-a-uuid\"}"));
        assertThrows(ToolException.class, () -> run("{\"campaignId\":\"" + id + "\",\"segment\":\"everyone\"}"));
    }

    // ─── Query schema ──────────────────────────────────────────────────────────

    @Test
    void theCampaignEntityIsQueryableAndEveryFieldPathExistsOnTheEntity() {
        QuerySchema.EntitySpec spec = QuerySchema.entity("CAMPAIGN");
        assertEquals("campaign.view", spec.permission());
        assertEquals(Campaign.class, spec.type());
        for (QuerySchema.Field f : spec.fields().values()) {
            Class<?> at = Campaign.class;
            for (String segment : f.path()) {
                Field field = findField(at, segment);
                assertNotNull(field, "Campaign." + String.join(".", f.path()) + " (" + f.name() + ")");
                at = field.getType();
            }
        }
        for (String col : spec.defaultColumns()) assertTrue(spec.fields().containsKey(col), "default column " + col);
    }

    private static Field findField(Class<?> type, String name) {
        for (Class<?> c = type; c != null; c = c.getSuperclass()) {
            try {
                return c.getDeclaredField(name);
            } catch (NoSuchFieldException ignored) {
                // look in the parent class
            }
        }
        return null;
    }
}
