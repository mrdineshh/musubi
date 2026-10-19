package com.econz.crm.common.config;

import org.junit.jupiter.api.Test;
import org.springframework.mock.web.MockFilterChain;
import org.springframework.mock.web.MockHttpServletRequest;
import org.springframework.mock.web.MockHttpServletResponse;
import org.springframework.web.filter.CorsFilter;

import static org.junit.jupiter.api.Assertions.*;

/** The API must only answer browser calls from the configured web-app origins. */
class CorsPolicyTest {

    private static final String PROD = "https://econz-crm-frontend-399149856825.asia-south1.run.app";
    private static final String PROD_ALT = "https://econz-crm-frontend-xeuhfncoxa-el.a.run.app";

    private static AllowedOrigins origins() {
        return new AllowedOrigins(PROD + ", " + PROD_ALT + "/ ,");   // spaces, trailing slash and a stray comma
    }

    @Test
    void parsesAndNormalisesTheConfiguredList() {
        assertEquals(java.util.List.of(PROD, PROD_ALT), origins().asList());
    }

    @Test
    void matchesExactlyAndIgnoresCaseAndTrailingSlash() {
        AllowedOrigins o = origins();
        assertTrue(o.isAllowed(PROD));
        assertTrue(o.isAllowed(PROD.toUpperCase()));
        assertTrue(o.isAllowed(PROD_ALT + "/"));
    }

    @Test
    void rejectsOtherCloudRunSitesExtensionsAndLocalhost() {
        AllowedOrigins o = origins();
        assertFalse(o.isAllowed("https://evil-app-123.a.run.app"));
        assertFalse(o.isAllowed("https://evil.run.app"));
        assertFalse(o.isAllowed("chrome-extension://abcdefghijklmnopabcdefghijklmnop"));
        assertFalse(o.isAllowed("http://localhost:4200"));
        assertFalse(o.isAllowed(PROD + ".evil.com"));
        assertFalse(o.isAllowed("https://x" + PROD.substring("https://".length())));
        assertFalse(o.isAllowed(null));
        assertFalse(o.isAllowed(""));
    }

    @Test
    void defaultIsLocalDevelopmentOnly() {
        AllowedOrigins o = new AllowedOrigins("http://localhost:4200,http://127.0.0.1:4200");
        assertTrue(o.isAllowed("http://localhost:4200"));
        assertFalse(o.isAllowed(PROD));
    }

    @Test
    void corsFilterAnswersPreflightOnlyForAllowedOrigins() throws Exception {
        CorsFilter filter = new WebMvcConfig(origins()).corsFilter();

        MockHttpServletResponse ok = preflight(filter, PROD);
        assertEquals(PROD, ok.getHeader("Access-Control-Allow-Origin"));
        assertEquals("true", ok.getHeader("Access-Control-Allow-Credentials"));

        MockHttpServletResponse denied = preflight(filter, "https://evil-app-123.a.run.app");
        assertNull(denied.getHeader("Access-Control-Allow-Origin"));
        assertEquals(403, denied.getStatus());
    }

    private static MockHttpServletResponse preflight(CorsFilter filter, String origin) throws Exception {
        MockHttpServletRequest req = new MockHttpServletRequest("OPTIONS", "/api/v1/contacts");
        req.addHeader("Origin", origin);
        req.addHeader("Access-Control-Request-Method", "GET");
        req.addHeader("Access-Control-Request-Headers", "authorization");
        MockHttpServletResponse res = new MockHttpServletResponse();
        filter.doFilter(req, res, new MockFilterChain());
        return res;
    }
}
