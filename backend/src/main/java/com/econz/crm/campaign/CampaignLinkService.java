package com.econz.crm.campaign;

import lombok.RequiredArgsConstructor;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.stereotype.Service;

import java.util.UUID;

/** Registers the links of a campaign email so that clicks can be tracked without an open redirect. */
@Service
@RequiredArgsConstructor
public class CampaignLinkService {

    private final CampaignLinkRepository links;

    /** The id of the tracked link for this URL, created on first use. */
    public UUID idFor(CampaignEmail email, String url) {
        String hash = CampaignLink.hash(url);
        return links.findByCampaignEmailIdAndUrlHash(email.getId(), hash)
                .map(CampaignLink::getId)
                .orElseGet(() -> create(email, url, hash));
    }

    private UUID create(CampaignEmail email, String url, String hash) {
        CampaignLink link = new CampaignLink();
        link.setCampaignEmail(email);
        link.setUrl(url);
        link.setUrlHash(hash);
        try {
            return links.saveAndFlush(link).getId();
        } catch (DataIntegrityViolationException raced) {
            // Another instance registered the same link at the same moment.
            return links.findByCampaignEmailIdAndUrlHash(email.getId(), hash).map(CampaignLink::getId).orElseThrow(() -> raced);
        }
    }
}
