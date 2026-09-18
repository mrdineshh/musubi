package com.econz.crm.migration;

import org.junit.jupiter.api.Test;

import java.io.BufferedReader;
import java.io.InputStream;
import java.io.InputStreamReader;
import java.nio.charset.StandardCharsets;
import java.sql.Connection;
import java.sql.DriverManager;
import java.sql.ResultSet;
import java.sql.Statement;

import static org.junit.jupiter.api.Assertions.assertTrue;

public class V6MigrationExecutorTest {

    @Test
    void executeV6Migration() throws Exception {
        String dbPassword = System.getenv("DB_PASSWORD");
        if (dbPassword == null || dbPassword.trim().isEmpty()) {
            System.out.println("Fetching DB_PASSWORD from Google Secret Manager...");
            dbPassword = fetchSecret("ECONZ_DB_PASSWORD", "testing-pardhesh");
        }

        String dbUser = System.getenv("DB_USERNAME") != null ? System.getenv("DB_USERNAME") : "postgres";
        String jdbcUrl = "jdbc:postgresql:///econz_crm?cloudSqlInstance=testing-pardhesh:asia-south1:econz-crm&socketFactory=com.google.cloud.sql.postgres.SocketFactory";

        System.out.println("Connecting to Cloud SQL database (econz_crm)...");
        try (Connection conn = DriverManager.getConnection(jdbcUrl, dbUser, dbPassword)) {
            System.out.println("✅ Connected to Cloud SQL successfully!");

            // Read V6 migration SQL script
            InputStream is = getClass().getClassLoader().getResourceAsStream("V6__email_threading_schema.sql");
            if (is == null) {
                throw new IllegalStateException("Could not find V6__email_threading_schema.sql on classpath!");
            }
            String sql = new String(is.readAllBytes(), StandardCharsets.UTF_8);

            System.out.println("Executing V6__email_threading_schema.sql...");
            try (Statement stmt = conn.createStatement()) {
                stmt.execute(sql);
            }
            System.out.println("✅ Successfully executed V6 migration script in Cloud SQL!");

            // Verify newly created tables
            assertTrue(tableExists(conn, "email_threads"), "email_threads table should exist");
            assertTrue(tableExists(conn, "email_thread_associations"), "email_thread_associations table should exist");
            assertTrue(tableExists(conn, "email_messages"), "email_messages table should exist");
            assertTrue(tableExists(conn, "gmail_watch_state"), "gmail_watch_state table should exist");
            assertTrue(tableExists(conn, "user_oauth_tokens"), "user_oauth_tokens table should exist");

            // Verify added columns on activities table
            assertTrue(columnExists(conn, "activities", "gmail_message_id"), "activities.gmail_message_id column should exist");
            assertTrue(columnExists(conn, "activities", "gmail_thread_id"), "activities.gmail_thread_id column should exist");
            assertTrue(columnExists(conn, "activities", "email_direction"), "activities.email_direction column should exist");

            System.out.println("✅ VERIFIED: All Phase 7 tables and columns are now live in Cloud SQL!");
        }
    }

    private String fetchSecret(String secretName, String projectId) {
        try {
            Process process = new ProcessBuilder(
                    "gcloud.cmd", "secrets", "versions", "access", "latest",
                    "--secret=" + secretName,
                    "--project=" + projectId
            ).redirectErrorStream(true).start();

            try (BufferedReader reader = new BufferedReader(new InputStreamReader(process.getInputStream(), StandardCharsets.UTF_8))) {
                StringBuilder output = new StringBuilder();
                String line;
                while ((line = reader.readLine()) != null) {
                    output.append(line);
                }
                int exitCode = process.waitFor();
                if (exitCode != 0) {
                    throw new IllegalStateException("gcloud failed with exit code " + exitCode + ": " + output);
                }
                return output.toString().trim();
            }
        } catch (Exception e) {
            // fallback without .cmd
            try {
                Process process = new ProcessBuilder(
                        "gcloud", "secrets", "versions", "access", "latest",
                        "--secret=" + secretName,
                        "--project=" + projectId
                ).redirectErrorStream(true).start();

                try (BufferedReader reader = new BufferedReader(new InputStreamReader(process.getInputStream(), StandardCharsets.UTF_8))) {
                    StringBuilder output = new StringBuilder();
                    String line;
                    while ((line = reader.readLine()) != null) {
                        output.append(line);
                    }
                    process.waitFor();
                    return output.toString().trim();
                }
            } catch (Exception ex) {
                throw new RuntimeException("Failed to fetch secret: " + e.getMessage(), e);
            }
        }
    }

    private boolean tableExists(Connection conn, String tableName) throws Exception {
        String query = "SELECT count(*) FROM information_schema.tables WHERE table_schema = 'public' AND table_name = '" + tableName + "'";
        try (Statement stmt = conn.createStatement();
             ResultSet rs = stmt.executeQuery(query)) {
            if (rs.next()) {
                return rs.getInt(1) > 0;
            }
        }
        return false;
    }

    private boolean columnExists(Connection conn, String tableName, String columnName) throws Exception {
        String query = "SELECT count(*) FROM information_schema.columns WHERE table_schema = 'public' AND table_name = '" + tableName + "' AND column_name = '" + columnName + "'";
        try (Statement stmt = conn.createStatement();
             ResultSet rs = stmt.executeQuery(query)) {
            if (rs.next()) {
                return rs.getInt(1) > 0;
            }
        }
        return false;
    }
}
