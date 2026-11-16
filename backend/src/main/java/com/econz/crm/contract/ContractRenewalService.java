package com.econz.crm.contract;

import com.econz.crm.audit.AuditLogService;
import com.econz.crm.contact.Contact;
import com.econz.crm.contact.ContactRepository;
import com.econz.crm.deal.Deal;
import com.econz.crm.deal.DealContact;
import com.econz.crm.deal.DealContactId;
import com.econz.crm.deal.DealRepository;
import com.econz.crm.event.CrmEventType;
import com.econz.crm.notification.NotificationService;
import com.econz.crm.notification.NotificationType;
import com.econz.crm.outbox.OutboxService;
import com.econz.crm.ownership.OwnershipService;
import com.econz.crm.user.User;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;

import java.math.BigDecimal;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.UUID;

/**
 * What follows a completed order: a Deal for the next term of each recurring product line, owned by the company's renewal
 * manager.
 *
 * <ul>
 *   <li>One renewal Deal per product line, never twice (the line remembers its renewal Deal). One-time lines and lines
 *       without a domain or a renewal date have none.</li>
 *   <li>Name (customer, domain, product and year), amount (the line's annual value), currency and close date (the line's
 *       renewal date) come from the line.</li>
 *   <li>Owner: the company's renewal manager, else its account manager, else the contract owner.</li>
 *   <li>A Deal needs a contact. The customer's signing authority is used: the CRM contact chosen on the order, a
 *       contact with the same email address, or a new contact made from the details typed on the order. If the email
 *       already belongs to a contact of another company, no Deal is made and the reason is recorded.</li>
 * </ul>
 * Works as the system, not as the person who completed the order: the Deals are created even though RevOps may not hold
 * deal.create.
 */
@Service
@RequiredArgsConstructor
public class ContractRenewalService {

    static final String DEAL_TYPE = "Existing Business";
    static final String FIRST_STAGE = "Lead";

    /** deals is empty when nothing was created; reason says why (null when the order simply has no renewals). */
    public record Result(List<Deal> deals, boolean contactCreated, String reason) {
        static Result notApplicable() { return new Result(List.of(), false, null); }
        static Result skipped(String reason) { return new Result(List.of(), false, reason); }
    }

    private final CompanyAccountTeamRepository accountTeam;
    private final ContactRepository contactRepository;
    private final DealRepository dealRepository;
    private final OwnershipService ownershipService;
    private final NotificationService notifications;
    private final OutboxService outbox;
    private final AuditLogService audit;

    /** The person who looks after this contract: the renewal manager for renewals, otherwise the account manager. */
    public User managerFor(Contract c) {
        boolean renewal = "RENEWAL".equalsIgnoreCase(c.getDealType());
        return pick(c, renewal
                ? List.of(AccountTeamRole.RENEWAL_MANAGER, AccountTeamRole.ACCOUNT_MANAGER)
                : List.of(AccountTeamRole.ACCOUNT_MANAGER, AccountTeamRole.RENEWAL_MANAGER));
    }

    /** True when the user is the company's account manager or renewal manager. */
    public boolean isManager(Contract c, User user) {
        if (user == null || c.getCompany() == null) return false;
        for (CompanyAccountTeamMember m : accountTeam.findByCompanyId(c.getCompany().getId())) {
            boolean managerRole = m.getRole() == AccountTeamRole.ACCOUNT_MANAGER || m.getRole() == AccountTeamRole.RENEWAL_MANAGER;
            if (managerRole && m.getUser() != null && m.getUser().getId().equals(user.getId())) return true;
        }
        return false;
    }

    /**
     * The person whose approval comes before RevOps: the company's renewal manager for a Renewal contract, otherwise its
     * account manager. Null when none is set (or the person is no longer active); the contract then goes straight to RevOps.
     */
    public User approvalManager(Contract c) {
        if (c.getCompany() == null) return null;
        AccountTeamRole role = "RENEWAL".equalsIgnoreCase(c.getDealType()) ? AccountTeamRole.RENEWAL_MANAGER : AccountTeamRole.ACCOUNT_MANAGER;
        for (CompanyAccountTeamMember m : accountTeam.findByCompanyId(c.getCompany().getId())) {
            if (m.getRole() == role && m.getUser() != null) return m.getUser();
        }
        return null;
    }

    /** What to tell the person preparing a contract when its company has nobody to approve it first. */
    public String missingManagerWarning(Contract c) {
        if (approvalManager(c) != null) return null;
        boolean renewal = "RENEWAL".equalsIgnoreCase(c.getDealType());
        String who = renewal ? "renewal manager" : "account manager";
        return "This company has no " + who + ", so this " + (c.getKind() == ContractKind.NDA ? "NDA" : "order")
                + " goes straight to RevOps for approval. Add a " + who + " on the company page to have them approve it first.";
    }

    /** Who owns the renewal Deal: renewal manager, else account manager, else the contract owner. */
    public User renewalOwner(Contract c) {
        return pick(c, List.of(AccountTeamRole.RENEWAL_MANAGER, AccountTeamRole.ACCOUNT_MANAGER));
    }

    /** The company's renewal manager, else its account manager (active people only); null when there is neither. */
    public User renewalOwnerOf(UUID companyId) {
        List<CompanyAccountTeamMember> team = accountTeam.findByCompanyId(companyId);
        for (AccountTeamRole role : List.of(AccountTeamRole.RENEWAL_MANAGER, AccountTeamRole.ACCOUNT_MANAGER)) {
            for (CompanyAccountTeamMember m : team) {
                if (m.getRole() == role && m.getUser() != null) return m.getUser();
            }
        }
        return null;
    }

    private User pick(Contract c, List<AccountTeamRole> order) {
        List<CompanyAccountTeamMember> team = accountTeam.findByCompanyId(c.getCompany().getId());
        for (AccountTeamRole role : order) {
            for (CompanyAccountTeamMember m : team) {
                if (m.getRole() == role && m.getUser() != null) return m.getUser();
            }
        }
        return c.getOwner();
    }

    private static final java.util.regex.Pattern EMAIL = java.util.regex.Pattern.compile("^[^\\s@,;]+@[^\\s@,;]+\\.[^\\s@,;]+$");

    /**
     * The customer's signing authority is typed in by hand (no CRM contact chosen): the CRM contact is made right away, so the
     * person exists in the CRM as soon as the order is saved. A contact of the company with the same email is linked instead
     * of duplicated. Nothing happens until there is a name and a valid email (a draft can be saved half done). An email that
     * belongs to a contact of another company is refused with a clear message.
     *
     * @return the contact the contract is now linked to, or null when there was not enough to make one yet
     */
    public Contact ensureSignatoryContact(Contract c, User actor) {
        if (c.getSignatoryContact() != null || c.getCompany() == null) return c.getSignatoryContact();
        String email = c.getSignatoryEmail() == null ? "" : c.getSignatoryEmail().trim().toLowerCase();
        String name = c.getSignatoryName() == null ? "" : c.getSignatoryName().trim();
        if (email.isEmpty() || name.isEmpty() || !EMAIL.matcher(email).matches()) return null;
        Optional<Contact> existing = contactRepository.findByEmailIgnoreCase(email);
        Contact contact;
        if (existing.isPresent()) {
            contact = existing.get();
            if (contact.getCompany() == null || !contact.getCompany().getId().equals(c.getCompany().getId())) {
                throw new IllegalArgumentException(email + " already belongs to a contact of another company. Use a different email address, "
                        + "or pick the contact from this company's list.");
            }
        } else {
            contact = newContact(c, email, c.getOwner() != null ? c.getOwner() : actor, actor);
            c.setSignatoryContactCreated(true);
        }
        c.setSignatoryContact(contact);
        return contact;
    }

    /** Creates the renewal Deals for a completed order. Safe to call again: lines that already have one are skipped. */
    public Result createRenewals(Contract c, User actor) {
        if (c.getKind() != ContractKind.ORDER) return Result.notApplicable();
        List<ContractLineItem> due = c.getLineItems().stream()
                .filter(l -> l.getSubscriptionPlan().recurring() && l.getDomain() != null && l.getRenewalDate() != null && l.getRenewalDealId() == null)
                .toList();
        if (due.isEmpty()) return Result.notApplicable();

        User owner = renewalOwner(c);
        Contact contact = c.getSignatoryContact();
        boolean created = false;
        if (contact == null) {
            String email = c.getSignatoryEmail() == null ? "" : c.getSignatoryEmail().trim().toLowerCase();
            if (email.isEmpty()) return Result.skipped("the customer signing authority has no email address");
            Optional<Contact> existing = contactRepository.findByEmailIgnoreCase(email);
            if (existing.isPresent()) {
                contact = existing.get();
                if (contact.getCompany() == null || !contact.getCompany().getId().equals(c.getCompany().getId())) {
                    return Result.skipped(email + " already belongs to a contact of another company");
                }
            } else {
                contact = newContact(c, email, owner, actor);
                created = true;
            }
            c.setSignatoryContact(contact);
        }

        List<Deal> deals = new ArrayList<>();
        for (ContractLineItem l : due) deals.add(renewalDeal(c, l, contact, owner, actor));
        return new Result(deals, created, null);
    }

    private Deal renewalDeal(Contract c, ContractLineItem l, Contact contact, User owner, User actor) {
        String domain = l.getDomain().getDomain();
        int year = l.getRenewalDate().getYear();
        BigDecimal annual = LinePricing.acv(l.getSubscriptionPlan(), l.getLineTotal());
        Deal deal = Deal.builder()
                .dealName(c.getCustomerName() + " - " + domain + " - " + l.getProductName() + " renewal " + year)
                .company(c.getCompany())
                .amount(annual)
                .dealStage(FIRST_STAGE)
                .closeDate(l.getRenewalDate())
                .dealOwner(owner)
                .dealType(DEAL_TYPE)
                .currency(c.getCurrency().name())
                .description("Renewal of " + l.getProductName() + " for " + domain + " (" + c.getContractNumber() + "). Created automatically when the order was completed.")
                .createdBy(actor)
                .build();
        deal.getDealContacts().add(DealContact.builder().deal(deal).contact(contact)
                .id(new DealContactId(deal.getId(), contact.getId())).build());
        Deal saved = dealRepository.save(deal);
        ownershipService.recordInitialOwnership("DEAL", saved.getId(), owner, actor);
        l.setRenewalDealId(saved.getId());
        if (c.getRenewalDealId() == null) c.setRenewalDealId(saved.getId());

        notifications.notify(owner, actor, NotificationService.Draft.of(NotificationType.NEW_DEAL, "DEAL",
                "Renewal deal assigned to you",
                "Renewal of " + l.getProductName() + " for " + c.getCustomerName() + " (" + domain + ") is due " + l.getRenewalDate().format(java.time.format.DateTimeFormatter.ofPattern("dd/MM/yyyy"))
                        + ". It was created from " + c.getContractNumber() + ".",
                saved.getId(), saved.getDealName(), NotificationService.linkFor("DEAL", saved.getId())));
        outbox.appendEvent(CrmEventType.DEAL_CREATED, "DEAL", saved.getId(), actor.getId(),
                Map.of("dealName", saved.getDealName(), "companyId", c.getCompany().getId().toString()));
        audit.log(actor, "DEAL_CREATED", "DEAL", saved.getId(),
                "Renewal deal created from " + c.getContractNumber() + ": " + saved.getDealName(), null,
                Map.of("contract", c.getContractNumber(), "ownerId", owner.getId().toString()), null);
        return saved;
    }

    private Contact newContact(Contract c, String email, User owner, User actor) {
        String name = c.getSignatoryName() == null ? "" : c.getSignatoryName().trim().replaceAll("\\s+", " ");
        int space = name.indexOf(' ');
        String first = name.isEmpty() ? email : (space < 0 ? name : name.substring(0, space));
        String last = space < 0 ? "-" : name.substring(space + 1);
        Contact contact = contactRepository.save(Contact.builder()
                .firstName(first)
                .lastName(last)
                .email(email)
                .phone(c.getSignatoryPhone())
                .jobTitle(c.getSignatoryDesignation())
                .address(c.getSignatoryAddress())
                .company(c.getCompany())
                .owner(owner)
                .createdBy(actor)
                .updatedBy(actor)
                .build());
        ownershipService.recordInitialOwnership("CONTACT", contact.getId(), owner, actor);
        outbox.appendEvent(CrmEventType.CONTACT_CREATED, "CONTACT", contact.getId(), actor.getId(),
                Map.of("email", email, "firstName", first, "lastName", last));
        audit.log(actor, "CONTACT_CREATED", "CONTACT", contact.getId(),
                "Contact created from the signing authority of " + (c.getContractNumber() == null ? "a new contract" : c.getContractNumber()) + ": " + first + " " + last + " (" + email + ")",
                null, Map.of("email", email), null);
        return contact;
    }
}
