package com.econz.crm.contract;

import com.econz.crm.common.exception.ForbiddenException;
import com.econz.crm.common.exception.ResourceNotFoundException;
import com.econz.crm.company.Company;
import com.econz.crm.contract.dto.ContractDtos.SignatureRequest;
import com.lowagie.text.Document;
import com.lowagie.text.Paragraph;
import com.lowagie.text.pdf.PdfWriter;

import java.io.ByteArrayOutputStream;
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
    private ContractSignerRepository signers;
    private ContractMailer mailer;
    private ContractRenewalService renewals;
    private ContractSigningService service;

    private final List<ContractSigner> store = new ArrayList<>();
    private final User head = User.builder().id(UUID.randomUUID()).name("Head").email("head@econz.net").jobRole("Head of RevOps").build();
    private final User sender = User.builder().id(UUID.randomUUID()).name("Sender").email("sender@econz.net").build();
    private final User manager = User.builder().id(UUID.randomUUID()).name("Manager").email("manager@econz.net").build();
    private Contract contract;
    private ContractDocument doc;
    private ContractDocument cleanDoc;
    private ContractDocument uploadedDoc;

    // a real, tiny PNG
    private static final String PNG = "data:image/png;base64," + "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII="
            + "A".repeat(0);

    @BeforeEach
    void setUp() {
        contractService = mock(ContractService.class);
        contracts = mock(ContractRepository.class);
        documents = mock(ContractDocumentService.class);
        signers = mock(ContractSignerRepository.class);
        mailer = mock(ContractMailer.class);
        renewals = mock(ContractRenewalService.class);
        service = new ContractSigningService(contractService, contracts, documents, signers, mailer, renewals, mock(NotificationService.class),
                mock(ContractCommentRepository.class));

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
        when(contractService.canUseExternalSigning(any(), any())).thenReturn(true);
        cleanDoc = new ContractDocument();
        cleanDoc.setId(UUID.randomUUID());
        cleanDoc.setContractId(contract.getId());
        cleanDoc.setSha256("c".repeat(64));
        cleanDoc.setFileName("x-for-signing.pdf");
        when(documents.generateClean(any(), any(), anyString())).thenReturn(cleanDoc);
        when(documents.bytes(cleanDoc.getId())).thenReturn(new byte[] {7, 7});
        uploadedDoc = new ContractDocument();
        uploadedDoc.setId(UUID.randomUUID());
        uploadedDoc.setSha256("d".repeat(64));
        when(documents.storeUploaded(any(), any(), anyString(), anyString(), any())).thenReturn(uploadedDoc);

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
    void nobodySignsForEconzWithoutADesignation() {
        User noTitle = User.builder().id(UUID.randomUUID()).name("Admin").email("admin@econz.net").jobRole("  ").build();
        IllegalArgumentException e = assertThrows(IllegalArgumentException.class,
                () -> service.signInternal(contract.getId(), typed("Admin"), noTitle, null, null));
        assertTrue(e.getMessage().contains("designation"), e.getMessage());
        assertTrue(store.isEmpty(), "nothing is signed");
        assertEquals(ContractStatus.APPROVED, contract.getStatus());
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

    // ─── Code cap ───

    @Test
    void aSigningLinkCannotBeUsedToFloodAnInbox() {
        String token = sentToCustomer();
        for (int i = 0; i < ContractSigningService.MAX_CODES_PER_WINDOW; i++) {
            customer().setOtpExpiresAt(null); // skip the pause between two codes
            service.requestCode(token);
        }
        customer().setOtpExpiresAt(null);
        IllegalArgumentException e = assertThrows(IllegalArgumentException.class, () -> service.requestCode(token));
        assertTrue(e.getMessage().contains("Too many codes"), e.getMessage());
        verify(mailer, times(ContractSigningService.MAX_CODES_PER_WINDOW)).sendCode(any(), any(), anyString(), any());

        customer().setCodesWindowStartedAt(LocalDateTime.now(ZoneOffset.UTC).minusHours(25));
        service.requestCode(token); // a day later it works again
        verify(mailer, times(ContractSigningService.MAX_CODES_PER_WINDOW + 1)).sendCode(any(), any(), anyString(), any());
    }

    @Test
    void aNewLinkFromTheSenderStartsTheCodeCountAgain() {
        String token = sentToCustomer();
        for (int i = 0; i < ContractSigningService.MAX_CODES_PER_WINDOW; i++) {
            customer().setOtpExpiresAt(null);
            service.requestCode(token);
        }
        assertEquals(ContractSigningService.MAX_CODES_PER_WINDOW, customer().getCodesSent());
        service.remind(contract.getId(), sender);
        assertEquals(0, customer().getCodesSent());
        assertNull(customer().getCodesWindowStartedAt());
    }

    // ─── Decline ───

    @Test
    void theCustomerCanDeclineWithAReasonAndTheContractGoesBackAsRejected() {
        String token = sentToCustomer();
        String session = confirmedSession(token);

        service.decline(token, session, "  The term is too long  ");

        assertEquals(ContractStatus.REJECTED, contract.getStatus());
        assertTrue(contract.getRejectionReason().contains("The term is too long"), contract.getRejectionReason());
        assertTrue(contract.getRejectionReason().contains("Jane Doe"));
        assertNull(customer().getTokenHash(), "the link is dead");
        assertNull(customer().getSessionHash());
        assertEquals(ContractSigner.Status.PENDING, customer().getStatus(), "nothing was signed");
        assertThrows(ResourceNotFoundException.class, () -> service.info(token));
        verify(mailer).sendDeclined(eq(contract), any(), eq("The term is too long"), eq(sender), eq(sender));
        verify(mailer).sendDeclined(eq(contract), any(), eq("The term is too long"), eq(manager), eq(sender));
        verify(contractService).notifyOwner(eq(contract), isNull(), eq("Customer declined to sign"), anyString());
        verify(renewals, never()).createRenewals(any(), any());
    }

    @Test
    void decliningNeedsTheConfirmedSessionAndAReason() {
        String token = sentToCustomer();
        assertThrows(IllegalArgumentException.class, () -> service.decline(token, null, "no"), "no session");
        assertThrows(IllegalArgumentException.class, () -> service.decline(token, "made-up-session", "no"));
        String session = confirmedSession(token);
        assertThrows(IllegalArgumentException.class, () -> service.decline(token, session, "   "), "a reason is required");
        assertEquals(ContractStatus.SENT_FOR_SIGNATURE, contract.getStatus(), "nothing changed");
        assertNotNull(customer().getTokenHash());
    }

    @Test
    void aFailedNoticeEmailDoesNotUndoTheDecline() {
        String token = sentToCustomer();
        String session = confirmedSession(token);
        doThrow(new RuntimeException("gmail down")).when(mailer).sendDeclined(any(), any(), anyString(), any(), any());
        service.decline(token, session, "Not now");
        assertEquals(ContractStatus.REJECTED, contract.getStatus());
    }

    // ─── The customer signs in their own tool ───

    private static byte[] realPdf() throws Exception {
        ByteArrayOutputStream out = new ByteArrayOutputStream();
        Document d = new Document();
        PdfWriter.getInstance(d, out);
        d.open();
        d.add(new Paragraph("Signed by both"));
        d.close();
        return out.toByteArray();
    }

    @Test
    void switchingAfterTheLinkWentOutKillsTheLinkAndEmailsTheCleanDocumentWithoutALink() {
        String token = sentToCustomer();
        service.switchToOwnTool(contract.getId(), true, manager);

        assertEquals(SigningMethod.EXTERNAL, contract.getSigningMethod());
        assertEquals(ContractStatus.SENT_FOR_SIGNATURE, contract.getStatus());
        assertNull(customer().getTokenHash(), "the signing link is dead");
        assertThrows(ResourceNotFoundException.class, () -> service.info(token));
        verify(documents).generateClean(eq(contract), eq(manager), anyString());
        verify(mailer).sendDocumentForSigning(eq(contract), any(), eq(cleanDoc), any(), eq(manager), eq(false));
        verify(contractService).event(eq(contract), eq("SIGNING_METHOD_CHANGED"), any(), any(), eq(manager), anyString());
        assertEquals(manager, contract.getSigningSender(), "replies and reminders come from the person who switched");
    }

    @Test
    void switchingBeforeSendingSendsTheDocumentInsteadOfTheLink() {
        service.signInternal(contract.getId(), typed("Head Person"), head, "10.0.0.1", "JUnit");
        service.switchToOwnTool(contract.getId(), true, sender);

        assertEquals(ContractStatus.SENT_FOR_SIGNATURE, contract.getStatus());
        assertNotNull(contract.getSentAt());
        verify(mailer, never()).sendRequest(any(), any(), anyString(), any(), any(), any(), any(), anyBoolean());
        verify(mailer).sendDocumentForSigning(eq(contract), any(), eq(cleanDoc), any(), eq(sender), eq(false));
        verify(mailer).sendManagerCopy(eq(contract), any(), eq(manager), eq(sender));
        assertNull(customer().getTokenHash());
    }

    @Test
    void theManagerCanChooseToSendTheDocumentThemselves() {
        sentToCustomer();
        service.switchToOwnTool(contract.getId(), false, manager);
        verify(mailer, never()).sendDocumentForSigning(any(), any(), any(), any(), any(), anyBoolean());
        verify(contractService).event(eq(contract), eq("DOCUMENT_NOT_EMAILED"), any(), any(), eq(manager), anyString());
        assertEquals(SigningMethod.EXTERNAL, contract.getSigningMethod());
        assertEquals(sender, contract.getSigningSender(), "the original sender stays when nothing was emailed");
    }

    @Test
    void onlyTheManagersAndAdministratorsMaySwitchAndOnlyOnce() {
        sentToCustomer();
        when(contractService.canUseExternalSigning(any(), any())).thenReturn(false);
        assertThrows(ForbiddenException.class, () -> service.switchToOwnTool(contract.getId(), true, sender));
        assertEquals(SigningMethod.ONLINE, contract.getSigningMethod());
        assertNotNull(customer().getTokenHash(), "nothing changed");

        when(contractService.canUseExternalSigning(any(), any())).thenReturn(true);
        service.switchToOwnTool(contract.getId(), false, manager);
        assertThrows(IllegalArgumentException.class, () -> service.switchToOwnTool(contract.getId(), false, manager), "already switched");
    }

    @Test
    void switchingNeedsEconzToHaveSignedAndTheContractNotToBeFinished() {
        assertThrows(IllegalArgumentException.class, () -> service.switchToOwnTool(contract.getId(), true, manager), "approved only");
        contract.setStatus(ContractStatus.COMPLETED);
        assertThrows(IllegalArgumentException.class, () -> service.switchToOwnTool(contract.getId(), true, manager));
    }

    @Test
    void uploadingTheSignedCopyCompletesTheContractWithoutAnyoneElseConfirming() throws Exception {
        sentToCustomer();
        service.switchToOwnTool(contract.getId(), false, manager);
        byte[] pdf = realPdf();

        service.uploadSignedCopy(contract.getId(), "../../Acme signed (final).PDF", pdf, manager, "203.0.113.5");

        assertEquals(ContractStatus.COMPLETED, contract.getStatus());
        assertNotNull(contract.getCompletedAt());
        assertEquals(ContractSigner.Status.SIGNED, customer().getStatus());
        assertEquals("d".repeat(64), customer().getDocumentSha256(), "records the file that was received");
        assertEquals("203.0.113.5", customer().getSignedIp());
        verify(documents).storeUploaded(eq(contract), eq(manager), anyString(), eq("Acme signed _final_.PDF"), eq(pdf));
        verify(contractService).afterCompleted(eq(contract), eq(manager));
        verify(contractService).notifyOwner(eq(contract), eq(manager), eq("Contract signed"), anyString());
        verify(documents, never()).generate(any(), any(), eq("Signed by both sides"));
    }

    @Test
    void aFileThatIsNotAReadablePdfIsRefused() throws Exception {
        sentToCustomer();
        service.switchToOwnTool(contract.getId(), false, manager);
        UUID id = contract.getId();
        assertThrows(IllegalArgumentException.class, () -> service.uploadSignedCopy(id, "a.pdf", new byte[0], manager, null), "empty");
        assertThrows(IllegalArgumentException.class, () -> service.uploadSignedCopy(id, "a.pdf", "hello".getBytes(), manager, null), "not a pdf");
        assertThrows(IllegalArgumentException.class, () -> service.uploadSignedCopy(id, "a.pdf", "%PDF-1.4 but nothing else".getBytes(), manager, null), "corrupt");
        assertThrows(IllegalArgumentException.class, () -> service.uploadSignedCopy(id, "a.pdf", new byte[ContractSigningService.MAX_UPLOAD_BYTES + 1], manager, null), "too big");
        assertEquals(ContractStatus.SENT_FOR_SIGNATURE, contract.getStatus());
        verify(documents, never()).storeUploaded(any(), any(), anyString(), anyString(), any());
    }

    @Test
    void aSignedCopyCanBeUploadedOnlyWhileWaitingForACustomerWhoUsesTheirOwnTool() throws Exception {
        sentToCustomer();
        UUID id = contract.getId();
        byte[] pdf = realPdf();
        assertThrows(IllegalArgumentException.class, () -> service.uploadSignedCopy(id, "a.pdf", pdf, manager, null), "online signing is still on");
        service.switchToOwnTool(id, false, manager);
        when(contractService.canUseExternalSigning(any(), any())).thenReturn(false);
        assertThrows(ForbiddenException.class, () -> service.uploadSignedCopy(id, "a.pdf", pdf, sender, null));
        assertEquals(ContractStatus.SENT_FOR_SIGNATURE, contract.getStatus());
    }

    @Test
    void theManagerCanRecordThatTheCustomerDeclined() {
        sentToCustomer();
        service.switchToOwnTool(contract.getId(), false, manager);
        assertThrows(IllegalArgumentException.class, () -> service.recordCustomerDeclined(contract.getId(), "  ", manager));

        service.recordCustomerDeclined(contract.getId(), "Legal has not approved it", manager);

        assertEquals(ContractStatus.REJECTED, contract.getStatus());
        assertTrue(contract.getRejectionReason().contains("Legal has not approved it"));
        assertTrue(contract.getRejectionReason().contains(manager.getDisplayName()));
        verify(contractService).notifyOwner(eq(contract), eq(manager), eq("Customer declined to sign"), anyString());
    }

    @Test
    void remindersForACustomerInTheirOwnToolCarryTheDocumentAndNoLink() {
        sentToCustomer();
        service.switchToOwnTool(contract.getId(), false, manager);
        when(contractService.canSendOrRemind(any(), any())).thenReturn(false); // a manager without contract.send may still remind

        service.remind(contract.getId(), manager);

        verify(mailer).sendDocumentForSigning(eq(contract), any(), any(), any(), any(), eq(true));
        assertNull(customer().getTokenHash(), "no new link is issued");
        assertEquals(1, customer().getRemindersSent());
    }

    @Test
    void uploadedFileNamesAreMadeSafe() {
        assertEquals("ORD-IN-2026-0001-signed.pdf", ContractSigningService.safeFileName(null, contract));
        assertEquals("ORD-IN-2026-0001-signed.pdf", ContractSigningService.safeFileName(".pdf", contract));
        assertEquals("passwd.pdf", ContractSigningService.safeFileName("..\\..\\etc/passwd", contract));
        assertEquals("a_b_c.pdf", ContractSigningService.safeFileName("a<b>c", contract));
    }
}
