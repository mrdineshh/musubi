package com.econz.crm.issues;

import lombok.RequiredArgsConstructor;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.PageImpl;
import org.springframework.data.domain.PageRequest;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.core.RowMapper;
import org.springframework.stereotype.Repository;

import java.sql.Timestamp;
import java.time.LocalDateTime;
import java.util.ArrayList;
import java.util.Collection;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.UUID;

/** The issue tables (V80), read and written with plain SQL. */
@Repository
@RequiredArgsConstructor
public class IssueStore {

    private final JdbcTemplate jdbc;

    public record Issue(UUID id, String source, String kind, String title, String location, String detail, long hits,
                        int affectedUsers, int severity, String status, int reopenedCount, LocalDateTime firstSeen,
                        LocalDateTime lastSeen, String lastRevision, LocalDateTime resolvedAt, String resolvedByName,
                        String explanation, LocalDateTime explainedAt) {}

    public record Summary(long open, long highOpen, long resolved, long ignored) {}

    /**
     * Counts {@code hits} more occurrences of the issue, creating it if new. A resolved issue that is seen again is
     * reopened; an ignored one stays ignored.
     */
    public void save(IssueEvent e, long hits, Collection<UUID> users, LocalDateTime seen, String revision) {
        UUID id = jdbc.queryForObject("""
                INSERT INTO system_issues AS i (id, fingerprint, source, kind, title, location, detail, hits, base_severity,
                                                severity, status, first_seen, last_seen, last_revision)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'OPEN', ?, ?, ?)
                ON CONFLICT (fingerprint) DO UPDATE SET
                    hits = i.hits + EXCLUDED.hits,
                    detail = EXCLUDED.detail,
                    last_seen = EXCLUDED.last_seen,
                    last_revision = EXCLUDED.last_revision,
                    status = CASE WHEN i.status = 'RESOLVED' THEN 'OPEN' ELSE i.status END,
                    reopened_count = i.reopened_count + CASE WHEN i.status = 'RESOLVED' THEN 1 ELSE 0 END,
                    resolved_at = CASE WHEN i.status = 'RESOLVED' THEN NULL ELSE i.resolved_at END,
                    resolved_by_name = CASE WHEN i.status = 'RESOLVED' THEN NULL ELSE i.resolved_by_name END
                RETURNING id
                """, UUID.class,
                UUID.randomUUID(), e.fingerprint(), e.source().name(), e.kind().name(), e.title(), e.location(), e.detail(),
                hits, e.baseSeverity(), e.baseSeverity(), Timestamp.valueOf(seen), Timestamp.valueOf(seen), revision);
        for (UUID user : users) {
            jdbc.update("INSERT INTO system_issue_users (issue_id, user_id) VALUES (?, ?) ON CONFLICT DO NOTHING", id, user);
        }
        // Severity grows with how often it happens and how many people it reaches (0 low .. 3 critical).
        jdbc.update("""
                UPDATE system_issues i SET
                    affected_users = c.n,
                    severity = LEAST(3, i.base_severity + CASE WHEN i.hits >= 100 OR c.n >= 4 THEN 2
                                                               WHEN i.hits >= 20 OR c.n >= 2 THEN 1 ELSE 0 END)
                FROM (SELECT CAST(COUNT(*) AS INTEGER) AS n FROM system_issue_users WHERE issue_id = ?) c
                WHERE i.id = ?
                """, id, id);
    }

    private static final String COLUMNS = "id, source, kind, title, location, detail, hits, affected_users, severity, status, "
            + "reopened_count, first_seen, last_seen, last_revision, resolved_at, resolved_by_name, explanation, explained_at";

    private static final RowMapper<Issue> ROW = (rs, n) -> new Issue(
            rs.getObject("id", UUID.class), rs.getString("source"), rs.getString("kind"), rs.getString("title"),
            rs.getString("location"), rs.getString("detail"), rs.getLong("hits"), rs.getInt("affected_users"),
            rs.getInt("severity"), rs.getString("status"), rs.getInt("reopened_count"),
            time(rs.getTimestamp("first_seen")), time(rs.getTimestamp("last_seen")), rs.getString("last_revision"),
            time(rs.getTimestamp("resolved_at")), rs.getString("resolved_by_name"),
            rs.getString("explanation"), time(rs.getTimestamp("explained_at")));

    private static LocalDateTime time(Timestamp t) {
        return t == null ? null : t.toLocalDateTime();
    }

    /** Most severe and most recent first. {@code status}, {@code source} and {@code search} may be null. */
    public Page<Issue> list(String status, String source, String search, int page, int size) {
        StringBuilder where = new StringBuilder(" WHERE 1 = 1");
        List<Object> args = new ArrayList<>();
        if (status != null) { where.append(" AND status = ?"); args.add(status); }
        if (source != null) { where.append(" AND source = ?"); args.add(source); }
        if (search != null) {
            where.append(" AND (LOWER(title) LIKE ? OR LOWER(COALESCE(location, '')) LIKE ?)");
            String like = "%" + search.toLowerCase(java.util.Locale.ROOT) + "%";
            args.add(like);
            args.add(like);
        }
        Long total = jdbc.queryForObject("SELECT COUNT(*) FROM system_issues" + where, Long.class, args.toArray());
        args.add(size);
        args.add((long) page * size);
        List<Issue> rows = jdbc.query("SELECT " + COLUMNS + " FROM system_issues" + where
                + " ORDER BY severity DESC, last_seen DESC, id LIMIT ? OFFSET ?", ROW, args.toArray());
        return new PageImpl<>(rows, PageRequest.of(page, size), total == null ? 0 : total);
    }

    public Summary summary() {
        Map<String, Object> m = jdbc.queryForMap("""
                SELECT COUNT(*) FILTER (WHERE status = 'OPEN') AS open,
                       COUNT(*) FILTER (WHERE status = 'OPEN' AND severity >= 2) AS high_open,
                       COUNT(*) FILTER (WHERE status = 'RESOLVED') AS resolved,
                       COUNT(*) FILTER (WHERE status = 'IGNORED') AS ignored
                FROM system_issues
                """);
        return new Summary(number(m, "open"), number(m, "high_open"), number(m, "resolved"), number(m, "ignored"));
    }

    private static long number(Map<String, Object> m, String key) {
        return m.get(key) instanceof Number n ? n.longValue() : 0;
    }

    public Optional<Issue> find(UUID id) {
        return jdbc.query("SELECT " + COLUMNS + " FROM system_issues WHERE id = ?", ROW, id).stream().findFirst();
    }

    public void setStatus(UUID id, String status, String byName, LocalDateTime when) {
        boolean closed = !"OPEN".equals(status);
        jdbc.update("UPDATE system_issues SET status = ?, resolved_at = ?, resolved_by_name = ? WHERE id = ?",
                status, closed ? Timestamp.valueOf(when) : null, closed ? byName : null, id);
    }

    public void saveExplanation(UUID id, String text, LocalDateTime when) {
        jdbc.update("UPDATE system_issues SET explanation = ?, explained_at = ? WHERE id = ?", text, Timestamp.valueOf(when), id);
    }

    /** Uses one of the day's explanations. False when the daily cap is already reached (nothing is counted then). */
    public boolean useExplanation(java.time.LocalDate day, int cap) {
        return !jdbc.queryForList("""
                INSERT INTO system_issue_explain_usage AS u (day, calls) VALUES (?, 1)
                ON CONFLICT (day) DO UPDATE SET calls = u.calls + 1 WHERE u.calls < ?
                RETURNING calls
                """, Integer.class, java.sql.Date.valueOf(day), cap).isEmpty();
    }

    /** Gives a used explanation back, when the model could not be reached. */
    public void giveBackExplanation(java.time.LocalDate day) {
        jdbc.update("UPDATE system_issue_explain_usage SET calls = GREATEST(0, calls - 1) WHERE day = ?", java.sql.Date.valueOf(day));
    }

    public int delete(UUID id) {
        return jdbc.update("DELETE FROM system_issues WHERE id = ?", id);
    }

    /** Removes issues not seen since the cutoff (their user rows go with them). */
    public int deleteNotSeenSince(LocalDateTime cutoff) {
        return jdbc.update("DELETE FROM system_issues WHERE last_seen < ?", Timestamp.valueOf(cutoff));
    }
}
