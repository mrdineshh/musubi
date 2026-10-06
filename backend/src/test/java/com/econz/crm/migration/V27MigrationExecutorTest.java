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

public class V27MigrationExecutorTest {

    @Test
    void executeAndVerifyV27Migration() throws Exception {
        String dbPassword = System.getenv("DB_PASSWORD");
        if (dbPassword == null || dbPassword.trim().isEmpty()) {
            dbPassword = fetchSecret("ECONZ_DB_PASSWORD", "testing-pardhesh");
        }

        String dbUser = System.getenv("DB_USERNAME") != null ? System.getenv("DB_USERNAME") : "postgres";
        String jdbcUrl = "jdbc:postgresql:///econz_crm?cloudSqlInstance=testing-pardhesh:asia-south1:econz-crm&socketFactory=com.google.cloud.sql.postgres.SocketFactory";

        System.out.println("Checking / Applying V27 Calendar tracking_started_at migration to Cloud SQL (econz_crm)...");
        try (Connection conn = DriverManager.getConnection(jdbcUrl, dbUser, dbPassword)) {
            System.out.println(" Connected to Cloud SQL successfully!");

            // 1. Check if column exists
            boolean columnExists = false;
            try (Statement stmt = conn.createStatement();
                 ResultSet rs = stmt.executeQuery(
                         "SELECT column_name, data_type FROM information_schema.columns " +
                         "WHERE table_name = 'google_calendar_integration_state' AND column_name = 'tracking_started_at'")) {
                if (rs.next()) {
                    columnExists = true;
                    System.out.println(" tracking_started_at column is already present: " + rs.getString("column_name") + " (" + rs.getString("data_type") + ")");
                }
            }

            if (!columnExists) {
                System.out.println("Column not present. Executing V27 migration script now...");
                InputStream is = getClass().getResourceAsStream("/V27__calendar_tracking_started_at.sql");
                if (is == null) {
                    throw new IllegalStateException("V27__calendar_tracking_started_at.sql not found on classpath!");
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
                    System.out.println(" Executed V27 migration script successfully!");
                }
            }

            // 2. Query and display table columns and records
            System.out.println("\n=== VERIFIED COLUMNS IN google_calendar_integration_state ===");
            try (Statement stmt = conn.createStatement();
                 ResultSet rs = stmt.executeQuery(
                         "SELECT column_name, data_type, is_nullable FROM information_schema.columns " +
                         "WHERE table_name = 'google_calendar_integration_state' ORDER BY ordinal_position")) {
                while (rs.next()) {
                    System.out.printf("  - %s (%s, nullable=%s)%n",
                            rs.getString("column_name"),
                            rs.getString("data_type"),
                            rs.getString("is_nullable"));
                }
            }

            System.out.println("\n=== ROWS IN google_calendar_integration_state ===");
            try (Statement stmt = conn.createStatement();
                 ResultSet rs = stmt.executeQuery(
                         "SELECT id, calendar_email, integration_status, connected_at, tracking_started_at FROM google_calendar_integration_state")) {
                int count = 0;
                while (rs.next()) {
                    count++;
                    System.out.printf("Row %d: id=%s | email=%s | status=%s | connected_at=%s | tracking_started_at=%s%n",
                            count,
                            rs.getString("id"),
                            rs.getString("calendar_email"),
                            rs.getString("integration_status"),
                            rs.getString("connected_at"),
                            rs.getString("tracking_started_at"));
                }
                if (count == 0) {
                    System.out.println(" (0 rows currently in table)");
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
