package com.econz.crm;

import org.springframework.boot.SpringApplication;
import org.springframework.boot.autoconfigure.SpringBootApplication;

import java.util.TimeZone;

@SpringBootApplication
public class CrmApplication {
    public static void main(String[] args) {
        // Every timestamp the application stores (created_at etc.) is a zone-less LocalDateTime that the API and the
        // frontend read as UTC. Pin the JVM to UTC so the value is the same wherever the server runs: Cloud Run is
        // already UTC, but a developer machine in IST would otherwise write local times (5h30m ahead) into the same
        // database. Must run before Spring/Hibernate create any timestamp.
        TimeZone.setDefault(TimeZone.getTimeZone("UTC"));
        SpringApplication.run(CrmApplication.class, args);
    }
}
