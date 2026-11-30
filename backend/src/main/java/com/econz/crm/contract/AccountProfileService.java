package com.econz.crm.contract;

import com.econz.crm.access.RecordAccessService;
import com.econz.crm.audit.AuditLogService;
import com.econz.crm.common.exception.DuplicateResourceException;
import com.econz.crm.common.exception.ForbiddenException;
import com.econz.crm.common.exception.ResourceNotFoundException;
import com.econz.crm.company.Company;
import com.econz.crm.company.CompanyRepository;
import com.econz.crm.contract.dto.ContractDtos.*;
import com.econz.crm.rbac.RbacService;
import com.econz.crm.user.User;
import com.econz.crm.user.UserRepository;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.util.*;

/**
 * A company's legal and tax details and its Econz account team (the account manager).
 * Anyone who can see the company can read them; changing them needs company.edit and edit access to the company.
 * A change applies to contracts made afterwards: existing contracts keep the copy they were made with.
 */
@Service
@RequiredArgsConstructor
public class AccountProfileService {

    private final CompanyAccountProfileRepository profiles;
    private final CompanyAccountTeamRepository team;
    private final CompanyDomainRepository domains;
    private final ContractLineItemRepository lines;
    private final com.econz.crm.deal.DealRepository deals;
    private final com.econz.crm.notification.NotificationService notifications;
    private final CompanyRepository companyRepository;
    private final UserRepository userRepository;
    private final RbacService rbac;
    private final RecordAccessService access;
    private final AuditLogService audit;
    private final ContractManagerFollowUp followUp;
    private final ContractRenewalService renewals;
    private final ContractService contractService;

    @Transactional(readOnly = true)
    public AccountProfileView get(UUID companyId, User actor) {
        Company company = requireViewable(companyId, actor);
        return view(company, actor);
    }

    @Transactional
    public AccountProfileView save(UUID companyId, AccountProfileRequest req, User actor) {
        Company company = requireEditable(companyId, actor);
        CompanyAccountProfile p = profiles.findById(companyId).orElseGet(() -> {
            CompanyAccountProfile n = new CompanyAccountProfile();
            n.setCompanyId(companyId);
            return n;
        });
        p.setLegalName(clean(req.legalName()));
        p.setShortName(clean(req.shortName()));
        applyTaxIds(p, req.gstNumber(), req.panNumber(), req.vatNumber());
        p.setTaxNotes(clean(req.taxNotes()));
        p.setLegalAddress(clean(req.legalAddress()));
        p.setIndustry(clean(req.industry()));
        p.setRegion(req.region());
        p.setDefaultCurrency(req.defaultCurrency());
        p.setDefaultVatPercent(req.defaultVatPercent());
        p.setUpdatedBy(actor);
        profiles.save(p);
        audit.log(actor, "COMPANY_ACCOUNT_PROFILE_UPDATED", "COMPANY", companyId,
                "Legal and tax details updated for " + company.getCompanyName(), null, null, null);
        return view(company, actor);
    }

    /**
     * Sets the GST, PAN and VAT numbers from the company form. Only these three change; the rest of the profile is left alone.
     * Blank values are ignored here: a number is cleared from the legal details panel.
     */
    @Transactional
    public void saveTaxIds(UUID companyId, String gst, String pan, String vat, User actor) {
        Company company = companyRepository.findById(companyId).orElseThrow(() -> ResourceNotFoundException.of("Company", "id", companyId));
        CompanyAccountProfile p = profiles.findById(companyId).orElseGet(() -> {
            CompanyAccountProfile n = new CompanyAccountProfile();
            n.setCompanyId(companyId);
            return n;
        });
        String newGst = TaxIds.normalize(gst) != null ? gst : p.getGstNumber();
        String newPan = TaxIds.normalize(pan) != null ? pan : p.getPanNumber();
        String newVat = clean(vat) != null ? vat : p.getVatNumber();
        boolean changes = !Objects.equals(TaxIds.normalize(newGst), p.getGstNumber())
                || !Objects.equals(TaxIds.normalize(newPan), p.getPanNumber())
                || !Objects.equals(clean(newVat), p.getVatNumber());
        // Tax numbers are account details: someone who may edit the company but is not its manager cannot change them here.
        if (changes && !canEdit(company, actor)) throw new ForbiddenException(ONLY_MANAGERS);
        applyTaxIds(p, newGst, newPan, newVat);
        p.setUpdatedBy(actor);
        profiles.save(p);
        audit.log(actor, "COMPANY_ACCOUNT_PROFILE_UPDATED", "COMPANY", companyId,
                "Tax numbers updated for " + company.getCompanyName(), null, null, null);
    }

    /** Stores the tax numbers in their clean form. A number that did not change is not re-checked, so old data never blocks an unrelated edit. */
    private void applyTaxIds(CompanyAccountProfile p, String gstRaw, String panRaw, String vatRaw) {
        String gst = TaxIds.normalize(gstRaw);
        String pan = TaxIds.normalize(panRaw);
        boolean gstChanged = gst != null && !gst.equals(p.getGstNumber());
        boolean panChanged = pan != null && !pan.equals(p.getPanNumber());
        if (gstChanged) {
            String problem = TaxIds.gstProblem(gst);
            if (problem != null) throw new IllegalArgumentException(problem);
        }
        if (panChanged) {
            String problem = TaxIds.panProblem(pan);
            if (problem != null) throw new IllegalArgumentException(problem);
        }
        if (gstChanged || panChanged) {
            String problem = TaxIds.mismatch(gst, pan);
            if (problem != null) throw new IllegalArgumentException(problem);
        }
        p.setGstNumber(gst);
        p.setPanNumber(pan);
        p.setVatNumber(clean(vatRaw));
    }

    @Transactional
    public AccountProfileView saveTeam(UUID companyId, AccountTeamRequest req, User actor) {
        Company company = requireEditable(companyId, actor);
        User previousManager = renewals.accountManagerOf(companyId);
        Map<String, UUID> wanted = req.members() == null ? Map.of() : req.members();
        // every company keeps an account manager: it can be changed, never emptied
        if (wanted.containsKey(AccountTeamRole.ACCOUNT_MANAGER.name()) && wanted.get(AccountTeamRole.ACCOUNT_MANAGER.name()) == null) {
            throw new IllegalArgumentException("A company must have an account manager. Choose one instead of removing it.");
        }
        for (AccountTeamRole role : AccountTeamRole.values()) {
            if (!wanted.containsKey(role.name())) continue;
            UUID userId = wanted.get(role.name());
            team.deleteByCompanyIdAndRole(companyId, role);
            team.flush();
            if (userId == null) continue;
            User user = userRepository.findById(userId)
                    .orElseThrow(() -> ResourceNotFoundException.of("User", "id", userId));
            // saving the team again with the same person stays possible after they are deactivated
            if (previousManager == null || !previousManager.getId().equals(user.getId())) user.requireActive();
            if (rbac.isMarketing(user)) {
                throw new IllegalArgumentException(user.getDisplayName() + " is in Marketing, and Marketing users cannot be an account manager.");
            }
            CompanyAccountTeamMember m = new CompanyAccountTeamMember();
            m.setCompanyId(companyId);
            m.setRole(role);
            m.setUser(user);
            m.setAssignedBy(actor);
            team.save(m);
        }
        audit.log(actor, "COMPANY_ACCOUNT_TEAM_UPDATED", "COMPANY", companyId,
                "Account team updated for " + company.getCompanyName(), null, null, null);
        // Contracts waiting for the manager follow the new team, and open renewal deals follow the account manager.
        followUp.teamChanged(companyId, previousManager, actor);
        return view(company, actor);
    }

    // ─── Domains ───────────────────────────────────────────────────────────────

    private static final java.util.regex.Pattern DOMAIN =
            java.util.regex.Pattern.compile("^[a-z0-9]([a-z0-9-]*[a-z0-9])?(\\.[a-z0-9]([a-z0-9-]*[a-z0-9])?)+$");

    /** ficknet.com from " https://www.FickNet.com/about ": no scheme, path or leading www, lower case. */
    static String normalizeDomain(String raw) {
        String d = raw == null ? "" : raw.trim().toLowerCase();
        d = d.replaceFirst("^[a-z]+://", "").replaceFirst("/.*$", "").replaceFirst("^www\\.", "");
        return d;
    }

    @Transactional
    public AccountProfileView addDomain(UUID companyId, String raw, User actor) {
        Company company = requireEditable(companyId, actor);
        String d = normalizeDomain(raw);
        if (!DOMAIN.matcher(d).matches()) {
            throw new IllegalArgumentException("\"" + raw.trim() + "\" is not a valid domain. Use a form like ficknet.com.");
        }
        Optional<CompanyDomain> existing = domains.findByDomain(d);
        if (existing.isPresent()) {
            throw new DuplicateResourceException(existing.get().getCompanyId().equals(companyId)
                    ? d + " is already on this company." : d + " is already registered to another company.");
        }
        CompanyDomain cd = new CompanyDomain();
        cd.setCompanyId(companyId);
        cd.setDomain(d);
        cd.setCreatedBy(actor.getId());
        domains.save(cd);
        audit.log(actor, "COMPANY_DOMAIN_ADDED", "COMPANY", companyId, "Domain " + d + " added to " + company.getCompanyName(), null, null, null);
        return view(company, actor);
    }

    @Transactional
    public AccountProfileView removeDomain(UUID companyId, UUID domainId, User actor) {
        Company company = requireEditable(companyId, actor);
        CompanyDomain cd = domainOf(companyId, domainId);
        if (lines.countContractsOfDomain(domainId) > 0) {
            throw new IllegalArgumentException(cd.getDomain() + " has contracts, so it cannot be removed. Mark it as lost instead.");
        }
        domains.delete(cd);
        audit.log(actor, "COMPANY_DOMAIN_REMOVED", "COMPANY", companyId, "Domain " + cd.getDomain() + " removed from " + company.getCompanyName(), null, null, null);
        return view(company, actor);
    }

    /**
     * What marking a domain as lost would do, for the confirmation: the renewal deals that would be closed, the unfinished contracts
     * cancelled with them, and the products that would never get a renewal deal.
     */
    @Transactional(readOnly = true)
    public LossImpact lossImpact(UUID companyId, UUID domainId, User actor) {
        requireEditable(companyId, actor);
        CompanyDomain cd = domainOf(companyId, domainId);
        java.util.Set<UUID> dealIds = new java.util.LinkedHashSet<>();
        for (ContractLineItem line : lines.findRenewalLinesOfDomain(cd.getId())) dealIds.add(line.getRenewalDealId());
        int openDeals = 0, cancellable = 0;
        for (UUID dealId : dealIds) {
            var deal = deals.findById(dealId).orElse(null);
            if (deal == null || "Closed Won".equalsIgnoreCase(deal.getDealStage()) || "Closed Lost".equalsIgnoreCase(deal.getDealStage())) continue;
            openDeals++;
            if (contractService.hasCancellableOrderOfDeal(dealId)) cancellable++;
        }
        return new LossImpact(openDeals, cancellable, (int) lines.countPendingRenewalsOfDomain(cd.getId()));
    }

    /** ACTIVE or LOST (churned, not renewed). */
    @Transactional
    public AccountProfileView setDomainStatus(UUID companyId, UUID domainId, CompanyDomain.Status status, String reason, User actor) {
        Company company = requireEditable(companyId, actor);
        CompanyDomain cd = domainOf(companyId, domainId);
        cd.setStatus(status);
        cd.setLostReason(status == CompanyDomain.Status.LOST && reason != null && !reason.isBlank() ? reason.trim() : null);
        domains.save(cd);
        audit.log(actor, "COMPANY_DOMAIN_STATUS_CHANGED", "COMPANY", companyId,
                "Domain " + cd.getDomain() + " marked " + status.name().toLowerCase(), null, null, null);
        if (status == CompanyDomain.Status.LOST) closeRenewalDeals(cd, actor);
        return view(company, actor);
    }

    /**
     * A domain that will not renew leaves the forecast. A renewal Deal can carry several products (the ones that renew on the
     * same day), so:
     * <ul>
     *   <li>when every domain of the deal is lost, the deal is closed as lost, after cancelling its unfinished order;</li>
     *   <li>otherwise the deal stays open without that domain: its products leave the unfinished order (or, when the order is
     *       already with approvers or the customer, its owner is told to pull it back), and the deal's amount follows.</li>
     * </ul>
     */
    private void closeRenewalDeals(CompanyDomain cd, User actor) {
        java.util.Set<UUID> dealIds = new java.util.LinkedHashSet<>();
        for (ContractLineItem line : lines.findRenewalLinesOfDomain(cd.getId())) dealIds.add(line.getRenewalDealId());
        String reason = cd.getDomain() + " was marked as lost";
        for (UUID dealId : dealIds) {
            deals.findById(dealId).ifPresent(deal -> {
                String stage = deal.getDealStage();
                if ("Closed Won".equalsIgnoreCase(stage) || "Closed Lost".equalsIgnoreCase(stage)) return;
                List<ContractLineItem> all = lines.findByRenewalDealId(dealId);
                List<ContractLineItem> remaining = all.stream()
                        .filter(l -> l.getDomain() != null && l.getDomain().getStatus() != CompanyDomain.Status.LOST).toList();
                if (remaining.isEmpty()) {
                    closeAsLost(deal, cd, reason, actor);
                } else {
                    keepWithoutDomain(deal, cd, remaining, reason, actor);
                }
            });
        }
    }

    private void closeAsLost(com.econz.crm.deal.Deal deal, CompanyDomain cd, String reason, User actor) {
        String cancelled = contractService.cancelOrderOfDeal(deal.getId(), actor, reason);
        deal.setDealStage("Closed Lost"); // after the cancel, which would otherwise put the deal back in Negotiation
        deal.setUpdatedBy(actor);
        deals.save(deal);
        audit.log(actor, "DEAL_STAGE_CHANGED", "DEAL", deal.getId(),
                "Renewal deal closed as lost because " + cd.getDomain() + " was marked lost"
                        + (cancelled != null ? "; its order " + cancelled + " was cancelled" : ""), null, null, null);
        notifications.notify(deal.getDealOwner(), actor, com.econz.crm.notification.NotificationService.Draft.of(
                com.econz.crm.notification.NotificationType.DEAL_UPDATED, "DEAL", "Renewal deal closed as lost",
                cd.getDomain() + " was marked as lost, so its renewal deal was closed"
                        + (cancelled != null ? " and the order " + cancelled + " was cancelled." : "."), deal.getId(), deal.getDealName(),
                com.econz.crm.notification.NotificationService.linkFor("DEAL", deal.getId())));
    }

    private void keepWithoutDomain(com.econz.crm.deal.Deal deal, CompanyDomain cd, List<ContractLineItem> remaining, String reason, User actor) {
        ContractService.DomainDrop drop = contractService.dropDomainFromOrderOfDeal(deal.getId(), cd.getId(), actor, reason);
        String what;
        if (drop == null) {
            // no order yet: the deal's amount is the yearly value of what is left to renew
            java.math.BigDecimal annual = remaining.stream().map(l -> LinePricing.acv(l.getSubscriptionPlan(), l.getLineTotal()))
                    .reduce(java.math.BigDecimal.ZERO, java.math.BigDecimal::add);
            deal.setAmount(annual);
            deal.setUpdatedBy(actor);
            deals.save(deal);
            what = "It stays open for the other products, now worth " + annual.toPlainString() + ".";
        } else if (drop.removed()) {
            what = "Its products were removed from the order " + drop.contractNumber() + ", and the deal's amount follows.";
        } else {
            what = "The order " + drop.contractNumber() + " is already with approvers or the customer: pull it back to draft and remove that domain's products.";
        }
        audit.log(actor, "DEAL_UPDATED", "DEAL", deal.getId(), "Renewal deal kept without " + cd.getDomain() + " (" + reason + "). " + what, null, null, null);
        notifications.notify(deal.getDealOwner(), actor, com.econz.crm.notification.NotificationService.Draft.of(
                com.econz.crm.notification.NotificationType.DEAL_UPDATED, "DEAL", "A domain of this renewal was lost",
                cd.getDomain() + " was marked as lost. " + what, deal.getId(), deal.getDealName(),
                com.econz.crm.notification.NotificationService.linkFor("DEAL", deal.getId())));
    }

    private CompanyDomain domainOf(UUID companyId, UUID domainId) {
        CompanyDomain cd = domains.findById(domainId).orElseThrow(() -> ResourceNotFoundException.of("Domain", "id", domainId));
        if (!cd.getCompanyId().equals(companyId)) throw ResourceNotFoundException.of("Domain", "id", domainId);
        return cd;
    }

    private AccountProfileView view(Company company, User actor) {
        CompanyAccountProfile p = profiles.findById(company.getId()).orElse(null);
        List<AccountTeamEntry> entries = new ArrayList<>();
        for (CompanyAccountTeamMember m : team.findByCompanyId(company.getId())) {
            entries.add(new AccountTeamEntry(m.getRole(), new PersonRef(m.getUser().getId(), m.getUser().getDisplayName(), m.getUser().getEmail(), m.getUser().getProfilePicture())));
        }
        entries.sort(Comparator.comparing(AccountTeamEntry::role));
        boolean canEdit = canEdit(company, actor);
        List<DomainView> domainViews = domains.findByCompanyIdOrderByDomainAsc(company.getId()).stream()
                .map(d -> new DomainView(d.getId(), d.getDomain(), d.getStatus(), d.getLostReason(), lines.countContractsOfDomain(d.getId())))
                .toList();
        // What the legal profile does not have yet is taken from the company's own record, so a form is never left empty
        // for something the company already says (its industry, its address).
        String industry = p != null && p.getIndustry() != null && !p.getIndustry().isBlank() ? p.getIndustry() : blankToNull(company.getIndustry());
        String address = p != null && p.getLegalAddress() != null && !p.getLegalAddress().isBlank() ? p.getLegalAddress() : companyAddress(company);
        if (p == null) {
            return new AccountProfileView(company.getId(), null, null, null, null, null, null, address, industry, null, null, null, null, entries, domainViews, canEdit);
        }
        return new AccountProfileView(company.getId(), p.getLegalName(), p.getShortName(), p.getGstNumber(), p.getVatNumber(), p.getPanNumber(),
                p.getTaxNotes(), address, industry, p.getRegion(), p.getDefaultCurrency(),
                p.getDefaultVatPercent(), p.getUpdatedAt(), entries, domainViews, canEdit);
    }

    private static String blankToNull(String s) { return s == null || s.isBlank() ? null : s.trim(); }

    private static String companyAddress(Company c) {
        List<String> parts = new ArrayList<>();
        for (String x : new String[] {c.getAddress(), c.getCity(), c.getStateRegion(), c.getPostalCode(), c.getCountryRegion()}) {
            if (x != null && !x.isBlank()) parts.add(x.trim());
        }
        return parts.isEmpty() ? null : String.join(", ", parts);
    }

    private Company requireViewable(UUID companyId, User actor) {
        rbac.requirePermission(actor, "company.view");
        Company company = companyRepository.findById(companyId)
                .orElseThrow(() -> ResourceNotFoundException.of("Company", "id", companyId));
        if (!rbac.isAdmin(actor) && !access.canViewCompany(actor, company)) {
            throw new ForbiddenException("You do not have access to this company.");
        }
        return company;
    }

    static final String ONLY_MANAGERS = "Only the company's account manager, a RevOps admin or an admin can change its account team, legal and tax details and domains.";

    private Company requireEditable(UUID companyId, User actor) {
        Company company = requireViewable(companyId, actor);
        if (!canEdit(company, actor)) throw new ForbiddenException(ONLY_MANAGERS);
        return company;
    }

    /**
     * Who may change a company's account details (team, legal and tax numbers, domains): the company's account manager, a RevOps
     * admin or an administrator. A company that has no account manager yet can also be set up by the person who created it, so a
     * new customer made from a contract form can be completed; once there is an account manager, only the people above can.
     */
    private boolean canEdit(Company company, User actor) {
        if (rbac.isAdmin(actor) || rbac.isRevOpsAdmin(actor)) return true;
        List<CompanyAccountTeamMember> members = team.findByCompanyId(company.getId());
        boolean hasAccountManager = false;
        for (CompanyAccountTeamMember m : members) {
            if (m.getRole() != AccountTeamRole.ACCOUNT_MANAGER) continue;
            hasAccountManager = true;
            if (m.getUser() != null && m.getUser().getId().equals(actor.getId())) return true;
        }
        return !hasAccountManager && company.getCreatedBy() != null && company.getCreatedBy().getId().equals(actor.getId());
    }

    private static String clean(String s) { return s == null || s.isBlank() ? null : s.trim(); }
}
