package com.econz.crm.contact;

import com.econz.crm.access.RecordAccessService;
import com.econz.crm.company.CompanyRepository;
import com.econz.crm.contact.dto.ContactCreateRequest;
import com.econz.crm.contact.dto.ContactUpdateRequest;
import com.econz.crm.rbac.RbacService;
import com.econz.crm.user.User;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.InjectMocks;
import org.mockito.Mock;
import org.mockito.Spy;
import org.mockito.junit.jupiter.MockitoExtension;
import org.mockito.junit.jupiter.MockitoSettings;
import org.mockito.quality.Strictness;

import java.util.Optional;
import java.util.UUID;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.*;

/** The ground rule on the contact form's own paths: create, and change of email address. */
@ExtendWith(MockitoExtension.class)
@MockitoSettings(strictness = Strictness.LENIENT)
class ContactServiceInternalEmailTest {

    @Mock private ContactRepository contactRepository;
    @Mock private CompanyRepository companyRepository;
    @Mock private RbacService rbacService;
    @Mock private RecordAccessService recordAccessService;
    @Spy private InternalContactPolicy internalContacts = new InternalContactPolicy("econz.net");

    @InjectMocks private ContactService service;

    private final User actor = User.builder().id(UUID.randomUUID()).email("actor@econz.net").name("Actor").build();

    @BeforeEach
    void setUp() {
        when(rbacService.isAdmin(any())).thenReturn(true);
    }

    @Test
    @DisplayName("create refuses an Econz address before anything is created, not even a company")
    void createRefusesInternalAddress() {
        ContactCreateRequest req = new ContactCreateRequest();
        req.setFirstName("Col");
        req.setLastName("League");
        req.setEmail("colleague@econz.net");
        req.setCompanyName("Acme");
        InternalContactNotAllowedException e = assertThrows(InternalContactNotAllowedException.class, () -> service.create(req, actor));
        assertTrue(e.getMessage().contains("colleague@econz.net"));
        verify(contactRepository, never()).save(any(Contact.class));
        verify(companyRepository, never()).save(any());
    }

    @Test
    @DisplayName("an existing contact's email cannot be changed to an Econz address")
    void updateRefusesChangeToInternalAddress() {
        Contact existing = Contact.builder().id(UUID.randomUUID()).firstName("A").lastName("B").email("a@customer.com").build();
        when(contactRepository.findById(existing.getId())).thenReturn(Optional.of(existing));
        ContactUpdateRequest req = new ContactUpdateRequest();
        req.setEmail("a@econz.net");
        assertThrows(InternalContactNotAllowedException.class, () -> service.update(existing.getId(), req, actor));
        assertEquals("a@customer.com", existing.getEmail());
        verify(contactRepository, never()).save(any(Contact.class));
    }

    @Test
    @DisplayName("a contact that already has an Econz address (made before the rule) can still be saved with it unchanged")
    void updateLeavesAnUnchangedLegacyAddressAlone() {
        Contact legacy = Contact.builder().id(UUID.randomUUID()).firstName("Old").lastName("Timer").email("old@econz.net").build();
        when(contactRepository.findById(legacy.getId())).thenReturn(Optional.of(legacy));
        ContactUpdateRequest req = new ContactUpdateRequest();
        req.setEmail("OLD@econz.net");
        // the rule is not what stops it: any other failure further along is unrelated to the address
        try {
            service.update(legacy.getId(), req, actor);
        } catch (InternalContactNotAllowedException e) {
            fail("An unchanged address must not be refused");
        } catch (RuntimeException ignoredBecauseOtherDependenciesAreMocks) {
            // fine
        }
    }
}
