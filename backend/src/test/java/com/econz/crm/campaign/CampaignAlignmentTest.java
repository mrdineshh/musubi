package com.econz.crm.campaign;

import com.econz.crm.activity.ActivityService;
import com.econz.crm.activity.ActivityType;
import com.econz.crm.activity.dto.ActivityCreateRequest;
import com.econz.crm.audit.AuditLogService;
import com.econz.crm.contact.Contact;
import com.econz.crm.contact.ContactRepository;
import com.econz.crm.user.User;
import org.junit.jupiter.api.Test;
import org.mockito.ArgumentCaptor;

import java.util.EnumSet;
import java.util.List;
import java.util.Set;
import java.util.UUID;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.*;
import static org.mockito.Mockito.*;

/** How campaigns line up with the rest of the CRM: people leaving, unsubscribes, and report figures. */
class CampaignAlignmentTest {

    private final User leaver = User.builder().id(UUID.randomUUID()).name("Leaver").email("leaver@acme.com").build();
    private final User admin = User.builder().id(UUID.randomUUID()).name("Admin").email("admin@acme.com").build();

    private Campaign campaign(String name, CampaignStatus status) {
        Campaign c = new Campaign();
        c.setId(UUID.randomUUID());
        c.setName(name);
        c.setStatus(status);
        c.setOwner(leaver);
        return c;
    }

    // ─── A person leaves ───────────────────────────────────────────────────────

    @Test
    void deactivatingAUserPausesTheirRunningCampaignsAndLogsEachOne() {
        CampaignRepository repo = mock(CampaignRepository.class);
        AuditLogService audit = mock(AuditLogService.class);
        Campaign running = campaign("Launch", CampaignStatus.ACTIVE);
        when(repo.findLiveInvolving(eq(leaver.getId()), eq(EnumSet.of(CampaignStatus.SCHEDULED, CampaignStatus.ACTIVE))))
                .thenReturn(List.of(running));

        List<String> paused = new CampaignOffboardingService(repo, audit).pauseCampaignsOf(leaver, admin);

        assertEquals(List.of("Launch"), paused);
        assertEquals(CampaignStatus.PAUSED, running.getStatus());
        verify(repo).save(running);
        verify(audit).log(eq(admin), eq("CAMPAIGN_STATUS_CHANGED"), eq("CAMPAIGN"), eq(running.getId()),
                contains("paused"), isNull(), isNull(), isNull());
    }

    @Test
    void deactivatingAUserWithNoRunningCampaignsChangesNothing() {
        CampaignRepository repo = mock(CampaignRepository.class);
        AuditLogService audit = mock(AuditLogService.class);
        when(repo.findLiveInvolving(any(), any())).thenReturn(List.of());

        assertTrue(new CampaignOffboardingService(repo, audit).pauseCampaignsOf(leaver, admin).isEmpty());
        verify(repo, never()).save(any());
        verifyNoInteractions(audit);
    }

    // ─── Unsubscribe leaves a trace ────────────────────────────────────────────

    @Test
    void unsubscribingAddsATimelineNoteToEveryContactWithThatAddressAndAnAuditEntry() {
        ContactRepository contacts = mock(ContactRepository.class);
        ActivityService activities = mock(ActivityService.class);
        AuditLogService audit = mock(AuditLogService.class);
        Contact a = new Contact();
        a.setId(UUID.randomUUID());
        Contact b = new Contact();
        b.setId(UUID.randomUUID());
        when(contacts.findByEmailLowerIn(Set.of("asha@example.com"))).thenReturn(List.of(a, b));
        Campaign c = campaign("Launch", CampaignStatus.ACTIVE);

        new CampaignOptOutRecorder(contacts, activities, audit).unsubscribed("Asha@Example.com", c);

        ArgumentCaptor<ActivityCreateRequest> req = ArgumentCaptor.forClass(ActivityCreateRequest.class);
        verify(activities, times(2)).create(req.capture(), isNull());
        assertEquals(ActivityType.NOTE, req.getAllValues().get(0).getActivityType());
        assertEquals(a.getId(), req.getAllValues().get(0).getAssociations().get(0).getRecordId());
        assertEquals(b.getId(), req.getAllValues().get(1).getAssociations().get(0).getRecordId());
        verify(audit).log(isNull(), eq("CAMPAIGN_UNSUBSCRIBED"), eq("CAMPAIGN"), eq(c.getId()), anyString(), isNull(), isNull(), anyMap());
    }

    @Test
    void aFailureWritingTheNoteNeverStopsTheUnsubscribe() {
        ContactRepository contacts = mock(ContactRepository.class);
        ActivityService activities = mock(ActivityService.class);
        AuditLogService audit = mock(AuditLogService.class);
        Contact a = new Contact();
        a.setId(UUID.randomUUID());
        when(contacts.findByEmailLowerIn(any())).thenReturn(List.of(a));
        when(activities.create(any(), any())).thenThrow(new IllegalStateException("boom"));

        assertDoesNotThrow(() ->
                new CampaignOptOutRecorder(contacts, activities, audit).unsubscribed("a@example.com", campaign("Launch", CampaignStatus.ACTIVE)));
    }

    // ─── Report figures ────────────────────────────────────────────────────────

    @Test
    void ratesAreEmptyUntilSomethingWasSentAndRoundedToOneDecimal() {
        assertNull(CampaignReportService.Row.percent(0, 0));
        assertEquals(33.3, CampaignReportService.Row.percent(1, 3));
        assertEquals(100.0, CampaignReportService.Row.percent(5, 5));
    }
}
