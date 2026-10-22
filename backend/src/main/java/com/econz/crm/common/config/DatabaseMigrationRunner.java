package com.econz.crm.common.config;

import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.boot.ApplicationArguments;
import org.springframework.boot.ApplicationRunner;
import org.springframework.core.io.ClassPathResource;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Component;

import java.io.BufferedReader;
import java.io.InputStreamReader;
import java.nio.charset.StandardCharsets;

/**
 * Ensures database schema migrations (such as V22 Email V3 data model) are automatically
 * applied against the connected database on application startup.
 */
@Component
@RequiredArgsConstructor
@Slf4j
public class DatabaseMigrationRunner implements ApplicationRunner {

    private final JdbcTemplate jdbcTemplate;

    @Override
    public void run(ApplicationArguments args) {
        log.info("[DatabaseMigrationRunner] Checking database schema version...");

        try {
            // 1. Check activities_activity_type_check constraint
            try {
                jdbcTemplate.execute("ALTER TABLE activities DROP CONSTRAINT IF EXISTS activities_activity_type_check");
                jdbcTemplate.execute("ALTER TABLE activities ADD CONSTRAINT activities_activity_type_check CHECK (activity_type IN ('NOTE','CALL','EMAIL','TASK','MEETING'))");
                log.info("[DatabaseMigrationRunner] activities_activity_type_check constraint updated to include MEETING.");
            } catch (Exception ex) {
                log.warn("[DatabaseMigrationRunner] Notice on activities_activity_type_check update: {}", ex.getMessage());
            }

            // 2. Check if V22 columns are already present
            Integer v22Count = jdbcTemplate.queryForObject(
                    "SELECT COUNT(*) FROM information_schema.columns WHERE table_name = 'email_threads' AND column_name = 'primary_contact_id'",
                    Integer.class
            );

            if (v22Count == null || v22Count == 0) {
                log.info("[DatabaseMigrationRunner] Applying V22__email_v3_data_model.sql...");
                applyScript("V22__email_v3_data_model.sql");
                log.info("[DatabaseMigrationRunner] V22 migration applied successfully.");
            } else {
                log.info("[DatabaseMigrationRunner] V22 schema is already up to date.");
            }

            // 3. Check if V23 meetings table exists
            Integer v23Count = jdbcTemplate.queryForObject(
                    "SELECT COUNT(*) FROM information_schema.tables WHERE table_name = 'meetings'",
                    Integer.class
            );

            if (v23Count == null || v23Count == 0) {
                log.info("[DatabaseMigrationRunner] Applying V23__meetings_and_calendar_integration.sql...");
                applyScript("V23__meetings_and_calendar_integration.sql");
                log.info("[DatabaseMigrationRunner] V23 migration applied successfully.");
            } else {
                log.info("[DatabaseMigrationRunner] V23 schema is already up to date.");
            }

            // 4. Check if V24 calendar sync state columns exist
            Integer v24Count = jdbcTemplate.queryForObject(
                    "SELECT COUNT(*) FROM information_schema.columns WHERE table_name = 'google_calendar_integration_state' AND column_name = 'last_full_sync_at'",
                    Integer.class
            );

            if (v24Count == null || v24Count == 0) {
                log.info("[DatabaseMigrationRunner] Applying V24__strengthen_calendar_sync_state.sql...");
                applyScript("V24__strengthen_calendar_sync_state.sql");
                log.info("[DatabaseMigrationRunner] V24 migration applied successfully.");
            } else {
                log.info("[DatabaseMigrationRunner] V24 schema is already up to date.");
            }

            // 5. Check if V25 user_signatures table exists
            Integer v25Count = jdbcTemplate.queryForObject(
                    "SELECT COUNT(*) FROM information_schema.tables WHERE table_name = 'user_signatures'",
                    Integer.class
            );

            if (v25Count == null || v25Count == 0) {
                log.info("[DatabaseMigrationRunner] Applying V25__user_signatures.sql...");
                applyScript("V25__user_signatures.sql");
                log.info("[DatabaseMigrationRunner] V25 migration applied successfully.");
            } else {
                log.info("[DatabaseMigrationRunner] V25 schema is already up to date.");
            }

            // 6. Check if V27 calendar tracking_started_at column exists
            Integer v27Count = jdbcTemplate.queryForObject(
                    "SELECT COUNT(*) FROM information_schema.columns WHERE table_name = 'google_calendar_integration_state' AND column_name = 'tracking_started_at'",
                    Integer.class
            );

            if (v27Count == null || v27Count == 0) {
                log.info("[DatabaseMigrationRunner] Applying V27__calendar_tracking_started_at.sql...");
                applyScript("V27__calendar_tracking_started_at.sql");
                log.info("[DatabaseMigrationRunner] V27 migration applied successfully.");
            } else {
                log.info("[DatabaseMigrationRunner] V27 schema is already up to date.");
            }

            // 7. Check if V28 user profile columns (phone, job_role, location) exist
            Integer v28Count = jdbcTemplate.queryForObject(
                    "SELECT COUNT(*) FROM information_schema.columns WHERE table_name = 'users' AND column_name = 'job_role'",
                    Integer.class
            );

            if (v28Count == null || v28Count == 0) {
                log.info("[DatabaseMigrationRunner] Applying V28__user_profile_enhancements.sql...");
                applyScript("V28__user_profile_enhancements.sql");
                log.info("[DatabaseMigrationRunner] V28 migration applied successfully.");
            } else {
                log.info("[DatabaseMigrationRunner] V28 schema is already up to date.");
            }

            // 8. Check if V29 server-managed Google OAuth columns exist
            Integer v29Count = jdbcTemplate.queryForObject(
                    "SELECT COUNT(*) FROM information_schema.columns WHERE table_name = 'user_oauth_tokens' AND column_name = 'reauth_required'",
                    Integer.class
            );

            if (v29Count == null || v29Count == 0) {
                log.info("[DatabaseMigrationRunner] Applying V29__google_oauth_server_tokens.sql...");
                applyScript("V29__google_oauth_server_tokens.sql");
                log.info("[DatabaseMigrationRunner] V29 migration applied successfully.");
            } else {
                log.info("[DatabaseMigrationRunner] V29 schema is already up to date.");
            }

            // 9. Check if V30 email mailbox reference tables exist
            Integer v30Count = jdbcTemplate.queryForObject(
                    "SELECT COUNT(*) FROM information_schema.tables WHERE table_name = 'email_message_mailboxes'",
                    Integer.class
            );

            if (v30Count == null || v30Count == 0) {
                log.info("[DatabaseMigrationRunner] Applying V30__email_mailbox_references.sql...");
                applyScript("V30__email_mailbox_references.sql");
                log.info("[DatabaseMigrationRunner] V30 migration applied successfully.");
            } else {
                log.info("[DatabaseMigrationRunner] V30 schema is already up to date.");
            }

            // 10. Check if V31 email sync retry queue exists
            Integer v31Count = jdbcTemplate.queryForObject(
                    "SELECT COUNT(*) FROM information_schema.tables WHERE table_name = 'email_sync_retries'",
                    Integer.class
            );

            if (v31Count == null || v31Count == 0) {
                log.info("[DatabaseMigrationRunner] Applying V31__email_sync_retries.sql...");
                applyScript("V31__email_sync_retries.sql");
                log.info("[DatabaseMigrationRunner] V31 migration applied successfully.");
            } else {
                log.info("[DatabaseMigrationRunner] V31 schema is already up to date.");
            }

            // 11. Check if V32 calendar event identity (one meeting per real event) exists
            Integer v32Count = jdbcTemplate.queryForObject(
                    "SELECT COUNT(*) FROM information_schema.tables WHERE table_name = 'meeting_event_refs'",
                    Integer.class
            );

            if (v32Count == null || v32Count == 0) {
                log.info("[DatabaseMigrationRunner] Applying V32__calendar_event_identity.sql...");
                applyScript("V32__calendar_event_identity.sql");
                log.info("[DatabaseMigrationRunner] V32 migration applied successfully.");
            } else {
                log.info("[DatabaseMigrationRunner] V32 schema is already up to date.");
            }

            // 12. Check if V33 calendar sync trigger types are allowed by the check constraint
            Integer v33Count = jdbcTemplate.queryForObject(
                    "SELECT COUNT(*) FROM pg_constraint WHERE conname = 'calendar_sync_jobs_trigger_type_check' "
                            + "AND pg_get_constraintdef(oid) LIKE '%SCHEDULED%'",
                    Integer.class
            );

            if (v33Count == null || v33Count == 0) {
                log.info("[DatabaseMigrationRunner] Applying V33__calendar_sync_trigger_types.sql...");
                applyScript("V33__calendar_sync_trigger_types.sql");
                log.info("[DatabaseMigrationRunner] V33 migration applied successfully.");
            } else {
                log.info("[DatabaseMigrationRunner] V33 schema is already up to date.");
            }

            // 13. Check if V34 AI assistant conversation tables exist
            Integer v34Count = jdbcTemplate.queryForObject(
                    "SELECT COUNT(*) FROM information_schema.tables WHERE table_name = 'ai_messages'",
                    Integer.class
            );

            if (v34Count == null || v34Count == 0) {
                log.info("[DatabaseMigrationRunner] Applying V34__ai_assistant.sql...");
                applyScript("V34__ai_assistant.sql");
                log.info("[DatabaseMigrationRunner] V34 migration applied successfully.");
            } else {
                log.info("[DatabaseMigrationRunner] V34 schema is already up to date.");
            }

            // 14. Check if V35 saved reports table (Report Builder) exists
            Integer v35Count = jdbcTemplate.queryForObject(
                    "SELECT COUNT(*) FROM information_schema.tables WHERE table_name = 'saved_reports'",
                    Integer.class
            );

            if (v35Count == null || v35Count == 0) {
                log.info("[DatabaseMigrationRunner] Applying V35__saved_reports.sql...");
                applyScript("V35__saved_reports.sql");
                log.info("[DatabaseMigrationRunner] V35 migration applied successfully.");
            } else {
                log.info("[DatabaseMigrationRunner] V35 schema is already up to date.");
            }
        } catch (Exception e) {
            log.error("[DatabaseMigrationRunner] Error verifying or applying migration: {}", e.getMessage(), e);
        }
    }

    private void applyScript(String scriptName) {
        try {
            ClassPathResource resource = new ClassPathResource(scriptName);
            if (!resource.exists()) {
                log.warn("[DatabaseMigrationRunner] Script resource {} not found on classpath.", scriptName);
                return;
            }

            String sql;
            try (BufferedReader reader = new BufferedReader(new InputStreamReader(resource.getInputStream(), StandardCharsets.UTF_8))) {
                StringBuilder sb = new StringBuilder();
                String line;
                while ((line = reader.readLine()) != null) {
                    String trimmed = line.trim();
                    if (!trimmed.startsWith("--")) {
                        sb.append(line).append("\n");
                    }
                }
                sql = sb.toString();
            }

            // Split by semicolon
            String[] statements = sql.split(";");
            for (String statement : statements) {
                String trimmed = statement.trim();
                if (!trimmed.isEmpty()) {
                    try {
                        jdbcTemplate.execute(trimmed);
                    } catch (Exception ex) {
                        log.warn("[DatabaseMigrationRunner] Warning executing statement: {}. Error: {}", trimmed, ex.getMessage());
                    }
                }
            }
        } catch (Exception e) {
            log.error("[DatabaseMigrationRunner] Failed to apply script {}: {}", scriptName, e.getMessage(), e);
        }
    }
}
