package com.econz.crm.contract;

/** The two kinds of contract: a commercial order and a non-disclosure agreement. */
public enum ContractKind {
    ORDER("ORD"),
    NDA("NDA");

    private final String numberPrefix;

    ContractKind(String numberPrefix) { this.numberPrefix = numberPrefix; }

    public String numberPrefix() { return numberPrefix; }
}
