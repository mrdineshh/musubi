package com.econz.crm.migration;

import org.junit.jupiter.api.Test;

import java.io.BufferedReader;
import java.io.InputStreamReader;
import java.nio.charset.StandardCharsets;
import java.sql.Connection;
import java.sql.DriverManager;
import java.sql.ResultSet;
import java.sql.Statement;

public class V16MigrationExecutorTest {

    @Test
    void executeV16Migration() throws Exception {
        String dbPassword = System.getenv("DB_PASSWORD");
        if (dbPassword == null || dbPassword.trim().isEmpty()) {
            dbPassword = fetchSecret("ECONZ_DB_PASSWORD", "testing-pardhesh");
        }

        String dbUser = System.getenv("DB_USERNAME") != null ? System.getenv("DB_USERNAME") : "postgres";
        String jdbcUrl = "jdbc:postgresql:///econz_crm?cloudSqlInstance=testing-pardhesh:asia-south1:econz-crm&socketFactory=com.google.cloud.sql.postgres.SocketFactory";

        System.out.println("Applying V16 Role adjustment to Cloud SQL (econz_crm)...");
        try (Connection conn = DriverManager.getConnection(jdbcUrl, dbUser, dbPassword)) {
            System.out.println("✅ Connected to Cloud SQL successfully!");

            String sql = """
                -- pardhesh.m@econz.net is the ONLY Super Admin
                UPDATE users
                SET role_id = '00000000-0000-0000-0000-000000000000',
                    is_active = true
                WHERE LOWER(TRIM(email)) = 'pardhesh.m@econz.net';

                -- dinesh.h@econz.net is changed to ADMIN
                UPDATE users
                SET role_id = '00000000-0000-0000-0000-000000000001',
                    is_active = true
                WHERE LOWER(TRIM(email)) = 'dinesh.h@econz.net';
            """;

            try (Statement stmt = conn.createStatement()) {
                stmt.execute(sql);
                System.out.println("✅ Executed role update SQL successfully!");
            }

            // Verify users and their assigned roles
            try (Statement stmt = conn.createStatement();
                 ResultSet rs = stmt.executeQuery(
                         "SELECT u.email, u.name, u.is_active, r.name as role_name " +
                         "FROM users u LEFT JOIN roles r ON u.role_id = r.id " +
                         "ORDER BY u.email ASC")) {
                System.out.println("\n=== CURRENT USERS AND ROLES IN DB ===");
                while (rs.next()) {
                    System.out.printf("User: %-35s | Active: %-5s | Role: %s%n",
                            rs.getString("email"),
                            rs.getBoolean("is_active"),
                            rs.getString("role_name"));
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
                throw new RuntimeException("Failed to fetch secret: " + e.getMessage(), e);
            }
        }
    }
}