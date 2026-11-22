package com.econz.crm.contact;

import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

import static org.junit.jupiter.api.Assertions.*;

class InternalContactPolicyTest {

    private final InternalContactPolicy policy = new InternalContactPolicy("econz.net");

    @Test
    @DisplayName("an @econz.net address is internal, in any letter case and with stray spaces")
    void blocksEconzNet() {
        assertTrue(policy.isInternal("asha@econz.net"));
        assertTrue(policy.isInternal("  Asha.Rao@ECONZ.NET "));
    }

    @Test
    @DisplayName("sub-domains of econz.net are internal too (demo.econz.net)")
    void blocksSubdomains() {
        assertTrue(policy.isInternal("pardhesh@demo.econz.net"));
        assertTrue(policy.isInternal("x@a.b.econz.net"));
    }

    @Test
    @DisplayName("customers and look-alike domains are not blocked")
    void allowsOthers() {
        assertFalse(policy.isInternal("someone@gmail.com"));
        assertFalse(policy.isInternal("someone@econz.com"));
        assertFalse(policy.isInternal("someone@noteconz.net"));
        assertFalse(policy.isInternal("someone@myeconz.net"));
        assertFalse(policy.isInternal("econz.net@gmail.com"));
        assertFalse(policy.isInternal("someone@econz.net.example.com"));
    }

    @Test
    @DisplayName("missing or malformed values are not treated as internal (other validation reports them)")
    void ignoresJunk() {
        assertFalse(policy.isInternal(null));
        assertFalse(policy.isInternal(""));
        assertFalse(policy.isInternal("no-at-sign"));
        assertFalse(policy.isInternal("trailing@"));
    }

    @Test
    @DisplayName("requireExternal throws a 400-type error that names the address and the rule")
    void requireExternalThrows() {
        InternalContactNotAllowedException e = assertThrows(InternalContactNotAllowedException.class,
                () -> policy.requireExternal("asha@econz.net"));
        assertTrue(e.getMessage().contains("asha@econz.net"));
        assertTrue(e.getMessage().contains("cannot be added as contacts"));
        assertInstanceOf(IllegalArgumentException.class, e);
        assertDoesNotThrow(() -> policy.requireExternal("asha@customer.com"));
    }

    @Test
    @DisplayName("the signing-authority wording is used for contract forms")
    void signatoryWording() {
        InternalContactNotAllowedException e = assertThrows(InternalContactNotAllowedException.class,
                () -> policy.requireExternalSignatory("asha@econz.net"));
        assertTrue(e.getMessage().contains("signing authority"));
    }

    @Test
    @DisplayName("the blocked domains come from configuration (comma separated, @ optional)")
    void configurable() {
        InternalContactPolicy p = new InternalContactPolicy(" @econz.net , example.org ");
        assertTrue(p.isInternal("a@example.org"));
        assertTrue(p.isInternal("a@mail.example.org"));
        assertTrue(p.isInternal("a@econz.net"));
        assertFalse(p.isInternal("a@gmail.com"));
    }
}
