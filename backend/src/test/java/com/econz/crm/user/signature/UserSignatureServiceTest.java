package com.econz.crm.user.signature;

import com.econz.crm.common.service.HtmlSanitizerService;
import com.econz.crm.user.User;
import com.econz.crm.user.signature.dto.UserSignatureCreateRequest;
import com.econz.crm.user.signature.dto.UserSignatureDto;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.mockito.InjectMocks;
import org.mockito.Mock;
import org.mockito.MockitoAnnotations;

import java.util.Collections;
import java.util.Optional;
import java.util.UUID;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.*;

class UserSignatureServiceTest {

    @Mock
    private UserSignatureRepository signatureRepository;

    @Mock
    private HtmlSanitizerService htmlSanitizerService;

    @InjectMocks
    private UserSignatureService userSignatureService;

    private User user;

    @BeforeEach
    void setUp() {
        MockitoAnnotations.openMocks(this);
        user = User.builder()
                .id(UUID.randomUUID())
                .email("tester@econz.net")
                .name("Tester")
                .build();
    }

    @Test
    void testCreateFirstSignatureIsDefaultByDefault() {
        when(htmlSanitizerService.sanitize(anyString())).thenAnswer(inv -> inv.getArgument(0));
        when(signatureRepository.findByUserIdOrderByCreatedAtDesc(user.getId())).thenReturn(Collections.emptyList());
        when(signatureRepository.save(any(UserSignature.class))).thenAnswer(inv -> {
            UserSignature s = inv.getArgument(0);
            s.setId(UUID.randomUUID());
            return s;
        });

        UserSignatureCreateRequest req = new UserSignatureCreateRequest("Work Signature", "<p>Best regards,<br>Tester</p>", null);
        UserSignatureDto dto = userSignatureService.createSignature(req, user);

        assertNotNull(dto);
        assertEquals("Work Signature", dto.getName());
        assertTrue(dto.isDefault());
    }

    @Test
    void testGetDefaultSignature() {
        UserSignature sig = UserSignature.builder()
                .id(UUID.randomUUID())
                .user(user)
                .name("Official")
                .htmlContent("<p>Official Sign</p>")
                .isDefault(true)
                .build();

        when(signatureRepository.findByUserIdAndIsDefaultTrue(user.getId())).thenReturn(Optional.of(sig));

        Optional<UserSignatureDto> dto = userSignatureService.getDefaultSignatureForUser(user);
        assertTrue(dto.isPresent());
        assertEquals("Official", dto.get().getName());
        assertTrue(dto.get().isDefault());
    }

    @Test
    void testSetDefaultUnsetsOtherDefaults() {
        UUID sigId = UUID.randomUUID();
        UserSignature sig = UserSignature.builder()
                .id(sigId)
                .user(user)
                .name("Short")
                .isDefault(false)
                .build();

        when(signatureRepository.findByIdAndUserId(sigId, user.getId())).thenReturn(Optional.of(sig));
        when(signatureRepository.save(any(UserSignature.class))).thenAnswer(inv -> inv.getArgument(0));

        UserSignatureDto dto = userSignatureService.setDefaultSignature(sigId, user);

        verify(signatureRepository).clearDefaultsForUser(user.getId());
        assertTrue(dto.isDefault());
    }
}
