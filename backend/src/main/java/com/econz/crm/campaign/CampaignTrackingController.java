package com.econz.crm.campaign;

import lombok.RequiredArgsConstructor;
import org.springframework.http.CacheControl;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RequestHeader;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import java.net.URI;
import java.time.Duration;
import java.time.LocalDateTime;
import java.time.ZoneOffset;
import java.util.UUID;

/**
 * Public engagement tracking for campaign emails, opened from the email itself (no CRM session). The per-send token
 * in the URL is the credential.
 *
 * <ul>
 *   <li>GET /t/o/{token}: the open-tracking pixel. Always answers with the image, so a bad token reveals nothing.</li>
 *   <li>GET /t/c/{token}/{linkId}: records a click and redirects to the URL stored for that link of that email.
 *       The target is looked up, never taken from the request, so this cannot be abused as an open redirect.</li>
 * </ul>
 * Opens are approximate (mail apps preload images and some block them) and mail scanners can trigger clicks.
 */
@RestController
@RequestMapping("/api/v1/public/campaign/t")
@RequiredArgsConstructor
public class CampaignTrackingController {

    /** A transparent 1x1 GIF. */
    private static final byte[] PIXEL = java.util.Base64.getDecoder()
            .decode("R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7");

    /**
     * Mail scanners and image preloaders on the receiving side fetch the pixel and the links within seconds of delivery,
     * long before a person could read the mail. A hit this soon after sending is not counted.
     */
    static final Duration AUTOMATED_WINDOW = Duration.ofSeconds(15);
    /** Mail apps fetch the pixel several times per open; one event per window is enough. */
    static final Duration REPEAT_WINDOW = Duration.ofMinutes(5);

    private final CampaignSendRepository sends;
    private final CampaignLinkRepository links;
    private final CampaignEventRepository events;
    private final com.econz.crm.common.config.AllowedOrigins allowedOrigins;

    /**
     * The CRM shows the emails it sent, and a page of the CRM loading the tracking pixel (or following a tracked link)
     * is a colleague looking at the message, not the recipient. Such requests carry the CRM as their referrer.
     */
    private boolean fromTheCrm(String referer) {
        if (referer == null || referer.isBlank()) return false;
        try {
            java.net.URI u = java.net.URI.create(referer.trim());
            if (u.getScheme() == null || u.getHost() == null) return false;
            String origin = u.getScheme() + "://" + u.getHost() + (u.getPort() < 0 ? "" : ":" + u.getPort());
            return allowedOrigins.isAllowed(origin);
        } catch (IllegalArgumentException e) {
            return false;
        }
    }

    private void record(CampaignSend send, CampaignEvent.Type type, CampaignLink link, String referer) {
        if (fromTheCrm(referer)) return;
        LocalDateTime now = LocalDateTime.now(ZoneOffset.UTC);
        if (send.getSentAt() != null && now.isBefore(send.getSentAt().plus(AUTOMATED_WINDOW))) return;
        if (type == CampaignEvent.Type.OPEN
                && events.existsBySendIdAndTypeAndOccurredAtAfter(send.getId(), type, now.minus(REPEAT_WINDOW))) return;
        events.save(CampaignEvent.of(send, type, link));
    }

    @GetMapping("/o/{token}")
    @Transactional
    public ResponseEntity<byte[]> open(@PathVariable String token,
                                       @RequestHeader(value = "Referer", required = false) String referer) {
        sends.findByUnsubscribeToken(token)
                .filter(s -> s.getStatus() == CampaignSend.Status.SENT)
                .ifPresent(s -> record(s, CampaignEvent.Type.OPEN, null, referer));
        return ResponseEntity.ok()
                .contentType(MediaType.IMAGE_GIF)
                .cacheControl(CacheControl.noStore())
                .body(PIXEL);
    }

    @GetMapping("/c/{token}/{linkId}")
    @Transactional
    public ResponseEntity<Void> click(@PathVariable String token, @PathVariable UUID linkId,
                                      @RequestHeader(value = "Referer", required = false) String referer) {
        CampaignSend send = sends.findByUnsubscribeToken(token).orElse(null);
        CampaignLink link = links.findWithEmailById(linkId).orElse(null);
        if (send == null || link == null || !link.getCampaignEmail().getId().equals(send.getCampaignEmail().getId())) {
            return ResponseEntity.status(HttpStatus.NOT_FOUND).build();
        }
        if (send.getStatus() == CampaignSend.Status.SENT) {
            record(send, CampaignEvent.Type.CLICK, link, referer);
        }
        return ResponseEntity.status(HttpStatus.FOUND)
                .header(HttpHeaders.LOCATION, URI.create(link.getUrl()).toASCIIString())
                .cacheControl(CacheControl.noStore())
                .build();
    }
}
