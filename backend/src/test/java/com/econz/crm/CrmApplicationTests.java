package com.econz.crm;

import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.jdbc.core.JdbcTemplate;
import static org.junit.jupiter.api.Assertions.assertTrue;

@SpringBootTest
class CrmApplicationTests {

    @Autowired
    private JdbcTemplate jdbcTemplate;

    @Test
    void contextLoadsAndSchemaExists() {
        // Verify tables exist
        assertTrue(tableExists("users"));
        assertTrue(tableExists("companies"));
        assertTrue(tableExists("contacts"));
        assertTrue(tableExists("deals"));
        assertTrue(tableExists("deal_contacts"));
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
