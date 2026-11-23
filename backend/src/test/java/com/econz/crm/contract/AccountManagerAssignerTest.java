package com.econz.crm.contract;

import com.econz.crm.company.Company;
import com.econz.crm.rbac.RbacService;
import com.econz.crm.user.User;
import com.econz.crm.user.UserRepository;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.mockito.ArgumentCaptor;

import java.util.Optional;
import java.util.UUID;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.*;

/** Every company has an account manager from the moment it is created. */
class AccountManagerAssignerTest {

    private CompanyAccountTeamRepository team;
    private UserRepository users;
    private RbacService rbac;
    private AccountManagerAssigner assigner;
    private final Company company = Company.builder().id(UUID.randomUUID()).companyName("Acme").build();
    private final User seller = person("Seller");
    private final User chosen = person("Chosen");
    private final User marketer = person("Marketer");
    private final User superAdmin = person("Pardhesh");

    private static User person(String name) {
        return User.builder().id(UUID.randomUUID()).name(name).email(name.toLowerCase() + "@econz.net").build();
    }

    @BeforeEach
    void setUp() {
        team = mock(CompanyAccountTeamRepository.class);
        users = mock(UserRepository.class);
        rbac = mock(RbacService.class);
        assigner = new AccountManagerAssigner(team, users, rbac);
        when(rbac.isMarketing(marketer)).thenReturn(true);
        when(users.findById(chosen.getId())).thenReturn(Optional.of(chosen));
        when(users.findById(marketer.getId())).thenReturn(Optional.of(marketer));
        when(users.findByRole_NameOrderByCreatedAtAsc("SUPER_ADMIN")).thenReturn(java.util.List.of(superAdmin));
    }

    private User saved() {
        ArgumentCaptor<CompanyAccountTeamMember> m = ArgumentCaptor.forClass(CompanyAccountTeamMember.class);
        verify(team).save(m.capture());
        assertEquals(AccountTeamRole.ACCOUNT_MANAGER, m.getValue().getRole());
        assertEquals(company.getId(), m.getValue().getCompanyId());
        return m.getValue().getUser();
    }

    @Test
    void theChosenPersonBecomesTheAccountManager() {
        assertEquals(chosen, assigner.assign(company, chosen.getId(), seller, true));
        assertEquals(chosen, saved());
    }

    @Test
    void withoutAChoiceTheCreatorIsTheAccountManager() {
        assertEquals(seller, assigner.assign(company, null, seller, true));
        assertEquals(seller, saved());
    }

    @Test
    void aMarketingUserCannotBeChosenNorBeTheDefault() {
        assertThrows(IllegalArgumentException.class, () -> assigner.assign(company, marketer.getId(), seller, true));
        // a Marketing user making a company by hand must choose someone
        assertThrows(IllegalArgumentException.class, () -> assigner.assign(company, null, marketer, true));
        verify(team, never()).save(any());
    }

    @Test
    void aCompanyMadeOnBehalfOfMarketingGetsTheSuperAdmin() {
        assertEquals(superAdmin, assigner.assign(company, null, marketer, false));
        assertEquals(superAdmin, saved());
    }
}
