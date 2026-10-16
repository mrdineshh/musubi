package com.econz.crm.assistant;

import org.springframework.boot.context.properties.ConfigurationProperties;

/** Bound from {@code app.assistant.*} in application.yml. */
@ConfigurationProperties(prefix = "app.assistant")
public record AssistantProperties(
        boolean enabled,
        Gemini gemini,
        Limits limits,
        int maxToolSteps,
        int historyMessages) {

    public record Gemini(
            String projectId,
            String location,
            String model,
            double temperature,
            int maxOutputTokens,
            int timeoutSeconds,
            /** low | medium | high (blank = model default). Lower = faster, shallower reasoning. */
            String thinkingLevel) {}

    /** Per-user usage limits. A value of 0 or less disables that limit. */
    public record Limits(
            /** Messages one user may send per rolling minute (counted per server instance). */
            int requestsPerMinute,
            /** Questions one user may have running at the same time (per server instance). */
            int maxConcurrent,
            /** Model tokens (prompt + answer) one user may consume in any rolling 24 hours. */
            long dailyTokenLimit) {}
}
