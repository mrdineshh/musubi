package com.econz.crm.ownership;

import com.econz.crm.audit.AuditLogService;
import com.econz.crm.campaign.CampaignRepository;
import com.econz.crm.common.exception.ForbiddenException;
import com.econz.crm.company.CompanyRepository;
import com.econz.crm.contact.ContactRepository;
import com.econz.crm.contract.Contract;
import com.econz.crm.contract.ContractEvent;
import com.econz.crm.contract.ContractEventRepository;
import com.econz.crm.contract.ContractOwnership;
import com.econz.crm.contract.ContractRepository;
import com.econz.crm.contract.ContractStatus;
import com.econz.crm.deal.DealRepository;
import com.econz.crm.notification.NotificationService;
import com.econz.crm.ownership.dto.AssignOwnerRequest;
import com.econz.crm.ownership.dto.BulkReassignRequest;
import com.econz.crm.ownership.dto.BulkReassignResponse;
import com.econz.crm.ownership.dto.OwnershipTransferRequest;
import com.econz.crm.rbac.RbacService;
import com.econz.crm.user.User;
import com.econz.crm.user.UserRepository;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.mockito.ArgumentCaptor;

import java.util.List;
import java.util.Optional;
import java.util.UUID;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.*;

/** Contracts are handed on the way campaigns are: eligibility, an owner is always required, history, and the transfer for a leaver. */
class ContractOwnershipTest {

    private ContractRepository contractRepository;
    private ContractEventRepository events;
    private UserRepository users;
    private RecordOwnerHistoryRepository history;
    private RbacService rbac;
    private OwnershipService service;

    private User admin;
    private User leaver;
    private User successor;
    private User marketing;
    private User viewer;
    private User stranger;
    private Contract contract;

    private static User user(String name) {
        return User.builder().id(UUID.randomUUID()).name(name).email(name.toLowerCase() + "@econz.net").isActive(true).build();
    }

    @BeforeEach
    void setUp() {
        contractRepository = mock(ContractRepository.class);
        events = mock(ContractEventRepository.class);
        users = mock(UserRepository.class);
        history = mock(RecordOwnerHistoryRepository.class);
        rbac = mock(RbacService.class);
        service = new OwnershipService(mock(CompanyRepository.class), mock(ContactRepository.class), mock(DealRepository.class),
                mock(CampaignRepository.class), users, history, rbac, mock(AuditLogService.class), mock(NotificationService.class),
                new ContractOwnership(contractRepository, events));

        admin = user("Admin");
        leaver = user("Leaver");
        successor = user("Successor");
        marketing = user("Marketing");
        viewer = user("Viewer");
        stranger = user("Stranger");
        for (User u : List.of(admin, leaver, successor, marketing, viewer, stranger)) when(users.findById(u.getId())).thenReturn(Optional.of(u));
        when(rbac.isAdmin(admin)).thenReturn(true);
        when(rbac.canOwnContracts(successor)).thenReturn(true);
        when(rbac.canOwnContracts(admin)).thenReturn(true);
        // marketing and viewer cannot own contracts

        contract = new Contract();
        contract.setId(UUID.randomUUID());
        contract.setContractNumber("ORD-IN-2026-0001");
        contract.setTitle("Acme: Workspace");
        contract.setStatus(ContractStatus.DRAFT);
        contract.setOwner(leaver);
        contract.setCreatedBy(leaver);
        when(contractRepository.findById(contract.getId())).thenReturn(Optional.of(contract));
        when(contractRepository.findByOwnerId(leaver.getId())).thenReturn(List.of(contract));
    }

    private AssignOwnerRequest to(User u) {
        AssignOwnerRequest r = new AssignOwnerRequest();
        r.setOwnerId(u == null ? null : u.getId());
        r.setChangeReason("handoff");
        return r;
    }

    @Test
    @DisplayName("An admin hands a contract on: owner changes, history and the contract's timeline record it")
    void adminHandsContractOn() {
        service.assignOwner("contracts", contract.getId(), to(successor), admin);

        assertSame(successor, contract.getOwner());
        assertSame(admin, contract.getUpdatedBy());
        verify(contractRepository).save(contract);
        verify(history).save(argThat(h -> h.getObjectType().equals("CONTRACT") && h.getRecordId().equals(contract.getId())
                && h.getPreviousOwner() == leaver && h.getNewOwner() == successor && "handoff".equals(h.getChangeReason())));
        ArgumentCaptor<ContractEvent> ev = ArgumentCaptor.forClass(ContractEvent.class);
        verify(events).save(ev.capture());
        assertEquals("OWNER_CHANGED", ev.getValue().getEventType());
        assertTrue(ev.getValue().getDetail().contains("Leaver") && ev.getValue().getDetail().contains("Successor"), ev.getValue().getDetail());
    }

    @Test
    @DisplayName("Only someone who can work on contracts can be given one; Marketing and view-only roles cannot")
    void ownerMustBeAbleToOwnContracts() {
        for (User nope : List.of(marketing, viewer)) {
            IllegalArgumentException e = assertThrows(IllegalArgumentException.class,
                    () -> service.assignOwner("CONTRACT", contract.getId(), to(nope), admin));
            assertTrue(e.getMessage().contains("cannot own a contract"), e.getMessage());
        }
        assertSame(leaver, contract.getOwner(), "nothing moved");
        verify(contractRepository, never()).save(any());
    }

    @Test
    @DisplayName("A contract always has an owner: it cannot be unassigned")
    void cannotBeUnassigned() {
        IllegalArgumentException e = assertThrows(IllegalArgumentException.class,
                () -> service.assignOwner("CONTRACT", contract.getId(), to(null), admin));
        assertTrue(e.getMessage().contains("must have an owner"), e.getMessage());
        assertSame(leaver, contract.getOwner());
    }

    @Test
    @DisplayName("A contract stays with its creator: only an admin can hand it on, not its owner, creator or a contract manager")
    void onlyAnAdminMovesAContract() {
        when(rbac.hasPermission(leaver, "contract.manage")).thenReturn(true);
        for (User who : List.of(leaver, stranger, successor)) {   // leaver is both owner and creator
            ForbiddenException e = assertThrows(ForbiddenException.class,
                    () -> service.assignOwner("CONTRACT", contract.getId(), to(successor), who));
            assertTrue(e.getMessage().contains("stays with the person who created it"), e.getMessage());
        }
        assertSame(leaver, contract.getOwner());
        verify(contractRepository, never()).save(any());

        service.assignOwner("CONTRACT", contract.getId(), to(successor), admin);
        assertSame(successor, contract.getOwner());
    }

    @Test
    @DisplayName("Out for signature, sent from a person who has left: the signing sender moves to the new owner")
    void senderMovesWhenThePreviousOwnerCanNoLongerSend() {
        contract.setStatus(ContractStatus.SENT_FOR_SIGNATURE);
        contract.setSigningSender(leaver);
        leaver.setActive(false);

        service.assignOwner("CONTRACT", contract.getId(), to(successor), admin);

        assertSame(successor, contract.getSigningSender());
        ArgumentCaptor<ContractEvent> ev = ArgumentCaptor.forClass(ContractEvent.class);
        verify(events).save(ev.capture());
        assertTrue(ev.getValue().getDetail().contains("now go out from Successor"), ev.getValue().getDetail());
    }

    @Test
    @DisplayName("Out for signature, previous owner still active: whoever sent it keeps sending it")
    void senderStaysWhileThePreviousOwnerCanStillSend() {
        contract.setStatus(ContractStatus.SENT_FOR_SIGNATURE);
        contract.setSigningSender(leaver);

        service.assignOwner("CONTRACT", contract.getId(), to(successor), admin);

        assertSame(successor, contract.getOwner());
        assertSame(leaver, contract.getSigningSender());
    }

    @Test
    @DisplayName("Bulk: a dry run lists the contracts and changes nothing; applying moves them all with history")
    void bulkReassign() {
        BulkReassignResponse dry = service.bulkReassign(
                new BulkReassignRequest("CONTRACT", null, leaver.getId(), successor.getId(), "x", true), admin);
        assertEquals(1, dry.matchedCount());
        assertEquals(0, dry.updatedCount());
        assertSame(leaver, contract.getOwner());
        assertTrue(dry.affectedRecordSummaries().get(0).contains("ORD-IN-2026-0001"));

        BulkReassignResponse done = service.bulkReassign(
                new BulkReassignRequest("CONTRACT", null, leaver.getId(), successor.getId(), "x", false), admin);
        assertEquals(1, done.updatedCount());
        assertSame(successor, contract.getOwner());
        verify(history).save(argThat(h -> h.getObjectType().equals("CONTRACT") && h.getNewOwner() == successor));
    }

    @Test
    @DisplayName("Bulk: contracts cannot be unassigned or given to someone who cannot own them")
    void bulkRules() {
        assertThrows(IllegalArgumentException.class, () -> service.bulkReassign(
                new BulkReassignRequest("CONTRACT", null, leaver.getId(), null, "x", true), admin));
        assertThrows(IllegalArgumentException.class, () -> service.bulkReassign(
                new BulkReassignRequest("CONTRACT", null, leaver.getId(), marketing.getId(), "x", true), admin));
    }

    @Test
    @DisplayName("Offboarding: a leaver's contracts go to the successor with the rest, and an in-flight one is re-sent from the successor")
    void offboardingTransfersContracts() {
        contract.setStatus(ContractStatus.SENT_FOR_SIGNATURE);
        contract.setSigningSender(leaver);

        BulkReassignResponse r = service.transferUserOwnership(leaver.getId(), new OwnershipTransferRequest(successor.getId(), "leaving"), admin);

        assertEquals(1, r.updatedCount());
        assertSame(successor, contract.getOwner());
        assertSame(successor, contract.getSigningSender());
        assertTrue(r.affectedRecordSummaries().stream().anyMatch(s -> s.startsWith("Contract: ORD-IN-2026-0001")));
        verify(history).save(argThat(h -> h.getObjectType().equals("CONTRACT") && h.getPreviousOwner() == leaver && h.getNewOwner() == successor));
    }

    @Test
    @DisplayName("Offboarding: nothing moves when the recipient cannot own contracts or is a Marketing user")
    void offboardingChecksFirst() {
        IllegalArgumentException e = assertThrows(IllegalArgumentException.class,
                () -> service.transferUserOwnership(leaver.getId(), new OwnershipTransferRequest(viewer.getId(), "leaving"), admin));
        assertTrue(e.getMessage().contains("cannot own contracts"), e.getMessage());

        when(rbac.isMarketing(marketing)).thenReturn(true);
        e = assertThrows(IllegalArgumentException.class,
                () -> service.transferUserOwnership(leaver.getId(), new OwnershipTransferRequest(marketing.getId(), "leaving"), admin));
        assertTrue(e.getMessage().contains("Marketing users cannot own"), e.getMessage());

        assertSame(leaver, contract.getOwner(), "nothing moved");
        verify(contractRepository, never()).save(any());
    }

    @Test
    @DisplayName("contract and contracts are accepted object types")
    void objectTypes() {
        assertEquals("CONTRACT", OwnershipService.validateObjectType("contract"));
        assertEquals("CONTRACT", OwnershipService.validateObjectType("CONTRACTS"));
    }
}
