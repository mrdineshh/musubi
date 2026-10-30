package com.econz.crm.ownership;

import com.econz.crm.common.exception.DuplicateResourceException;
import com.econz.crm.common.exception.ResourceNotFoundException;
import com.econz.crm.company.Company;
import com.econz.crm.company.CompanyRepository;
import com.econz.crm.contact.Contact;
import com.econz.crm.contact.ContactRepository;
import com.econz.crm.deal.Deal;
import com.econz.crm.deal.DealRepository;
import com.econz.crm.ownership.dto.*;
import com.econz.crm.user.User;
import com.econz.crm.user.UserRepository;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.InjectMocks;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;

import java.util.Optional;
import java.util.UUID;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.*;

@ExtendWith(MockitoExtension.class)
public class OwnershipServiceUnitTest {

    @Mock
    private CompanyRepository companyRepository;
    @Mock
    private com.econz.crm.notification.NotificationService notificationService;
    @Mock
    private ContactRepository contactRepository;
    @Mock
    private DealRepository dealRepository;
    @Mock
    private UserRepository userRepository;
    @Mock
    private RecordOwnerHistoryRepository ownerHistoryRepository;
    @Mock
    private com.econz.crm.rbac.RbacService rbacService;
    @Mock
    private com.econz.crm.audit.AuditLogService auditLogService;

    @InjectMocks
    private OwnershipService ownershipService;

    private User actor;
    private User newOwner;
    private User inactiveUser;

    @BeforeEach
    void setUp() {
        actor = User.builder()
                .id(UUID.randomUUID())
                .name("Actor User")
                .email("actor@econz.net")
                .isActive(true)
                .build();

        newOwner = User.builder()
                .id(UUID.randomUUID())
                .name("New Owner")
                .email("owner@econz.net")
                .isActive(true)
                .build();

        inactiveUser = User.builder()
                .id(UUID.randomUUID())
                .name("Inactive User")
                .email("inactive@econz.net")
                .isActive(false)
                .build();
    }

    @Test
    @DisplayName("Marketing users cannot be given companies, contacts or deals, but campaigns go only to admins and Marketing")
    void testMarketingOwnershipRules() {
        when(userRepository.findById(newOwner.getId())).thenReturn(Optional.of(newOwner));

        when(rbacService.isMarketing(newOwner)).thenReturn(true);
        for (String type : new String[] {"COMPANY", "CONTACT", "DEAL"}) {
            IllegalArgumentException e = assertThrows(IllegalArgumentException.class, () -> ownershipService.bulkReassign(
                    new BulkReassignRequest(type, null, actor.getId(), newOwner.getId(), "x", true), actor));
            assertTrue(e.getMessage().contains("Marketing users cannot own"), e.getMessage());
        }

        when(rbacService.canRunCampaigns(newOwner)).thenReturn(false);
        IllegalArgumentException e = assertThrows(IllegalArgumentException.class, () -> ownershipService.bulkReassign(
                new BulkReassignRequest("CAMPAIGN", null, actor.getId(), newOwner.getId(), "x", true), actor));
        assertTrue(e.getMessage().contains("only admins and Marketing"), e.getMessage());
    }

    @Test
    @DisplayName("validateObjectType accepts company, contact, deal and plural forms")
    void testValidateObjectType() {
        assertEquals("COMPANY", OwnershipService.validateObjectType("company"));
        assertEquals("COMPANY", OwnershipService.validateObjectType("COMPANIES"));
        assertEquals("CONTACT", OwnershipService.validateObjectType("contact"));
        assertEquals("CONTACT", OwnershipService.validateObjectType("contacts"));
        assertEquals("DEAL", OwnershipService.validateObjectType("deal"));
        assertEquals("DEAL", OwnershipService.validateObjectType("deals"));

        assertThrows(IllegalArgumentException.class, () -> OwnershipService.validateObjectType("lead"));
        assertThrows(IllegalArgumentException.class, () -> OwnershipService.validateObjectType("account"));
        assertThrows(IllegalArgumentException.class, () -> OwnershipService.validateObjectType(null));
    }

    @Test
    @DisplayName("assignOwner fails if new owner is inactive")
    void testAssignOwnerInactiveUser() {
        UUID companyId = UUID.randomUUID();
        Company company = Company.builder()
                .id(companyId)
                .companyName("Acme Corp")
                .owner(actor)
                .build();
        when(companyRepository.findById(companyId)).thenReturn(Optional.of(company));
        when(userRepository.findById(inactiveUser.getId())).thenReturn(Optional.of(inactiveUser));

        AssignOwnerRequest req = new AssignOwnerRequest();
        req.setOwnerId(inactiveUser.getId());
        req.setChangeReason("Reassignment");

        IllegalStateException ex = assertThrows(IllegalStateException.class, () ->
                ownershipService.assignOwner("COMPANY", companyId, req, actor));

        assertTrue(ex.getMessage().contains("Cannot assign an inactive user"));
        verify(ownerHistoryRepository, never()).save(any());
    }

    @Test
    @DisplayName("assignOwner records ownership history transactionally")
    void testAssignOwnerSuccess() {
        UUID companyId = UUID.randomUUID();
        Company company = Company.builder()
                .id(companyId)
                .companyName("Acme Corp")
                .owner(actor)
                .build();

        when(userRepository.findById(newOwner.getId())).thenReturn(Optional.of(newOwner));
        when(companyRepository.findById(companyId)).thenReturn(Optional.of(company));
        when(ownerHistoryRepository.save(any(RecordOwnerHistory.class))).thenAnswer(i -> i.getArgument(0));

        AssignOwnerRequest req = new AssignOwnerRequest();
        req.setOwnerId(newOwner.getId());
        req.setChangeReason("Territory reorg");

        OwnerSummary summary = ownershipService.assignOwner("COMPANY", companyId, req, actor);

        assertNotNull(summary);
        assertEquals(newOwner.getId(), summary.id());
        assertEquals(newOwner.getName(), summary.name());
        assertEquals(newOwner.getEmail(), summary.email());

        assertEquals(newOwner, company.getOwner());
        verify(companyRepository).save(company);
        verify(ownerHistoryRepository).save(argThat(h ->
                h.getObjectType().equals("COMPANY") &&
                h.getRecordId().equals(companyId) &&
                h.getPreviousOwner().equals(actor) &&
                h.getNewOwner().equals(newOwner) &&
                h.getChangedBy().equals(actor) &&
                h.getChangeReason().equals("Territory reorg")
        ));
    }

    @Test
    @DisplayName("recordInitialOwnership logs history for new record")
    void testRecordInitialOwnership() {
        UUID contactId = UUID.randomUUID();
        ownershipService.recordInitialOwnership("CONTACT", contactId, newOwner, actor);

        verify(ownerHistoryRepository).save(argThat(h ->
                h.getObjectType().equals("CONTACT") &&
                h.getRecordId().equals(contactId) &&
                h.getPreviousOwner() == null &&
                h.getNewOwner().equals(newOwner) &&
                h.getChangedBy().equals(actor)
        ));
    }
}
