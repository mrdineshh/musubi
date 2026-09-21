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

public class V7MigrationExecutorTest {

    @Test
    void executeV7Migration() throws Exception {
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

            // Read V7 migration SQL script
            InputStream is = getClass().getClassLoader().getResourceAsStream("V7__report_permissions.sql");
            if (is == null) {
                throw new IllegalStateException("Could not find V7__report_permissions.sql on classpath!");
            }
            String sql = new String(is.readAllBytes(), StandardCharsets.UTF_8);

            System.out.println("Executing V7__report_permissions.sql...");
            try (Statement stmt = conn.createStatement()) {
                stmt.execute(sql);
            }
            System.out.println("✅ Successfully executed V7 migration script in Cloud SQL!");

            // Verify newly created permission
            assertTrue(permissionExists(conn, "report.export"), "report.export permission should exist");
            assertTrue(permissionExists(conn, "report.view"), "report.view permission should exist");
            assertTrue(permissionExists(conn, "dashboard.view"), "dashboard.view permission should exist");

            // Verify role assignments
            assertTrue(roleHasPermission(conn, "ADMIN", "report.export"), "ADMIN should have report.export");
            assertTrue(roleHasPermission(conn, "USER", "report.export"), "USER should have report.export");
            assertTrue(roleHasPermission(conn, "ADMIN", "dashboard.view"), "ADMIN should have dashboard.view");
            assertTrue(roleHasPermission(conn, "USER", "dashboard.view"), "USER should have dashboard.view");
            assertTrue(roleHasPermission(conn, "VIEWER", "dashboard.view"), "VIEWER should have dashboard.view");

            System.out.println("✅ VERIFIED: All Report & Dashboard permissions are live and assigned in Cloud SQL!");
        }
    }

    private boolean permissionExists(Connection conn, String permName) throws Exception {
        String query = "SELECT count(*) FROM permissions WHERE name = '" + permName + "'";
        try (Statement stmt = conn.createStatement();
             ResultSet rs = stmt.executeQuery(query)) {
            if (rs.next()) {
                return rs.getInt(1) > 0;
            }
        }
        return false;
    }

    private boolean roleHasPermission(Connection conn, String roleName, String permName) throws Exception {
        String query = "SELECT count(*) FROM role_permissions rp " +
                "JOIN roles r ON r.id = rp.role_id " +
                "JOIN permissions p ON p.id = rp.permission_id " +
                "WHERE r.name = '" + roleName + "' AND p.name = '" + permName + "'";
        try (Statement stmt = conn.createStatement();
             ResultSet rs = stmt.executeQuery(query)) {
            if (rs.next()) {
                return rs.getInt(1) > 0;
            }
        }
        return false;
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
