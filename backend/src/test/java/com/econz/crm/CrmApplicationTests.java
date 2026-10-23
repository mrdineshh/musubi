package com.econz.crm;

import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.context.ApplicationContextInitializer;
import org.springframework.context.ConfigurableApplicationContext;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.context.ContextConfiguration;

import java.io.BufferedReader;
import java.io.InputStreamReader;
import java.nio.charset.StandardCharsets;

import static org.junit.jupiter.api.Assertions.assertTrue;

@org.junit.jupiter.api.Tag("integration")
@SpringBootTest
@ContextConfiguration(initializers = CrmApplicationTests.EnvInitializer.class)
public class CrmApplicationTests {

    public static class EnvInitializer implements ApplicationContextInitializer<ConfigurableApplicationContext> {
        @Override
        public void initialize(ConfigurableApplicationContext context) {
            if (System.getenv("DB_PASSWORD") == null || System.getenv("DB_PASSWORD").trim().isEmpty()) {
                if (System.getProperty("DB_PASSWORD") == null || System.getProperty("DB_PASSWORD").trim().isEmpty()) {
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
        }
    }

    @Autowired
    private JdbcTemplate jdbcTemplate;

    @Test
    void contextLoadsAndSchemaExists() {
        // Verify core V1-V5 tables exist
        assertTrue(tableExists("users"));
        assertTrue(tableExists("companies"));
        assertTrue(tableExists("contacts"));
        assertTrue(tableExists("deals"));
        assertTrue(tableExists("deal_contacts"));
        assertTrue(tableExists("activities"));
        assertTrue(tableExists("associations"));
        assertTrue(tableExists("custom_properties"));
        assertTrue(tableExists("custom_property_values"));

        // Verify Phase 6 tables exist
        assertTrue(tableExists("outbox_events"));
        assertTrue(tableExists("processed_events"));
    }

    private boolean tableExists(String tableName) {
        Integer count = jdbcTemplate.queryForObject(
            "SELECT count(*) FROM information_schema.tables WHERE table_name = ?",
            Integer.class,
            tableName
        );
        return count != null && count > 0;
    }
}
