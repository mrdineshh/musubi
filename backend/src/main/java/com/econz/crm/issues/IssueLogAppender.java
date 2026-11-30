package com.econz.crm.issues;

import ch.qos.logback.classic.Level;
import ch.qos.logback.classic.Logger;
import ch.qos.logback.classic.LoggerContext;
import ch.qos.logback.classic.spi.ILoggingEvent;
import ch.qos.logback.classic.spi.IThrowableProxy;
import ch.qos.logback.classic.spi.ThrowableProxy;
import ch.qos.logback.core.AppenderBase;
import jakarta.annotation.PostConstruct;
import jakarta.annotation.PreDestroy;
import org.slf4j.LoggerFactory;
import org.springframework.stereotype.Component;
import org.springframework.web.context.request.RequestContextHolder;
import org.springframework.web.context.request.ServletRequestAttributes;

/**
 * Listens to the application's own log: every error, and the quiet failures chosen by {@link LogIssueRules}, become
 * issues. So existing and future code is covered without calling anything.
 */
@Component
public class IssueLogAppender extends AppenderBase<ILoggingEvent> {

    private final IssueRecorder recorder;
    private final ThreadLocal<Boolean> busy = ThreadLocal.withInitial(() -> false);

    public IssueLogAppender(IssueRecorder recorder) {
        this.recorder = recorder;
    }

    @PostConstruct
    void attach() {
        if (!(LoggerFactory.getILoggerFactory() instanceof LoggerContext context)) return;
        setContext(context);
        setName("musubi-issues");
        start();
        context.getLogger(Logger.ROOT_LOGGER_NAME).addAppender(this);
    }

    @PreDestroy
    void detach() {
        if (LoggerFactory.getILoggerFactory() instanceof LoggerContext context) {
            context.getLogger(Logger.ROOT_LOGGER_NAME).detachAppender(this);
        }
        stop();
    }

    @Override
    protected void append(ILoggingEvent event) {
        if (event.getLevel().toInt() < Level.WARN_INT || busy.get()) return;
        busy.set(true);
        try {
            String route = null;
            java.util.UUID user = null;
            if (RequestContextHolder.getRequestAttributes() instanceof ServletRequestAttributes attributes) {
                try {
                    route = RequestInfo.route(attributes.getRequest());
                    user = RequestInfo.userId(attributes.getRequest());
                } catch (IllegalStateException e) {
                    // the request has finished
                }
            }
            IThrowableProxy proxy = event.getThrowableProxy();
            Throwable thrown = proxy instanceof ThrowableProxy p ? p.getThrowable() : null;
            IssueEvent issue = LogIssueRules.classify(event.getLoggerName(), event.getLevel().toInt() >= Level.ERROR_INT,
                    event.getMessage(), event.getArgumentArray(), event.getFormattedMessage(), thrown, route, user);
            if (issue != null) recorder.record(issue);
        } catch (RuntimeException e) {
            addError("Could not examine a log line", e);
        } finally {
            busy.set(false);
        }
    }
}
