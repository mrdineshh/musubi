package com.econz.crm.pubsub;

import com.google.cloud.spring.pubsub.core.PubSubTemplate;
import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.scheduling.annotation.EnableScheduling;

/**
 * Google Cloud Pub/Sub configuration for Econz CRM.
 *
 * Only activated when {@code app.pubsub.enabled=true}.
 * In local development (default: false) no Pub/Sub beans are created,
 * the scheduler still runs but is a no-op, and the worker bean is skipped.
 *
 * Authentication uses Application Default Credentials (ADC):
 *  - Locally: gcloud auth application-default login
 *  - Cloud Run: the service's attached Google-managed service account
 *
 * No service-account JSON files are used or committed.
 */
@Configuration
@EnableScheduling
@Slf4j
public class PubSubConfig {

    @Value("${app.pubsub.enabled:false}")
    private boolean pubsubEnabled;

    @Value("${app.pubsub.project-id:testing-pardhesh}")
    private String projectId;

    @Value("${app.pubsub.topic.crm-events:crm-events}")
    private String crmEventsTopic;

    @Value("${app.pubsub.topic.calendar-events:calendar-events}")
    private String calendarEventsTopic;

    @Value("${app.pubsub.topic.dead-letter:crm-dead-letter}")
    private String deadLetterTopic;

    /**
     * Log Pub/Sub configuration on startup so operators can confirm the effective settings.
     * Runs unconditionally so that local developers see the disabled state clearly.
     */
    @Bean
    public PubSubConfigLogger pubSubConfigLogger() {
        return new PubSubConfigLogger(pubsubEnabled, projectId, crmEventsTopic, calendarEventsTopic, deadLetterTopic);
    }

    /**
     * Simple startup logger — separate class to avoid bean creation side-effects.
     */
    @Slf4j
    public static class PubSubConfigLogger {
        public PubSubConfigLogger(boolean enabled, String projectId,
                                  String crmTopic, String calendarTopic, String dlqTopic) {
            if (enabled) {
                log.info("[PubSubConfig] Pub/Sub ENABLED — project={} crmTopic={} calendarTopic={} dlq={}",
                        projectId, crmTopic, calendarTopic, dlqTopic);
            } else {
                log.info("[PubSubConfig] Pub/Sub DISABLED (app.pubsub.enabled=false). " +
                        "Outbox events will accumulate in outbox_events until enabled.");
            }
        }
    }

    /**
     * Validate that PubSubTemplate is available when Pub/Sub is enabled.
     * This bean only exists when enabled=true, causing a fast-fail at startup
     * if the spring-cloud-gcp-starter-pubsub dependency is missing.
     */
    @Bean
    @ConditionalOnProperty(name = "app.pubsub.enabled", havingValue = "true")
    public Object pubSubHealthCheck(PubSubTemplate pubSubTemplate) {
        log.info("[PubSubConfig] PubSubTemplate wired successfully");
        return new Object();
    }
}
