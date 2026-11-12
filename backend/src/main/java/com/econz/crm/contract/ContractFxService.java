package com.econz.crm.contract;

import com.econz.crm.audit.AuditLogService;
import com.econz.crm.contract.dto.ContractDtos.FxRateView;
import com.econz.crm.rbac.RbacService;
import com.econz.crm.user.User;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.time.Duration;
import java.time.LocalDateTime;
import java.time.ZoneOffset;
import java.util.*;

/**
 * Exchange rates to INR, the reporting currency of the contracts dashboard.
 *
 * <ul>
 *   <li>Rates refresh once a day from a public rates service (no key needed). If it cannot be reached the last rates
 *       stay in place and the dashboard says how old they are.</li>
 *   <li>A contract manager can set a rate by hand. A hand-set rate is never overwritten by the refresh until the
 *       manager switches the currency back to automatic.</li>
 *   <li>A contract keeps the rate that applied when it was completed ({@link #lockOn}), so later movements in the
 *       market do not rewrite the value of a signed contract.</li>
 *   <li>There are no built-in rates: until one exists for a currency, contracts in it are listed as "no rate" and are
 *       left out of INR totals rather than being counted at an invented figure.</li>
 * </ul>
 */
@Service
@RequiredArgsConstructor
@Slf4j
public class ContractFxService {

    static final String SOURCE_URL = "https://open.er-api.com/v6/latest/INR";
    static final Duration REFRESH_EVERY = Duration.ofHours(20);
    /** A refreshed rate that moves more than this against the stored one is treated as bad data. */
    static final BigDecimal MAX_JUMP = new BigDecimal("0.30");
    private static final BigDecimal MAX_RATE = new BigDecimal("100000");

    private final ContractFxRateRepository rates;
    private final RbacService rbac;
    private final AuditLogService audit;
    private final ObjectMapper mapper;

    // ─── Reading ───────────────────────────────────────────────────────────────

    /** Every currency; null rate where none exists yet. */
    @Transactional(readOnly = true)
    public List<FxRateView> list(User actor) {
        rbac.requirePermission(actor, "contract.view");
        Map<ContractCurrency, ContractFxRate> byCurrency = new EnumMap<>(ContractCurrency.class);
        for (ContractFxRate r : rates.findAll()) byCurrency.put(r.getCurrency(), r);
        List<FxRateView> out = new ArrayList<>();
        for (ContractCurrency c : ContractCurrency.values()) {
            ContractFxRate r = byCurrency.get(c);
            out.add(r == null ? new FxRateView(c, null, null, null)
                    : new FxRateView(c, r.getRateToInr(), r.getSource(), r.getUpdatedAt()));
        }
        return out;
    }

    /** INR per unit of the currency, or null when no rate exists. */
    @Transactional(readOnly = true)
    public Map<ContractCurrency, BigDecimal> currentRates() {
        Map<ContractCurrency, BigDecimal> out = new EnumMap<>(ContractCurrency.class);
        out.put(ContractCurrency.INR, BigDecimal.ONE);
        for (ContractFxRate r : rates.findAll()) out.put(r.getCurrency(), r.getRateToInr());
        return out;
    }

    /** The rate a contract keeps once it is complete. Does nothing when it already has one or no rate exists. */
    @Transactional(readOnly = true)
    public void lockOn(Contract c) {
        if (c.getFxRateToInr() != null) return;
        BigDecimal rate = c.getCurrency() == ContractCurrency.INR ? BigDecimal.ONE : currentRates().get(c.getCurrency());
        if (rate != null) c.setFxRateToInr(rate);
    }

    // ─── Changing ──────────────────────────────────────────────────────────────

    @Transactional
    public FxRateView setManual(ContractCurrency currency, BigDecimal rate, User actor) {
        rbac.requirePermission(actor, "contract.manage");
        if (currency == ContractCurrency.INR) throw new IllegalArgumentException("INR is the reporting currency and is always 1.");
        if (rate == null || rate.signum() <= 0 || rate.compareTo(MAX_RATE) > 0) {
            throw new IllegalArgumentException("The rate must be more than 0 and at most " + MAX_RATE.toPlainString() + " INR.");
        }
        ContractFxRate r = rates.findById(currency).orElseGet(ContractFxRate::new);
        BigDecimal before = r.getRateToInr();
        r.setCurrency(currency);
        r.setRateToInr(rate.setScale(8, RoundingMode.HALF_UP));
        r.setSource(ContractFxRate.Source.MANUAL);
        r.setUpdatedAt(now());
        r.setUpdatedBy(actor.getId());
        rates.save(r);
        audit.log(actor, "CONTRACT_FX_RATE_SET", "CONTRACT", null,
                "Exchange rate of " + currency + " set to " + r.getRateToInr().stripTrailingZeros().toPlainString() + " INR by hand"
                        + (before == null ? "" : " (was " + before.stripTrailingZeros().toPlainString() + ")"), null, null, null);
        return new FxRateView(currency, r.getRateToInr(), r.getSource(), r.getUpdatedAt());
    }

    /** Hands a currency back to the daily refresh and refreshes now. */
    @Transactional
    public List<FxRateView> useAutomatic(ContractCurrency currency, User actor) {
        rbac.requirePermission(actor, "contract.manage");
        if (currency == ContractCurrency.INR) throw new IllegalArgumentException("INR is always 1.");
        rates.findById(currency).ifPresent(r -> {
            r.setSource(ContractFxRate.Source.AUTO);
            rates.save(r);
        });
        refresh();
        audit.log(actor, "CONTRACT_FX_RATE_AUTO", "CONTRACT", null, "Exchange rate of " + currency + " switched to automatic", null, null, null);
        return list(actor);
    }

    @Transactional
    public List<FxRateView> refreshNow(User actor) {
        rbac.requirePermission(actor, "contract.manage");
        if (!refresh()) throw new IllegalArgumentException("The rates service could not be reached. The earlier rates are kept. Try again later.");
        return list(actor);
    }

    // ─── Refreshing from the public service ────────────────────────────────────

    /** Called by the hourly job: refreshes when any automatic rate is missing or older than a day. */
    @Transactional
    public void refreshIfStale() {
        Map<ContractCurrency, ContractFxRate> byCurrency = new EnumMap<>(ContractCurrency.class);
        for (ContractFxRate r : rates.findAll()) byCurrency.put(r.getCurrency(), r);
        boolean stale = false;
        for (ContractCurrency c : ContractCurrency.values()) {
            if (c == ContractCurrency.INR) continue;
            ContractFxRate r = byCurrency.get(c);
            if (r == null || (r.getSource() == ContractFxRate.Source.AUTO && r.getUpdatedAt().plus(REFRESH_EVERY).isBefore(now()))) stale = true;
        }
        if (stale) refresh();
    }

    /** @return false when the service could not be reached or answered nonsense; the stored rates are then unchanged. */
    boolean refresh() {
        try {
            HttpClient client = HttpClient.newBuilder().connectTimeout(Duration.ofSeconds(8)).build();
            HttpResponse<String> res = client.send(HttpRequest.newBuilder(URI.create(SOURCE_URL)).timeout(Duration.ofSeconds(10)).GET().build(),
                    HttpResponse.BodyHandlers.ofString());
            if (res.statusCode() != 200) {
                log.warn("[Contracts] Exchange rates: service answered HTTP {}", res.statusCode());
                return false;
            }
            return applyRates(mapper.readTree(res.body()));
        } catch (InterruptedException e) {
            Thread.currentThread().interrupt();
            return false;
        } catch (Exception e) {
            log.warn("[Contracts] Exchange rates could not be refreshed: {}", e.getMessage());
            return false;
        }
    }

    /**
     * Reads a response of the form {"result":"success","rates":{"USD":0.012,...}} where each number is how much of the
     * currency one rupee buys. Stored as rupees per unit, which is the inverse.
     */
    boolean applyRates(JsonNode body) {
        if (body == null || !"success".equalsIgnoreCase(body.path("result").asText(""))) return false;
        JsonNode perInr = body.path("rates");
        boolean any = false;
        for (ContractCurrency c : ContractCurrency.values()) {
            if (c == ContractCurrency.INR) continue;
            BigDecimal bought = perInr.path(c.name()).isNumber() ? perInr.path(c.name()).decimalValue() : null;
            if (bought == null || bought.signum() <= 0) continue;
            BigDecimal rate = BigDecimal.ONE.divide(bought, 8, RoundingMode.HALF_UP);
            if (rate.signum() <= 0 || rate.compareTo(MAX_RATE) > 0) continue;
            ContractFxRate r = rates.findById(c).orElseGet(ContractFxRate::new);
            if (r.getSource() == ContractFxRate.Source.MANUAL && r.getRateToInr() != null) { any = true; continue; } // set by hand: leave alone
            if (r.getRateToInr() != null) {
                BigDecimal jump = rate.subtract(r.getRateToInr()).abs().divide(r.getRateToInr(), 4, RoundingMode.HALF_UP);
                if (jump.compareTo(MAX_JUMP) > 0) {
                    log.warn("[Contracts] Exchange rate of {} moved {} in one refresh; ignored as bad data", c, jump);
                    continue;
                }
            }
            r.setCurrency(c);
            r.setRateToInr(rate);
            r.setSource(ContractFxRate.Source.AUTO);
            r.setUpdatedAt(now());
            r.setUpdatedBy(null);
            rates.save(r);
            any = true;
        }
        return any;
    }

    private static LocalDateTime now() {
        return LocalDateTime.now(ZoneOffset.UTC);
    }
}
