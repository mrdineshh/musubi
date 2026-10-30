package com.econz.crm.campaign;

import com.econz.crm.campaign.JourneyDefinition.Step;
import com.econz.crm.campaign.JourneyDefinition.StepType;
import com.econz.crm.common.exception.ForbiddenException;
import com.econz.crm.common.exception.ResourceNotFoundException;
import com.econz.crm.googleauth.GoogleTokenService;
import com.econz.crm.rbac.RbacService;
import com.econz.crm.user.User;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.LocalDateTime;
import java.time.ZoneOffset;
import java.util.*;
import java.util.stream.Collectors;

/**
 * Building a campaign's journey, and the one-time sender approvals it needs before it can run.
 *
 * The journey can only be edited while the campaign is a draft, because contacts already on it are tracked by step
 * number. Every email of the journey sends from its sender's own Gmail without anyone pressing Send, so each
 * sender approves that once per campaign. Whoever activates the campaign approves for themselves.
 */
@Service
@RequiredArgsConstructor
public class CampaignJourneyService {

    public record SenderApproval(UUID userId, String name, boolean approved, boolean me, boolean googleConnected) {}

    public record JourneyView(JourneyDefinition journey, boolean editable, List<SenderApproval> senders) {}

    private final CampaignRepository campaignRepository;
    private final CampaignEmailRepository emailRepository;
    private final CampaignSenderApprovalRepository approvalRepository;
    private final CampaignContactRepository contactRepository;
    private final RbacService rbacService;
    private final GoogleTokenService tokenService;

    @Transactional(readOnly = true)
    public JourneyView get(UUID campaignId, User user) {
        Campaign c = find(campaignId);
        return view(c, user);
    }

    @Transactional
    public JourneyView save(UUID campaignId, JourneyDefinition journey, User user) {
        Campaign c = find(campaignId);
        requireCanModify(c, user);
        if (c.getStatus() != CampaignStatus.DRAFT) {
            throw new IllegalArgumentException("The journey can only be changed while the campaign is a draft.");
        }
        Set<UUID> emailIds = emailRepository.findByCampaignIdOrderByPositionAscCreatedAtAsc(campaignId).stream()
                .map(CampaignEmail::getId).collect(Collectors.toSet());
        JourneyValidator.validate(journey, emailIds);
        c.setJourney(journey);
        return view(campaignRepository.save(c), user);
    }

    /** The sender confirms that the journey may send from their Gmail. */
    @Transactional
    public JourneyView approve(UUID campaignId, User user) {
        Campaign c = find(campaignId);
        if (!c.getStatus().isEditable()) {
            throw new IllegalArgumentException("This campaign is finished.");
        }
        if (!senders(c).containsKey(user.getId())) {
            throw new ForbiddenException("You are not a sender of this journey.");
        }
        requireCanSend(user);
        if (!approvalRepository.existsByCampaignIdAndUserId(campaignId, user.getId())) {
            approvalRepository.save(new CampaignSenderApproval(campaignId, user.getId()));
        }
        return view(c, user);
    }

    /**
     * Called when a campaign with a journey is activated or resumed: the journey must be valid, every sender able to
     * send, and every sender approved. The user activating approves for themselves.
     */
    void prepareActivation(Campaign c, User user) {
        if (!hasJourney(c)) return;
        Set<UUID> emailIds = emailRepository.findByCampaignIdOrderByPositionAscCreatedAtAsc(c.getId()).stream()
                .map(CampaignEmail::getId).collect(Collectors.toSet());
        JourneyValidator.validate(c.getJourney(), emailIds);

        Map<UUID, User> senders = senders(c);
        for (User s : senders.values()) requireCanSend(s);
        if (senders.containsKey(user.getId()) && !approvalRepository.existsByCampaignIdAndUserId(c.getId(), user.getId())) {
            approvalRepository.save(new CampaignSenderApproval(c.getId(), user.getId()));
        }
        Set<UUID> approved = approvedIds(c.getId());
        List<String> pending = senders.values().stream()
                .filter(s -> !approved.contains(s.getId())).map(User::getDisplayName).toList();
        if (!pending.isEmpty()) {
            throw new IllegalArgumentException("Waiting for sending approval from " + String.join(", ", pending)
                    + ". They can approve on this campaign's Journey tab.");
        }
    }

    /** Starts the journey for every contact that has not started it. */
    void enroll(Campaign c) {
        if (hasJourney(c)) contactRepository.enroll(c.getId(), LocalDateTime.now(ZoneOffset.UTC));
    }

    /** A running journey must never send from someone who has not approved it (e.g. after a sender change). */
    void requireSenderStillApproved(Campaign c, CampaignEmail email) {
        if (!hasJourney(c) || (c.getStatus() != CampaignStatus.ACTIVE && c.getStatus() != CampaignStatus.PAUSED)) return;
        boolean used = c.getJourney().getSteps().stream()
                .anyMatch(s -> s.getType() == StepType.SEND_EMAIL && email.getId().equals(s.getEmailId()));
        if (!used) return;
        User sender = email.getSender() != null ? email.getSender() : c.getOwner();
        if (!approvalRepository.existsByCampaignIdAndUserId(c.getId(), sender.getId())) {
            throw new IllegalArgumentException(sender.getDisplayName()
                    + " has not approved sending for this running campaign. Ask them to approve it first, or keep the sender.");
        }
    }

    static boolean hasJourney(Campaign c) {
        return c.getJourney() != null && c.getJourney().getSteps() != null && !c.getJourney().getSteps().isEmpty();
    }

    /** True when a step of the journey sends this email. */
    static boolean usesEmail(Campaign c, UUID emailId) {
        return hasJourney(c) && c.getJourney().getSteps().stream()
                .anyMatch(s -> s.getType() == StepType.SEND_EMAIL && emailId.equals(s.getEmailId()));
    }

    // ─── Internals ─────────────────────────────────────────────────────────────

    private JourneyView view(Campaign c, User user) {
        Set<UUID> approved = approvedIds(c.getId());
        List<SenderApproval> list = senders(c).values().stream()
                .map(s -> new SenderApproval(s.getId(), s.getDisplayName(), approved.contains(s.getId()), s.getId().equals(user.getId()),
                        tokenService.hasServerConnection(s)))
                .toList();
        boolean editable = c.getStatus() == CampaignStatus.DRAFT && canModify(c, user);
        return new JourneyView(c.getJourney(), editable, list);
    }

    /** The people the journey sends as: each SEND_EMAIL step's sender, or the owner when none is set. */
    private Map<UUID, User> senders(Campaign c) {
        Map<UUID, User> out = new LinkedHashMap<>();
        if (!hasJourney(c)) return out;
        Map<UUID, CampaignEmail> byId = emailRepository.findByCampaignIdOrderByPositionAscCreatedAtAsc(c.getId()).stream()
                .collect(Collectors.toMap(CampaignEmail::getId, e -> e));
        for (Step s : c.getJourney().getSteps()) {
            if (s.getType() != StepType.SEND_EMAIL) continue;
            CampaignEmail e = byId.get(s.getEmailId());
            if (e == null) continue;
            User sender = e.getSender() != null ? e.getSender() : c.getOwner();
            out.putIfAbsent(sender.getId(), sender);
        }
        return out;
    }

    private Set<UUID> approvedIds(UUID campaignId) {
        return approvalRepository.findByCampaignId(campaignId).stream()
                .map(CampaignSenderApproval::getUserId).collect(Collectors.toSet());
    }

    private void requireCanSend(User sender) {
        if (!sender.isActive() || !rbacService.hasPermission(sender, "campaign.create")) {
            throw new IllegalArgumentException(sender.getDisplayName() + " may not send email from the CRM.");
        }
        // Ask Google now: a stored connection can look fine and still be dead (e.g. after a password change).
        tokenService.verify(sender, true);
        if (!tokenService.hasServerConnection(sender)) {
            throw new IllegalArgumentException(sender.getDisplayName() + " has not connected Google yet, so the journey cannot send from their Gmail.");
        }
    }

    private Campaign find(UUID id) {
        return campaignRepository.findById(id).orElseThrow(() -> ResourceNotFoundException.of("Campaign", "id", id));
    }

    private boolean canModify(Campaign c, User user) {
        return c.getOwner().getId().equals(user.getId()) || rbacService.hasPermission(user, "campaign.manage");
    }

    private void requireCanModify(Campaign c, User user) {
        if (!canModify(c, user)) throw new ForbiddenException("Only the campaign owner can change this campaign.");
    }
}
