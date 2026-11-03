package com.econz.crm.campaign;

import com.econz.crm.access.RecordAccessService;
import com.econz.crm.common.exception.ForbiddenException;
import com.econz.crm.common.exception.ResourceNotFoundException;
import com.econz.crm.communication.GmailService;
import com.econz.crm.googleauth.GoogleTokenService;
import com.econz.crm.rbac.RbacService;
import com.econz.crm.user.User;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.security.SecureRandom;
import java.time.LocalDateTime;
import java.time.ZoneOffset;
import java.util.*;
import java.util.stream.Collectors;

/**
 * Queues a campaign email for its audience. The send job ({@link CampaignSendWorker}) does the actual sending.
 *
 * Every message of a campaign goes out through the campaign owner's own Gmail, and replies come back to it. Whatever
 * sender an email may have been given before, the owner is the only sender, so only the owner can start a send.
 */
@Service
@RequiredArgsConstructor
public class CampaignSendService {

    public record QueueResult(int queued, int retried, int alreadyQueuedOrSent, int suppressed, int skipped) {}

    /** googleProblem explains why the user's Google connection cannot send (null when it is fine). */
    public record SendingStatus(boolean enabled, int dailyLimit, long usedLast24h, long remaining,
                                boolean googleConnected, String googleProblem) {}

    private static final SecureRandom RANDOM = new SecureRandom();

    private final CampaignProperties props;
    private final CampaignRepository campaignRepository;
    private final CampaignEmailRepository emailRepository;
    private final CampaignContactRepository contactLinkRepository;
    private final CampaignSendRepository sendRepository;
    private final EmailSuppressionRepository suppressionRepository;
    private final CampaignSendPolicy policy;
    private final RecordAccessService recordAccessService;
    private final RbacService rbacService;
    private final GoogleTokenService tokenService;

    @Transactional(readOnly = true)
    public SendingStatus status(User user) {
        CampaignSendPolicy.Allowance a = policy.allowance(user);
        boolean connected = tokenService.hasServerConnection(user);
        String problem = null;
        if (!connected) {
            GoogleTokenService.ConnectionStatus st = tokenService.status(user);
            problem = st != null && st.reason() != null ? st.reason()
                    : "Google is not connected. Open your profile and click Connect Google.";
        }
        return new SendingStatus(props.isSendingEnabled(), a.limit(), a.usedLast24h(), a.remaining(), connected, problem);
    }

    @Transactional
    public QueueResult queue(UUID campaignId, UUID emailId, User user) {
        if (!props.isSendingEnabled()) {
            throw new IllegalArgumentException("Email sending is not enabled.");
        }
        if (props.getPublicBaseUrl() == null || props.getPublicBaseUrl().isBlank()) {
            throw new IllegalArgumentException("Email sending is not configured: the public URL for unsubscribe links is missing.");
        }
        Campaign campaign = campaignRepository.findById(campaignId)
                .orElseThrow(() -> ResourceNotFoundException.of("Campaign", "id", campaignId));
        if (!campaign.getOwner().getId().equals(user.getId()) && !rbacService.hasPermission(user, "campaign.manage")) {
            throw new ForbiddenException("Only the campaign owner can send this campaign.");
        }
        if (campaign.getStatus() != CampaignStatus.ACTIVE) {
            throw new IllegalArgumentException("Activate the campaign before sending its emails.");
        }
        if (campaign.getJourney() != null && !campaign.getJourney().getSteps().isEmpty()) {
            throw new IllegalArgumentException("This campaign sends its emails through its journey.");
        }
        CampaignEmail email = emailRepository.findByIdAndCampaignId(emailId, campaignId)
                .orElseThrow(() -> ResourceNotFoundException.of("Campaign email", "id", emailId));
        if (email.getSubject().isBlank() || email.getBodyHtml().isBlank()) {
            throw new IllegalArgumentException("The email needs a subject and content before it can be sent.");
        }

        // The campaign owner is the sender of every email in the campaign, so only they can start the send.
        User sender = campaign.getOwner();
        if (!sender.getId().equals(user.getId())) {
            throw new ForbiddenException("This campaign sends from " + sender.getDisplayName()
                    + "'s Gmail, so only they can start the send.");
        }
        if (!sender.isActive() || !rbacService.canRunCampaigns(sender)) {
            throw new ForbiddenException("The sender may not send email from the CRM.");
        }
        tokenService.verify(sender, true);
        if (!tokenService.hasServerConnection(sender)) {
            throw new IllegalArgumentException("Connect your Google account in your profile before sending.");
        }

        List<CampaignContact> audience = contactLinkRepository.findAllByCampaignId(campaignId);
        Set<String> addresses = new HashSet<>();
        for (CampaignContact link : audience) {
            if (link.address() != null) addresses.add(link.address());
        }
        Set<String> suppressed = addresses.isEmpty() ? Set.of()
                : new HashSet<>(suppressionRepository.findSuppressed(addresses));
        Map<String, CampaignSend> existing = sendRepository.findByCampaignEmailId(emailId).stream()
                .collect(Collectors.toMap(CampaignSend::getToAddress, s -> s, (a, b) -> a));

        int queued = 0, retried = 0, already = 0, suppressedCount = 0, skipped = 0;
        for (CampaignContact link : audience) {
            String address = link.address();
            // CRM contacts are only emailed by someone who may see them; an uploaded person belongs to the campaign.
            if (address == null || (link.getContact() != null && !recordAccessService.canViewContact(user, link.getContact()))) {
                skipped++;
                continue;
            }
            if (suppressed.contains(address)) {
                suppressedCount++;
                continue;
            }
            CampaignSend row = existing.get(address);
            if (row == null) {
                sendRepository.save(newSend(campaign, email, link, sender, address));
                queued++;
            } else if (row.getStatus() == CampaignSend.Status.FAILED) {
                row.setStatus(CampaignSend.Status.QUEUED);
                row.setError(null);
                row.setAttempts(0);
                row.setClaimedAt(null);
                row.setQueuedAt(LocalDateTime.now(ZoneOffset.UTC));
                retried++;
            } else if (row.getStatus() == CampaignSend.Status.SKIPPED) {
                skipped++;
            } else {
                already++;
            }
        }
        return new QueueResult(queued, retried, already, suppressedCount, skipped);
    }

    static CampaignSend newSend(Campaign campaign, CampaignEmail email, CampaignContact member, User sender, String address) {
        CampaignSend s = new CampaignSend();
        s.setCampaign(campaign);
        s.setCampaignEmail(email);
        s.setContact(member.getContact());
        if (member.isImported()) {
            s.setImportedRecipient(true);
            s.setRecipientFirstName(member.getFirstName());
            s.setRecipientLastName(member.getLastName());
        }
        s.setSender(sender);
        s.setToAddress(address);
        s.setUnsubscribeToken(newToken());
        return s;
    }

    static String newToken() {
        byte[] bytes = new byte[24];
        RANDOM.nextBytes(bytes);
        return Base64.getUrlEncoder().withoutPadding().encodeToString(bytes);
    }

    /** Lower-cased bare address, or null when the value is not an address. */
    static String normalize(String raw) {
        String pure = GmailService.extractPureEmail(raw);
        return pure == null || pure.isBlank() ? null : pure.trim().toLowerCase(Locale.ROOT);
    }
}
