package com.econz.crm.realtime;

import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;

import java.util.List;
import java.util.UUID;
import java.util.concurrent.atomic.AtomicLong;

/** Reads the change feed for the poll endpoint and keeps the table small. */
@Slf4j
@Service
@RequiredArgsConstructor
public class RecordChangeFeed {

    /** More than this since the last poll and the page should simply reload everything it shows. */
    static final int MAX_ROWS = 300;

    /**
     * Ids are taken when a row is inserted but become visible when it commits, so a row with a lower id can appear
     * after a higher one was already read. Rows this recent are sent again on every poll; the page ignores ids it has
     * already seen.
     */
    static final int OVERLAP_SECONDS = 5;

    private static final long CLEANUP_EVERY_MS = 10 * 60 * 1000L;

    private final JdbcTemplate jdbc;
    private final AtomicLong lastCleanup = new AtomicLong();

    public record Change(long id, String type, UUID recordId, String kind) {}

    /**
     * @param cursor   pass it back as {@code after} on the next poll
     * @param changes  what changed since {@code after}, oldest first
     * @param overflow more changed than is listed; reload the whole page
     */
    public record Page(long cursor, List<Change> changes, boolean overflow) {}

    public Page since(Long after) {
        cleanUpNowAndThen();
        if (after == null || after < 0) {
            // First poll of a page: start from now. (0 is a real cursor: the table was empty then.)
            Long max = jdbc.queryForObject("SELECT COALESCE(MAX(id), 0) FROM record_changes", Long.class);
            return new Page(max == null ? 0 : max, List.of(), false);
        }
        List<Change> rows = jdbc.query("""
                SELECT id, object_type, record_id, kind
                  FROM record_changes
                 WHERE id > ? OR created_at > now() - make_interval(secs => ?)
                 ORDER BY id
                 LIMIT ?
                """,
                (rs, i) -> new Change(rs.getLong(1), rs.getString(2), rs.getObject(3, UUID.class), rs.getString(4)),
                after, OVERLAP_SECONDS, MAX_ROWS + 1);
        boolean overflow = rows.size() > MAX_ROWS;
        if (overflow) rows = rows.subList(0, MAX_ROWS);
        long cursor = after;
        for (Change c : rows) cursor = Math.max(cursor, c.id());
        if (overflow) {
            // Skip to the newest row; the page reloads everything anyway.
            Long max = jdbc.queryForObject("SELECT COALESCE(MAX(id), 0) FROM record_changes", Long.class);
            if (max != null) cursor = Math.max(cursor, max);
        }
        return new Page(cursor, rows, overflow);
    }

    private void cleanUpNowAndThen() {
        long now = System.currentTimeMillis();
        long last = lastCleanup.get();
        if (now - last < CLEANUP_EVERY_MS || !lastCleanup.compareAndSet(last, now)) return;
        try {
            int removed = jdbc.update("DELETE FROM record_changes WHERE created_at < now() - interval '1 day'");
            if (removed > 0) log.debug("[RecordChanges] Removed {} old change notes", removed);
        } catch (Exception e) {
            log.debug("[RecordChanges] Clean-up failed: {}", e.getMessage());
        }
    }
}
