package com.econz.crm.contract;

import java.util.EnumSet;
import java.util.Set;

/**
 * Contract workflow. Econz signs first (the Head of RevOps), then the contract goes to the customer:
 * DRAFT -> PENDING_MANAGER_APPROVAL (the company's account manager, or its renewal manager for a renewal; skipped
 * when there is none or when that person sent it) -> PENDING_APPROVAL -> APPROVED -> INTERNAL_SIGNED -> SENT_FOR_SIGNATURE -> CUSTOMER_SIGNED -> COMPLETED.
 * A rejected contract goes back to DRAFT for changes. Anything not finished can be cancelled.
 * The customer can send the contract back with comments instead of signing (CHANGES_REQUESTED): Econz then answers and
 * sends it again unchanged (SENT_FOR_SIGNATURE), or reopens it to change it (DRAFT, approved and signed again).
 */
public enum ContractStatus {
    DRAFT("Draft"),
    PENDING_MANAGER_APPROVAL("Waiting for account manager"),
    PENDING_APPROVAL("Pending approval"),
    APPROVED("Approved"),
    INTERNAL_SIGNED("Signed by Econz"),
    SENT_FOR_SIGNATURE("Sent for signature"),
    CUSTOMER_SIGNED("Customer signed"),
    COMPLETED("Completed"),
    REJECTED("Rejected"),
    CANCELLED("Cancelled"),
    CHANGES_REQUESTED("Changes requested");

    private final String label;

    ContractStatus(String label) { this.label = label; }

    public String label() { return label; }

    public Set<ContractStatus> allowedNext() {
        return switch (this) {
            case DRAFT -> EnumSet.of(PENDING_MANAGER_APPROVAL, PENDING_APPROVAL, CANCELLED);
            case PENDING_MANAGER_APPROVAL -> EnumSet.of(PENDING_APPROVAL, REJECTED, DRAFT, CANCELLED);
            case PENDING_APPROVAL -> EnumSet.of(APPROVED, REJECTED, DRAFT, CANCELLED);
            case APPROVED -> EnumSet.of(INTERNAL_SIGNED, DRAFT, CANCELLED);
            case INTERNAL_SIGNED -> EnumSet.of(SENT_FOR_SIGNATURE, CANCELLED);
            // REJECTED from here is the customer declining; reject() itself accepts only a contract awaiting approval
            case SENT_FOR_SIGNATURE -> EnumSet.of(CUSTOMER_SIGNED, CHANGES_REQUESTED, REJECTED, CANCELLED);
            case CHANGES_REQUESTED -> EnumSet.of(SENT_FOR_SIGNATURE, DRAFT, CANCELLED);
            case CUSTOMER_SIGNED -> EnumSet.of(COMPLETED);
            case REJECTED -> EnumSet.of(DRAFT, CANCELLED);
            case COMPLETED, CANCELLED -> EnumSet.noneOf(ContractStatus.class);
        };
    }

    /** Contract details can be changed only while the contract is still being prepared. */
    public boolean isEditable() { return this == DRAFT || this == REJECTED; }

    /** Between the first draft and the last signature: counts as pipeline. */
    public boolean isInFlight() {
        return this != COMPLETED && this != CANCELLED && this != REJECTED;
    }
}
