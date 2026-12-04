package com.econz.crm.communication;

import com.econz.crm.association.dto.AssociationRef;
import com.econz.crm.association.ObjectType;
import com.econz.crm.common.exception.ForbiddenException;
import com.econz.crm.communication.dto.SendEmailRequest;
import com.econz.crm.email.EmailThreadAccess;
import com.econz.crm.googleauth.GoogleTokenService;
import com.econz.crm.user.User;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.InjectMocks;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.transaction.PlatformTransactionManager;

import java.util.List;
import java.util.UUID;

import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.*;

/** Sending an email logged against a record is allowed only for someone who may work on that record. */
@ExtendWith(MockitoExtension.class)
class GmailSendAccessTest {

    @Mock private EmailThreadAccess threadAccess;
    @Mock private GoogleTokenService tokenService;
    @Mock private PlatformTransactionManager txManager;
    @Mock private com.econz.crm.activity.ActivityService activityService;
    @Mock private com.econz.crm.outbox.OutboxService outboxService;

    @InjectMocks private GmailService gmailService;

    private final User sender = User.builder().id(UUID.randomUUID()).email("alice@econz.net").build();

    private SendEmailRequest request(AssociationRef... refs) {
        SendEmailRequest req = new SendEmailRequest();
        req.setTo("client@client.example");
        req.setSubject("Hello");
        req.setBody("Hi");
        req.setAssociations(List.of(refs));
        return req;
    }

    private static AssociationRef ref(ObjectType type, UUID id) {
        return AssociationRef.builder().objectType(type).recordId(id).build();
    }

    @Test
    @DisplayName("an email to be logged on a record the sender may not work on is refused before anything is sent or saved")
    void refusedForARecordTheSenderCannotWorkOn() {
        UUID contact = UUID.randomUUID();
        doThrow(new ForbiddenException("no access")).when(threadAccess).requireRecord(sender, "CONTACT", contact);

        assertThrows(ForbiddenException.class, () -> gmailService.sendEmail(request(ref(ObjectType.CONTACT, contact)), sender));

        verifyNoInteractions(activityService, outboxService);
    }

    @Test
    @DisplayName("every contact, company and deal the email is logged on is checked, not only the first")
    void everyRecordIsChecked() {
        UUID contact = UUID.randomUUID(), company = UUID.randomUUID(), deal = UUID.randomUUID();
        lenient().doThrow(new ForbiddenException("no access")).when(threadAccess).requireRecord(sender, "DEAL", deal);

        assertThrows(ForbiddenException.class, () -> gmailService.sendEmail(
                request(ref(ObjectType.CONTACT, contact), ref(ObjectType.COMPANY, company), ref(ObjectType.DEAL, deal)), sender));

        verify(threadAccess).requireRecord(sender, "CONTACT", contact);
        verify(threadAccess).requireRecord(sender, "COMPANY", company);
        verify(threadAccess).requireRecord(sender, "DEAL", deal);
        verifyNoInteractions(activityService, outboxService);
    }

    @Test
    @DisplayName("the Google connection is resolved before any database transaction is opened")
    void tokenIsResolvedBeforeTheTransaction() {
        UUID contact = UUID.randomUUID();
        doThrow(new ForbiddenException("no access")).when(threadAccess).requireRecord(any(), any(), any());

        assertThrows(ForbiddenException.class, () -> gmailService.sendEmail(request(ref(ObjectType.CONTACT, contact)), sender));

        org.mockito.InOrder order = inOrder(tokenService, txManager);
        order.verify(tokenService).resolveForRequest(eq(sender), any());
        order.verify(txManager).getTransaction(any());
    }
}
