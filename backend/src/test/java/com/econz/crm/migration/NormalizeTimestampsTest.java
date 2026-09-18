package com.econz.crm.migration;

import org.junit.jupiter.api.Test;

import java.io.BufferedReader;
import java.io.InputStreamReader;
import java.nio.charset.StandardCharsets;
import java.sql.Connection;
import java.sql.DriverManager;
import java.sql.ResultSet;
import java.sql.Statement;

public class NormalizeTimestampsTest {

    @Test
    void inspectAndNormalize() throws Exception {
        String dbPassword = System.getenv("DB_PASSWORD");
        if (dbPassword == null || dbPassword.trim().isEmpty()) {
            System.out.println("Fetching DB_PASSWORD from Google Secret Manager...");
            dbPassword = fetchSecret("ECONZ_DB_PASSWORD", "testing-pardhesh");
        }

        String dbUser = System.getenv("DB_USERNAME") != null ? System.getenv("DB_USERNAME") : "postgres";
        String jdbcUrl = "jdbc:postgresql:///econz_crm?cloudSqlInstance=testing-pardhesh:asia-south1:econz-crm&socketFactory=com.google.cloud.sql.postgres.SocketFactory";

        System.out.println("Connecting to Cloud SQL database (econz_crm)...");
        try (Connection conn = DriverManager.getConnection(jdbcUrl, dbUser, dbPassword)) {
            System.out.println(" Connected to Cloud SQL successfully!");

            try (Statement stmt = conn.createStatement()) {
                System.out.println("--- Normalizing morning local test records from Sep 17 ---");
                
                int updatedActivities = stmt.executeUpdate(
                        "UPDATE activities SET " +
                        "  activity_date = activity_date - INTERVAL '5 hours 30 minutes', " +
                        "  created_at = created_at - INTERVAL '5 hours 30 minutes', " +
                        "  updated_at = updated_at - INTERVAL '5 hours 30 minutes' " +
                        "WHERE created_at >= '2026-09-17 09:00:00' AND created_at <= '2026-09-17 12:30:00'"
                );
                System.out.println("✅ Normalized " + updatedActivities + " activities.");

                int updatedThreads = stmt.executeUpdate(
                        "UPDATE email_threads SET " +
                        "  last_message_at = last_message_at - INTERVAL '5 hours 30 minutes', " +
                        "  created_at = created_at - INTERVAL '5 hours 30 minutes', " +
                        "  updated_at = updated_at - INTERVAL '5 hours 30 minutes' " +
                        "WHERE created_at >= '2026-09-17 09:00:00' AND created_at <= '2026-09-17 12:30:00'"
                );
                System.out.println("✅ Normalized " + updatedThreads + " email_threads.");

                int updatedMessages = stmt.executeUpdate(
                        "UPDATE email_messages SET " +
                        "  sent_at = sent_at - INTERVAL '5 hours 30 minutes', " +
                        "  created_at = created_at - INTERVAL '5 hours 30 minutes' " +
                        "WHERE created_at >= '2026-09-17 09:00:00' AND created_at <= '2026-09-17 12:30:00'"
                );
                System.out.println("✅ Normalized " + updatedMessages + " email_messages.");

                System.out.println("--- Normalized activities ---");
                ResultSet rs = stmt.executeQuery(
                        "SELECT id, subject, activity_date, created_at, gmail_thread_id FROM activities ORDER BY activity_date DESC LIMIT 25"
                );
                while (rs.next()) {
                    System.out.println(String.format("id=%s subject='%s' activity_date=%s created_at=%s threadId=%s",
                            rs.getString("id"), rs.getString("subject"), rs.getString("activity_date"),
                            rs.getString("created_at"), rs.getString("gmail_thread_id")));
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
            throw new RuntimeException("Failed to fetch secret: " + secretName, e);
        }
    }
}
