package com.econz.crm.assistant;

import org.springframework.boot.context.properties.EnableConfigurationProperties;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;

import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.atomic.AtomicInteger;

@Configuration
@EnableConfigurationProperties(AssistantProperties.class)
public class AssistantConfig {

    /**
     * Runs streamed assistant turns off the request thread, so status events can be flushed to the browser while
     * the model works. Concurrency is bounded per user by {@link AssistantRateLimiter}.
     */
    @Bean(destroyMethod = "shutdown")
    public ExecutorService assistantExecutor() {
        AtomicInteger n = new AtomicInteger();
        return Executors.newCachedThreadPool(r -> {
            Thread t = new Thread(r, "assistant-" + n.incrementAndGet());
            t.setDaemon(true);
            return t;
        });
    }
}
