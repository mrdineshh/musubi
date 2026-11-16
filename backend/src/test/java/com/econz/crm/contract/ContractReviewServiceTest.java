package com.econz.crm.contract;

import com.econz.crm.common.exception.ForbiddenException;
import com.econz.crm.common.exception.ResourceNotFoundException;
import com.econz.crm.company.Company;
import com.econz.crm.contract.agreement.AgreementSource;
import com.econz.crm.contract.agreement.AgreementTemplateService;
import com.econz.crm.contract.agreement.ContractWording;
import com.econz.crm.contract.agreement.ContractWordingRepository;
import com.econz.crm.contract.dto.ContractDtos.SignatureRequest;
import com.econz.crm.notification.NotificationService;
import com.econz.crm.rbac.RbacService;
import com.econz.crm.user.User;
import com.econz.crm.user.UserRepository;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.mockito.ArgumentCaptor;

import java.util.*;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyBoolean;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.*;

/** The customer comments and sends the contract back; Econz answers and sends it again; the customer signs. */
class ContractReviewServiceTest {

    private ContractService contractService;
    private ContractMailer mailer;
    private ContractSigningService signing;
    private ContractReviewService review;
    private AgreementTemplateService templates;

    private final List<ContractSigner> signerStore = new ArrayList<>();
    private final List<ContractComment> commentStore = new ArrayList<>();
    private final List<ContractWording> wordingStore = new ArrayList<>();
    private final User head = User.builder().id(UUID.randomUUID()).name("Head").email("head@econz.net").jobRole("Head of RevOps").build();
    private final User sender = User.builder().id(UUID.randomUUID()).name("Sender").email("sender@econz.net").build();
    private Contract contract;

    @BeforeEach
    void setUp() {
        contractService = mock(ContractService.class);
        ContractRepository contracts = mock(ContractRepository.class);
        ContractDocumentService documents = mock(ContractDocumentService.class);
        ContractSignerRepository signers = mock(ContractSignerRepository.class);
        ContractCommentRepository comments = mock(ContractCommentRepository.class);
        ContractWordingRepository wording = mock(ContractWordingRepository.class);
        ContractRenewalService renewals = mock(ContractRenewalService.class);
        mailer = mock(ContractMailer.class);
        templates = mock(AgreementTemplateService.class);
        RbacService rbac = mock(RbacService.class);
        UserRepository users = mock(UserRepository.class);
        signing = new ContractSigningService(contractService, contracts, documents, signers, mailer, renewals, mock(NotificationService.class), comments);
        review = new ContractReviewService(contractService, signing, contracts, comments, signers, documents, wording, templates, renewals,
                mailer, mock(NotificationService.class), mock(ContractPdfRenderer.class), users, rbac);

        contract = AgreementTemplateService.SampleContract.of(ContractKind.ORDER);
        contract.setId(UUID.randomUUID());
        contract.setCompany(Company.builder().id(UUID.randomUUID()).companyName("Sample").build());
        contract.setOwner(sender);
        contract.setSignatoryEmail("asha@sample.com");
        contract.setStatus(ContractStatus.APPROVED);

        ContractDocument doc = new ContractDocument();
        doc.setId(UUID.randomUUID());
        doc.setContractId(contract.getId());
        doc.setSha256("f".repeat(64));
        doc.setFileName("x.pdf");

        when(contractService.requireView(eq(contract.getId()), any())).thenReturn(contract);
        when(contractService.canSendOrRemind(any(), any())).thenReturn(true);
        when(contractService.canEdit(any(), any())).thenReturn(true);
        doAnswer(i -> { contract.setStatus(i.getArgument(1)); return null; }).when(contractService).changeStatus(any(), any(), any(), anyString(), anyString());
        doAnswer(i -> { contract.setStatus(i.getArgument(1)); return null; }).when(contractService).changeStatus(any(), any(), any(), anyString());
        when(contracts.findById(contract.getId())).thenReturn(Optional.of(contract));
        when(contracts.save(any(Contract.class))).thenAnswer(i -> i.getArgument(0));
        when(documents.generate(any(), any(), anyString())).thenReturn(doc);
        when(documents.latestAt(eq(contract.getId()), eq(ContractStatus.INTERNAL_SIGNED))).thenReturn(Optional.of(doc));
        when(documents.bytes(doc.getId())).thenReturn(new byte[] {1, 2, 3});
        when(templates.sourceFor(any())).thenReturn(new AgreementSource(AgreementSource.defaultBody(ContractKind.ORDER), Map.of(), null, "Head", "Head of RevOps"));
        when(templates.customWording(any())).thenAnswer(i -> wordingStore.stream().max(Comparator.comparingInt(ContractWording::getVersion)).map(ContractWording::getBody));
        when(templates.templateBody(any())).thenReturn(AgreementSource.defaultBody(ContractKind.ORDER));

        when(signers.save(any(ContractSigner.class))).thenAnswer(i -> {
            ContractSigner s = i.getArgument(0);
            if (s.getId() == null) s.setId(UUID.randomUUID());
            if (!signerStore.contains(s)) signerStore.add(s);
            return s;
        });
        when(signers.findByContractIdAndRole(any(), any())).thenAnswer(i ->
                signerStore.stream().filter(s -> s.getContractId().equals(i.getArgument(0)) && s.getRole() == i.getArgument(1)).findFirst());
        when(signers.findByTokenHash(anyString())).thenAnswer(i -> signerStore.stream().filter(s -> i.getArgument(0).equals(s.getTokenHash())).findFirst());

        // in-memory comments
        when(comments.save(any(ContractComment.class))).thenAnswer(i -> store(i.getArgument(0)));
        when(comments.saveAll(any())).thenAnswer(i -> { for (ContractComment k : (Iterable<ContractComment>) i.getArgument(0)) store(k); return i.getArgument(0); });
        when(comments.findById(any())).thenAnswer(i -> commentStore.stream().filter(k -> k.getId().equals(i.getArgument(0))).findFirst());
        when(comments.findByContractIdOrderByCreatedAtAsc(any())).thenAnswer(i -> new ArrayList<>(commentStore));
        when(comments.findByParentId(any())).thenAnswer(i -> commentStore.stream().filter(k -> i.getArgument(0).equals(k.getParentId())).toList());
        when(comments.findByContractIdAndAuthorSideAndPublishedFalse(any(), any())).thenAnswer(i ->
                commentStore.stream().filter(k -> k.getAuthorSide() == i.getArgument(1) && !k.isPublished()).toList());
        doAnswer(i -> { commentStore.remove((ContractComment) i.getArgument(0)); return null; }).when(comments).delete(any());
        doAnswer(i -> { for (ContractComment k : (Iterable<ContractComment>) i.getArgument(0)) commentStore.remove(k); return null; }).when(comments).deleteAll(any());

        when(wording.findFirstByContractIdOrderByVersionDesc(any())).thenAnswer(i -> wordingStore.stream().max(Comparator.comparingInt(ContractWording::getVersion)));
        when(wording.findByContractIdOrderByVersionDesc(any())).thenAnswer(i -> wordingStore.stream().sorted(Comparator.comparingInt(ContractWording::getVersion).reversed()).toList());
        when(wording.save(any(ContractWording.class))).thenAnswer(i -> { ContractWording w = i.getArgument(0); w.setId(UUID.randomUUID()); wordingStore.add(w); return w; });
    }

    private ContractComment store(ContractComment k) {
        if (k.getId() == null) k.setId(UUID.randomUUID());
        if (!commentStore.contains(k)) commentStore.add(k);
        return k;
    }

    private String sentToCustomer() {
        signing.signInternal(contract.getId(), new SignatureRequest(ContractSigner.SignatureType.TYPED, "Head Person", null), head, null, null);
        signing.send(contract.getId(), sender);
        ArgumentCaptor<String> token = ArgumentCaptor.forClass(String.class);
        verify(mailer, atLeastOnce()).sendRequest(any(), any(), token.capture(), any(), any(), any(), any(), anyBoolean());
        return token.getValue();
    }

    private String session(String token) {
        signing.requestCode(token);
        ArgumentCaptor<String> code = ArgumentCaptor.forClass(String.class);
        verify(mailer, atLeastOnce()).sendCode(any(), any(), code.capture(), any());
        return signing.verifyCode(token, code.getValue());
    }

    @Test
    void theCustomersCommentsAreDraftsUntilTheySendTheContractBack() {
        String token = sentToCustomer();
        String session = session(token);
        assertEquals(1, contract.getReviewRound());

        review.customerComment(token, session, "c:4.2", "Clause 4.2", "within 7 days", "We need 30 days to pay.");
        assertEquals(1, review.customerReview(token, session).drafts());
        assertTrue(review.review(contract.getId(), sender).threads().isEmpty(), "Econz does not see a draft");

        review.requestChanges(token, session, null);
        assertEquals(ContractStatus.CHANGES_REQUESTED, contract.getStatus());
        ContractReviewService.StaffReview staff = review.review(contract.getId(), sender);
        assertEquals(1, staff.threads().size());
        assertEquals("Clause 4.2", staff.threads().get(0).anchorLabel());
        assertEquals("within 7 days", staff.threads().get(0).quote());
        assertFalse(staff.threads().get(0).draft());
        assertTrue(staff.canSendBack() && staff.canRevise());
        verify(mailer, atLeastOnce()).sendChangesRequested(eq(contract), any(), eq("1 comment"), eq(""), any(), any());
        assertThrows(ResourceNotFoundException.class, () -> signing.info(token), "the link stops working");
    }

    @Test
    void sendingBackNeedsAtLeastOneComment() {
        String token = sentToCustomer();
        String session = session(token);
        assertThrows(IllegalArgumentException.class, () -> review.requestChanges(token, session, "  "));
        review.requestChanges(token, session, "Please shorten the term.");
        assertEquals("The whole agreement", commentStore.get(0).getAnchorLabel());
    }

    @Test
    void econzRepliesAndSendsItBackUnchangedInANewRound() {
        String token = sentToCustomer();
        String session = session(token);
        ContractReviewService.CommentView c = review.customerComment(token, session, "c:4.2", "Clause 4.2", null, "We need 30 days.");
        review.requestChanges(token, session, null);

        review.reply(contract.getId(), c.id(), "Our standard is 7 days; we can offer 15.", false, sender);
        review.reply(contract.getId(), c.id(), "Finance agreed 15 at most.", true, sender);
        review.comment(contract.getId(), null, "The whole agreement", null, "Internal: check with Finance", true, sender);
        review.sendBack(contract.getId(), sender);

        assertEquals(ContractStatus.SENT_FOR_SIGNATURE, contract.getStatus());
        assertEquals(2, contract.getReviewRound());
        ArgumentCaptor<String> newToken = ArgumentCaptor.forClass(String.class);
        verify(mailer).sendReviewAnswered(eq(contract), any(), newToken.capture(), any(), any(), any(), eq(sender));

        String token2 = newToken.getValue();
        String session2 = session(token2);
        ContractReviewService.CustomerReview seen = review.customerReview(token2, session2);
        assertEquals(2, seen.round());
        assertEquals(1, seen.threads().size(), "the internal thread is not shown to the customer");
        assertEquals(1, seen.threads().get(0).replies().size(), "nor the internal reply");
        assertEquals("Our standard is 7 days; we can offer 15.", seen.threads().get(0).replies().get(0).body());
    }

    @Test
    void signingDropsCommentsTheCustomerNeverSent() {
        String token = sentToCustomer();
        String session = session(token);
        review.customerComment(token, session, "c:2.1", "Clause 2.1", null, "Not sure about this");
        signing.sign(token, session, new SignatureRequest(ContractSigner.SignatureType.TYPED, "Asha Rao", null), true, null, null);
        assertEquals(ContractStatus.COMPLETED, contract.getStatus());
        assertTrue(commentStore.isEmpty());
    }

    @Test
    void theCustomerCanChangeOrRemoveOnlyTheirUnsentComments() {
        String token = sentToCustomer();
        String session = session(token);
        ContractReviewService.CommentView c = review.customerComment(token, session, "c:2.1", "Clause 2.1", null, "First thought");
        review.customerEdit(token, session, c.id(), "Second thought");
        assertEquals("Second thought", commentStore.get(0).getBody());
        review.customerDelete(token, session, c.id());
        assertTrue(commentStore.isEmpty());
    }

    @Test
    void anUploadedSignatureImageIsAccepted() {
        byte[] png = new byte[200];
        png[0] = (byte) 0x89; png[1] = 'P'; png[2] = 'N'; png[3] = 'G';
        String b64 = "data:image/png;base64," + Base64.getEncoder().encodeToString(png);
        signing.signInternal(contract.getId(), new SignatureRequest(ContractSigner.SignatureType.UPLOADED, null, b64), head, null, null);
        ContractSigner s = signerStore.get(0);
        assertEquals(ContractSigner.SignatureType.UPLOADED, s.getSignatureType());
        assertNotNull(s.getSignaturePng());
    }

    @Test
    void theWordingChangesOnlyWhileTheContractIsADraft() {
        when(contractService.canApprove(any())).thenReturn(true);
        String changed = AgreementSource.defaultBody(ContractKind.ORDER).replace("2.4 The Client must ensure", "2.4 The Client shall ensure");
        assertThrows(IllegalArgumentException.class, () -> review.saveWording(contract.getId(), changed, "Clause 2.4", head), "approved: reopen first");

        contract.setStatus(ContractStatus.DRAFT);
        ContractReviewService.WordingVersion v = review.saveWording(contract.getId(), changed, "Clause 2.4 as the customer asked", head);
        assertEquals(2, v.version(), "version 1 keeps the template's text to compare with");
        assertEquals(AgreementSource.defaultBody(ContractKind.ORDER), wordingStore.get(0).getBody());
        assertThrows(IllegalArgumentException.class, () -> review.saveWording(contract.getId(), changed, null, head), "nothing changed");

        review.resetWording(contract.getId(), head);
        assertTrue(templates.customWording(contract).isEmpty(), "back to the template");
    }

    @Test
    void onlyRevOpsChangesTheWording() {
        contract.setStatus(ContractStatus.DRAFT);
        assertThrows(ForbiddenException.class, () -> review.saveWording(contract.getId(), "# X", null, sender));
    }
}
