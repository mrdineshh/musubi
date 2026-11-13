package com.econz.crm.contract;

import com.econz.crm.company.Company;
import com.econz.crm.deal.Deal;
import com.econz.crm.deal.DealRepository;
import com.econz.crm.notification.NotificationService;
import com.econz.crm.ownership.OwnershipService;
import com.econz.crm.user.User;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;

import java.time.LocalDateTime;
import java.util.List;
import java.util.UUID;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.*;

/** The manager's approval step is followed up: reminders, escalation, a changed team, and renewal deals that follow the manager. */
class ContractManagerFollowUpTest {

    private ContractRepository contracts;
    private ContractService contractService;
    private ContractRenewalService renewals;
    private ContractLineItemRepository lines;
    private DealRepository deals;
    private OwnershipService ownership;
    private NotificationService notifications;
    private ContractManagerFollowUp followUp;

    private final User manager = person("Manager");
    private final User newManager = person("New Manager");
    private final User owner = person("Owner");
    private final Company company = Company.builder().id(UUID.randomUUID()).companyName("Acme").build();
    private final LocalDateTime now = LocalDateTime.of(2026, 11, 13, 9, 0);
    private Contract waiting;

    private static User person(String name) {
        return User.builder().id(UUID.randomUUID()).name(name).email(name.toLowerCase().replace(' ', '.') + "@econz.net").isActive(true).build();
    }

    @BeforeEach
    void setUp() {
        contracts = mock(ContractRepository.class);
        contractService = mock(ContractService.class);
        renewals = mock(ContractRenewalService.class);
        lines = mock(ContractLineItemRepository.class);
        deals = mock(DealRepository.class);
        ownership = mock(OwnershipService.class);
        notifications = mock(NotificationService.class);
        followUp = new ContractManagerFollowUp(contracts, contractService, renewals, lines, deals, ownership, notifications);

        waiting = new Contract();
        waiting.setId(UUID.randomUUID());
        waiting.setContractNumber("ORD-IN-2026-0007");
        waiting.setCustomerName("Acme");
        waiting.setCompany(company);
        waiting.setOwner(owner);
        waiting.setStatus(ContractStatus.PENDING_MANAGER_APPROVAL);
        waiting.setManagerApproverId(manager.getId());
        waiting.setManagerWaitSince(now.minusHours(1));
        when(contracts.findByStatusOrderByUpdatedAtAsc(ContractStatus.PENDING_MANAGER_APPROVAL)).thenReturn(List.of(waiting));
        when(renewals.approvalManager(waiting)).thenReturn(manager);
    }

    @Test
    void aFreshContractIsLeftAlone() {
        assertEquals(0, followUp.run(now));
        verifyNoInteractions(notifications);
    }

    @Test
    void theManagerIsRemindedAfterTwoDaysOnlyOnce() {
        waiting.setManagerWaitSince(now.minusDays(2).minusMinutes(1));
        assertEquals(1, followUp.run(now));
        verify(notifications).notify(eq(manager), any(), any());
        verify(contractService, never()).notifyApprovers(any(), any(), anyString(), anyString());
        assertNotNull(waiting.getManagerRemindedAt());
        assertNull(waiting.getManagerEscalatedAt());

        assertEquals(0, followUp.run(now.plusHours(3)), "the second run does not remind again");
        verify(notifications, times(1)).notify(eq(manager), any(), any());
    }

    @Test
    void afterFourDaysTheOwnerAndRevOpsAreToldOnce() {
        waiting.setManagerWaitSince(now.minusDays(4).minusMinutes(1));
        waiting.setManagerRemindedAt(now.minusDays(2));
        assertEquals(1, followUp.run(now));
        verify(notifications).notify(eq(owner), any(), any());
        verify(contractService).notifyApprovers(eq(waiting), any(), anyString(), anyString());
        assertNotNull(waiting.getManagerEscalatedAt());
        assertEquals(0, followUp.run(now.plusDays(1)));
        verify(contractService, times(1)).notifyApprovers(any(), any(), anyString(), anyString());
    }

    @Test
    void aJobThatWasDownSendsBothNudges() {
        waiting.setManagerWaitSince(now.minusDays(6));
        assertEquals(2, followUp.run(now));
    }

    @Test
    void whenNobodyIsLeftToApproveTheContractGoesToRevOps() {
        when(renewals.approvalManager(waiting)).thenReturn(null);
        assertEquals(1, followUp.run(now));
        verify(contractService).changeStatus(eq(waiting), eq(ContractStatus.PENDING_APPROVAL), any(), anyString(), anyString());
        verify(contractService).notifyApprovers(eq(waiting), any());
    }

    @Test
    void aChangedManagerIsToldAndTheClockRestarts() {
        waiting.setManagerWaitSince(now.minusDays(3));
        waiting.setManagerRemindedAt(now.minusDays(1));
        when(renewals.approvalManager(waiting)).thenReturn(newManager);
        // the contracts of the company are read through the repository
        when(contracts.findByCompanyIdOrderByCreatedAtDesc(company.getId())).thenReturn(List.of(waiting));
        followUp.teamChanged(company.getId(), manager, person("Admin"));
        assertEquals(newManager.getId(), waiting.getManagerApproverId());
        assertNull(waiting.getManagerRemindedAt());
        verify(notifications).notify(eq(newManager), any(), any());
        verify(contractService).event(eq(waiting), eq("MANAGER_CHANGED"), any(), any(), any(), anyString(), anyString());
    }

    @Test
    void openRenewalDealsOfThePreviousRenewalManagerMoveToTheNewOne() {
        when(contracts.findByCompanyIdOrderByCreatedAtDesc(company.getId())).thenReturn(List.of());
        when(renewals.renewalOwnerOf(company.getId())).thenReturn(newManager);
        Deal mine = deal("Lead", manager);
        Deal closed = deal("Closed Won", manager);
        Deal someoneElses = deal("Lead", owner);
        List<UUID> ids = List.of(mine.getId(), closed.getId(), someoneElses.getId());
        when(lines.findRenewalDealIdsOfCompany(company.getId())).thenReturn(ids);
        when(deals.findAllById(ids)).thenReturn(List.of(mine, closed, someoneElses));
        User actor = person("Admin");

        followUp.teamChanged(company.getId(), manager, actor);

        verify(ownership).reassignDealToManager(eq(mine), eq(newManager), eq(actor), anyString());
        verify(ownership, never()).reassignDealToManager(eq(closed), any(), any(), anyString());
        verify(ownership, never()).reassignDealToManager(eq(someoneElses), any(), any(), anyString());
    }

    @Test
    void nothingMovesWhenTheRenewalOwnerIsTheSame() {
        when(contracts.findByCompanyIdOrderByCreatedAtDesc(company.getId())).thenReturn(List.of());
        when(renewals.renewalOwnerOf(company.getId())).thenReturn(manager);
        followUp.teamChanged(company.getId(), manager, person("Admin"));
        verifyNoInteractions(ownership);
    }

    private Deal deal(String stage, User owner) {
        return Deal.builder().id(UUID.randomUUID()).dealName("Renewal").dealStage(stage).dealOwner(owner).build();
    }
}
