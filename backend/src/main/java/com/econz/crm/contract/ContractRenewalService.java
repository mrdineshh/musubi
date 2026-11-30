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
    static final String PIPELINE = "Renewals";

    /** deals is empty when nothing was created; reason says why (null when the order simply has no renewals). */
    public record Result(List<Deal> deals, boolean contactCreated, String reason) {
        static Result notApplicable() { return new Result(List.of(), false, null); }
        static Result skipped(String reason) { return new Result(List.of(), false, reason); }
    }

    private final CompanyAccountTeamRepository accountTeam;
    private final ContactRepository contactRepository;
    private final com.econz.crm.contact.InternalContactPolicy internalContacts;
    private final DealRepository dealRepository;
    private final OwnershipService ownershipService;
    private final NotificationService notifications;
    private final OutboxService outbox;
    private final AuditLogService audit;
    private final org.springframework.context.ApplicationEventPublisher events;
    private final ContractRepository contracts;

    /** The person who looks after this contract: the company's account manager, otherwise the contract owner. */
    public User managerFor(Contract c) {
        User m = c.getCompany() == null ? null : accountManagerOf(c.getCompany().getId());
        return m != null && m.isActive() ? m : c.getOwner();
    }

    /** True when the user is the company's account manager. */
    public boolean isManager(Contract c, User user) {
        if (user == null || c.getCompany() == null) return false;
        User m = accountManagerOf(c.getCompany().getId());
        return m != null && m.getId().equals(user.getId());
    }

    /**
     * The person whose approval comes before RevOps: the company's account manager, for every contract (renewals included).
     * Null when none is set or the account is deactivated; the contract then goes straight to RevOps.
     */
    public User approvalManager(Contract c) {
        User m = c.getCompany() == null ? null : accountManagerOf(c.getCompany().getId());
        return m != null && m.isActive() ? m : null;
    }

    /** What to tell the person preparing a contract when its company has nobody to approve it first. */
    public String missingManagerWarning(Contract c) {
        if (approvalManager(c) != null) return null;
        return "This company has no account manager, so this " + (c.getKind() == ContractKind.NDA ? "NDA" : "order")
                + " goes straight to RevOps for approval. Add an account manager on the company page to have them approve it first.";
    }

    /** Who owns a renewal Deal: the company's account manager, otherwise the contract owner. */
    public User renewalOwner(Contract c) {
        return managerFor(c);
    }

    /** The company's account manager; null when it has none. */
    public User accountManagerOf(UUID companyId) {
        for (CompanyAccountTeamMember m : accountTeam.findByCompanyId(companyId)) {
            if (m.getRole() == AccountTeamRole.ACCOUNT_MANAGER && m.getUser() != null) return m.getUser();
        }
        return null;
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
        // Ground rule: the signing authority becomes a CRM contact, and an Econz team member can never be a contact.
        internalContacts.requireExternalSignatory(email);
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

    /** A renewal deal is made this many days before the renewal date. */
    public static final int RENEWAL_LEAD_DAYS = 60;

    /** Today's renewals for one completed order. */
    public Result createRenewals(Contract c, User actor) {
        return createRenewals(c, actor, java.time.LocalDate.now(java.time.ZoneOffset.UTC));
    }

    /**
     * Creates the renewal Deals that are due for a completed order: those of its renewal-enabled products whose renewal date is
     * within {@link #RENEWAL_LEAD_DAYS} days of {@code today}. Safe to call again: a product that already has a renewal deal is
     * skipped, and so is one whose domain has been marked lost.
     *
     * <p>One Deal per domain and renewal date: the products of one domain that renew on the same day share a renewal Deal, worth
     * their yearly total; a product on another domain, or renewing on another day, gets a Deal of its own. A lost domain then
     * closes its renewal deal alone. One-Time products and products with renewal turned off never get one.</p>
     */
    public Result createRenewals(Contract c, User actor, java.time.LocalDate today) {
        if (c.getKind() != ContractKind.ORDER) return Result.notApplicable();
        java.time.LocalDate cutoff = today.plusDays(RENEWAL_LEAD_DAYS);
        List<ContractLineItem> due = c.getLineItems().stream()
                .filter(l -> l.isRenewalEnabled() && l.getSubscriptionPlan().recurring() && l.getDomain() != null && l.getRenewalDate() != null
                        && l.getRenewalDealId() == null && !l.getRenewalDate().isAfter(cutoff)
                        && l.getDomain().getStatus() != CompanyDomain.Status.LOST)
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

        record Key(java.util.UUID domainId, java.time.LocalDate date) {}
        java.util.Map<Key, List<ContractLineItem>> groups = new java.util.TreeMap<>(
                java.util.Comparator.comparing(Key::date).thenComparing(k -> k.domainId().toString()));
        for (ContractLineItem l : due) groups.computeIfAbsent(new Key(l.getDomain().getId(), l.getRenewalDate()), k -> new ArrayList<>()).add(l);
        List<Deal> deals = new ArrayList<>();
        for (List<ContractLineItem> group : groups.values()) deals.add(renewalDeal(c, group, contact, owner, actor));
        return new Result(deals, created, null);
    }

    /**
     * The daily job: makes the renewal deals that have come due for every completed order. Each renewal deal gets its draft
     * contract straight away (see DealDraftCreator), owned by the company's account manager.
     *
     * @return how many renewal deals were created
     */
    @org.springframework.transaction.annotation.Transactional
    public int createDueRenewalDeals() {
        java.time.LocalDate today = java.time.LocalDate.now(java.time.ZoneOffset.UTC);
        int created = 0;
        for (Contract c : contracts.findCompletedWithRenewalsDue(today.plusDays(RENEWAL_LEAD_DAYS))) {
            User actor = c.getSigningSender() != null ? c.getSigningSender() : c.getOwner();
            try {
                created += createRenewals(c, actor, today).deals().size();
                contracts.save(c);
            } catch (RuntimeException e) {
                org.slf4j.LoggerFactory.getLogger(ContractRenewalService.class)
                        .warn("[ContractRenewal] Could not make the renewal deals of {}: {}", c.getContractNumber(), e.getMessage());
            }
        }
        return created;
    }

    private static final java.time.format.DateTimeFormatter LONG_DATE = java.time.format.DateTimeFormatter.ofPattern("dd MMM yyyy", java.util.Locale.ENGLISH);

    private Deal renewalDeal(Contract c, List<ContractLineItem> group, Contact contact, User owner, User actor) {
        ContractLineItem first = group.get(0);
        java.time.LocalDate due = first.getRenewalDate();
        BigDecimal annual = group.stream().map(l -> LinePricing.acv(l.getSubscriptionPlan(), l.getLineTotal()))
                .reduce(BigDecimal.ZERO, BigDecimal::add);
        String what = group.stream().map(l -> l.getProductName() + " (" + l.getDomain().getDomain() + ")").collect(java.util.stream.Collectors.joining(", "));
        String name = group.size() == 1
                ? c.getCustomerName() + " - " + first.getDomain().getDomain() + " - " + first.getProductName() + " renewal " + due.getYear()
                : c.getCustomerName() + " - " + first.getDomain().getDomain() + " - renewal " + due.format(LONG_DATE);
        Deal deal = Deal.builder()
                .dealName(name)
                .company(c.getCompany())
                .amount(annual)
                .pipeline(PIPELINE)
                .dealStage(FIRST_STAGE)
                .closeDate(due)
                .dealOwner(owner)
                .dealType(DEAL_TYPE)
                .currency(c.getCurrency().name())
                .description("Renewal of " + what + " (" + c.getContractNumber() + "). Created automatically when the order was completed.")
                .createdBy(actor)
                .build();
        deal.getDealContacts().add(DealContact.builder().deal(deal).contact(contact)
                .id(new DealContactId(deal.getId(), contact.getId())).build());
        Deal saved = dealRepository.save(deal);
        ownershipService.recordInitialOwnership("DEAL", saved.getId(), owner, actor);
        for (ContractLineItem l : group) l.setRenewalDealId(saved.getId());
        if (c.getRenewalDealId() == null) c.setRenewalDealId(saved.getId());
        // like every new deal, a renewal deal gets its draft contract (made after this transaction commits)
        events.publishEvent(new com.econz.crm.deal.DealCreatedEvent(saved.getId(), actor != null ? actor.getId() : null));

        notifications.notify(owner, actor, NotificationService.Draft.of(NotificationType.NEW_DEAL, "DEAL",
                "Renewal deal assigned to you",
                "Renewal of " + (group.size() == 1 ? first.getProductName() + " for " + c.getCustomerName() + " (" + first.getDomain().getDomain() + ")"
                        : group.size() + " products for " + c.getCustomerName()) + " is due " + due.format(java.time.format.DateTimeFormatter.ofPattern("dd/MM/yyyy"))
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
