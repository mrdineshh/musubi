package com.econz.crm.campaign;

import org.springframework.stereotype.Component;

import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.regex.Pattern;

/**
 * Checks one email address without sending anything to it: is it written correctly, does it look like a typo of a
 * well-known provider (gmial.com, hotmial.com, gmail.con ...), and can the domain receive mail at all. Whether a
 * mailbox exists cannot be known without sending, so a passing address is "looks right", not "will be delivered".
 */
@Component
public class EmailAddressChecker {

    public enum Verdict { OK, INVALID, TYPO }

    /** suggestion is the address with the likely fix applied (TYPO only). */
    public record Result(Verdict verdict, String message, String suggestion) {
        static Result ok() { return new Result(Verdict.OK, null, null); }
        static Result invalid(String message) { return new Result(Verdict.INVALID, message, null); }
    }

    private static final int MAX_ADDRESS = 254;
    private static final int MAX_LOCAL = 64;
    private static final Pattern LOCAL = Pattern.compile("[A-Za-z0-9.!#$%&'*+/=?^_`{|}~-]+");
    private static final Pattern LABEL = Pattern.compile("[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?");

    /** Providers most addresses use; a domain that is almost, but not quite, one of these is probably a typo. */
    private static final List<String> POPULAR = List.of(
            "gmail.com", "googlemail.com", "yahoo.com", "ymail.com", "outlook.com", "hotmail.com", "live.com",
            "msn.com", "icloud.com", "me.com", "aol.com", "protonmail.com", "proton.me", "zoho.com",
            "rediffmail.com", "gmx.com", "mail.com");

    /** Real domains that sit close to a popular one and must not be flagged. */
    private static final Set<String> KNOWN_GOOD = Set.of(
            "yahoo.in", "yahoo.co.in", "yahoo.co.uk", "yahoo.ca", "yahoo.fr", "yahoo.de", "yahoo.es", "yahoo.it",
            "yahoo.com.au", "yahoo.com.br", "yahoo.co.jp", "outlook.in", "outlook.co.uk", "outlook.fr", "outlook.de",
            "hotmail.co.uk", "hotmail.fr", "hotmail.de", "hotmail.it", "hotmail.es", "live.in", "live.co.uk",
            "live.fr", "gmx.net", "gmx.de", "gmx.at", "gmx.co.uk", "mail.ru", "mac.com", "icloud.co", "zoho.in",
            "zohomail.com", "zohomail.in", "protonmail.ch", "pm.me", "aol.co.uk", "hey.com");

    /** The ending of a domain, mistyped, and what it was meant to be. */
    private static final Map<String, String> TLD_FIXES = Map.ofEntries(
            Map.entry("con", "com"), Map.entry("cmo", "com"), Map.entry("comm", "com"), Map.entry("coom", "com"),
            Map.entry("vom", "com"), Map.entry("xom", "com"), Map.entry("ocm", "com"), Map.entry("cm", "com"),
            Map.entry("c0m", "com"), Map.entry("cpm", "com"), Map.entry("clm", "com"), Map.entry("om", "com"),
            Map.entry("nte", "net"), Map.entry("ent", "net"), Map.entry("ogr", "org"));

    /** @return the problem with the way the address is written, or OK. Does not look at the domain's mail setup. */
    public Result check(String raw) {
        String email = raw == null ? "" : raw.trim();
        if (email.isEmpty()) return Result.invalid("No email address.");
        if (email.length() > MAX_ADDRESS) return Result.invalid("The address is too long.");
        if (email.chars().anyMatch(Character::isWhitespace)) {
            return Result.invalid("The address contains a space.");
        }
        int at = email.indexOf('@');
        if (at < 0) return Result.invalid("Missing the @ sign.");
        if (at != email.lastIndexOf('@')) return Result.invalid("More than one @ sign.");

        String local = email.substring(0, at);
        String domain = email.substring(at + 1).toLowerCase(Locale.ROOT);
        if (local.isEmpty()) return Result.invalid("Nothing before the @ sign.");
        if (local.length() > MAX_LOCAL) return Result.invalid("The part before the @ is too long.");
        if (!LOCAL.matcher(local).matches()) {
            return Result.invalid("The part before the @ has a character that is not allowed in an address.");
        }
        if (local.startsWith(".") || local.endsWith(".") || local.contains("..")) {
            return Result.invalid("The part before the @ has a misplaced dot.");
        }
        if (domain.isEmpty()) return Result.invalid("Nothing after the @ sign.");
        if (domain.endsWith(".")) return Result.invalid("The domain ends with a dot.");
        if (!domain.contains(".")) {
            return Result.invalid("The domain \"" + domain + "\" has no ending such as .com.");
        }
        String[] labels = domain.split("\\.", -1);
        for (String label : labels) {
            if (label.isEmpty()) return Result.invalid("The domain has two dots in a row.");
            if (!LABEL.matcher(label).matches()) {
                return Result.invalid("The domain \"" + domain + "\" has a character that is not allowed.");
            }
        }
        String tld = labels[labels.length - 1];
        if (!tld.startsWith("xn--") && !tld.matches("[a-z]{2,24}")) {
            return Result.invalid("The domain ending \"." + tld + "\" is not valid.");
        }

        Result typo = typo(local, domain, tld);
        return typo != null ? typo : Result.ok();
    }

    private Result typo(String local, String domain, String tld) {
        if (POPULAR.contains(domain) || KNOWN_GOOD.contains(domain)) return null;

        String fixedTld = TLD_FIXES.get(tld);
        if (fixedTld != null) {
            String fixed = domain.substring(0, domain.length() - tld.length()) + fixedTld;
            return typoResult(local, domain, fixed);
        }
        String closest = null;
        int best = Integer.MAX_VALUE;
        for (String popular : POPULAR) {
            // Very short providers (me.com, aol.com ...) sit next to real domains (ml.com), so only the longer ones
            // are matched loosely.
            if (popular.length() < 9) continue;
            int d = distance(domain, popular);
            if (d < best) { best = d; closest = popular; }
        }
        // One slip, or two for the longest names. Anything further is probably a different domain.
        int allowed = closest != null && closest.length() >= 12 ? 2 : 1;
        if (closest != null && best <= allowed) return typoResult(local, domain, closest);
        return null;
    }

    private static Result typoResult(String local, String domain, String fixedDomain) {
        return new Result(Verdict.TYPO, "\"" + domain + "\" looks like a typo of \"" + fixedDomain + "\".",
                local + "@" + fixedDomain);
    }

    /** Edit distance where swapping two neighbouring letters counts as one slip (gmial -> gmail). */
    static int distance(String a, String b) {
        int[][] d = new int[a.length() + 1][b.length() + 1];
        for (int i = 0; i <= a.length(); i++) d[i][0] = i;
        for (int j = 0; j <= b.length(); j++) d[0][j] = j;
        for (int i = 1; i <= a.length(); i++) {
            for (int j = 1; j <= b.length(); j++) {
                int cost = a.charAt(i - 1) == b.charAt(j - 1) ? 0 : 1;
                d[i][j] = Math.min(Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1), d[i - 1][j - 1] + cost);
                if (i > 1 && j > 1 && a.charAt(i - 1) == b.charAt(j - 2) && a.charAt(i - 2) == b.charAt(j - 1)) {
                    d[i][j] = Math.min(d[i][j], d[i - 2][j - 2] + 1);
                }
            }
        }
        return d[a.length()][b.length()];
    }
}
