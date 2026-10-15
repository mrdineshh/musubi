package com.econz.crm.email;

import com.econz.crm.access.RecordAccessService;
import com.econz.crm.common.exception.ForbiddenException;
import com.econz.crm.company.CompanyRepository;
import com.econz.crm.contact.Contact;
import com.econz.crm.contact.ContactRepository;
import com.econz.crm.deal.DealRepository;
import com.econz.crm.rbac.RbacService;
import com.econz.crm.user.User;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.InjectMocks;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.mockito.junit.jupiter.MockitoSettings;
import org.mockito.quality.Strictness;

import java.util.List;
import java.util.Optional;
import java.util.UUID;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.Mockito.when;

/** A conversation is visible to admins, to users who have it in their own mailbox, and to users who can access an attached record. */
@ExtendWith(MockitoExtension.class)
@MockitoSettings(strictness = Strictness.LENIENT)
class EmailThreadAccessTest {

    @Mock RbacService rbacService;
    @Mock RecordAccessService recordAccessService;
    @Mock EmailThreadAssociationRepository associationRepository;
    @Mock EmailThreadMailboxRepository mailboxRepository;
    @Mock ContactRepository contactRepository;
    @Mock CompanyRepository companyRepository;
    @Mock DealRepository dealRepository;
    @InjectMocks EmailThreadAccess access;

    private User user;
    private EmailThread thread;
    private Contact contact;

    @BeforeEach
    void setUp() {
        user = User.builder().id(UUID.randomUUID()).email("u@econz.net").build();
        thread = EmailThread.builder().id(UUID.randomUUID()).build();
        contact = Contact.builder().id(UUID.randomUUID()).build();
        when(mailboxRepository.findByThreadIdAndUserId(thread.getId(), user.getId())).thenReturn(List.of());
        when(associationRepository.findByThreadId(thread.getId())).thenReturn(List.of(
                EmailThreadAssociation.builder().thread(thread).objectType("CONTACT").recordId(contact.getId()).build()));
        when(contactRepository.findById(contact.getId())).thenReturn(Optional.of(contact));
    }

    @Test
    @DisplayName("a user with no access to any attached record is refused")
    void deniedWithoutAccess() {
        assertFalse(access.canAccess(user, thread));
        assertThrows(ForbiddenException.class, () -> access.require(user, thread));
    }

    @Test
    @DisplayName("access to the attached Contact grants access to the conversation")
    void grantedViaContact() {
        when(recordAccessService.canViewContact(user, contact)).thenReturn(true);
        assertTrue(access.canAccess(user, thread));
    }

    @Test
    @DisplayName("activity-level access to the Contact is enough")
    void grantedViaActivityFlag() {
        when(recordAccessService.canActivityOnContact(user, contact)).thenReturn(true);
        assertTrue(access.canAccess(user, thread));
    }

    @Test
    @DisplayName("admins always have access")
    void adminAlwaysAllowed() {
        when(rbacService.isAdmin(user)).thenReturn(true);
        assertTrue(access.canAccess(user, thread));
    }

    @Test
    @DisplayName("the conversation is visible to a user whose own mailbox contains it")
    void ownMailbox() {
        when(mailboxRepository.findByThreadIdAndUserId(thread.getId(), user.getId()))
                .thenReturn(List.of(EmailThreadMailbox.builder().build()));
        assertTrue(access.canAccess(user, thread));
    }

    @Test
    @DisplayName("an unknown or missing user/thread is never granted access")
    void nullsAreDenied() {
        assertFalse(access.canAccess(null, thread));
        assertFalse(access.canAccess(user, null));
        assertFalse(access.canAccess(user, EmailThread.builder().id(UUID.randomUUID()).build()));
    }
}
