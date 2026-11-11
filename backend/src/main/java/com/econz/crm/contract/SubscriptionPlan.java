package com.econz.crm.contract;

/** How long a product line runs. The fixed plans know their length; Flex takes it from the dates; One-time has none. */
public enum SubscriptionPlan {
    M12(12, "12 months"), M24(24, "24 months"), M36(36, "36 months"), FLEX(null, "Flex"), ONE_TIME(null, "One-time");

    private final Integer fixedMonths;
    private final String label;

    SubscriptionPlan(Integer fixedMonths, String label) {
        this.fixedMonths = fixedMonths;
        this.label = label;
    }

    public Integer fixedMonths() { return fixedMonths; }

    public String label() { return label; }

    /** Recurring plans renew; a one-time purchase does not and is not part of ARR. */
    public boolean recurring() { return this != ONE_TIME; }
}
