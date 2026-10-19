package com.econz.crm.common.config;

import org.junit.jupiter.api.Test;
import org.springframework.mock.web.MockFilterChain;
import org.springframework.mock.web.MockHttpServletRequest;
import org.springframework.mock.web.MockHttpServletResponse;
import org.springframework.web.filter.CorsFilter;

import static org.junit.jupiter.api.Assertions.*;

/** The API must answer browser calls only from the web app and the Econz extension - never from other websites. */
class CorsPolicyTest {

    private static final String PROD = "https://econz-crm-frontend-399149856825.asia-south1.run.app";
    private static final String PROD_ALT = "https://econz-crm-frontend-xeuhfncoxa-el.a.run.app";
    private static final String EXT = "chrome-extension://ojbfddohcjnoblgkbpnlgfnclhckpolh";

    private static AllowedOrigins origins() {
        return new AllowedOrigins(PROD + ", " + PROD_ALT + "/ ,", "");   // spaces, trailing slash and a stray comma
    }

    @Test
    void parsesAndNormalisesTheConfiguredSites() {
        assertEquals(java.util.List.of(PROD, PROD_ALT), origins().sites());
    }

    @Test
    void matchesSitesExactlyIgnoringCaseAndTrailingSlash() {
        AllowedOrigins o = origins();
        assertTrue(o.isAllowed(PROD));
        assertTrue(o.isAllowed(PROD.toUpperCase()));
        assertTrue(o.isAllowed(PROD_ALT + "/"));
    }

    @Test
    void rejectsOtherWebsitesIncludingOtherCloudRunApps() {
        AllowedOrigins o = origins();
        assertFalse(o.isAllowed("https://evil-app-123.a.run.app"));
        assertFalse(o.isAllowed("https://evil.run.app"));
        assertFalse(o.isAllowed("http://localhost:4200"));
        assertFalse(o.isAllowed(PROD + ".evil.com"));
        assertFalse(o.isAllowed("https://x" + PROD.substring("https://".length())));
        assertFalse(o.isAllowed(null));
        assertFalse(o.isAllowed(""));
    }

    @Test
    void acceptsTheChromeExtensionByDefault() {
        AllowedOrigins o = origins();
        assertTrue(o.isAllowed(EXT));
        assertTrue(o.isAllowed("chrome-extension://abcdefghijklmnopabcdefghijklmnop"));
        assertFalse(o.isAllowed("chrome-extension://"), "an extension origin needs an id");
        assertFalse(o.isAllowed("https://chrome-extension.evil.com"));
    }

    @Test
    void canBePinnedToSpecificExtensionIds() {
        AllowedOrigins o = new AllowedOrigins(PROD, "ojbfddohcjnoblgkbpnlgfnclhckpolh, ZZZZ");
        assertTrue(o.isAllowed(EXT));
        assertTrue(o.isAllowed("chrome-extension://zzzz"));
        assertFalse(o.isAllowed("chrome-extension://abcdefghijklmnopabcdefghijklmnop"));
    }

    @Test
    void defaultSiteListIsLocalDevelopmentOnly() {
        AllowedOrigins o = new AllowedOrigins("http://localhost:4200,http://127.0.0.1:4200", "");
        assertTrue(o.isAllowed("http://localhost:4200"));
        assertFalse(o.isAllowed(PROD));
    }

    @Test
    void corsFilterAnswersPreflightsOnlyForAllowedOrigins() throws Exception {
        CorsFilter filter = new WebMvcConfig(origins()).corsFilter();

        MockHttpServletResponse web = preflight(filter, PROD);
        assertEquals(PROD, web.getHeader("Access-Control-Allow-Origin"));
        assertEquals("true", web.getHeader("Access-Control-Allow-Credentials"));

        assertEquals(EXT, preflight(filter, EXT).getHeader("Access-Control-Allow-Origin"));

        MockHttpServletResponse denied = preflight(filter, "https://evil-app-123.a.run.app");
        assertNull(denied.getHeader("Access-Control-Allow-Origin"));
        assertEquals(403, denied.getStatus());
    }

    /** The regression that broke the extension: Spring also rejects ACTUAL requests (not just preflights) with a disallowed Origin. */
    @Test
    void actualRequestsFromTheExtensionAndWebAppPassThroughButOtherSitesAreRefused() throws Exception {
        CorsFilter filter = new WebMvcConfig(origins()).corsFilter();

        for (String allowed : new String[]{EXT, PROD, PROD_ALT}) {
            MockHttpServletResponse res = actual(filter, allowed);
            assertEquals(200, res.getStatus(), "origin " + allowed + " must reach the application");
        }
        assertEquals(403, actual(filter, "https://evil-app-123.a.run.app").getStatus());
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

    private static MockHttpServletResponse actual(CorsFilter filter, String origin) throws Exception {
        MockHttpServletRequest req = new MockHttpServletRequest("POST", "/api/v1/email/extension/resolve");
        req.setServerName("econz-crm-backend-399149856825.asia-south1.run.app");
        req.addHeader("Origin", origin);
        MockHttpServletResponse res = new MockHttpServletResponse();
        filter.doFilter(req, res, new MockFilterChain());
        return res;
    }
}
