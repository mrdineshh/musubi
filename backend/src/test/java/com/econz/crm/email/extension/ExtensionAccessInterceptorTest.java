package com.econz.crm.email.extension;

import com.econz.crm.rbac.RbacService;
import com.econz.crm.user.User;
import com.fasterxml.jackson.databind.ObjectMapper;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.mock.web.MockHttpServletRequest;
import org.springframework.mock.web.MockHttpServletResponse;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

class ExtensionAccessInterceptorTest {

    private final RbacService rbac = mock(RbacService.class);
    private final ExtensionAccessInterceptor interceptor = new ExtensionAccessInterceptor(rbac, new ObjectMapper());
    private final User user = User.builder().email("someone@example.com").name("S").build();

    private MockHttpServletRequest request(String method, String path, User u) {
        MockHttpServletRequest r = new MockHttpServletRequest(method, path);
        if (u != null) r.setAttribute("authenticatedUser", u);
        return r;
    }

    @Test
    @DisplayName("only the extension-only endpoints are gated; the access check itself and the web app's endpoints are not")
    void gatedPaths() {
        assertTrue(ExtensionAccessInterceptor.isGated("/api/v1/email/extension/resolve"));
        assertTrue(ExtensionAccessInterceptor.isGated("/api/v1/email/extension/create-contact"));
        assertTrue(ExtensionAccessInterceptor.isGated("/api/v1/integrations/google/calendar/context"));
        assertTrue(ExtensionAccessInterceptor.isGated("/api/v1/integrations/google/calendar/sync-event"));
        assertFalse(ExtensionAccessInterceptor.isGated("/api/v1/email/extension/access"));
        assertFalse(ExtensionAccessInterceptor.isGated("/api/v1/integrations/google/calendar/status"));
        assertFalse(ExtensionAccessInterceptor.isGated("/api/v1/companies"));
    }

    @Test
    @DisplayName("a signed-in user without the switch gets 403 EXTENSION_NOT_ENABLED")
    void refusesWhenNotEnabled() throws Exception {
        when(rbac.hasPermission(user, "extension.use")).thenReturn(false);
        MockHttpServletResponse res = new MockHttpServletResponse();
        assertFalse(interceptor.preHandle(request("POST", "/api/v1/email/extension/resolve", user), res, new Object()));
        assertEquals(403, res.getStatus());
        assertTrue(res.getContentAsString().contains("EXTENSION_NOT_ENABLED"));
    }

    @Test
    @DisplayName("a user with the switch passes; the access check and CORS preflight pass for everyone")
    void allowsWhenEnabled() throws Exception {
        when(rbac.hasPermission(user, "extension.use")).thenReturn(true);
        assertTrue(interceptor.preHandle(request("POST", "/api/v1/email/extension/resolve", user), new MockHttpServletResponse(), new Object()));
        when(rbac.hasPermission(user, "extension.use")).thenReturn(false);
        assertTrue(interceptor.preHandle(request("GET", "/api/v1/email/extension/access", user), new MockHttpServletResponse(), new Object()));
        assertTrue(interceptor.preHandle(request("OPTIONS", "/api/v1/email/extension/resolve", user), new MockHttpServletResponse(), new Object()));
    }
}
