package com.econz.crm.campaign;

import com.econz.crm.access.RecordAccessService;
import com.econz.crm.campaign.CampaignDtos.*;
import com.econz.crm.contact.Contact;
import com.econz.crm.contact.ContactRepository;
import com.econz.crm.contact.ContactService;
import com.econz.crm.user.User;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.transaction.support.TransactionTemplate;

import java.time.LocalDateTime;
import java.time.ZoneOffset;
import java.util.*;

/**
 * Builds a campaign's audience from an uploaded list of people (first name, last name, email), who need not be CRM
 * contacts.
 *
 * Two steps. {@link #preview} reads the file and checks every address, changing nothing, so the user can see what is
 * wrong and where. {@link #commit} then adds the people the user chose to keep. An address that is already a CRM
 * contact the user can see joins as that contact, so it is never in the CRM twice and its emails stay on its timeline.
 */
@Service
@RequiredArgsConstructor
public class CampaignAudienceImportService {

    private final CampaignService campaigns;
    private final CampaignContactRepository memberRepository;
    private final ContactRepository contactRepository;
    private final EmailSuppressionRepository suppressionRepository;
    private final RecordAccessService recordAccessService;
    private final EmailAddressChecker checker;
    private final DomainLookup domains;
    private final PlatformTransactionManager txManager;
    private final ContactService contactService;

    // ─── Check ─────────────────────────────────────────────────────────────────

    /** What the database says about the file's addresses; read in one short transaction, before any slow lookup. */
    private record Prepared(List<String> fileProblems, List<AudienceCsvParser.Row> rows,
                            Map<String, EmailAddressChecker.Result> syntax, Set<String> inAudience,
                            Set<String> unsubscribed, Map<String, Contact> crm, Set<String> domainsToCheck) {}

    public ImportPreview preview(UUID campaignId, String csv, User user) {
        Prepared p = new TransactionTemplate(txManager).execute(s -> prepare(campaignId, csv, user));
        if (!p.fileProblems().isEmpty()) {
            return new ImportPreview(0, 0, 0, 0, 0, 0, 0, 0, p.fileProblems(), List.of());
        }
        // The internet lookup can take seconds and holds no database connection.
        Map<String, DomainLookup.Mail> mail = p.domainsToCheck().isEmpty() ? Map.of() : domains.lookup(p.domainsToCheck());
        return classify(p, mail);
    }

    private Prepared prepare(UUID campaignId, String csv, User user) {
        Campaign campaign = campaigns.findForEdit(campaignId, user);
        AudienceCsvParser.Parsed parsed = AudienceCsvParser.parse(csv);
        if (!parsed.problems().isEmpty()) {
            return new Prepared(parsed.problems(), List.of(), Map.of(), Set.of(), Set.of(), Map.of(), Set.of());
        }
        List<AudienceCsvParser.Row> rows = parsed.rows();

        Set<String> inAudience = audienceAddresses(campaign.getId());
        Set<String> addresses = new LinkedHashSet<>();
        Map<String, EmailAddressChecker.Result> syntax = new HashMap<>();
        for (AudienceCsvParser.Row r : rows) {
            EmailAddressChecker.Result res = checker.check(r.email());
            syntax.put(r.email(), res);
            if (res.verdict() != EmailAddressChecker.Verdict.INVALID) addresses.add(r.email().toLowerCase(Locale.ROOT));
        }
        Set<String> unsubscribed = addresses.isEmpty() ? Set.of() : new HashSet<>(suppressionRepository.findSuppressed(addresses));
        Map<String, Contact> crm = visibleContactsByEmail(addresses, user);

        // A domain is looked up once, however many people share it. Typos and known addresses are not looked up.
        Set<String> domainsToCheck = new LinkedHashSet<>();
        for (AudienceCsvParser.Row r : rows) {
            String address = r.email().toLowerCase(Locale.ROOT);
            if (syntax.get(r.email()).verdict() == EmailAddressChecker.Verdict.OK
                    && !crm.containsKey(address) && !inAudience.contains(address) && !unsubscribed.contains(address)) {
                domainsToCheck.add(address.substring(address.indexOf('@') + 1));
            }
        }
        return new Prepared(List.of(), rows, syntax, inAudience, unsubscribed, crm, domainsToCheck);
    }

    private ImportPreview classify(Prepared p, Map<String, DomainLookup.Mail> mail) {
        List<ImportCheckedRow> out = new ArrayList<>();
        Set<String> seen = new HashSet<>();
        int ok = 0, crmCount = 0, typos = 0, invalid = 0, duplicates = 0, already = 0, gone = 0;
        for (AudienceCsvParser.Row r : p.rows()) {
            List<ImportIssue> issues = new ArrayList<>();
            EmailAddressChecker.Result res = p.syntax().get(r.email());
            String address = r.email().toLowerCase(Locale.ROOT);
            String domain = address.contains("@") ? address.substring(address.indexOf('@') + 1) : "";
            String status;
            String suggestion = null;

            if (res.verdict() == EmailAddressChecker.Verdict.INVALID) {
                status = "INVALID";
                issues.add(new ImportIssue("EMAIL", "ERROR", res.message()));
            } else if (res.verdict() == EmailAddressChecker.Verdict.TYPO) {
                status = "TYPO";
                suggestion = res.suggestion();
                issues.add(new ImportIssue("EMAIL", "ERROR", res.message() + " Did you mean " + suggestion + "?"));
            } else if (!seen.add(address)) {
                status = "DUPLICATE";
                issues.add(new ImportIssue("EMAIL", "ERROR", "The same address appears earlier in the file."));
            } else if (p.inAudience().contains(address)) {
                status = "ALREADY_IN_AUDIENCE";
                issues.add(new ImportIssue("EMAIL", "INFO", "Already in the audience of this campaign."));
            } else if (p.unsubscribed().contains(address)) {
                status = "UNSUBSCRIBED";
                issues.add(new ImportIssue("EMAIL", "ERROR", "This address has unsubscribed from campaign emails."));
            } else if (p.crm().containsKey(address)) {
                status = "CRM_CONTACT";
                issues.add(new ImportIssue("EMAIL", "INFO", "Already a CRM contact (" + displayName(p.crm().get(address))
                        + "). Added as that contact."));
            } else {
                DomainLookup.Mail m = mail.getOrDefault(domain, DomainLookup.Mail.UNKNOWN);
                if (m == DomainLookup.Mail.NO_DOMAIN) {
                    status = "NO_MAIL_SERVER";
                    issues.add(new ImportIssue("EMAIL", "ERROR", "The domain \"" + domain + "\" does not exist."));
                } else if (m == DomainLookup.Mail.NO_MAIL_SERVER) {
                    status = "NO_MAIL_SERVER";
                    issues.add(new ImportIssue("EMAIL", "ERROR", "The domain \"" + domain + "\" cannot receive email."));
                } else {
                    status = "OK";
                }
            }

            boolean usable = status.equals("OK") || status.equals("CRM_CONTACT");
            if (usable && r.firstName().isEmpty()) {
                issues.add(new ImportIssue("FIRST_NAME", "WARNING",
                        "No first name: the email will greet this person with \"there\"."));
            }
            switch (status) {
                case "OK" -> ok++;
                case "CRM_CONTACT" -> crmCount++;
                case "TYPO" -> typos++;
                case "DUPLICATE" -> duplicates++;
                case "ALREADY_IN_AUDIENCE" -> already++;
                case "UNSUBSCRIBED" -> gone++;
                default -> invalid++; // INVALID, NO_MAIL_SERVER
            }
            out.add(new ImportCheckedRow(r.number(), r.firstName(), r.lastName(), r.email(), status, usable,
                    suggestion, issues));
        }
        return new ImportPreview(out.size(), ok, crmCount, typos, invalid, duplicates, already, gone, List.of(), out);
    }

    // ─── Add ───────────────────────────────────────────────────────────────────

    @Transactional
    public ImportResult commit(UUID campaignId, List<ImportRow> rows, User user) {
        Campaign campaign = campaigns.findForEdit(campaignId, user);
        if (rows == null || rows.isEmpty()) throw new IllegalArgumentException("Select at least one person to add.");
        if (rows.size() > AudienceCsvParser.MAX_ROWS) {
            throw new IllegalArgumentException("Add at most " + AudienceCsvParser.MAX_ROWS + " people at a time.");
        }

        Set<String> inAudience = audienceAddresses(campaign.getId());

        // Only well-formed, de-duplicated addresses go on; the browser's word is not taken for it.
        LinkedHashMap<String, ImportRow> wanted = new LinkedHashMap<>();
        int skipped = 0;
        for (ImportRow row : rows) {
            String email = row == null || row.email() == null ? "" : row.email().trim();
            if (checker.check(email).verdict() == EmailAddressChecker.Verdict.INVALID) { skipped++; continue; }
            if (wanted.putIfAbsent(email.toLowerCase(Locale.ROOT), row) != null) skipped++;
        }
        Map<String, Contact> crm = visibleContactsByEmail(wanted.keySet(), user);

        boolean startJourney = campaign.getStatus() == CampaignStatus.ACTIVE && CampaignJourneyService.hasJourney(campaign);
        int added = 0, matched = 0, already = 0;
        for (Map.Entry<String, ImportRow> e : wanted.entrySet()) {
            String address = e.getKey();
            if (inAudience.contains(address)) { already++; continue; }
            CampaignContact member = new CampaignContact();
            member.setCampaign(campaign);
            member.setAddedBy(user);
            Contact contact = crm.get(address);
            if (contact != null) {
                member.setContact(contact);
                matched++;
            } else {
                member.setEmail(address);
                member.setFirstName(emptyToNull(AudienceCsvParser.name(e.getValue().firstName())));
                member.setLastName(emptyToNull(AudienceCsvParser.name(e.getValue().lastName())));
            }
            if (startJourney) {
                member.setJourneyStatus(CampaignContact.JourneyStatus.ACTIVE);
                member.setNextRunAt(LocalDateTime.now(ZoneOffset.UTC));
            }
            memberRepository.save(member);
            added++;
        }
        return new ImportResult(added, matched, already, skipped);
    }

    // ─── Add everyone a list shows ─────────────────────────────────────────────

    /**
     * Adds every contact the user's Contacts list would show for this search, these filters and this saved view.
     * The query is the Contacts page's own (visibility included), so a contact the user cannot see is never added.
     * Contacts without an email address, and people already in the audience, are counted and left out.
     */
    @Transactional
    public AddContactsResult addMatching(UUID campaignId, AddMatchingRequest req, User user) {
        Campaign campaign = campaigns.findForEdit(campaignId, user);
        AddMatchingRequest r = req == null ? new AddMatchingRequest(null, null, null, null, null, null, null) : req;
        List<Contact> matches = contactService.getForExport(blankToNull(r.search()), r.companyId(),
                blankToNull(r.lifecycleStage()), blankToNull(r.leadStatus()), blankToNull(r.ownerId()),
                blankToNull(r.teamId()), r.viewId(), "createdAt", "desc", user);
        if (matches.size() > AudienceCsvParser.MAX_ROWS) {
            throw new IllegalArgumentException(matches.size() + " contacts match. Narrow the filters to at most "
                    + AudienceCsvParser.MAX_ROWS + " and try again.");
        }

        Set<String> inAudience = audienceAddresses(campaign.getId());
        Set<UUID> memberIds = matches.isEmpty() ? Set.of()
                : new HashSet<>(memberRepository.findExistingContactIds(campaign.getId(), matches.stream().map(Contact::getId).toList()));
        boolean startJourney = campaign.getStatus() == CampaignStatus.ACTIVE && CampaignJourneyService.hasJourney(campaign);
        int added = 0, already = 0, skipped = 0;
        for (Contact c : matches) {
            String address = CampaignSendService.normalize(c.getEmail());
            if (address == null) { skipped++; continue; }
            if (memberIds.contains(c.getId()) || inAudience.contains(address)) { already++; continue; }
            CampaignContact member = new CampaignContact();
            member.setCampaign(campaign);
            member.setAddedBy(user);
            member.setContact(c);
            if (startJourney) {
                member.setJourneyStatus(CampaignContact.JourneyStatus.ACTIVE);
                member.setNextRunAt(LocalDateTime.now(ZoneOffset.UTC));
            }
            memberRepository.save(member);
            inAudience.add(address);
            added++;
        }
        return new AddContactsResult(added, already, skipped);
    }

    private static String blankToNull(String s) {
        return s == null || s.isBlank() ? null : s.trim();
    }

    // ─── Helpers ───────────────────────────────────────────────────────────────

    /** Every address already in the audience, uploaded or CRM contact, lower-cased. */
    private Set<String> audienceAddresses(UUID campaignId) {
        Set<String> out = new HashSet<>(memberRepository.findImportedEmails(campaignId));
        memberRepository.findContactEmails(campaignId).forEach(e -> {
            String a = CampaignSendService.normalize(e);
            if (a != null) out.add(a);
        });
        return out;
    }

    /** CRM contacts, by lower-cased address, that the user is allowed to see. */
    private Map<String, Contact> visibleContactsByEmail(Collection<String> addresses, User user) {
        Map<String, Contact> out = new HashMap<>();
        if (addresses.isEmpty()) return out;
        for (Contact c : contactRepository.findByEmailLowerIn(addresses)) {
            String a = CampaignSendService.normalize(c.getEmail());
            if (a != null && !out.containsKey(a) && recordAccessService.canViewContact(user, c)) out.put(a, c);
        }
        return out;
    }

    private static String displayName(Contact c) {
        String name = ((c.getFirstName() == null ? "" : c.getFirstName()) + " "
                + (c.getLastName() == null ? "" : c.getLastName())).trim();
        return name.isEmpty() ? c.getEmail() : name;
    }

    private static String emptyToNull(String s) {
        return s == null || s.isBlank() ? null : s;
    }
}
