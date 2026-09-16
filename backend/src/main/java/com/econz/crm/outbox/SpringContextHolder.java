package com.econz.crm.outbox;

import lombok.NonNull;
import org.springframework.context.ApplicationContext;
import org.springframework.context.ApplicationContextAware;
import org.springframework.stereotype.Component;

/**
 * Provides static access to the Spring ApplicationContext.
 *
 * Used by OutboxPublisher to look up PubSubTemplate at runtime only when
 * app.pubsub.enabled=true, avoiding a hard compile-time dependency that
 * would cause startup failures in local development environments.
 */
@Component
public class SpringContextHolder implements ApplicationContextAware {

    private static ApplicationContext context;

    @Override
    public void setApplicationContext(@NonNull ApplicationContext applicationContext) {
        context = applicationContext;
    }

    public static <T> T getBean(Class<T> type) {
        if (context == null) {
            throw new IllegalStateException("ApplicationContext has not been initialised yet");
        }
        return context.getBean(type);
    }
}
