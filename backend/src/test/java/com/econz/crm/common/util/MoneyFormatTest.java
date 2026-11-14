package com.econz.crm.common.util;

import org.junit.jupiter.api.Test;

import java.math.BigDecimal;

import static org.junit.jupiter.api.Assertions.assertEquals;

class MoneyFormatTest {

    @Test
    void rupeesUseIndianGrouping() {
        assertEquals("7,44,120.00", MoneyFormat.amount(new BigDecimal("744120"), "INR"));
        assertEquals("1,23,45,678.50", MoneyFormat.amount(new BigDecimal("12345678.5"), "INR"));
        assertEquals("999.00", MoneyFormat.amount(new BigDecimal("999"), "INR"));
        assertEquals("1,000.00", MoneyFormat.amount(new BigDecimal("1000"), "INR"));
        assertEquals("-12,34,567.00", MoneyFormat.amount(new BigDecimal("-1234567"), "INR"));
    }

    @Test
    void otherCurrenciesUseThousands() {
        assertEquals("744,120.00", MoneyFormat.amount(new BigDecimal("744120"), "USD"));
        assertEquals("12,345,678.50", MoneyFormat.amount(new BigDecimal("12345678.5"), "AED"));
        assertEquals("GBP 1,000.00", MoneyFormat.withCurrency(new BigDecimal("1000"), "GBP"));
        assertEquals("INR 1,00,000.00", MoneyFormat.withCurrency(new BigDecimal("100000"), "INR"));
    }
}
