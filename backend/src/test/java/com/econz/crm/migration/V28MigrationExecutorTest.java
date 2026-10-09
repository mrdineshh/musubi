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

public class V28MigrationExecutorTest {

    @Test
    void executeAndVerifyV28Migration() throws Exception {
        String dbPassword = System.getenv("DB_PASSWORD");
        if (dbPassword == null || dbPassword.trim().isEmpty()) {
            dbPassword = fetchSecret("ECONZ_DB_PASSWORD", "testing-pardhesh");
        }

        String dbUser = System.getenv("DB_USERNAME") != null ? System.getenv("DB_USERNAME") : "postgres";
        String jdbcUrl = "jdbc:postgresql:///econz_crm?cloudSqlInstance=testing-pardhesh:asia-south1:econz-crm&socketFactory=com.google.cloud.sql.postgres.SocketFactory";

        System.out.println("Checking / Applying V28 User Profile Enhancements migration to Cloud SQL (econz_crm)...");
        try (Connection conn = DriverManager.getConnection(jdbcUrl, dbUser, dbPassword)) {
            System.out.println(" Connected to Cloud SQL successfully!");

            // 1. Check if columns exist
            boolean jobRoleExists = false;
            try (Statement stmt = conn.createStatement();
                 ResultSet rs = stmt.executeQuery(
                         "SELECT column_name, data_type FROM information_schema.columns " +
                         "WHERE table_name = 'users' AND column_name = 'job_role'")) {
                if (rs.next()) {
                    jobRoleExists = true;
                    System.out.println(" job_role column is already present: " + rs.getString("column_name") + " (" + rs.getString("data_type") + ")");
                }
            }

            if (!jobRoleExists) {
                System.out.println("Columns not present. Executing V28 migration script now...");
                InputStream is = getClass().getResourceAsStream("/V28__user_profile_enhancements.sql");
                if (is == null) {
                    throw new IllegalStateException("V28__user_profile_enhancements.sql not found on classpath!");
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
                    System.out.println(" Executed V28 migration script successfully!");
                }
            }

            // 2. Query and display table columns in users
            System.out.println("\n=== VERIFIED COLUMNS IN users ===");
            try (Statement stmt = conn.createStatement();
                 ResultSet rs = stmt.executeQuery(
                         "SELECT column_name, data_type, is_nullable FROM information_schema.columns " +
                         "WHERE table_name = 'users' ORDER BY ordinal_position")) {
                while (rs.next()) {
                    System.out.printf("  - %s (%s, nullable=%s)%n",
                            rs.getString("column_name"),
                            rs.getString("data_type"),
                            rs.getString("is_nullable"));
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
