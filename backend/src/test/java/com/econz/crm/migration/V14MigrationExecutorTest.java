package com.econz.crm.migration;

import org.junit.jupiter.api.Test;

import java.io.BufferedReader;
import java.io.InputStreamReader;
import java.nio.charset.StandardCharsets;
import java.sql.Connection;
import java.sql.DriverManager;
import java.sql.Statement;

public class V14MigrationExecutorTest {

    @Test
    void executeV14Migration() throws Exception {
        String dbPassword = System.getenv("DB_PASSWORD");
        if (dbPassword == null || dbPassword.trim().isEmpty()) {
            dbPassword = fetchSecret("ECONZ_DB_PASSWORD", "testing-pardhesh");
        }

        String dbUser = System.getenv("DB_USERNAME") != null ? System.getenv("DB_USERNAME") : "postgres";
        String jdbcUrl = "jdbc:postgresql:///econz_crm?cloudSqlInstance=testing-pardhesh:asia-south1:econz-crm&socketFactory=com.google.cloud.sql.postgres.SocketFactory";

        System.out.println("Applying User-Level V14 migration to Cloud SQL database (econz_crm)...");
        try (Connection conn = DriverManager.getConnection(jdbcUrl, dbUser, dbPassword)) {
            System.out.println("✅ Connected to Cloud SQL successfully!");

            String sql = """
                ALTER TABLE contacts ADD COLUMN IF NOT EXISTS lead_status VARCHAR(100);
                CREATE INDEX IF NOT EXISTS idx_contacts_lead_status ON contacts (lead_status);

                UPDATE companies
                SET lifecycle_stage = (
                    ARRAY[
                        'New',
                        'Marketing Qualified',
                        'Sales Qualified',
                        'Opportunity',
                        'Customer'
                    ]
                )[floor(random() * 5 + 1)];

                UPDATE contacts
                SET lifecycle_stage = (
                    ARRAY[
                        'New',
                        'Marketing Qualified',
                        'Sales Qualified',
                        'Opportunity',
                        'Customer'
                    ]
                )[floor(random() * 5 + 1)];

                UPDATE contacts
                SET lead_status = (
                    ARRAY[
                        'New',
                        'In progress',
                        'Connected',
                        'Low engagement',
                        'High engagement',
                        'Re-Marketing',
                        'Unqualified drop'
                    ]
                )[floor(random() * 7 + 1)];
            """;

            try (Statement stmt = conn.createStatement()) {
                stmt.execute(sql);
                System.out.println("✅ Executed V14 migration SQL successfully!");
            }

            // Verify company records
            try (Statement stmt = conn.createStatement();
                 var rs = stmt.executeQuery("SELECT company_name, lifecycle_stage FROM companies LIMIT 5")) {
                System.out.println("=== SAMPLE COMPANIES ===");
                while (rs.next()) {
                    System.out.printf("Company: %s | LifecycleStage: %s%n",
                            rs.getString("company_name"),
                            rs.getString("lifecycle_stage"));
                }
            }

            // Verify contact records
            try (Statement stmt = conn.createStatement()) {
                var rs1 = stmt.executeQuery("SELECT count(*) as total, count(lead_status) as filled, count(*) - count(lead_status) as null_count FROM contacts");
                if (rs1.next()) {
                    System.out.printf("TOTAL CONTACTS: %d | FILLED LEAD_STATUS: %d | NULL LEAD_STATUS: %d%n",
                            rs1.getInt("total"), rs1.getInt("filled"), rs1.getInt("null_count"));
                }
                
                var rs2 = stmt.executeQuery("SELECT lead_status, count(*) as cnt FROM contacts GROUP BY lead_status");
                System.out.println("=== LEAD STATUS DISTRIBUTION ===");
                while (rs2.next()) {
                    System.out.printf("  %s: %d%n", rs2.getString("lead_status"), rs2.getInt("cnt"));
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
