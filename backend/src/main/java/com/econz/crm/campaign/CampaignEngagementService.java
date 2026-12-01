package com.econz.crm.campaign;

import com.econz.crm.campaign.CampaignDtos.CampaignAnalytics;
import com.econz.crm.campaign.CampaignDtos.EmailAnalytics;
import com.econz.crm.campaign.CampaignDtos.JourneyProgress;
import com.econz.crm.campaign.CampaignDtos.LinkStat;
import com.econz.crm.campaign.CampaignDtos.StepProgress;
import lombok.RequiredArgsConstructor;
import org.springframework.data.domain.PageRequest;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.LocalDateTime;
import java.time.ZoneOffset;
import java.util.*;

/**
 * Engagement figures of campaigns, counted per recipient (a send), not per event: someone who opens an email five
 * times is one open. A click counts as an open as well, because the tracking pixel may have been blocked.
 * Bounces are not tracked, so there is no "delivered" figure: only "sent".
 */
@Service
@RequiredArgsConstructor
public class CampaignEngagementService {

    private static final List<CampaignEvent.Type> OPEN_TYPES = List.of(CampaignEvent.Type.OPEN, CampaignEvent.Type.CLICK);

    public record Engagement(long sent, long opened, long clicked, long replied) {}

    private final CampaignSendRepository sendRepository;
    private final CampaignEventRepository eventRepository;
    private final CampaignContactRepository contactRepository;
    private final CampaignEmailRepository emailRepository;
    private final EmailSuppressionRepository suppressionRepository;
    private final CampaignStepEntryRepository stepEntryRepository;

    @Transactional(readOnly = true)
    public Map<UUID, Engagement> forCampaigns(Collection<UUID> ids) {
        if (ids.isEmpty()) return Map.of();
        Map<UUID, Long> sent = new HashMap<>();
        for (Object[] row : sendRepository.statusCountsByCampaign(ids)) {
            if (row[1] == CampaignSend.Status.SENT) sent.merge((UUID) row[0], (Long) row[2], Long::sum);
        }
        Map<UUID, Map<CampaignEvent.Type, Long>> unique = byType(eventRepository.uniqueByCampaign(ids));
        Map<UUID, Long> opened = toMap(eventRepository.openedByCampaign(ids, OPEN_TYPES));

        Map<UUID, Engagement> out = new HashMap<>();
        for (UUID id : ids) {
            Map<CampaignEvent.Type, Long> t = unique.getOrDefault(id, Map.of());
            out.put(id, new Engagement(sent.getOrDefault(id, 0L), opened.getOrDefault(id, 0L),
                    t.getOrDefault(CampaignEvent.Type.CLICK, 0L), t.getOrDefault(CampaignEvent.Type.REPLY, 0L)));
        }
        return out;
    }

    @Transactional(readOnly = true)
    public CampaignAnalytics analytics(Campaign campaign) {
        UUID id = campaign.getId();
        Map<CampaignSend.Status, Long> status = new EnumMap<>(CampaignSend.Status.class);
        for (Object[] row : sendRepository.statusCountsByCampaign(List.of(id))) {
            status.merge((CampaignSend.Status) row[1], (Long) row[2], Long::sum);
        }
        Engagement total = forCampaigns(List.of(id)).get(id);

        List<CampaignEmail> emails = emailRepository.findByCampaignIdOrderByPositionAscCreatedAtAsc(id);
        List<UUID> emailIds = emails.stream().map(CampaignEmail::getId).toList();
        Map<UUID, Map<CampaignSend.Status, Long>> emailStatus = new HashMap<>();
        Map<UUID, Map<CampaignEvent.Type, Long>> emailEvents = Map.of();
        Map<UUID, Long> emailOpened = Map.of();
        if (!emailIds.isEmpty()) {
            for (Object[] row : sendRepository.statusCountsByEmail(emailIds)) {
                emailStatus.computeIfAbsent((UUID) row[0], k -> new EnumMap<>(CampaignSend.Status.class))
                        .put((CampaignSend.Status) row[1], (Long) row[2]);
            }
            emailEvents = byType(eventRepository.uniqueByEmail(emailIds));
            emailOpened = toMap(eventRepository.openedByEmail(emailIds, OPEN_TYPES));
        }

        List<EmailAnalytics> perEmail = new ArrayList<>();
        for (CampaignEmail e : emails) {
            Map<CampaignSend.Status, Long> s = emailStatus.getOrDefault(e.getId(), Map.of());
            Map<CampaignEvent.Type, Long> ev = emailEvents.getOrDefault(e.getId(), Map.of());
            long sent = s.getOrDefault(CampaignSend.Status.SENT, 0L);
            long opened = emailOpened.getOrDefault(e.getId(), 0L);
            long clicked = ev.getOrDefault(CampaignEvent.Type.CLICK, 0L);
            long replied = ev.getOrDefault(CampaignEvent.Type.REPLY, 0L);
            perEmail.add(new EmailAnalytics(e.getId(), e.getName(), sent, waiting(s),
                    s.getOrDefault(CampaignSend.Status.FAILED, 0L), s.getOrDefault(CampaignSend.Status.SKIPPED, 0L),
                    opened, clicked, replied, rate(opened, sent), rate(clicked, sent), rate(replied, sent)));
        }

        List<LinkStat> links = eventRepository.topLinks(id, PageRequest.of(0, 10)).stream()
                .map(r -> new LinkStat((String) r[0], (Long) r[1], (Long) r[2])).toList();

        return new CampaignAnalytics(
                contactRepository.countByCampaignId(id),
                total.sent(), waiting(status),
                status.getOrDefault(CampaignSend.Status.FAILED, 0L), status.getOrDefault(CampaignSend.Status.SKIPPED, 0L),
                total.opened(), total.clicked(), total.replied(),
                suppressionRepository.countByCampaignIdAndReason(id, EmailSuppression.Reason.UNSUBSCRIBED),
                rate(total.opened(), total.sent()), rate(total.clicked(), total.sent()), rate(total.replied(), total.sent()),
                perEmail, links, journeyProgress(campaign));
    }

    /** What one audience member did with the campaign's emails. */
    public record ContactStats(long sent, long failed, long opened, long clicked, boolean replied,
                               java.time.LocalDateTime lastSentAt, java.time.LocalDateTime lastActivityAt,
                               List<String> links) {}

    /** Per audience member, keyed by the lower-cased address they were emailed at (CRM contact or uploaded person). */
    @Transactional(readOnly = true)
    public Map<String, ContactStats> perContact(UUID campaignId) {
        Map<String, long[]> counts = new HashMap<>(); // sent, failed, opened, clicked, replied
        Map<String, java.time.LocalDateTime> lastSent = new HashMap<>();
        Map<String, java.time.LocalDateTime> lastActivity = new HashMap<>();
        Map<String, List<String>> links = new HashMap<>();

        for (Object[] row : sendRepository.statusByAddress(campaignId)) {
            long[] c = counts.computeIfAbsent((String) row[0], k -> new long[5]);
            if (row[1] == CampaignSend.Status.SENT) {
                c[0] += (Long) row[2];
                lastSent.merge((String) row[0], (java.time.LocalDateTime) row[3], (a, b) -> a.isAfter(b) ? a : b);
            } else if (row[1] == CampaignSend.Status.FAILED) {
                c[1] += (Long) row[2];
            }
        }
        for (Object[] row : eventRepository.openedByContact(campaignId, OPEN_TYPES)) {
            counts.computeIfAbsent((String) row[0], k -> new long[5])[2] = (Long) row[1];
        }
        for (Object[] row : eventRepository.contactEngagement(campaignId)) {
            String address = (String) row[0];
            long[] c = counts.computeIfAbsent(address, k -> new long[5]);
            if (row[1] == CampaignEvent.Type.CLICK) c[3] = (Long) row[2];
            if (row[1] == CampaignEvent.Type.REPLY) c[4] = 1;
            lastActivity.merge(address, (java.time.LocalDateTime) row[3], (a, b) -> a.isAfter(b) ? a : b);
        }
        for (Object[] row : eventRepository.clickedLinksByContact(campaignId)) {
            links.computeIfAbsent((String) row[0], k -> new ArrayList<>()).add((String) row[1]);
        }

        Map<String, ContactStats> out = new HashMap<>();
        for (Map.Entry<String, long[]> e : counts.entrySet()) {
            long[] c = e.getValue();
            List<String> l = links.getOrDefault(e.getKey(), List.of());
            out.put(e.getKey(), new ContactStats(c[0], c[1], c[2], c[3], c[4] > 0, lastSent.get(e.getKey()),
                    lastActivity.get(e.getKey()), l.size() > 5 ? l.subList(0, 5) : l));
        }
        return out;
    }

    /** What happened to each send of one email: first open, click, reply, and the links clicked. */
    public record SendStats(java.time.LocalDateTime firstOpenedAt, boolean opened, boolean clicked, boolean replied, List<String> links) {}

    @Transactional(readOnly = true)
    public Map<UUID, SendStats> perSend(UUID emailId) {
        Map<UUID, java.time.LocalDateTime> firstOpen = new HashMap<>();
        Set<UUID> clicked = new HashSet<>();
        Set<UUID> replied = new HashSet<>();
        for (Object[] row : eventRepository.perSendForEmail(emailId)) {
            UUID send = (UUID) row[0];
            CampaignEvent.Type type = (CampaignEvent.Type) row[1];
            java.time.LocalDateTime at = (java.time.LocalDateTime) row[2];
            if (OPEN_TYPES.contains(type)) firstOpen.merge(send, at, (a, b) -> a.isBefore(b) ? a : b);
            if (type == CampaignEvent.Type.CLICK) clicked.add(send);
            if (type == CampaignEvent.Type.REPLY) replied.add(send);
        }
        Map<UUID, List<String>> links = new HashMap<>();
        for (Object[] row : eventRepository.clickedLinksForEmail(emailId)) {
            links.computeIfAbsent((UUID) row[0], k -> new ArrayList<>()).add((String) row[1]);
        }
        Map<UUID, SendStats> out = new HashMap<>();
        Set<UUID> all = new HashSet<>(firstOpen.keySet());
        all.addAll(replied);
        for (UUID id : all) {
            out.put(id, new SendStats(firstOpen.get(id), firstOpen.containsKey(id), clicked.contains(id), replied.contains(id),
                    links.getOrDefault(id, List.of())));
        }
        return out;
    }

    @Transactional(readOnly = true)
    public List<LinkStat> linksOfEmail(UUID emailId) {
        return eventRepository.topLinksForEmail(emailId, PageRequest.of(0, 10)).stream()
                .map(r -> new LinkStat((String) r[0], (Long) r[1], (Long) r[2])).toList();
    }

    private JourneyProgress journeyProgress(Campaign campaign) {
        if (!CampaignJourneyService.hasJourney(campaign)) return null;
        UUID id = campaign.getId();
        Map<CampaignContact.JourneyStatus, Long> status = new EnumMap<>(CampaignContact.JourneyStatus.class);
        for (Object[] row : contactRepository.journeyStatusCounts(id)) {
            status.put((CampaignContact.JourneyStatus) row[0], (Long) row[1]);
        }
        Map<String, Long> reasons = new TreeMap<>();
        for (Object[] row : contactRepository.exitReasonCounts(id)) {
            reasons.put(row[0] == null ? "UNKNOWN" : (String) row[0], (Long) row[1]);
        }
        Map<Integer, Long> entered = new HashMap<>();
        for (Object[] row : stepEntryRepository.countsByStep(id)) entered.put((Integer) row[0], (Long) row[1]);
        List<JourneyTimeline.Standing> active = contactRepository.activePositions(id).stream()
                .map(row -> new JourneyTimeline.Standing(row[0] == null ? 0 : (Integer) row[0], (LocalDateTime) row[1]))
                .toList();
        long pending = status.getOrDefault(CampaignContact.JourneyStatus.PENDING, 0L);
        long completed = status.getOrDefault(CampaignContact.JourneyStatus.COMPLETED, 0L);
        long exited = status.getOrDefault(CampaignContact.JourneyStatus.EXITED, 0L);
        JourneyTimeline.Result timeline = JourneyTimeline.of(campaign.getJourney().getSteps(), active, pending,
                completed + exited, LocalDateTime.now(ZoneOffset.UTC));
        List<StepProgress> steps = new ArrayList<>();
        for (int i = 0; i < campaign.getJourney().getSteps().size(); i++) {
            steps.add(new StepProgress(i, entered.getOrDefault(i, 0L), timeline.here().getOrDefault(i, 0L), timeline.nextDue().get(i)));
        }
        return new JourneyProgress(pending, status.getOrDefault(CampaignContact.JourneyStatus.ACTIVE, 0L), completed, exited,
                reasons, steps, timeline.percent(), timeline.expectedFinishAt());
    }

    static Double rate(long part, long sent) {
        return sent == 0 ? null : (double) part / sent;
    }

    private static long waiting(Map<CampaignSend.Status, Long> s) {
        return s.getOrDefault(CampaignSend.Status.QUEUED, 0L) + s.getOrDefault(CampaignSend.Status.SENDING, 0L);
    }

    private static Map<UUID, Map<CampaignEvent.Type, Long>> byType(List<Object[]> rows) {
        Map<UUID, Map<CampaignEvent.Type, Long>> out = new HashMap<>();
        for (Object[] row : rows) {
            out.computeIfAbsent((UUID) row[0], k -> new EnumMap<>(CampaignEvent.Type.class))
                    .put((CampaignEvent.Type) row[1], (Long) row[2]);
        }
        return out;
    }

    private static Map<UUID, Long> toMap(List<Object[]> rows) {
        Map<UUID, Long> out = new HashMap<>();
        for (Object[] row : rows) out.put((UUID) row[0], (Long) row[1]);
        return out;
    }
}
