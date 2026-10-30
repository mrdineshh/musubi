package com.econz.crm.campaign;

import com.econz.crm.access.RecordAccessService;
import com.econz.crm.campaign.CampaignDtos.*;
import com.econz.crm.common.exception.ForbiddenException;
import com.econz.crm.contact.Contact;
import com.econz.crm.contact.ContactRepository;
import com.econz.crm.contact.ContactService;
import com.econz.crm.user.User;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.mockito.ArgumentCaptor;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.support.SimpleTransactionStatus;

import java.util.*;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.*;
import static org.mockito.Mockito.*;

/** Reading an uploaded list, checking its addresses, and adding the people to a campaign. */
class AudienceImportTest {

    private final EmailAddressChecker checker = new EmailAddressChecker();

    // ─── CSV reading ───────────────────────────────────────────────────────────

    @Test
    void readsTheThreeColumnsInAnyOrderAndCase() {
        AudienceCsvParser.Parsed p = AudienceCsvParser.parse("E-mail Address,Last Name,FIRST NAME\nasha@example.com,Rao,Asha\n");
        assertTrue(p.problems().isEmpty());
        assertEquals(1, p.rows().size());
        assertEquals("Asha", p.rows().get(0).firstName());
        assertEquals("Rao", p.rows().get(0).lastName());
        assertEquals("asha@example.com", p.rows().get(0).email());
        assertEquals(2, p.rows().get(0).number(), "the header is row 1");
    }

    @Test
    void understandsQuotesBomSemicolonsAndWindowsLineEndings() {
        String csv = "﻿first name;last name;email\r\n\"Rao, Asha\";\"O\"\"Neil\";a@example.com\r\n\r\nBo;Li;b@example.com";
        AudienceCsvParser.Parsed p = AudienceCsvParser.parse(csv);
        assertTrue(p.problems().isEmpty(), p.problems().toString());
        assertEquals(2, p.rows().size());
        assertEquals("Rao, Asha", p.rows().get(0).firstName());
        assertEquals("O\"Neil", p.rows().get(0).lastName());
        assertEquals("b@example.com", p.rows().get(1).email());
        assertEquals(4, p.rows().get(1).number(), "blank rows still count, so the number matches the spreadsheet");
    }

    @Test
    void aFileWithoutAnEmailColumnIsRefusedAndSaysWhatItFound() {
        AudienceCsvParser.Parsed p = AudienceCsvParser.parse("Name,Phone\nAsha,123\n");
        assertTrue(p.rows().isEmpty());
        assertTrue(p.problems().get(0).contains("No Email column"));
        assertTrue(p.problems().get(0).contains("\"Phone\""));
    }

    @Test
    void aFileWithoutAHeaderRowIsRecognised() {
        AudienceCsvParser.Parsed p = AudienceCsvParser.parse("asha@example.com,Asha,Rao\n");
        assertTrue(p.problems().get(0).contains("must be a header"));
    }

    @Test
    void emptyAndOversizedFilesAreRefused() {
        assertFalse(AudienceCsvParser.parse("   ").problems().isEmpty());
        assertFalse(AudienceCsvParser.parse("email\n").problems().isEmpty());
        StringBuilder big = new StringBuilder("email\n");
        for (int i = 0; i <= AudienceCsvParser.MAX_ROWS; i++) big.append("p").append(i).append("@example.com\n");
        assertTrue(AudienceCsvParser.parse(big.toString()).problems().get(0).contains("at most"));
    }

    @Test
    void namesAreCleaned() {
        assertEquals("Asha Rao", AudienceCsvParser.name("  Asha \t  Rao\n"));
        assertEquals(AudienceCsvParser.MAX_NAME_CHARS, AudienceCsvParser.name("x".repeat(500)).length());
    }

    // ─── Address check ─────────────────────────────────────────────────────────

    @Test
    void aWellWrittenAddressPasses() {
        for (String ok : List.of("asha@example.com", "first.last+tag@sub.example.co.in", "a_b-c@gmail.com", "ASHA@Example.COM")) {
            assertEquals(EmailAddressChecker.Verdict.OK, checker.check(ok).verdict(), ok);
        }
    }

    @Test
    void mistakesInTheWritingAreExplained() {
        assertInvalid("", "No email");
        assertInvalid("asha.example.com", "Missing the @");
        assertInvalid("a@b@c.com", "More than one @");
        assertInvalid("@example.com", "Nothing before");
        assertInvalid("asha@", "Nothing after");
        assertInvalid("asha@example", "no ending");
        assertInvalid("asha@example.", "ends with a dot");
        assertInvalid("asha@exa..mple.com", "two dots");
        assertInvalid("asha@-example.com", "not allowed");
        assertInvalid("as ha@example.com", "space");
        assertInvalid("asha..rao@example.com", "misplaced dot");
        assertInvalid(".asha@example.com", "misplaced dot");
        assertInvalid("asha@example.c", "not valid");
        assertInvalid("asha@example.123", "not valid");
        assertInvalid("asha,rao@example.com", "character that is not allowed");
    }

    private void assertInvalid(String address, String reason) {
        EmailAddressChecker.Result r = checker.check(address);
        assertEquals(EmailAddressChecker.Verdict.INVALID, r.verdict(), address);
        assertTrue(r.message().contains(reason), address + " -> " + r.message());
    }

    @Test
    void commonTyposOfBigProvidersAreCaughtWithASuggestion() {
        assertTypo("asha@gmial.com", "asha@gmail.com");
        assertTypo("asha@gmail.con", "asha@gmail.com");
        assertTypo("asha@gamil.com", "asha@gmail.com");
        assertTypo("asha@gmai.com", "asha@gmail.com");
        assertTypo("asha@hotmial.com", "asha@hotmail.com");
        assertTypo("asha@yaho.com", "asha@yahoo.com");
        assertTypo("asha@outlok.com", "asha@outlook.com");
        assertTypo("asha@company.con", "asha@company.com");
    }

    private void assertTypo(String address, String suggestion) {
        EmailAddressChecker.Result r = checker.check(address);
        assertEquals(EmailAddressChecker.Verdict.TYPO, r.verdict(), address);
        assertEquals(suggestion, r.suggestion(), address);
    }

    @Test
    void realDomainsCloseToABigProviderAreNotFlagged() {
        for (String ok : List.of("a@yahoo.co.in", "a@yahoo.in", "a@outlook.in", "a@ml.com", "a@live.in", "a@gmx.net",
                "a@gmail.com", "a@acme.com", "a@econz.net")) {
            assertEquals(EmailAddressChecker.Verdict.OK, checker.check(ok).verdict(), ok);
        }
    }

    // ─── Checking a file against a campaign ────────────────────────────────────

    private CampaignService campaigns;
    private CampaignContactRepository members;
    private ContactRepository contactRepository;
    private EmailSuppressionRepository suppressions;
    private RecordAccessService access;
    private DomainLookup domains;
    private ContactService contactService;
    private CampaignAudienceImportService service;
    private Campaign campaign;
    private final User owner = User.builder().id(UUID.randomUUID()).name("Owner").email("owner@econz.net").build();

    @BeforeEach
    void setUp() {
        campaigns = mock(CampaignService.class);
        members = mock(CampaignContactRepository.class);
        contactRepository = mock(ContactRepository.class);
        suppressions = mock(EmailSuppressionRepository.class);
        access = mock(RecordAccessService.class);
        domains = mock(DomainLookup.class);
        contactService = mock(ContactService.class);
        PlatformTransactionManager tm = mock(PlatformTransactionManager.class);
        when(tm.getTransaction(any())).thenReturn(new SimpleTransactionStatus());
        service = new CampaignAudienceImportService(campaigns, members, contactRepository, suppressions, access,
                checker, domains, tm, contactService);

        campaign = new Campaign();
        campaign.setId(UUID.randomUUID());
        campaign.setOwner(owner);
        campaign.setStatus(CampaignStatus.DRAFT);
        when(campaigns.findForEdit(campaign.getId(), owner)).thenReturn(campaign);
        when(members.findImportedEmails(campaign.getId())).thenReturn(List.of());
        when(members.findContactEmails(campaign.getId())).thenReturn(List.of());
        when(suppressions.findSuppressed(any())).thenReturn(List.of());
        when(contactRepository.findByEmailLowerIn(any())).thenReturn(List.of());
        when(access.canViewContact(any(), any())).thenReturn(true);
        when(domains.lookup(any())).thenAnswer(i -> {
            Map<String, DomainLookup.Mail> out = new HashMap<>();
            for (String d : (Collection<String>) i.getArgument(0)) {
                out.put(d, d.equals("nowhere.example") ? DomainLookup.Mail.NO_DOMAIN
                        : d.equals("nomail.example") ? DomainLookup.Mail.NO_MAIL_SERVER : DomainLookup.Mail.ACCEPTS);
            }
            return out;
        });
    }

    private Map<Integer, ImportCheckedRow> preview(String csv) {
        ImportPreview p = service.preview(campaign.getId(), csv, owner);
        Map<Integer, ImportCheckedRow> byRow = new HashMap<>();
        p.rows().forEach(r -> byRow.put(r.row(), r));
        return byRow;
    }

    @Test
    void everyKindOfProblemIsReportedAgainstItsRow() {
        Contact crm = new Contact();
        crm.setId(UUID.randomUUID());
        crm.setFirstName("Cy");
        crm.setEmail("cy@example.com");
        when(contactRepository.findByEmailLowerIn(any())).thenReturn(List.of(crm));
        when(members.findImportedEmails(campaign.getId())).thenReturn(List.of("old@example.com"));
        when(suppressions.findSuppressed(any())).thenReturn(List.of("gone@example.com"));

        String csv = String.join("\n",
                "First name,Last name,Email",
                "Asha,Rao,asha@example.com",       // 2 ok
                "Bo,Li,bo@gmial.com",              // 3 typo
                "Di,Fo,not-an-email",              // 4 invalid
                "Asha,Rao,ASHA@example.com",       // 5 duplicate of row 2
                "Cy,Ng,cy@example.com",            // 6 crm contact
                "Ed,Ox,old@example.com",           // 7 already in audience
                "Fa,Pi,gone@example.com",          // 8 unsubscribed
                "Gu,Qu,gu@nowhere.example",        // 9 domain does not exist
                "Hu,Ra,hu@nomail.example",         // 10 domain takes no mail
                ",Sa,sa@example.com");             // 11 ok, but no first name
        ImportPreview p = service.preview(campaign.getId(), csv, owner);
        Map<Integer, ImportCheckedRow> r = new HashMap<>();
        p.rows().forEach(x -> r.put(x.row(), x));

        assertEquals("OK", r.get(2).status());
        assertTrue(r.get(2).importable());
        assertEquals("TYPO", r.get(3).status());
        assertEquals("bo@gmail.com", r.get(3).suggestion());
        assertFalse(r.get(3).importable());
        assertEquals("INVALID", r.get(4).status());
        assertEquals("EMAIL", r.get(4).issues().get(0).field());
        assertEquals("DUPLICATE", r.get(5).status());
        assertEquals("CRM_CONTACT", r.get(6).status());
        assertTrue(r.get(6).importable());
        assertEquals("ALREADY_IN_AUDIENCE", r.get(7).status());
        assertEquals("UNSUBSCRIBED", r.get(8).status());
        assertEquals("NO_MAIL_SERVER", r.get(9).status());
        assertEquals("NO_MAIL_SERVER", r.get(10).status());
        assertEquals("OK", r.get(11).status());
        assertEquals("FIRST_NAME", r.get(11).issues().get(0).field());
        assertEquals("WARNING", r.get(11).issues().get(0).severity());

        assertEquals(10, p.totalRows());
        assertEquals(2, p.ok());
        assertEquals(1, p.crmContacts());
        assertEquals(1, p.typos());
        assertEquals(3, p.invalid(), "invalid address plus the two domains that cannot receive mail");
        assertEquals(1, p.duplicates());
        assertEquals(1, p.alreadyInAudience());
        assertEquals(1, p.unsubscribed());
    }

    @Test
    void aFileWithAProblemOfItsOwnReturnsNoRows() {
        ImportPreview p = service.preview(campaign.getId(), "Name,Phone\nA,1", owner);
        assertTrue(p.rows().isEmpty());
        assertFalse(p.fileProblems().isEmpty());
        verifyNoInteractions(domains);
    }

    @Test
    void aDomainIsLookedUpOnceNoMatterHowManyPeopleShareIt() {
        preview("email\na@shared.example\nb@shared.example\nc@shared.example\nd@other.example");
        ArgumentCaptor<Collection<String>> asked = ArgumentCaptor.forClass(Collection.class);
        verify(domains, times(1)).lookup(asked.capture());
        assertEquals(Set.of("shared.example", "other.example"), new HashSet<>(asked.getValue()));
    }

    @Test
    void anUnreachableResolverNeverBlamesTheAddress() {
        doReturn(Map.of()).when(domains).lookup(any());
        assertEquals("OK", preview("email\na@example.com").get(2).status());
    }

    @Test
    void onlyTheOwnerOfAnEditableCampaignMayCheckAFile() {
        when(campaigns.findForEdit(campaign.getId(), owner)).thenThrow(new ForbiddenException("Only the owner."));
        assertThrows(ForbiddenException.class, () -> service.preview(campaign.getId(), "email\na@example.com", owner));
        assertThrows(ForbiddenException.class, () -> service.commit(campaign.getId(), List.of(new ImportRow("A", "B", "a@example.com")), owner));
    }

    // ─── Adding the people ─────────────────────────────────────────────────────

    @Test
    void commitAddsUploadedPeopleWithoutCreatingContacts() {
        ImportResult r = service.commit(campaign.getId(), List.of(
                new ImportRow(" Asha ", "Rao", "Asha@Example.com"),
                new ImportRow("Bo", "", "bo@example.com")), owner);

        assertEquals(2, r.added());
        ArgumentCaptor<CampaignContact> saved = ArgumentCaptor.forClass(CampaignContact.class);
        verify(members, times(2)).save(saved.capture());
        CampaignContact first = saved.getAllValues().get(0);
        assertNull(first.getContact());
        assertEquals("asha@example.com", first.getEmail());
        assertEquals("Asha", first.getFirstName());
        assertEquals("Rao", first.getLastName());
        assertNull(saved.getAllValues().get(1).getLastName(), "an empty name is stored as nothing");
        assertEquals(owner, first.getAddedBy());
        assertTrue(first.isImported());
        assertEquals("asha@example.com", first.address());
        verify(contactRepository, never()).save(any());
    }

    @Test
    void commitDoesNotTrustTheBrowser() {
        ImportResult r = service.commit(campaign.getId(), List.of(
                new ImportRow("A", "A", "good@example.com"),
                new ImportRow("B", "B", "GOOD@example.com"),
                new ImportRow("C", "C", "broken"),
                new ImportRow("D", "D", null)), owner);

        assertEquals(1, r.added());
        assertEquals(3, r.skipped(), "a repeat and two unusable addresses");
        verify(members, times(1)).save(any());
    }

    @Test
    void commitSkipsPeopleAlreadyInTheAudience() {
        when(members.findImportedEmails(campaign.getId())).thenReturn(List.of("a@example.com"));
        when(members.findContactEmails(campaign.getId())).thenReturn(List.of("B@Example.com"));

        ImportResult r = service.commit(campaign.getId(), List.of(
                new ImportRow("A", "", "a@example.com"), new ImportRow("B", "", "b@example.com"),
                new ImportRow("C", "", "c@example.com")), owner);

        assertEquals(1, r.added());
        assertEquals(2, r.alreadyInCampaign());
    }

    @Test
    void anAddressThatIsAVisibleContactJoinsAsThatContact() {
        Contact crm = new Contact();
        crm.setId(UUID.randomUUID());
        crm.setEmail("cy@example.com");
        Contact hidden = new Contact();
        hidden.setId(UUID.randomUUID());
        hidden.setEmail("hid@example.com");
        when(contactRepository.findByEmailLowerIn(any())).thenReturn(List.of(crm, hidden));
        when(access.canViewContact(owner, hidden)).thenReturn(false);

        ImportResult r = service.commit(campaign.getId(), List.of(
                new ImportRow("Cy", "", "cy@example.com"), new ImportRow("Hid", "", "hid@example.com")), owner);

        assertEquals(2, r.added());
        assertEquals(1, r.matchedCrmContacts());
        ArgumentCaptor<CampaignContact> saved = ArgumentCaptor.forClass(CampaignContact.class);
        verify(members, times(2)).save(saved.capture());
        assertEquals(crm, saved.getAllValues().get(0).getContact());
        assertNull(saved.getAllValues().get(0).getEmail());
        assertNull(saved.getAllValues().get(1).getContact(), "a contact the user cannot see is not exposed or linked");
        assertEquals("hid@example.com", saved.getAllValues().get(1).getEmail());
    }

    @Test
    void peopleAddedToARunningJourneyStartRightAway() {
        campaign.setStatus(CampaignStatus.ACTIVE);
        JourneyDefinition j = new JourneyDefinition();
        JourneyDefinition.Step s = new JourneyDefinition.Step();
        s.setType(JourneyDefinition.StepType.END);
        j.setSteps(new ArrayList<>(List.of(s)));
        campaign.setJourney(j);

        service.commit(campaign.getId(), List.of(new ImportRow("A", "", "a@example.com")), owner);

        ArgumentCaptor<CampaignContact> saved = ArgumentCaptor.forClass(CampaignContact.class);
        verify(members).save(saved.capture());
        assertEquals(CampaignContact.JourneyStatus.ACTIVE, saved.getValue().getJourneyStatus());
        assertNotNull(saved.getValue().getNextRunAt());
    }

    // ─── Add everyone a list shows ─────────────────────────────────────────────

    private Contact crmContact(String email) {
        Contact c = new Contact();
        c.setId(UUID.randomUUID());
        c.setEmail(email);
        return c;
    }

    private void listShows(Contact... found) {
        when(contactService.getForExport(any(), any(), any(), any(), any(), any(), any(), anyString(), anyString(), any()))
                .thenReturn(List.of(found));
    }

    @Test
    void addMatchingAddsWhatTheListShowsAndCountsTheRest() {
        Contact fresh = crmContact("fresh@example.com");
        Contact already = crmContact("already@example.com");
        Contact sameAddress = crmContact("Uploaded@Example.com");
        Contact noEmail = crmContact(" ");
        listShows(fresh, already, sameAddress, noEmail);
        when(members.findExistingContactIds(eq(campaign.getId()), any())).thenReturn(List.of(already.getId()));
        when(members.findImportedEmails(campaign.getId())).thenReturn(List.of("uploaded@example.com"));

        AddContactsResult r = service.addMatching(campaign.getId(),
                new AddMatchingRequest(" ash ", null, "Customer", "", null, null, UUID.randomUUID()), owner);

        assertEquals(1, r.added());
        assertEquals(2, r.alreadyInCampaign(), "a contact already in, and one whose address an uploaded person already has");
        assertEquals(1, r.skipped(), "no email address");
        ArgumentCaptor<CampaignContact> saved = ArgumentCaptor.forClass(CampaignContact.class);
        verify(members).save(saved.capture());
        assertEquals(fresh, saved.getValue().getContact());
        assertEquals(owner, saved.getValue().getAddedBy());
    }

    @Test
    void addMatchingPassesTheSearchFiltersAndViewToTheContactsQuery() {
        listShows();
        UUID view = UUID.randomUUID();

        service.addMatching(campaign.getId(), new AddMatchingRequest(" ash ", null, "Customer", " ", "unassigned", null, view), owner);

        verify(contactService).getForExport(eq("ash"), isNull(), eq("Customer"), isNull(), eq("unassigned"), isNull(),
                eq(view), anyString(), anyString(), eq(owner));
    }

    @Test
    void addMatchingRefusesAnAudienceTooBigToAddAtOnce() {
        Contact[] many = new Contact[AudienceCsvParser.MAX_ROWS + 1];
        for (int i = 0; i < many.length; i++) many[i] = crmContact("p" + i + "@example.com");
        listShows(many);

        IllegalArgumentException e = assertThrows(IllegalArgumentException.class,
                () -> service.addMatching(campaign.getId(), new AddMatchingRequest(null, null, null, null, null, null, null), owner));
        assertTrue(e.getMessage().contains("Narrow the filters"));
        verify(members, never()).save(any());
    }

    @Test
    void addMatchingStartsRunningJourneysAndNeedsAnEditableCampaign() {
        campaign.setStatus(CampaignStatus.ACTIVE);
        JourneyDefinition j = new JourneyDefinition();
        JourneyDefinition.Step end = new JourneyDefinition.Step();
        end.setType(JourneyDefinition.StepType.END);
        j.setSteps(new ArrayList<>(List.of(end)));
        campaign.setJourney(j);
        listShows(crmContact("a@example.com"));

        service.addMatching(campaign.getId(), null, owner);

        ArgumentCaptor<CampaignContact> saved = ArgumentCaptor.forClass(CampaignContact.class);
        verify(members).save(saved.capture());
        assertEquals(CampaignContact.JourneyStatus.ACTIVE, saved.getValue().getJourneyStatus());

        when(campaigns.findForEdit(campaign.getId(), owner)).thenThrow(new ForbiddenException("Only the owner."));
        assertThrows(ForbiddenException.class, () -> service.addMatching(campaign.getId(), null, owner));
    }

    @Test
    void commitNeedsPeopleAndAReasonableNumberOfThem() {
        assertThrows(IllegalArgumentException.class, () -> service.commit(campaign.getId(), List.of(), owner));
        assertThrows(IllegalArgumentException.class, () -> service.commit(campaign.getId(), null, owner));
        List<ImportRow> tooMany = new ArrayList<>();
        for (int i = 0; i <= AudienceCsvParser.MAX_ROWS; i++) tooMany.add(new ImportRow("A", "", "p" + i + "@example.com"));
        assertThrows(IllegalArgumentException.class, () -> service.commit(campaign.getId(), tooMany, owner));
    }
}
