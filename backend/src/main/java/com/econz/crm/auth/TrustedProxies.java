package com.econz.crm.auth;

import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Component;

import java.util.Arrays;
import java.util.Set;
import java.util.stream.Collectors;

/**
 * Addresses of our own load balancer (musubi.econz.ai). A request that came through it carries
 * "X-Forwarded-For: ..., client, load balancer", so the client is the entry just before these addresses. A request
 * straight to the run.app address ends with the client instead. Earlier entries are never trusted: anyone can write them.
 */
@Component
public class TrustedProxies {

    private final Set<String> addresses;

    public TrustedProxies(@Value("${app.trusted-proxy-ips:}") String csv) {
        this.addresses = Arrays.stream(csv.split(","))
                .map(String::trim)
                .filter(s -> !s.isEmpty())
                .collect(Collectors.toUnmodifiableSet());
    }

    public Set<String> addresses() {
        return addresses;
    }
}
