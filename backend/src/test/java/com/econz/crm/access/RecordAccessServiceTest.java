package com.econz.crm.access;

import com.econz.crm.activity.Activity;
import com.econz.crm.association.Association;
import com.econz.crm.association.AssociationRepository;
import com.econz.crm.association.ObjectType;
import com.econz.crm.company.Company;
import com.econz.crm.company.CompanyRepository;
import com.econz.crm.contact.ContactRepository;
import com.econz.crm.deal.DealRepository;
import com.econz.crm.rbac.RbacService;
import com.econz.crm.rbac.Role;
import com.econz.crm.sharing.RecordTeamAccess;
import com.econz.crm.sharing.RecordTeamAccessRepository;
import com.econz.crm.sharing.RecordUserShareRepository;
import com.econz.crm.team.Team;
import com.econz.crm.team.TeamMemberRepository;
import com.econz.crm.user.User;
import com.econz.crm.user.UserVisibilityConfig;
import com.econz.crm.user.UserVisibilityConfigRepository;
import com.econz.crm.user.UserVisibilityService;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.InjectMocks;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.mockito.junit.jupiter.MockitoSettings;
import org.mockito.quality.Strictness;

import java.util.List;
import java.util.Optional;
import java.util.UUID;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.when;

@ExtendWith(MockitoExtension.class)
@MockitoSettings(strictness = Strictness.LENIENT)
public class RecordAccessServiceTest {

    @Mock
    private RbacService rbacService;

    @Mock
    private TeamMemberRepository teamMemberRepository;

    @Mock
    private RecordTeamAccessRepository recordTeamAccessRepo;

    @Mock
    private RecordUserShareRepository recordUserShareRepo;

    @Mock
    private UserVisibilityConfigRepository visibilityConfigRepo;

    @Mock
    private UserVisibilityService visibilityService;

    @Mock
    private AssociationRepository associationRepository;

    @Mock
    private CompanyRepository companyRepository;

    @Mock
    private ContactRepository contactRepository;

    @Mock
    private DealRepository dealRepository;

    @InjectMocks
    private RecordAccessService recordAccessService;

    private User adminUser;
    private User regularUser;
    private Team activeTeam;
    private Team inactiveTeam;
    private UserVisibilityConfig defaultConfig;

    @BeforeEach
    void setUp() {
        Role adminRole = Role.builder().id(UUID.randomUUID()).name("ADMIN").build();
        Role repRole = Role.builder().id(UUID.randomUUID()).name("SALES_REPRESENTATIVE").build();

        adminUser = User.builder().id(UUID.randomUUID()).name("Admin").role(adminRole).isActive(true).build();
        regularUser = User.builder().id(UUID.randomUUID()).name("Rep").role(repRole).isActive(true).build();

        activeTeam = Team.builder().id(UUID.randomUUID()).name("Active Team").isActive(true).build();
        inactiveTeam = Team.builder().id(UUID.randomUUID()).name("Inactive Team").isActive(false).build();

        when(visibilityService.effectiveConfig(any())).thenAnswer(i -> {
            User u = i.getArgument(0);
            return visibilityConfigRepo.findByUserId(u.getId()).orElseGet(() -> visibilityService.buildDefaultConfig(u));
        });

        defaultConfig = UserVisibilityConfig.builder()
                .userId(regularUser.getId())
                .canSeeAll(false)
                .canSeeOwned(true)
                .canSeeCreated(true)
                .canSeeTeam(true)
                .canSeeShared(true)
                .build();

        when(visibilityConfigRepo.findByUserId(regularUser.getId())).thenReturn(Optional.of(defaultConfig));
        when(rbacService.hasPermission(regularUser, "company.view")).thenReturn(true);
        when(rbacService.hasPermission(regularUser, "activity.view")).thenReturn(true);
    }

    @Test
    @DisplayName("canAccessCompany - Admin always has access")
    void canAccessCompany_admin_returnsTrue() {
        Company company = Company.builder().id(UUID.randomUUID()).companyName("Acme Corp").build();
        when(rbacService.isAdmin(adminUser)).thenReturn(true);

        assertTrue(recordAccessService.canAccessCompany(adminUser, company));
    }

    @Test
    @DisplayName("canAccessCompany - Owner has access")
    void canAccessCompany_owner_returnsTrue() {
        Company company = Company.builder()
                .id(UUID.randomUUID())
                .companyName("Acme Corp")
                .owner(regularUser)
                .build();
        when(rbacService.isAdmin(regularUser)).thenReturn(false);

        assertTrue(recordAccessService.canAccessCompany(regularUser, company));
    }

    @Test
    @DisplayName("canAccessCompany - Member of team with record access has access")
    void canAccessCompany_teamMember_returnsTrue() {
        UUID companyId = UUID.randomUUID();
        Company company = Company.builder()
                .id(companyId)
                .companyName("Acme Corp")
                .assignedTeam(activeTeam)
                .build();
        when(rbacService.isAdmin(regularUser)).thenReturn(false);

        RecordTeamAccess rta = RecordTeamAccess.builder()
                .team(activeTeam)
                .objectType("COMPANY")
                .recordId(companyId)
                .canView(true)
                .build();

        when(recordTeamAccessRepo.findByObjectTypeAndRecordId("COMPANY", companyId))
                .thenReturn(List.of(rta));
        when(teamMemberRepository.existsByTeamIdAndUserId(activeTeam.getId(), regularUser.getId())).thenReturn(true);

        assertTrue(recordAccessService.canAccessCompany(regularUser, company));
    }

    @Test
    @DisplayName("canAccessCompany - Member of inactive team is denied access")
    void canAccessCompany_inactiveTeam_returnsFalse() {
        UUID companyId = UUID.randomUUID();
        Company company = Company.builder()
                .id(companyId)
                .companyName("Acme Corp")
                .assignedTeam(inactiveTeam)
                .build();
        when(rbacService.isAdmin(regularUser)).thenReturn(false);

        RecordTeamAccess rta = RecordTeamAccess.builder()
                .team(inactiveTeam)
                .objectType("COMPANY")
                .recordId(companyId)
                .canView(true)
                .build();

        when(recordTeamAccessRepo.findByObjectTypeAndRecordId("COMPANY", companyId))
                .thenReturn(List.of(rta));

        assertFalse(recordAccessService.canAccessCompany(regularUser, company));
    }

    @Test
    @DisplayName("canAccessCompany - Non-owner and non-team-member is denied access")
    void canAccessCompany_unrelatedUser_returnsFalse() {
        UUID companyId = UUID.randomUUID();
        User otherOwner = User.builder().id(UUID.randomUUID()).build();
        Company company = Company.builder()
                .id(companyId)
                .companyName("Acme Corp")
                .owner(otherOwner)
                .assignedTeam(activeTeam)
                .build();
        when(rbacService.isAdmin(regularUser)).thenReturn(false);
        when(recordTeamAccessRepo.findByObjectTypeAndRecordId("COMPANY", companyId))
                .thenReturn(List.of());

        assertFalse(recordAccessService.canAccessCompany(regularUser, company));
    }

    @Test
    @DisplayName("canAccessActivity - Orphaned activity is denied for non-admins")
    void canAccessActivity_orphanedActivity_returnsFalse() {
        Activity activity = Activity.builder().id(UUID.randomUUID()).subject("Orphan Note").build();
        when(rbacService.isAdmin(regularUser)).thenReturn(false);
        when(associationRepository.findByFromObjectTypeAndFromRecordId(ObjectType.ACTIVITY, activity.getId()))
                .thenReturn(List.of());

        assertFalse(recordAccessService.canAccessActivity(regularUser, activity));
    }

    @Test
    @DisplayName("canAccessActivity - Activity accessible if user has access to linked company")
    void canAccessActivity_linkedCompanyAccessible_returnsTrue() {
        UUID companyId = UUID.randomUUID();
        Activity activity = Activity.builder().id(UUID.randomUUID()).subject("Call note").build();
        Company company = Company.builder().id(companyId).companyName("Acme Corp").owner(regularUser).build();

        Association association = Association.builder()
                .fromObjectType(ObjectType.ACTIVITY)
                .fromRecordId(activity.getId())
                .toObjectType(ObjectType.COMPANY)
                .toRecordId(companyId)
                .build();

        when(rbacService.isAdmin(regularUser)).thenReturn(false);
        when(associationRepository.findByFromObjectTypeAndFromRecordId(ObjectType.ACTIVITY, activity.getId()))
                .thenReturn(List.of(association));
        when(companyRepository.findById(companyId)).thenReturn(Optional.of(company));

        assertTrue(recordAccessService.canAccessActivity(regularUser, activity));
    }
}
