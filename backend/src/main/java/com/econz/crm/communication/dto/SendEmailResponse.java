package com.econz.crm.communication.dto;

import com.econz.crm.activity.dto.ActivityResponse;
import lombok.*;

@Getter
@Setter
@NoArgsConstructor
@AllArgsConstructor
@Builder
public class SendEmailResponse {

    /** Gmail message ID returned by the API after successful send. */
    private String gmailMessageId;

    /** The CRM EMAIL activity record that was created to log this send. */
    private ActivityResponse activity;
}
