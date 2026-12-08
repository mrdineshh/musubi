package com.econz.crm.common.config;

import com.econz.crm.audit.AuditTrailInterceptor;
import com.econz.crm.auth.CurrentUserArgumentResolver;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.web.filter.CorsFilter;
import org.springframework.web.cors.CorsConfiguration;
import org.springframework.web.cors.UrlBasedCorsConfigurationSource;
import org.springframework.web.method.support.HandlerMethodArgumentResolver;
import org.springframework.web.servlet.config.annotation.InterceptorRegistry;
import org.springframework.web.servlet.config.annotation.WebMvcConfigurer;

import java.util.List;

@Configuration
public class WebMvcConfig implements WebMvcConfigurer {

    /**
     * Exact origins allowed to call the API from a browser (CORS_ALLOWED_ORIGINS, comma-separated).
     * See {@link AllowedOrigins}. Wildcards are intentionally not supported.
     */
    private final AllowedOrigins allowedOrigins;

    @org.springframework.beans.factory.annotation.Autowired(required = false)
    private AuditTrailInterceptor auditTrail;

    @org.springframework.beans.factory.annotation.Autowired(required = false)
    private com.econz.crm.issues.IssueRequestInterceptor issues;

    public WebMvcConfig(AllowedOrigins allowedOrigins) {
        this.allowedOrigins = allowedOrigins;
    }

    @Override
    public void addInterceptors(InterceptorRegistry registry) {
        if (auditTrail != null) registry.addInterceptor(auditTrail).addPathPatterns("/api/**");
        if (issues != null) registry.addInterceptor(issues).addPathPatterns("/api/**");
    }

    @Override
    public void addArgumentResolvers(List<HandlerMethodArgumentResolver> resolvers) {
        resolvers.add(new CurrentUserArgumentResolver());
    }

    @Bean
    public CorsFilter corsFilter() {
        CorsConfiguration configuration = new CorsConfiguration();

        // Exact website origins + the Econz Chrome extension. Spring refuses every request whose Origin is not listed.
        configuration.setAllowedOriginPatterns(allowedOrigins.asPatterns());

        configuration.setAllowedMethods(List.of("GET", "POST", "PATCH", "PUT", "DELETE", "OPTIONS"));

        // Authorization carries the Firebase ID token. Google-Access-Token is no longer read (the browser-token path was
        // removed 2026-12-08); it stays allowed so tabs still running an older frontend do not fail their preflight.
        // Remove it from this list in a later release.
        configuration.setAllowedHeaders(List.of(
                "Authorization",
                "Content-Type",
                "Accept",
                "Origin",
                "X-Requested-With",
                "Google-Access-Token",
                // the customer's signing link token and session, sent by the public signing page
                "X-Signing-Session",
                "X-Signing-Token"
        ));

        configuration.setAllowCredentials(true);
        configuration.setMaxAge(3600L);

        UrlBasedCorsConfigurationSource source = new UrlBasedCorsConfigurationSource();
        source.registerCorsConfiguration("/api/**", configuration);
        return new PublicPagesExemptCorsFilter(source);
    }

    /**
     * The public campaign pages (unsubscribe, tracking) are opened straight from an email. Their own pages post back
     * to the same server, and the browser then sends that server's address as the Origin, which is not in the website
     * allow-list: the filter would answer "Invalid CORS request" and the Unsubscribe button would fail. They are not
     * an API for other sites, so they skip CORS entirely.
     */
    static final class PublicPagesExemptCorsFilter extends CorsFilter {
        PublicPagesExemptCorsFilter(UrlBasedCorsConfigurationSource source) {
            super(source);
        }

        @Override
        protected boolean shouldNotFilter(jakarta.servlet.http.HttpServletRequest request) {
            return request.getRequestURI().startsWith("/api/v1/public/campaign/");
        }
    }
}
