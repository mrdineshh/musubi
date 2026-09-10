package com.econz.crm.property;

import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;

import java.util.List;
import java.util.UUID;

import static org.junit.jupiter.api.Assertions.assertNotNull;

@SpringBootTest
public class CustomPropertyDbIntegrationTest {

    @Autowired
    private CustomPropertyRepository repository;

    @Test
    public void testCreateEnumProperty() {
        System.out.println("Starting testCreateEnumProperty...");
        CustomProperty prop = CustomProperty.builder()
                .entityType(EntityType.DEAL)
                .label("Integration Test Priority " + UUID.randomUUID().toString())
                .internalName("integration_test_priority_" + UUID.randomUUID().toString().replace("-", ""))
                .dataType(DataType.ENUM)
                .enumOptions(List.of("Low", "Medium", "High"))
                .isRequired(false)
                .displayOrder(99)
                .build();

        CustomProperty saved = repository.save(prop);
        assertNotNull(saved.getId());
        System.out.println("✅ Successfully saved CustomProperty with JSONB enum options! ID: " + saved.getId());
        
        // Clean up
        repository.delete(saved);
        System.out.println("✅ Cleaned up test data.");
    }
}
