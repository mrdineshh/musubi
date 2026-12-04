package com.econz.crm.campaign;

import lombok.Getter;
import lombok.Setter;
import org.springframework.boot.context.properties.ConfigurationProperties;
import org.springframework.stereotype.Component;

/** Settings of campaign sending; bound from {@code app.campaigns.*} (environment: APP_CAMPAIGNS_...). */
@Component
@ConfigurationProperties(prefix = "app.campaigns")
@Getter
@Setter
public class CampaignProperties {

    /** Master switch. While false nothing can be activated or queued, and the send job does nothing. */
    private boolean sendingEnabled = false;

    /** Public base URL of this backend, used to build the unsubscribe link inside emails (no trailing slash). */
    private String publicBaseUrl = "";

    /** Gmail's own daily recipient limit for @gmail.com / @googlemail.com senders. */
    private int consumerDailyLimit = 500;

    /** Gmail's own daily recipient limit for Google Workspace senders (any other domain). */
    /**
     * Our own cap, set well below Gmail's Workspace maximum (2000/day): running at Google's limit from a person's mailbox
     * risks the account being suspended. See app.campaigns.workspace-daily-limit.
     */
    private int workspaceDailyLimit = 500;

    /** Sends attempted per run of the send job. */
    private int batchSize = 40;

    /** The send job stops starting new sends after this long, so a run stays inside a request timeout. */
    private long maxRunSeconds = 45;

    /** Hour of the day (India time) at which a scheduled campaign starts on its start date. */
    private int scheduleStartHour = 9;

    /** Postal address printed at the bottom of every campaign email (CAN-SPAM). Environment: APP_CAMPAIGNS_POSTAL_ADDRESS. */
    private String postalAddress = "Econz IT Services Private Limited, Ground Floor, No. 58, HM Towers, Brigade Road, Bengaluru, Karnataka 560001";
}
