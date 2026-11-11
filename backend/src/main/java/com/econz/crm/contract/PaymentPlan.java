package com.econz.crm.contract;

public enum PaymentPlan {
    YEARLY("Yearly"), HALF_YEARLY("Half yearly"), QUARTERLY("Quarterly"), MONTHLY("Monthly"), ONE_TIME("One-time");

    private final String label;

    PaymentPlan(String label) { this.label = label; }

    public String label() { return label; }
}
