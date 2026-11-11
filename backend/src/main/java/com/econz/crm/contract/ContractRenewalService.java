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

import java.util.List;
import java.util.Map;
import java.util.Optional;

/**
 * What follows a completed order: the Deal for the next term, owned by the company's renewal manager.
 *
 * <ul>
 *   <li>One renewal Deal per order and customer domain, never twice (the order remembers its renewal Deal).</li>
 *   <li>Name, amount (the order's ACV), currency and close date (the end of the term) come from the order.</li>
 *   <li>Owner: the company's renewal manager, else its account manager, else the contract owner.</li>
 *   <li>A Deal needs a contact. The customer's signing authority is used: the CRM contact chosen on the order, a
 *       contact with the same email address, or a new contact made from the details typed on the order. If the email
 *       already belongs to a contact of another company, no Deal is made and the reason is recorded.</li>
 * </ul>
 * Works as the system, not as the person who completed the order: the Deal is created even though RevOps may not hold
 * deal.create.
 */
@Service
@RequiredArgsConstructor
public class ContractRenewalService {

    static final String DEAL_TYPE = "Existing Business";
    static final String FIRST_STAGE = "Lead";

    /** deal is null when nothing was created; reason says why (null when the order simply has no renewal). */
    public record Result(Deal deal, boolean contactCreated, String reason) {
        static Result notApplicable() { return new Result(null, false, null); }
        static Result skipped(String reason) { return new Result(null, false, reason); }
    }

    private final ContractSupportRepositories.AccountTeam accountTeam;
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

    /** Who owns the renewal Deal: renewal manager, else account manager, else the contract owner. */
    public User renewalOwner(Contract c) {
        return pick(c, List.of(AccountTeamRole.RENEWAL_MANAGER, AccountTeamRole.ACCOUNT_MANAGER));
    }

    private User pick(Contract c, List<AccountTeamRole> order) {
        List<CompanyAccountTeamMember> team = accountTeam.findByCompanyId(c.getCompany().getId());
        for (AccountTeamRole role : order) {
            for (CompanyAccountTeamMember m : team) {
                if (m.getRole() == role && m.getUser() != null && m.getUser().isActive()) return m.getUser();
            }
        }
        return c.getOwner();
    }

    /** Creates the renewal Deal for a completed order. Safe to call again: it does nothing the second time. */
    public Result createRenewal(Contract c, User actor) {
        if (c.getKind() != ContractKind.ORDER || c.getDomain() == null) return Result.notApplicable();
        if (c.getRenewalDealId() != null) return Result.notApplicable();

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

        String domain = c.getDomain().getDomain();
        int year = c.getEndDate() != null ? c.getEndDate().getYear() : java.time.LocalDate.now().getYear() + 1;
        Deal deal = Deal.builder()
                .dealName(c.getCustomerName() + " - " + domain + " renewal " + year)
                .company(c.getCompany())
                .amount(c.getAcv() != null ? c.getAcv() : c.getTotalValue())
                .dealStage(FIRST_STAGE)
                .closeDate(c.getEndDate())
                .dealOwner(owner)
                .dealType(DEAL_TYPE)
                .currency(c.getCurrency().name())
                .description("Renewal of " + c.getContractNumber() + " for " + domain + ". Created automatically when the order was completed.")
                .createdBy(actor)
                .build();
        deal.getDealContacts().add(DealContact.builder().deal(deal).contact(contact)
                .id(new DealContactId(deal.getId(), contact.getId())).build());
        Deal saved = dealRepository.save(deal);
        ownershipService.recordInitialOwnership("DEAL", saved.getId(), owner, actor);
        c.setRenewalDealId(saved.getId());

        notifications.notify(owner, actor, NotificationService.Draft.of(NotificationType.NEW_DEAL, "DEAL",
                "Renewal deal assigned to you",
                "Renewal for " + c.getCustomerName() + " (" + domain + ") is due " + c.getEndDate() + ". It was created from " + c.getContractNumber() + ".",
                saved.getId(), saved.getDealName(), NotificationService.linkFor("DEAL", saved.getId())));
        outbox.appendEvent(CrmEventType.DEAL_CREATED, "DEAL", saved.getId(), actor.getId(),
                Map.of("dealName", saved.getDealName(), "companyId", c.getCompany().getId().toString()));
        audit.log(actor, "DEAL_CREATED", "DEAL", saved.getId(),
                "Renewal deal created from " + c.getContractNumber() + ": " + saved.getDealName(), null,
                Map.of("contract", c.getContractNumber(), "ownerId", owner.getId().toString()), null);
        return new Result(saved, created, null);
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
                "Contact created from the signing authority of " + c.getContractNumber() + ": " + first + " " + last + " (" + email + ")",
                null, Map.of("email", email), null);
        return contact;
    }
}
