package com.econz.crm.contract;

import com.econz.crm.access.RecordAccessService;
import com.econz.crm.audit.AuditLogService;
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
 * A company's legal and tax details and its Econz account team (account, technical and renewal manager).
 * Anyone who can see the company can read them; changing them needs company.edit and edit access to the company.
 * A change applies to contracts made afterwards: existing contracts keep the copy they were made with.
 */
@Service
@RequiredArgsConstructor
public class AccountProfileService {

    private final ContractSupportRepositories.Profiles profiles;
    private final ContractSupportRepositories.AccountTeam team;
    private final CompanyRepository companyRepository;
    private final UserRepository userRepository;
    private final RbacService rbac;
    private final RecordAccessService access;
    private final AuditLogService audit;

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
        p.setGstNumber(clean(req.gstNumber()));
        p.setVatNumber(clean(req.vatNumber()));
        p.setPanNumber(clean(req.panNumber()));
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

    @Transactional
    public AccountProfileView saveTeam(UUID companyId, AccountTeamRequest req, User actor) {
        Company company = requireEditable(companyId, actor);
        Map<AccountTeamRole, UUID> wanted = req.members() == null ? Map.of() : req.members();
        for (AccountTeamRole role : AccountTeamRole.values()) {
            if (!wanted.containsKey(role)) continue;
            UUID userId = wanted.get(role);
            team.deleteByCompanyIdAndRole(companyId, role);
            team.flush();
            if (userId == null) continue;
            User user = userRepository.findById(userId)
                    .orElseThrow(() -> ResourceNotFoundException.of("User", "id", userId));
            if (!user.isActive()) throw new IllegalArgumentException(user.getDisplayName() + " is not an active user.");
            CompanyAccountTeamMember m = new CompanyAccountTeamMember();
            m.setCompanyId(companyId);
            m.setRole(role);
            m.setUser(user);
            m.setAssignedBy(actor);
            team.save(m);
        }
        audit.log(actor, "COMPANY_ACCOUNT_TEAM_UPDATED", "COMPANY", companyId,
                "Account team updated for " + company.getCompanyName(), null, null, null);
        return view(company, actor);
    }

    private AccountProfileView view(Company company, User actor) {
        CompanyAccountProfile p = profiles.findById(company.getId()).orElse(null);
        List<AccountTeamEntry> entries = new ArrayList<>();
        for (CompanyAccountTeamMember m : team.findByCompanyId(company.getId())) {
            entries.add(new AccountTeamEntry(m.getRole(), new PersonRef(m.getUser().getId(), m.getUser().getDisplayName(), m.getUser().getEmail())));
        }
        entries.sort(Comparator.comparing(AccountTeamEntry::role));
        boolean canEdit = canEdit(company, actor);
        if (p == null) {
            return new AccountProfileView(company.getId(), null, null, null, null, null, null, null, null, null, null, null, entries, canEdit);
        }
        return new AccountProfileView(company.getId(), p.getLegalName(), p.getGstNumber(), p.getVatNumber(), p.getPanNumber(),
                p.getTaxNotes(), p.getLegalAddress(), p.getIndustry(), p.getRegion(), p.getDefaultCurrency(),
                p.getDefaultVatPercent(), p.getUpdatedAt(), entries, canEdit);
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

    private Company requireEditable(UUID companyId, User actor) {
        Company company = requireViewable(companyId, actor);
        if (!canEdit(company, actor)) throw new ForbiddenException("You do not have permission to change this company.");
        return company;
    }

    private boolean canEdit(Company company, User actor) {
        return rbac.hasPermission(actor, "company.edit") && (rbac.isAdmin(actor) || access.canEditCompany(actor, company));
    }

    private static String clean(String s) { return s == null || s.isBlank() ? null : s.trim(); }
}
