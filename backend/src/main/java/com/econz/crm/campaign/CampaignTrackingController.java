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
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import java.net.URI;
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

    private final CampaignSendRepository sends;
    private final CampaignLinkRepository links;
    private final CampaignEventRepository events;

    @GetMapping("/o/{token}")
    @Transactional
    public ResponseEntity<byte[]> open(@PathVariable String token) {
        sends.findByUnsubscribeToken(token)
                .filter(s -> s.getStatus() == CampaignSend.Status.SENT)
                .ifPresent(s -> events.save(CampaignEvent.of(s, CampaignEvent.Type.OPEN, null)));
        return ResponseEntity.ok()
                .contentType(MediaType.IMAGE_GIF)
                .cacheControl(CacheControl.noStore())
                .body(PIXEL);
    }

    @GetMapping("/c/{token}/{linkId}")
    @Transactional
    public ResponseEntity<Void> click(@PathVariable String token, @PathVariable UUID linkId) {
        CampaignSend send = sends.findByUnsubscribeToken(token).orElse(null);
        CampaignLink link = links.findWithEmailById(linkId).orElse(null);
        if (send == null || link == null || !link.getCampaignEmail().getId().equals(send.getCampaignEmail().getId())) {
            return ResponseEntity.status(HttpStatus.NOT_FOUND).build();
        }
        if (send.getStatus() == CampaignSend.Status.SENT) {
            events.save(CampaignEvent.of(send, CampaignEvent.Type.CLICK, link));
        }
        return ResponseEntity.status(HttpStatus.FOUND)
                .header(HttpHeaders.LOCATION, URI.create(link.getUrl()).toASCIIString())
                .cacheControl(CacheControl.noStore())
                .build();
    }
}
