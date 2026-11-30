package com.econz.crm.contract;

import com.econz.crm.common.exception.ResourceNotFoundException;
import com.econz.crm.company.Company;
import com.econz.crm.rbac.RbacService;
import com.econz.crm.user.User;
import com.econz.crm.user.UserRepository;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.stereotype.Component;

import java.util.UUID;

/**
 * Every company has an account manager from the moment it is created. The one chosen on the company form is used; when none
 * was chosen it is the person creating the company. Marketing users cannot be an account manager, so when one of them
 * creates a company by hand they must choose someone; a company that is made on their behalf (from a contact or the Gmail
 * extension, where nobody can be asked) gets the super admin.
 */
@Slf4j
@Component
@RequiredArgsConstructor
public class AccountManagerAssigner {

    private final CompanyAccountTeamRepository team;
    private final UserRepository users;
    private final RbacService rbac;

    /**
     * @param chosenId      the account manager picked on the form, or null
     * @param askedForChoice true when the person can be asked (the company form): then a Marketing user must choose; false
     *                       when the company is made automatically and the super admin is the fallback
     * @return the account manager the company now has
     */
    public User assign(Company company, UUID chosenId, User actor, boolean askedForChoice) {
        User manager;
        if (chosenId != null) {
            manager = users.findById(chosenId).orElseThrow(() -> ResourceNotFoundException.of("User", "id", chosenId));
            manager.requireActive();
            if (rbac.isMarketing(manager)) {
                throw new IllegalArgumentException(manager.getDisplayName() + " is in Marketing, and Marketing users cannot be an account manager.");
            }
        } else if (actor != null && !rbac.isMarketing(actor)) {
            manager = actor;
        } else if (!askedForChoice) {
            manager = superAdmin();
            if (manager == null) {
                log.warn("[AccountManagerAssigner] No super admin found to manage company {}", company.getId());
                return null;
            }
        } else {
            throw new IllegalArgumentException("Choose an account manager for this company. Marketing users cannot be one.");
        }
        CompanyAccountTeamMember m = new CompanyAccountTeamMember();
        m.setCompanyId(company.getId());
        m.setRole(AccountTeamRole.ACCOUNT_MANAGER);
        m.setUser(manager);
        m.setAssignedBy(actor);
        team.save(m);
        return manager;
    }

    private User superAdmin() {
        // The super admin is whoever holds the SUPER_ADMIN role (the oldest such account when there are several).
        return users.findByRole_NameOrderByCreatedAtAsc("SUPER_ADMIN").stream().filter(User::isActive).findFirst().orElse(null);
    }
}
