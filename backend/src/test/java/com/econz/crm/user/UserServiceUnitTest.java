package com.econz.crm.user;

import com.econz.crm.common.exception.UnauthorizedException;
import com.econz.crm.rbac.Role;
import com.econz.crm.rbac.RoleRepository;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.InjectMocks;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;

import java.util.Optional;
import java.util.UUID;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.*;

@ExtendWith(MockitoExtension.class)
public class UserServiceUnitTest {

    @Mock
    private UserRepository userRepository;

    @Mock
    private RoleRepository roleRepository;

    @InjectMocks
    private UserService userService;

    private Role salesRepRole;
    private Role superAdminRole;

    @BeforeEach
    void setUp() {
        salesRepRole = Role.builder()
                .id(UUID.randomUUID())
                .name("SALES_REPRESENTATIVE")
                .description("Sales Rep")
                .build();

        superAdminRole = Role.builder()
                .id(UUID.randomUUID())
                .name("SUPER_ADMIN")
                .description("Super Admin")
                .build();
    }

    @Test
    @DisplayName("Pre-created user successfully links firebase_uid on first OAuth sign-in")
    void testPreCreatedUserFirstLogin() {
        String email = "john.doe@econz.net";
        String firebaseUid = "fb-uid-12345";
        User preCreated = User.builder()
                .id(UUID.randomUUID())
                .email(email)
                .name("John Doe")
                .role(salesRepRole)
                .firebaseUid(null)
                .build();

        when(userRepository.findByFirebaseUid(firebaseUid)).thenReturn(Optional.empty());
        when(userRepository.findByEmailIgnoreCase(email)).thenReturn(Optional.of(preCreated));
        when(userRepository.save(any(User.class))).thenAnswer(invocation -> invocation.getArgument(0));

        User authenticated = userService.authenticateOAuthUser(firebaseUid, email, "John Doe", "https://photo.url");

        assertNotNull(authenticated);
        assertEquals(firebaseUid, authenticated.getFirebaseUid());
        assertEquals("John Doe", authenticated.getName());
        assertEquals("https://photo.url", authenticated.getProfilePicture());
        verify(userRepository).save(preCreated);
    }

    @Test
    @DisplayName("Returning user is authenticated and keeps the name stored in the CRM, not the identity provider's")
    void testReturningUserLogin() {
        String email = "john.doe@econz.net";
        String firebaseUid = "fb-uid-12345";
        User existing = User.builder()
                .id(UUID.randomUUID())
                .email(email)
                .name("John Doe")
                .role(salesRepRole)
                .firebaseUid(firebaseUid)
                .build();

        when(userRepository.findByFirebaseUid(firebaseUid)).thenReturn(Optional.of(existing));
        when(userRepository.save(any(User.class))).thenAnswer(invocation -> invocation.getArgument(0));

        User authenticated = userService.authenticateOAuthUser(firebaseUid, email, "John Doe Updated", null);

        assertNotNull(authenticated);
        assertEquals("John Doe", authenticated.getName());
        verify(userRepository).save(existing);
    }

    @Test
    @DisplayName("An address outside the organisation is rejected")
    void testUnregisteredEmailThrowsUnauthorizedException() {
        String email = "unknown@randomdomain.com";
        String firebaseUid = "fb-uid-99999";

        when(userRepository.findByFirebaseUid(firebaseUid)).thenReturn(Optional.empty());
        when(userRepository.findByEmailIgnoreCase(email)).thenReturn(Optional.empty());

        UnauthorizedException ex = assertThrows(UnauthorizedException.class, () ->
                userService.authenticateOAuthUser(firebaseUid, email, "Random Guy", null));

        assertTrue(ex.getMessage().contains("organisation account"));
        verify(userRepository, never()).save(any(User.class));
    }

    @Test
    @DisplayName("Someone from the organisation gets an account with no role on first sign-in; a sub-domain does not count")
    void testOrganisationEmailJoinsWithoutRole() {
        when(userRepository.findByFirebaseUid("fb-new")).thenReturn(Optional.empty());
        when(userRepository.findByEmailIgnoreCase("new.person@econz.net")).thenReturn(Optional.empty());
        when(userRepository.save(any(User.class))).thenAnswer(i -> i.getArgument(0));
        var notifications = org.mockito.Mockito.mock(com.econz.crm.notification.NotificationService.class);
        org.springframework.test.util.ReflectionTestUtils.setField(userService, "notifications", notifications);
        User admin = User.builder().id(java.util.UUID.randomUUID()).email("admin@econz.net").build();
        when(userRepository.findByRole_NameOrderByCreatedAtAsc("SUPER_ADMIN")).thenReturn(java.util.List.of());
        when(userRepository.findByRole_NameOrderByCreatedAtAsc("ADMIN")).thenReturn(java.util.List.of(admin));

        User joined = userService.authenticateOAuthUser("fb-new", "new.person@econz.net", "New Person", null);

        assertNotNull(joined);
        org.junit.jupiter.api.Assertions.assertNull(joined.getRole());
        // the admin is told, once
        verify(notifications).notify(org.mockito.ArgumentMatchers.eq(admin), org.mockito.ArgumentMatchers.isNull(), any());
        assertThrows(UnauthorizedException.class, () ->
                userService.authenticateOAuthUser("fb-other", "someone@demo.econz.net", "Someone", null));
    }

    @Test
    @DisplayName("Signing in never changes a role: it comes from the database, whatever the address")
    void testLoginDoesNotElevateByAddress() {
        String email = "pardhesh.m@econz.net";
        String firebaseUid = "fb-uid-first";
        User preCreated = User.builder()
                .id(UUID.randomUUID())
                .email(email)
                .name("Pardhesh")
                .role(null)
                .firebaseUid(null)
                .build();

        when(userRepository.findByFirebaseUid(firebaseUid)).thenReturn(Optional.empty());
        when(userRepository.findByEmailIgnoreCase(email)).thenReturn(Optional.of(preCreated));
        when(userRepository.save(any(User.class))).thenAnswer(invocation -> invocation.getArgument(0));

        User authenticated = userService.authenticateOAuthUser(firebaseUid, email, "Pardhesh M", null);

        assertNotNull(authenticated);
        assertNull(authenticated.getRole());
        verify(roleRepository, never()).findByName("SUPER_ADMIN");
    }

    @Test
    @DisplayName("an account already linked to one sign-in identity is never handed to another that claims the same email")
    void refusesToRelinkAnAccountToAnotherIdentity() {
        User linked = User.builder().id(UUID.randomUUID()).email("pardhesh.m@econz.net").name("P")
                .firebaseUid("original-uid").role(superAdminRole).build();
        org.mockito.Mockito.when(userRepository.findByFirebaseUid("attacker-uid")).thenReturn(java.util.Optional.empty());
        org.mockito.Mockito.when(userRepository.findByEmailIgnoreCase("pardhesh.m@econz.net")).thenReturn(java.util.Optional.of(linked));

        org.junit.jupiter.api.Assertions.assertThrows(com.econz.crm.common.exception.UnauthorizedException.class,
                () -> userService.authenticateOAuthUser("attacker-uid", "pardhesh.m@econz.net", "X", null));
        org.junit.jupiter.api.Assertions.assertEquals("original-uid", linked.getFirebaseUid());
        org.mockito.Mockito.verify(userRepository, org.mockito.Mockito.never()).save(org.mockito.ArgumentMatchers.any());
    }
}
