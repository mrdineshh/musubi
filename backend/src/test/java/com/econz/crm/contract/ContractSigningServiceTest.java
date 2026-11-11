package com.econz.crm.contract;

import com.econz.crm.common.exception.ForbiddenException;
import com.econz.crm.common.exception.ResourceNotFoundException;
import com.econz.crm.company.Company;
import com.econz.crm.contract.dto.ContractDtos.SignatureRequest;
import com.econz.crm.notification.NotificationService;
import com.econz.crm.user.User;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.mockito.ArgumentCaptor;

import java.time.LocalDateTime;
import java.time.ZoneOffset;
import java.util.ArrayList;
import java.util.Base64;
import java.util.List;
import java.util.Optional;
import java.util.UUID;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyBoolean;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.*;

class ContractSigningServiceTest {

    private ContractService contractService;
    private ContractRepository contracts;
    private ContractDocumentService documents;
    private ContractSupportRepositories.Signers signers;
    private ContractMailer mailer;
    private ContractRenewalService renewals;
    private ContractSigningService service;

    private final List<ContractSigner> store = new ArrayList<>();
    private final User head = User.builder().id(UUID.randomUUID()).name("Head").email("head@econz.net").jobRole("Head of RevOps").build();
    private final User sender = User.builder().id(UUID.randomUUID()).name("Sender").email("sender@econz.net").build();
    private final User manager = User.builder().id(UUID.randomUUID()).name("Manager").email("manager@econz.net").build();
    private Contract contract;
    private ContractDocument doc;

    // a real, tiny PNG
    private static final String PNG = "data:image/png;base64," + "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII="
            + "A".repeat(0);

    @BeforeEach
    void setUp() {
        contractService = mock(ContractService.class);
        contracts = mock(ContractRepository.class);
        documents = mock(ContractDocumentService.class);
        signers = mock(ContractSupportRepositories.Signers.class);
        mailer = mock(ContractMailer.class);
        renewals = mock(ContractRenewalService.class);
        service = new ContractSigningService(contractService, contracts, documents, signers, mailer, renewals, mock(NotificationService.class));

        contract = new Contract();
        contract.setId(UUID.randomUUID());
        contract.setContractNumber("ORD-IN-2026-0001");
        contract.setTitle("Annual licence");
        contract.setKind(ContractKind.ORDER);
        contract.setCustomerName("Acme");
        contract.setCompany(Company.builder().id(UUID.randomUUID()).companyName("Acme").build());
        contract.setOwner(sender);
        contract.setSignatoryName("Jane Doe");
        contract.setSignatoryEmail("jane@acme.com");
        contract.setSignatoryDesignation("CFO");
        contract.setStatus(ContractStatus.APPROVED);

        doc = new ContractDocument();
        doc.setId(UUID.randomUUID());
        doc.setContractId(contract.getId());
        doc.setSha256("f".repeat(64));
        doc.setFileName("x.pdf");

        when(contractService.requireView(eq(contract.getId()), any())).thenReturn(contract);
        when(contractService.canSendOrRemind(any(), any())).thenReturn(true);
        doAnswer(i -> { contract.setStatus(i.getArgument(1)); return null; })
                .when(contractService).changeStatus(any(), any(), any(), anyString(), anyString());
        doAnswer(i -> { contract.setStatus(i.getArgument(1)); return null; })
                .when(contractService).changeStatus(any(), any(), any(), anyString());
        when(contractService.toView(any(), any())).thenReturn(null);
        when(contracts.findById(contract.getId())).thenReturn(Optional.of(contract));
        when(contracts.save(any(Contract.class))).thenAnswer(i -> i.getArgument(0));
        when(documents.generate(any(), any(), anyString())).thenReturn(doc);
        when(documents.latestAt(eq(contract.getId()), eq(ContractStatus.INTERNAL_SIGNED))).thenReturn(Optional.of(doc));
        when(documents.bytes(doc.getId())).thenReturn(new byte[] {1, 2, 3});
        when(renewals.managerFor(any())).thenReturn(manager);

        // an in-memory signers table
        when(signers.save(any(ContractSigner.class))).thenAnswer(i -> {
            ContractSigner s = i.getArgument(0);
            if (s.getId() == null) s.setId(UUID.randomUUID());
            if (!store.contains(s)) store.add(s);
            return s;
        });
        when(signers.findByContractIdAndRole(any(), any())).thenAnswer(i ->
                store.stream().filter(s -> s.getContractId().equals(i.getArgument(0)) && s.getRole() == i.getArgument(1)).findFirst());
        when(signers.findByTokenHash(anyString())).thenAnswer(i ->
                store.stream().filter(s -> i.getArgument(0).equals(s.getTokenHash())).findFirst());
        when(signers.awaitingCustomer()).thenAnswer(i -> store.stream()
                .filter(s -> s.getRole() == ContractSigner.Role.CUSTOMER && s.getStatus() == ContractSigner.Status.PENDING).toList());
    }

    private SignatureRequest typed(String name) { return new SignatureRequest(ContractSigner.SignatureType.TYPED, name, null); }

    /** Econz signs and the contract is sent; returns the signing token the customer received. */
    private String sentToCustomer() {
        service.signInternal(contract.getId(), typed("Head Person"), head, "10.0.0.1", "JUnit");
        service.send(contract.getId(), sender);
        ArgumentCaptor<String> token = ArgumentCaptor.forClass(String.class);
        verify(mailer, atLeastOnce()).sendRequest(any(), any(), token.capture(), any(), any(), any(), any(), anyBoolean());
        return token.getValue();
    }

    private String confirmedSession(String token) {
        service.requestCode(token);
        ArgumentCaptor<String> code = ArgumentCaptor.forClass(String.class);
        verify(mailer, atLeastOnce()).sendCode(any(), any(), code.capture(), any());
        return service.verifyCode(token, code.getValue());
    }

    private ContractSigner customer() {
        return store.stream().filter(s -> s.getRole() == ContractSigner.Role.CUSTOMER).findFirst().orElseThrow();
    }

    // ─── Econz signs ───

    @Test
    void theHeadSignsAnApprovedContractAndADocumentWithTheSignatureIsMade() {
        service.signInternal(contract.getId(), typed("Head Person"), head, "10.0.0.1", "JUnit");
        assertEquals(ContractStatus.INTERNAL_SIGNED, contract.getStatus());
        ContractSigner s = store.get(0);
        assertEquals(ContractSigner.Role.INTERNAL, s.getRole());
        assertEquals(ContractSigner.Status.SIGNED, s.getStatus());
        assertEquals("Head Person", s.getSignatureText());
        assertEquals("Head of RevOps", s.getDesignation());
        assertEquals("10.0.0.1", s.getSignedIp());
        assertEquals(doc.getSha256(), s.getDocumentSha256());
        verify(documents).generate(eq(contract), eq(head), eq("Signed by Econz"));
    }

    @Test
    void onlyAnApprovedContractCanBeSignedForEconz() {
        contract.setStatus(ContractStatus.DRAFT);
        assertThrows(IllegalArgumentException.class, () -> service.signInternal(contract.getId(), typed("x y"), head, null, null));
        assertTrue(store.isEmpty());
    }

    @Test
    void aDrawnSignatureMustBeARealPng() {
        assertThrows(IllegalArgumentException.class, () -> service.signInternal(contract.getId(),
                new SignatureRequest(ContractSigner.SignatureType.DRAWN, null, "bm90IGEgcG5n"), head, null, null));
        assertThrows(IllegalArgumentException.class, () -> service.signInternal(contract.getId(),
                new SignatureRequest(ContractSigner.SignatureType.DRAWN, null, null), head, null, null));
        byte[] png = new byte[200];
        png[0] = (byte) 0x89; png[1] = 'P'; png[2] = 'N'; png[3] = 'G';
        service.signInternal(contract.getId(), new SignatureRequest(ContractSigner.SignatureType.DRAWN, null,
                "data:image/png;base64," + Base64.getEncoder().encodeToString(png)), head, null, null);
        assertNotNull(store.get(0).getSignaturePng());
        assertEquals("Head", store.get(0).getSignatureText(), "falls back to the user's name");
    }

    // ─── Sending ───

    @Test
    void sendingNeedsEconzToHaveSignedAndASignerWithAnEmail() {
        assertThrows(IllegalArgumentException.class, () -> service.send(contract.getId(), sender), "not signed yet");
        service.signInternal(contract.getId(), typed("Head Person"), head, null, null);
        contract.setSignatoryEmail(" ");
        assertThrows(IllegalArgumentException.class, () -> service.send(contract.getId(), sender));
        verify(mailer, never()).sendRequest(any(), any(), any(), any(), any(), any(), any(), anyBoolean());
    }

    @Test
    void sendingEmailsTheCustomerALinkAndTheManagerACopy() {
        String token = sentToCustomer();
        assertEquals(ContractStatus.SENT_FOR_SIGNATURE, contract.getStatus());
        assertTrue(token.length() >= 40);
        ContractSigner c = customer();
        assertEquals(ContractDocumentService.sha256(token), c.getTokenHash(), "only a hash is stored");
        assertNotEquals(token, c.getTokenHash());
        assertTrue(c.getTokenExpiresAt().isAfter(LocalDateTime.now(ZoneOffset.UTC).plusDays(29)));
        assertEquals(sender, contract.getSigningSender());
        assertNotNull(contract.getSentAt());
        verify(mailer).sendManagerCopy(eq(contract), eq(c), eq(manager), eq(sender));
    }

    @Test
    void noCopyGoesToTheManagerWhoIsTheSender() {
        when(renewals.managerFor(any())).thenReturn(sender);
        sentToCustomer();
        verify(mailer, never()).sendManagerCopy(any(), any(), any(), any());
    }

    @Test
    void aFailedManagerCopyDoesNotStopTheSend() {
        doThrow(new RuntimeException("gmail down")).when(mailer).sendManagerCopy(any(), any(), any(), any());
        sentToCustomer();
        assertEquals(ContractStatus.SENT_FOR_SIGNATURE, contract.getStatus());
        verify(contractService).event(any(), eq("MANAGER_COPY_FAILED"), any(), any(), any(), anyString());
    }

    @Test
    void ifTheCustomerEmailCannotBeSentTheSendFails() {
        service.signInternal(contract.getId(), typed("Head Person"), head, null, null);
        doThrow(new RuntimeException("Google not connected")).when(mailer).sendRequest(any(), any(), any(), any(), any(), any(), any(), anyBoolean());
        assertThrows(RuntimeException.class, () -> service.send(contract.getId(), sender));
    }

    @Test
    void sendingNeedsPermission() {
        service.signInternal(contract.getId(), typed("Head Person"), head, null, null);
        when(contractService.canSendOrRemind(any(), any())).thenReturn(false);
        assertThrows(ForbiddenException.class, () -> service.send(contract.getId(), sender));
    }

    // ─── The customer ───

    @Test
    void theCustomerSeesOnlyWhatIsNeededToRecogniseTheContract() {
        String token = sentToCustomer();
        ContractSigningService.PublicInfo info = service.info(token);
        assertEquals("READY", info.state());
        assertEquals("ORD-IN-2026-0001", info.contractNumber());
        assertEquals("j***@acme.com", info.maskedEmail());
        assertEquals("Sender", info.senderName());
        assertNotNull(customer().getLastViewedAt());
    }

    @Test
    void anUnknownOrExpiredLinkIsRefused() {
        assertThrows(ResourceNotFoundException.class, () -> service.info("nonsense-token-that-is-long-enough"));
        assertThrows(ResourceNotFoundException.class, () -> service.info("x"));
        String token = sentToCustomer();
        customer().setTokenExpiresAt(LocalDateTime.now(ZoneOffset.UTC).minusMinutes(1));
        assertEquals("EXPIRED", service.info(token).state());
        assertThrows(IllegalArgumentException.class, () -> service.requestCode(token));
    }

    @Test
    void theDocumentAndSigningNeedTheEmailedCode() {
        String token = sentToCustomer();
        assertThrows(IllegalArgumentException.class, () -> service.document(token, null));
        assertThrows(IllegalArgumentException.class, () -> service.document(token, "guess"));
        assertThrows(IllegalArgumentException.class, () -> service.sign(token, "guess", typed("Jane Doe"), true, "1.1.1.1", "UA"));
        String session = confirmedSession(token);
        assertArrayEquals(new byte[] {1, 2, 3}, service.document(token, session));
    }

    @Test
    void codesAreRateLimitedAndWrongGuessesLockThemOut() {
        String token = sentToCustomer();
        service.requestCode(token);
        assertThrows(IllegalArgumentException.class, () -> service.requestCode(token), "a second code within seconds");

        for (int i = 0; i < 5; i++) {
            final int n = i;
            IllegalArgumentException e = assertThrows(IllegalArgumentException.class, () -> service.verifyCode(token, "00000" + n));
            assertTrue(e.getMessage().contains("not right"), e.getMessage());
        }
        assertEquals(5, customer().getOtpAttempts(), "wrong guesses are counted");
        IllegalArgumentException locked = assertThrows(IllegalArgumentException.class, () -> service.verifyCode(token, "123456"));
        assertTrue(locked.getMessage().contains("Too many"), locked.getMessage());
    }

    @Test
    void anExpiredCodeIsRefused() {
        String token = sentToCustomer();
        service.requestCode(token);
        customer().setOtpExpiresAt(LocalDateTime.now(ZoneOffset.UTC).minusSeconds(1));
        assertThrows(IllegalArgumentException.class, () -> service.verifyCode(token, "123456"));
    }

    @Test
    void theCustomerSignsAndTheContractCompletesWithEverythingThatFollows() {
        String token = sentToCustomer();
        String session = confirmedSession(token);
        ContractDocument finalDoc = new ContractDocument();
        finalDoc.setId(UUID.randomUUID());
        finalDoc.setFileName("final.pdf");
        when(documents.generate(any(), any(), eq("Signed by both sides"))).thenReturn(finalDoc);
        when(documents.bytes(finalDoc.getId())).thenReturn(new byte[] {9, 9});

        service.sign(token, session, typed("Jane Doe"), true, "203.0.113.9", "Mozilla");

        ContractSigner c = customer();
        assertEquals(ContractSigner.Status.SIGNED, c.getStatus());
        assertEquals("203.0.113.9", c.getSignedIp());
        assertEquals(doc.getSha256(), c.getDocumentSha256(), "records the document that was shown to them");
        assertNull(c.getTokenHash(), "the link works once");
        assertEquals(ContractStatus.COMPLETED, contract.getStatus());
        assertNotNull(contract.getCompletedAt());
        verify(contractService).afterCompleted(eq(contract), eq(sender));
        verify(mailer).sendSignedCopy(eq(contract), eq("Jane Doe"), eq("jane@acme.com"), eq(finalDoc), any(), eq(sender), eq(true));
        verify(mailer).sendSignedCopy(eq(contract), eq("Manager"), eq("manager@econz.net"), eq(finalDoc), any(), eq(sender), eq(false));
        assertThrows(ResourceNotFoundException.class, () -> service.info(token), "the link cannot be used again");
    }

    @Test
    void signingNeedsConsentAndASignature() {
        String token = sentToCustomer();
        String session = confirmedSession(token);
        assertThrows(IllegalArgumentException.class, () -> service.sign(token, session, typed("Jane Doe"), false, null, null));
        assertThrows(IllegalArgumentException.class, () -> service.sign(token, session, null, true, null, null));
        assertEquals(ContractStatus.SENT_FOR_SIGNATURE, contract.getStatus());
    }

    @Test
    void aFailedSignedCopyEmailDoesNotUndoTheSignature() {
        String token = sentToCustomer();
        String session = confirmedSession(token);
        ContractDocument finalDoc = new ContractDocument();
        finalDoc.setId(UUID.randomUUID());
        when(documents.generate(any(), any(), eq("Signed by both sides"))).thenReturn(finalDoc);
        when(documents.bytes(finalDoc.getId())).thenReturn(new byte[] {9});
        doThrow(new RuntimeException("gmail down")).when(mailer).sendSignedCopy(any(), any(), any(), any(), any(), any(), anyBoolean());

        service.sign(token, session, typed("Jane Doe"), true, null, null);

        assertEquals(ContractStatus.COMPLETED, contract.getStatus());
        verify(contractService, atLeastOnce()).event(any(), eq("EMAIL_FAILED"), any(), any(), any(), anyString(), anyString());
    }

    // ─── Reminders ───

    @Test
    void aReminderGivesTheCustomerANewLinkAndInvalidatesTheOldOne() {
        String oldToken = sentToCustomer();
        service.remind(contract.getId(), sender);
        ArgumentCaptor<String> tokens = ArgumentCaptor.forClass(String.class);
        verify(mailer, atLeastOnce()).sendRequest(any(), any(), tokens.capture(), any(), any(), any(), any(), eq(true));
        String newToken = tokens.getValue();
        assertNotEquals(oldToken, newToken);
        assertEquals(1, customer().getRemindersSent());
        assertThrows(ResourceNotFoundException.class, () -> service.info(oldToken));
        assertEquals("READY", service.info(newToken).state());
    }

    @Test
    void remindersAreNotSentMoreThanOncePerHourByHand() {
        sentToCustomer();
        service.remind(contract.getId(), sender);
        assertThrows(IllegalArgumentException.class, () -> service.remind(contract.getId(), sender));
    }

    @Test
    void onlyAContractWaitingForTheCustomerCanBeRemindedAbout() {
        service.signInternal(contract.getId(), typed("Head Person"), head, null, null);
        assertThrows(IllegalArgumentException.class, () -> service.remind(contract.getId(), sender));
    }

    @Test
    void theScheduledJobRemindsOnlyWhenDueAndAFewTimesAtMost() {
        sentToCustomer();
        contract.setSentAt(LocalDateTime.now(ZoneOffset.UTC).minusDays(1));
        assertEquals(0, service.sendDueReminders(), "sent yesterday: not due");

        contract.setSentAt(LocalDateTime.now(ZoneOffset.UTC).minusDays(4));
        assertEquals(1, service.sendDueReminders(), "four days: due");
        assertEquals(0, service.sendDueReminders(), "just reminded: not due again");

        customer().setRemindersSent(3);
        customer().setLastReminderAt(LocalDateTime.now(ZoneOffset.UTC).minusDays(10));
        assertEquals(0, service.sendDueReminders(), "stops after the third");
    }

    @Test
    void aFailingReminderDoesNotStopTheJob() {
        sentToCustomer();
        contract.setSentAt(LocalDateTime.now(ZoneOffset.UTC).minusDays(5));
        doThrow(new RuntimeException("gmail down")).when(mailer).sendRequest(any(), any(), any(), any(), any(), any(), any(), eq(true));
        assertEquals(0, service.sendDueReminders());
    }
}
