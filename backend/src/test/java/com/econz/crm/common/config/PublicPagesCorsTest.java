package com.econz.crm.common.config;

import jakarta.servlet.FilterChain;
import org.junit.jupiter.api.Test;
import org.springframework.mock.web.MockHttpServletRequest;
import org.springframework.mock.web.MockHttpServletResponse;
import org.springframework.web.cors.CorsConfiguration;
import org.springframework.web.cors.UrlBasedCorsConfigurationSource;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.verify;

/** The unsubscribe page posts back to its own server; the website allow-list must not block that. */
class PublicPagesCorsTest {

    private final WebMvcConfig.PublicPagesExemptCorsFilter filter = filter();

    private static WebMvcConfig.PublicPagesExemptCorsFilter filter() {
        CorsConfiguration config = new CorsConfiguration();
        config.setAllowedOriginPatterns(java.util.List.of("https://crm.example.com"));
        config.setAllowedMethods(java.util.List.of("GET", "POST"));
        UrlBasedCorsConfigurationSource source = new UrlBasedCorsConfigurationSource();
        source.registerCorsConfiguration("/api/**", config);
        return new WebMvcConfig.PublicPagesExemptCorsFilter(source);
    }

    private MockHttpServletResponse post(String path) throws Exception {
        MockHttpServletRequest req = new MockHttpServletRequest("POST", path);
        req.addHeader("Origin", "https://backend.run.app");
        req.setServerName("backend.run.app");
        req.setScheme("http");
        MockHttpServletResponse res = new MockHttpServletResponse();
        FilterChain chain = mock(FilterChain.class);
        filter.doFilter(req, res, chain);
        if (res.getStatus() == 200) verify(chain).doFilter(req, res);
        return res;
    }

    @Test
    void theUnsubscribeButtonIsNotRejected() throws Exception {
        assertEquals(200, post("/api/v1/public/campaign/unsubscribe/abc").getStatus());
    }

    @Test
    void otherApiPathsStillRejectUnlistedOrigins() throws Exception {
        assertEquals(403, post("/api/v1/contacts").getStatus());
    }
}
