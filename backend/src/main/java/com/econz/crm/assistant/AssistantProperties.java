package com.econz.crm.assistant;

import org.springframework.boot.context.properties.ConfigurationProperties;

/** Bound from {@code app.assistant.*} in application.yml. */
@ConfigurationProperties(prefix = "app.assistant")
public record AssistantProperties(
        boolean enabled,
        Gemini gemini,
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
}
