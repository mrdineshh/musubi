package com.econz.crm.realtime;

import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.stereotype.Component;

import javax.sql.DataSource;
import java.sql.Connection;
import java.sql.PreparedStatement;
import java.util.Collection;
import java.util.UUID;

/**
 * Writes change notes after the business transaction has committed. It borrows its own pooled connection in
 * auto-commit mode (never the transaction's connection, which has already committed), and it never throws: a missed
 * note only means a page refreshes on its next change, while a failure here must not fail the user's save.
 */
@Slf4j
@Component
@RequiredArgsConstructor
class RecordChangeWriter {

    private static final String INSERT =
            "INSERT INTO record_changes (object_type, record_id, kind) VALUES (?, ?, ?)";

    /** The records an activity is linked to: their timelines changed. */
    private static final String INSERT_ACTIVITY_LINKS = """
            INSERT INTO record_changes (object_type, record_id, kind)
            SELECT DISTINCT a.to_object_type, a.to_record_id, 'ACTIVITY'
              FROM associations a
             WHERE a.from_object_type = 'ACTIVITY'
               AND a.from_record_id = ANY (?)
               AND a.to_object_type <> 'ACTIVITY'
            """;

    private final DataSource dataSource;

    void write(Collection<RecordChange> changes, Collection<UUID> activityIds) {
        if (changes.isEmpty() && activityIds.isEmpty()) return;
        try (Connection c = dataSource.getConnection()) {
            boolean autoCommit = c.getAutoCommit();
            if (!autoCommit) c.setAutoCommit(true);
            try {
                if (!changes.isEmpty()) {
                    try (PreparedStatement ps = c.prepareStatement(INSERT)) {
                        for (RecordChange ch : changes) {
                            ps.setString(1, ch.objectType());
                            ps.setObject(2, ch.recordId());
                            ps.setString(3, ch.kind());
                            ps.addBatch();
                        }
                        ps.executeBatch();
                    }
                }
                if (!activityIds.isEmpty()) {
                    try (PreparedStatement ps = c.prepareStatement(INSERT_ACTIVITY_LINKS)) {
                        ps.setArray(1, c.createArrayOf("uuid", activityIds.toArray()));
                        int linked = ps.executeUpdate();
                        if (linked == 0) {
                            // An activity with no linked record: nobody's timeline is told. Worth knowing when a page does not refresh.
                            log.info("[RecordChanges] Activity change(s) {} are linked to no record; no timeline notified", activityIds);
                        }
                    }
                }
            } finally {
                if (!autoCommit) c.setAutoCommit(false);
            }
        } catch (Exception e) {
            // Was debug: a failed note means a page silently does not refresh, so it has to be visible.
            log.warn("[RecordChanges] Could not write {} change note(s): {}", changes.size() + activityIds.size(), e.getMessage());
        }
    }
}
