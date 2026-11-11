package com.econz.crm.contract;

/** Who the order is billed to. Informational: it is printed on the contract. */
public enum BillTo {
    DIRECT("Direct"), RESELLER("Reseller"), NUCLEI("Nuclei"), AGENT("Agent"), CUSTOMER("Customer");

    private final String label;

    BillTo(String label) { this.label = label; }

    public String label() { return label; }
}
