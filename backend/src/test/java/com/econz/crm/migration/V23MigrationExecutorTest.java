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

public class V23MigrationExecutorTest {

    @Test
    void executeV23Migration() throws Exception {
        String dbPassword = System.getenv("DB_PASSWORD");
        if (dbPassword == null || dbPassword.trim().isEmpty()) {
            dbPassword = fetchSecret("ECONZ_DB_PASSWORD", "testing-pardhesh");
        }

        String dbUser = System.getenv("DB_USERNAME") != null ? System.getenv("DB_USERNAME") : "postgres";
        String jdbcUrl = "jdbc:postgresql:///econz_crm?cloudSqlInstance=testing-pardhesh:asia-south1:econz-crm&socketFactory=com.google.cloud.sql.postgres.SocketFactory";

        System.out.println("Applying V23 Meetings and Calendar Integration migration to Cloud SQL (econz_crm)...");
        try (Connection conn = DriverManager.getConnection(jdbcUrl, dbUser, dbPassword)) {
            System.out.println(" Connected to Cloud SQL successfully!");

            // Read V23 SQL script
            InputStream is = getClass().getResourceAsStream("/V23__meetings_and_calendar_integration.sql");
            if (is == null) {
                throw new IllegalStateException("V23__meetings_and_calendar_integration.sql not found on classpath!");
            }

            String sql;
            try (BufferedReader reader = new BufferedReader(new InputStreamReader(is, StandardCharsets.UTF_8))) {
                StringBuilder sb = new StringBuilder();
                String line;
                while ((line = reader.readLine()) != null) {
                    sb.append(line).append("\n");
                }
                sql = sb.toString();
            }

            try (Statement stmt = conn.createStatement()) {
                stmt.execute(sql);
                System.out.println(" Executed V23 migration script successfully!");
            }

            // Verify created tables
            try (Statement stmt = conn.createStatement();
                 ResultSet rs = stmt.executeQuery(
                         "SELECT table_name FROM information_schema.tables WHERE table_schema = 'public' AND table_name IN ('meetings', 'meeting_attendees', 'google_calendar_integration_state', 'google_calendar_watch_state')")) {
                System.out.println("\n=== VERIFIED TABLES IN DB ===");
                while (rs.next()) {
                    System.out.println("Table: " + rs.getString("table_name"));
                }
            }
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
                throw new RuntimeException("Failed to fetch secret: " + ex.getMessage(), ex);
            }
        }
    }
}
