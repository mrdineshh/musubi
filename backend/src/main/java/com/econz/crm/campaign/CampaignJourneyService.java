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
 * The journey can be edited until the campaign is finished, also while it runs. Contacts on it are tracked by step
 * number, so a step that anyone has reached must stay where it is and keep doing what it did (see {@link JourneyEdit});
 * everything nobody has reached yet can change. Every email of the journey sends from the campaign owner's own Gmail
 * without anyone pressing Send, so the owner approves that once per campaign, on the Journey tab. Activating, resuming
 * or scheduling never approves for anyone: without the approval it is refused.
 */
@Service
@RequiredArgsConstructor
public class CampaignJourneyService {

    public record SenderApproval(UUID userId, String name, boolean approved, boolean me, boolean googleConnected) {}

    /** @param lockedSteps the positions of steps that people have reached; they cannot change or move */
    public record JourneyView(JourneyDefinition journey, boolean editable, List<SenderApproval> senders, List<Integer> lockedSteps) {}

    private final CampaignRepository campaignRepository;
    private final CampaignEmailRepository emailRepository;
    private final CampaignSenderApprovalRepository approvalRepository;
    private final CampaignContactRepository contactRepository;
    private final CampaignStepEntryRepository stepEntries;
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
        if (!c.getStatus().isEditable()) {
            throw new IllegalArgumentException("The journey of a finished campaign can't be changed.");
        }
        Set<UUID> emailIds = emailRepository.findByCampaignIdOrderByPositionAscCreatedAtAsc(campaignId).stream()
                .map(CampaignEmail::getId).collect(Collectors.toSet());
        JourneyValidator.validate(journey, emailIds);
        if (c.getStatus() == CampaignStatus.ACTIVE && !hasJourney(c)) {
            throw new IllegalArgumentException("This campaign is already running without a journey, so one can't be added to it. "
                    + "Duplicate the campaign to give the copy a journey.");
        }
        JourneyDefinition before = c.getJourney();
        c.setJourney(journey);
        // Senders and approvals are checked first: that asks Google, which must not happen while contacts are locked.
        // A running journey sends at once, so it needs the approval; a paused or scheduled one needs it to start.
        if (c.getStatus() == CampaignStatus.ACTIVE) prepareActivation(c, user);
        else if (c.getStatus() != CampaignStatus.DRAFT) requireSendable(c);
        // From here the engine skips this campaign's contacts (and waits for any it is moving right now), so the steps
        // people have reached cannot change under the edit. The lock is released when this transaction ends.
        contactRepository.lockAllOf(campaignId);
        JourneyEdit.check(before, journey, new HashSet<>(stepEntries.enteredSteps(campaignId)));
        return view(campaignRepository.save(c), user);
    }

    /** The campaign owner confirms that the journey may send from their Gmail. */
    @Transactional
    public JourneyView approve(UUID campaignId, User user) {
        Campaign c = find(campaignId);
        if (!c.getStatus().isEditable()) {
            throw new IllegalArgumentException("This campaign is finished.");
        }
        if (!senders(c).containsKey(user.getId())) {
            throw new ForbiddenException("Only the campaign owner approves sending for this journey.");
        }
        requireCanSend(user);
        if (!approvalRepository.existsByCampaignIdAndUserId(campaignId, user.getId())) {
            approvalRepository.save(new CampaignSenderApproval(campaignId, user.getId()));
        }
        return view(c, user);
    }

    /**
     * Called when a campaign with a journey is scheduled, activated or resumed, and when a running journey is changed:
     * the journey must be valid, every sender able to send, and every sender must have approved it beforehand.
     *
     * @param user who is doing it, or null for the schedule job
     */
    void prepareActivation(Campaign c, User user) {
        if (!hasJourney(c)) return;
        Map<UUID, User> senders = requireSendable(c);
        Set<UUID> approved = approvedIds(c.getId());
        List<User> pending = senders.values().stream().filter(s -> !approved.contains(s.getId())).toList();
        if (pending.isEmpty()) return;
        if (user != null && pending.stream().anyMatch(s -> s.getId().equals(user.getId()))) {
            throw new IllegalArgumentException("Approve sending first: open the Journey tab and click Approve sending.");
        }
        throw new IllegalArgumentException("Waiting for sending approval from "
                + pending.stream().map(User::getDisplayName).collect(Collectors.joining(", "))
                + ". They can approve on this campaign's Journey tab.");
    }

    /** The journey must be valid and its senders able to send. Returns the senders. */
    private Map<UUID, User> requireSendable(Campaign c) {
        if (!hasJourney(c)) return Map.of();
        Set<UUID> emailIds = emailRepository.findByCampaignIdOrderByPositionAscCreatedAtAsc(c.getId()).stream()
                .map(CampaignEmail::getId).collect(Collectors.toSet());
        JourneyValidator.validate(c.getJourney(), emailIds);
        Map<UUID, User> senders = senders(c);
        for (User s : senders.values()) requireCanSend(s);
        return senders;
    }

    /** True while this campaign has a journey whose sending nobody has approved yet. */
    public boolean awaitingApproval(Campaign c) {
        Map<UUID, User> senders = senders(c);
        if (senders.isEmpty()) return false;
        Set<UUID> approved = approvedIds(c.getId());
        return senders.keySet().stream().anyMatch(id -> !approved.contains(id));
    }

    /** Starts the journey for every contact that has not started it. */
    void enroll(Campaign c) {
        if (hasJourney(c)) contactRepository.enroll(c.getId(), LocalDateTime.now(ZoneOffset.UTC));
    }

    /** A running journey must never send for an owner who has not approved it (e.g. after the owner changed). */
    void requireSenderStillApproved(Campaign c, CampaignEmail email) {
        if (!hasJourney(c) || (c.getStatus() != CampaignStatus.ACTIVE && c.getStatus() != CampaignStatus.PAUSED)) return;
        boolean used = c.getJourney().getSteps().stream()
                .anyMatch(s -> s.getType() == StepType.SEND_EMAIL && email.getId().equals(s.getEmailId()));
        if (!used) return;
        User owner = c.getOwner();
        if (!approvalRepository.existsByCampaignIdAndUserId(c.getId(), owner.getId())) {
            throw new IllegalArgumentException(owner.getDisplayName()
                    + " has not approved sending for this running campaign. Ask them to approve it first.");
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
        boolean editable = c.getStatus().isEditable() && canModify(c, user);
        List<Integer> locked = stepEntries.enteredSteps(c.getId()).stream().sorted().toList();
        return new JourneyView(c.getJourney(), editable, list, locked);
    }

    /** Who sends the journey: the campaign owner, when the journey sends any email. */
    private Map<UUID, User> senders(Campaign c) {
        Map<UUID, User> out = new LinkedHashMap<>();
        if (!hasJourney(c)) return out;
        boolean sendsEmail = c.getJourney().getSteps().stream().anyMatch(s -> s.getType() == StepType.SEND_EMAIL);
        if (sendsEmail) out.put(c.getOwner().getId(), c.getOwner());
        return out;
    }

    private Set<UUID> approvedIds(UUID campaignId) {
        return approvalRepository.findByCampaignId(campaignId).stream()
                .map(CampaignSenderApproval::getUserId).collect(Collectors.toSet());
    }

    private void requireCanSend(User sender) {
        if (!rbacService.canRunCampaigns(sender)) {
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
