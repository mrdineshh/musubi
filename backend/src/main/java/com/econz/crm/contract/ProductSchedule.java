package com.econz.crm.contract;

/** Which schedule of the agreement's Annexure A a product is listed in. */
public enum ProductSchedule {
    LICENCE("A1", "Licence & Pricing Details"),
    PROFESSIONAL_SERVICE("A2", "Professional Services"),
    SUPPORT("A3", "Technical Support Services");

    private final String number;
    private final String title;

    ProductSchedule(String number, String title) {
        this.number = number;
        this.title = title;
    }

    public String number() { return number; }

    public String title() { return title; }
}
