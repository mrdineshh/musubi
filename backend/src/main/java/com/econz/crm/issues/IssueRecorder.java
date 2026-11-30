package com.econz.crm.issues;

import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Component;
import org.springframework.web.context.request.RequestAttributes;
import org.springframework.web.context.request.RequestContextHolder;

import java.time.LocalDateTime;
import java.time.ZoneOffset;
import java.util.ArrayList;
import java.util.HashSet;
import java.util.Iterator;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import java.util.concurrent.locks.ReentrantLock;

/**
 * Collects problems and writes them to the database. Recording only touches memory (it is called from inside logging),
 * repeats of one problem are merged, and the writing happens after a request has finished. Nothing here ever throws or
 * disturbs the work that failed; if the database cannot be reached, what was collected is kept and tried again later.
 */
@Component
@Slf4j
public class IssueRecorder {

    /** Set on a request once a problem was recorded for it, so the same failure is not recorded a second time. */
    public static final String RECORDED = "musubi.issueRecorded";

    private static final int MAX_PENDING = 200;
    private static final long RETRY_AFTER_MS = 60_000;

    private final IssueStore store;
    private final Map<String, Pending> pending = new LinkedHashMap<>();
    private final ReentrantLock writing = new ReentrantLock();
    private volatile long retryAt;

    @Value("${app.issues.enabled:true}")
    private boolean enabled = true;

    @Value("${app.issues.retention-days:90}")
    private int retentionDays = 90;

    public IssueRecorder(IssueStore store) {
        this.store = store;
    }

    private static final class Pending {
        IssueEvent latest;
        long hits;
        final Set<UUID> users = new HashSet<>();
        LocalDateTime seen;
    }

    public void record(IssueEvent event) {
        if (!enabled || event == null) return;
        try {
            RequestAttributes request = RequestContextHolder.getRequestAttributes();
            if (request != null) request.setAttribute(RECORDED, true, RequestAttributes.SCOPE_REQUEST);
        } catch (RuntimeException e) {
            // the request is already over
        }
        synchronized (pending) {
            String key = event.fingerprint();
            Pending p = pending.get(key);
            if (p == null) {
                if (pending.size() >= MAX_PENDING) return;   // a flood of different problems: the first ones are enough
                p = new Pending();
                pending.put(key, p);
            }
            p.latest = event;
            p.hits++;
            if (event.userId() != null && p.users.size() < 100) p.users.add(event.userId());
            p.seen = LocalDateTime.now(ZoneOffset.UTC);
        }
    }

    /** Writes what has been collected. Only one thread writes at a time; others carry straight on. */
    public void flush() {
        if (System.currentTimeMillis() < retryAt) return;
        synchronized (pending) {
            if (pending.isEmpty()) return;
        }
        if (!writing.tryLock()) return;
        try {
            List<Map.Entry<String, Pending>> batch;
            synchronized (pending) {
                batch = new ArrayList<>(pending.entrySet().stream()
                        .map(e -> Map.entry(e.getKey(), e.getValue())).toList());
                pending.clear();
            }
            String revision = System.getenv("K_REVISION");
            for (Iterator<Map.Entry<String, Pending>> it = batch.iterator(); it.hasNext(); ) {
                Map.Entry<String, Pending> entry = it.next();
                Pending p = entry.getValue();
                try {
                    store.save(p.latest, p.hits, p.users, p.seen, revision);
                    it.remove();
                } catch (RuntimeException e) {
                    log.warn("Could not save detected issues, will try again: {}", e.getClass().getSimpleName());
                    retryAt = System.currentTimeMillis() + RETRY_AFTER_MS;
                    putBack(batch);
                    return;
                }
            }
        } finally {
            writing.unlock();
        }
    }

    private void putBack(List<Map.Entry<String, Pending>> unsaved) {
        synchronized (pending) {
            for (Map.Entry<String, Pending> e : unsaved) {
                pending.merge(e.getKey(), e.getValue(), (newer, older) -> {
                    newer.hits += older.hits;
                    newer.users.addAll(older.users);
                    return newer;
                });
            }
        }
    }

    /** Removes issues not seen for the retention period. Returns how many were removed. */
    public int purgeExpired() {
        if (retentionDays <= 0) return 0;
        return store.deleteNotSeenSince(LocalDateTime.now(ZoneOffset.UTC).minusDays(retentionDays));
    }
}
