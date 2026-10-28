package com.econz.crm.campaign;

import com.econz.crm.access.VisibilityScopeHelper;
import com.econz.crm.user.User;
import lombok.RequiredArgsConstructor;
import org.springframework.data.domain.Pageable;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;

/**
 * Campaigns with their figures, for the Report Builder and the dashboard. Only the campaigns the user may see.
 * Counts are per recipient, like on the campaign page: "opened" counts people, not pixel loads.
 */
@Service
@RequiredArgsConstructor
public class CampaignReportService {

    /** One campaign and its totals. */
    public record Row(Campaign campaign, long audience, long emails,
                      long sent, long opened, long clicked, long replied, long unsubscribed) {

        /** Share of sent emails, as a percentage with one decimal; null while nothing was sent. */
        public static Double percent(long part, long sent) {
            return sent == 0 ? null : Math.round(part * 1000.0 / sent) / 10.0;
        }
    }

    private final CampaignRepository campaigns;
    private final CampaignContactRepository audience;
    private final CampaignEmailRepository emails;
    private final CampaignEngagementService engagement;
    private final EmailSuppressionRepository suppressions;
    private final VisibilityScopeHelper visibilityScope;

    @Transactional(readOnly = true)
    public List<Row> rows(User user) {
        VisibilityScopeHelper.VisibilityFlags vf = visibilityScope.resolveFlags(user);
        List<Campaign> visible = campaigns.search(null, null, null, vf.canSeeAll(), vf.canSeeOwned(),
                vf.canSeeCreated(), vf.canSeeShared(), vf.canSeeTeam(), vf.actorId(), Pageable.unpaged()).getContent();
        if (visible.isEmpty()) return List.of();

        List<UUID> ids = visible.stream().map(Campaign::getId).toList();
        Map<UUID, Long> people = counts(audience.countByCampaignIds(ids));
        Map<UUID, Long> mails = counts(emails.countByCampaignIds(ids));
        Map<UUID, CampaignEngagementService.Engagement> eng = engagement.forCampaigns(ids);

        return visible.stream().map(c -> {
            CampaignEngagementService.Engagement e = eng.getOrDefault(c.getId(), new CampaignEngagementService.Engagement(0, 0, 0, 0));
            return new Row(c, people.getOrDefault(c.getId(), 0L), mails.getOrDefault(c.getId(), 0L),
                    e.sent(), e.opened(), e.clicked(), e.replied(),
                    suppressions.countByCampaignIdAndReason(c.getId(), EmailSuppression.Reason.UNSUBSCRIBED));
        }).toList();
    }

    private static Map<UUID, Long> counts(List<Object[]> rows) {
        Map<UUID, Long> out = new HashMap<>();
        for (Object[] r : rows) out.put((UUID) r[0], (Long) r[1]);
        return out;
    }
}
