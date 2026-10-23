package com.econz.crm.property;

import org.junit.jupiter.api.BeforeAll;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;

import java.io.BufferedReader;
import java.io.InputStreamReader;
import java.nio.charset.StandardCharsets;
import java.util.List;
import java.util.UUID;

import static org.junit.jupiter.api.Assertions.assertNotNull;

@org.junit.jupiter.api.Tag("integration")
@SpringBootTest
public class CustomPropertyDbIntegrationTest {

    @Autowired
    private CustomPropertyRepository repository;

    @BeforeAll
    static void initDbPassword() {
        if (System.getenv("DB_PASSWORD") == null || System.getenv("DB_PASSWORD").trim().isEmpty()) {
            try {
                Process process = new ProcessBuilder(
                        "gcloud.cmd", "secrets", "versions", "access", "latest",
                        "--secret=ECONZ_DB_PASSWORD",
                        "--project=testing-pardhesh"
                ).redirectErrorStream(true).start();
                try (BufferedReader r = new BufferedReader(new InputStreamReader(process.getInputStream(), StandardCharsets.UTF_8))) {
                    String pwd = r.readLine();
                    if (pwd != null) System.setProperty("DB_PASSWORD", pwd.trim());
                }
            } catch (Exception ignored) {}
        }
    }

    @Test
    public void testCreateEnumProperty() {
        System.out.println("Starting testCreateEnumProperty...");
        CustomProperty prop = CustomProperty.builder()
                .entityType(EntityType.DEAL)
                .label("Integration Test Priority " + UUID.randomUUID().toString())
                .internalName("integration_test_priority_" + UUID.randomUUID().toString().replace("-", ""))
                .dataType(DataType.ENUM)
                .enumOptions(List.of("Low", "Medium", "High"))
                .description("Test description")
                .isActive(true)
                .build();

        CustomProperty saved = repository.save(prop);
        assertNotNull(saved.getId());
        System.out.println("✅ Successfully saved CustomProperty with JSONB enum options! ID: " + saved.getId());
        
        // Clean up
        repository.delete(saved);
        System.out.println("✅ Cleaned up test data.");
    }
}
