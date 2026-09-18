package com.econz.crm.migration;

import org.junit.jupiter.api.Test;

import java.io.BufferedReader;
import java.io.InputStreamReader;
import java.nio.charset.StandardCharsets;
import java.sql.Connection;
import java.sql.DriverManager;
import java.sql.Statement;

public class ClearTokensExecutorTest {

    @Test
    void clearTokensAndWatchState() throws Exception {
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

            try (Statement stmt = conn.createStatement()) {
                System.out.println("Clearing user_oauth_tokens table...");
                stmt.execute("TRUNCATE TABLE user_oauth_tokens");
                System.out.println("✅ user_oauth_tokens table cleared!");

                System.out.println("Clearing gmail_watch_state table...");
                stmt.execute("TRUNCATE TABLE gmail_watch_state");
                System.out.println("✅ gmail_watch_state table cleared!");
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
