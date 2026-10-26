package com.econz.crm.campaign;

import com.econz.crm.user.User;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Component;

import java.time.Duration;
import java.time.LocalDateTime;
import java.time.ZoneOffset;
import java.util.Locale;

/**
 * Daily sending allowance of a sender, mirroring Gmail's own limits: 500 recipients per rolling 24 hours for
 * @gmail.com / @googlemail.com accounts and 2000 for Google Workspace accounts (any other domain).
 *
 * Only campaign sends are counted. The sender's ordinary Gmail use draws on the same Google quota, so Google can
 * still refuse a send before this limit is reached; such a send is recorded as failed.
 */
@Component
@RequiredArgsConstructor
public class CampaignSendPolicy {

    static final Duration WINDOW = Duration.ofHours(24);

    private final CampaignProperties props;
    private final CampaignSendRepository sends;

    public record Allowance(int limit, long usedLast24h) {
        public long remaining() {
            return Math.max(0, limit - usedLast24h);
        }
    }

    public int dailyLimit(User sender) {
        String email = sender.getEmail() == null ? "" : sender.getEmail().toLowerCase(Locale.ROOT);
        boolean consumer = email.endsWith("@gmail.com") || email.endsWith("@googlemail.com");
        return consumer ? props.getConsumerDailyLimit() : props.getWorkspaceDailyLimit();
    }

    public Allowance allowance(User sender) {
        LocalDateTime since = LocalDateTime.now(ZoneOffset.UTC).minus(WINDOW);
        return new Allowance(dailyLimit(sender), sends.countSentSince(sender.getId(), since));
    }
}
