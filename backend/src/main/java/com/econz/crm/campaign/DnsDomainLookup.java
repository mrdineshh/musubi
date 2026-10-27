package com.econz.crm.campaign;

import lombok.extern.slf4j.Slf4j;
import org.springframework.stereotype.Component;

import javax.naming.NameNotFoundException;
import javax.naming.NamingException;
import javax.naming.directory.Attribute;
import javax.naming.directory.Attributes;
import javax.naming.directory.InitialDirContext;
import java.util.*;
import java.util.concurrent.*;

/**
 * Looks domains up with the JDK's DNS client: MX records first, then A/AAAA (mail falls back to the host itself).
 * Lookups run in parallel with short timeouts, and answers are remembered, so checking a few thousand addresses that
 * share a few dozen domains is quick. A slow or failing resolver yields UNKNOWN, never an error.
 */
@Component
@Slf4j
public class DnsDomainLookup implements DomainLookup {

    private static final int THREADS = 12;
    private static final long OVERALL_SECONDS = 25;
    private static final long CACHE_MILLIS = 10 * 60 * 1000L;

    private record Cached(Mail mail, long at) {}

    private final ConcurrentHashMap<String, Cached> cache = new ConcurrentHashMap<>();

    @Override
    public Map<String, Mail> lookup(Collection<String> domains) {
        Map<String, Mail> out = new HashMap<>();
        List<String> todo = new ArrayList<>();
        long now = System.currentTimeMillis();
        for (String domain : new LinkedHashSet<>(domains)) {
            Cached c = cache.get(domain);
            if (c != null && now - c.at() < CACHE_MILLIS) out.put(domain, c.mail());
            else todo.add(domain);
        }
        if (todo.isEmpty()) return out;

        ExecutorService pool = Executors.newFixedThreadPool(Math.min(THREADS, todo.size()));
        try {
            Map<String, Future<Mail>> pending = new LinkedHashMap<>();
            for (String domain : todo) pending.put(domain, pool.submit(() -> resolve(domain)));
            long deadline = System.nanoTime() + TimeUnit.SECONDS.toNanos(OVERALL_SECONDS);
            for (Map.Entry<String, Future<Mail>> e : pending.entrySet()) {
                Mail mail = Mail.UNKNOWN;
                try {
                    long left = Math.max(1, deadline - System.nanoTime());
                    mail = e.getValue().get(left, TimeUnit.NANOSECONDS);
                } catch (Exception ex) {
                    e.getValue().cancel(true);
                }
                out.put(e.getKey(), mail);
                if (mail != Mail.UNKNOWN) cache.put(e.getKey(), new Cached(mail, System.currentTimeMillis()));
            }
        } finally {
            pool.shutdownNow();
        }
        return out;
    }

    private Mail resolve(String domain) {
        try {
            Attributes mx = query(domain, "MX");
            Attribute records = mx == null ? null : mx.get("MX");
            if (records != null && records.size() > 0) {
                // A single "." MX ("null MX", RFC 7505) says the domain takes no mail.
                boolean onlyNull = records.size() == 1 && String.valueOf(records.get(0)).trim().endsWith(" .");
                return onlyNull ? Mail.NO_MAIL_SERVER : Mail.ACCEPTS;
            }
            Attributes host = query(domain, "A", "AAAA");
            boolean hasHost = host != null && ((host.get("A") != null && host.get("A").size() > 0)
                    || (host.get("AAAA") != null && host.get("AAAA").size() > 0));
            return hasHost ? Mail.ACCEPTS : Mail.NO_MAIL_SERVER;
        } catch (NameNotFoundException e) {
            return Mail.NO_DOMAIN;
        } catch (NamingException e) {
            log.debug("[AudienceImport] DNS lookup of {} failed: {}", domain, e.getMessage());
            return Mail.UNKNOWN;
        }
    }

    private static Attributes query(String domain, String... types) throws NamingException {
        Hashtable<String, String> env = new Hashtable<>();
        env.put("java.naming.factory.initial", "com.sun.jndi.dns.DnsContextFactory");
        env.put("com.sun.jndi.dns.timeout.initial", "2000");
        env.put("com.sun.jndi.dns.timeout.retries", "1");
        InitialDirContext ctx = new InitialDirContext(env);
        try {
            return ctx.getAttributes(domain, types);
        } finally {
            ctx.close();
        }
    }
}
