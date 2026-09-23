package com.econz.crm.audit;

import com.econz.crm.user.User;
import com.fasterxml.jackson.databind.ObjectMapper;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.InjectMocks;
import org.mockito.Mock;
import org.mockito.Spy;
import org.mockito.junit.jupiter.MockitoExtension;

import java.util.Map;
import java.util.UUID;

import static org.mockito.ArgumentMatchers.argThat;
import static org.mockito.Mockito.verify;

@ExtendWith(MockitoExtension.class)
public class AuditLogServiceUnitTest {

    @Mock
    private AuditLogRepository auditLogRepository;

    @Spy
    private ObjectMapper objectMapper = new ObjectMapper();

    @InjectMocks
    private AuditLogService auditLogService;

    private User actor;

    @BeforeEach
    void setUp() {
        actor = User.builder()
                .id(UUID.randomUUID())
                .name("Admin Actor")
                .email("admin@econz.net")
                .isActive(true)
                .build();
    }

    @Test
    @DisplayName("AuditLogService logs operations with JSON serialized payloads")
    void testAuditLogging() {
        UUID companyId = UUID.randomUUID();
        Map<String, Object> before = Map.of("owner", "User A");
        Map<String, Object> after = Map.of("owner", "User B");

        auditLogService.log(
                actor,
                "ASSIGN_OWNER",
                "COMPANY",
                companyId,
                "Assigned owner to User B",
                before,
                after,
                Map.of("reason", "Territory handoff")
        );

        verify(auditLogRepository).save(argThat(log ->
                log.getActor().equals(actor) &&
                "ASSIGN_OWNER".equals(log.getAction()) &&
                "COMPANY".equals(log.getObjectType()) &&
                companyId.equals(log.getRecordId()) &&
                log.getBeforeData().contains("User A") &&
                log.getAfterData().contains("User B") &&
                log.getMetadata().contains("Territory handoff")
        ));
    }
}
