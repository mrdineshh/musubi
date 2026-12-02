package com.econz.crm.audit;

import com.econz.crm.audit.AuditNarrator.Named;
import jakarta.persistence.EntityManager;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.util.*;

/**
 * Finds the names behind the ids an audit entry holds (and the ids behind a name someone searches for), so the log reads
 * as "Opened the campaign “Enterprise Sales”" and not as an address with an id in it. Only names are read.
 */
@Service
@RequiredArgsConstructor
public class AuditNames {

    private static final int SEARCH_LIMIT = 50;

    private final EntityManager em;

    /** Name of every id that is a person, company, contact, deal, campaign, contract or team that still exists. */
    @Transactional(readOnly = true)
    public Map<UUID, Named> namesOf(Collection<UUID> ids) {
        Map<UUID, Named> out = new HashMap<>();
        if (ids.isEmpty()) return out;
        read(out, "USER", "select x.id, x.name, x.email from User x where x.id in :ids", ids);
        read(out, "COMPANY", "select x.id, x.companyName from Company x where x.id in :ids", ids);
        read(out, "CONTACT", "select x.id, x.firstName, x.lastName from Contact x where x.id in :ids", ids);
        read(out, "DEAL", "select x.id, x.dealName from Deal x where x.id in :ids", ids);
        read(out, "CAMPAIGN", "select x.id, x.name from Campaign x where x.id in :ids", ids);
        read(out, "CONTRACT", "select x.id, x.contractNumber from Contract x where x.id in :ids", ids);
        read(out, "TEAM", "select x.id, x.name from Team x where x.id in :ids", ids);
        return out;
    }

    /** Ids of the records whose name contains the text, so a search for a name also finds what was done to that record. */
    @Transactional(readOnly = true)
    public Set<UUID> idsNamed(String text) {
        String like = "%" + text.toLowerCase(Locale.ROOT).trim().replace("\\", "\\\\").replace("%", "\\%").replace("_", "\\_") + "%";
        Set<UUID> out = new HashSet<>();
        for (String jpql : List.of(
                "select x.id from Company x where lower(x.companyName) like :q escape '\\'",
                "select x.id from Contact x where lower(concat(x.firstName, ' ', x.lastName)) like :q escape '\\'",
                "select x.id from Deal x where lower(x.dealName) like :q escape '\\'",
                "select x.id from Campaign x where lower(x.name) like :q escape '\\'",
                "select x.id from Contract x where lower(x.contractNumber) like :q escape '\\'",
                "select x.id from Team x where lower(x.name) like :q escape '\\'",
                "select x.id from User x where lower(x.name) like :q escape '\\' or lower(x.email) like :q escape '\\'")) {
            out.addAll(em.createQuery(jpql, UUID.class).setParameter("q", like).setMaxResults(SEARCH_LIMIT).getResultList());
        }
        return out;
    }

    private void read(Map<UUID, Named> out, String type, String jpql, Collection<UUID> ids) {
        for (Object[] row : em.createQuery(jpql, Object[].class).setParameter("ids", ids).getResultList()) {
            UUID id = (UUID) row[0];
            String name = switch (type) {
                case "CONTACT" -> (String.valueOf(row[1]) + " " + (row[2] == null ? "" : row[2])).trim();
                case "USER" -> row[1] != null && !String.valueOf(row[1]).isBlank() ? String.valueOf(row[1]) : String.valueOf(row[2]);
                default -> String.valueOf(row[1]);
            };
            out.putIfAbsent(id, new Named(type, name));
        }
    }
}
