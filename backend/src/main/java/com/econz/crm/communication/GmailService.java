package com.econz.crm.communication;

import com.econz.crm.activity.ActivityService;
import com.econz.crm.activity.ActivityType;
import com.econz.crm.activity.dto.ActivityCreateRequest;
import com.econz.crm.activity.dto.ActivityResponse;
import com.econz.crm.association.ObjectType;
import com.econz.crm.association.dto.AssociationRef;
import com.econz.crm.communication.dto.SendEmailRequest;
import com.econz.crm.communication.dto.SendEmailResponse;
import com.econz.crm.event.CrmEventType;
import com.econz.crm.outbox.OutboxService;
import com.econz.crm.user.User;
import com.google.api.client.googleapis.auth.oauth2.GoogleCredential;
import com.google.api.client.googleapis.javanet.GoogleNetHttpTransport;
import com.google.api.client.json.jackson2.JacksonFactory;
import com.google.api.services.gmail.Gmail;
import com.google.api.services.gmail.model.Message;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.stereotype.Service;

import jakarta.mail.MessagingException;
import jakarta.mail.Session;
import jakarta.mail.internet.InternetAddress;
import jakarta.mail.internet.MimeMessage;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.security.GeneralSecurityException;
import java.time.LocalDateTime;
import java.util.Base64;
import java.util.List;
import java.util.Map;
import java.util.Properties;

@Service
@RequiredArgsConstructor
@Slf4j
public class GmailService {

    private final ActivityService activityService;
    private final OutboxService outboxService;

    private static final String APPLICATION_NAME = "Econz CRM";

    /**
     * Sends an email via the Gmail API using the user's OAuth access token,
     * then creates a CRM EMAIL activity to record the send lifecycle.
     */
    public SendEmailResponse sendEmail(SendEmailRequest req, User currentUser) {
        // 1. Build Gmail client using the user's OAuth access token
        Gmail gmail = buildGmailClient(req.getGoogleAccessToken());

        // 2. Build and send the MIME message
        String gmailMessageId = sendViaGmailApi(gmail, req);

        // 3. Record a CRM EMAIL activity for full lifecycle tracking
        ActivityResponse activity = createEmailActivity(req, currentUser);

        // 4. Record EMAIL_SENT event in outbox
        outboxService.appendEvent(
                CrmEventType.EMAIL_SENT, "ACTIVITY", activity.getId(),
                currentUser != null ? currentUser.getId() : null,
                Map.of("gmailMessageId", gmailMessageId,
                        "activityId", activity.getId().toString(),
                        "emailTo", req.getTo() != null ? req.getTo() : "",
                        "subject", req.getSubject() != null ? req.getSubject() : ""));

        log.info("Email sent via Gmail API. messageId={}, activityId={}", gmailMessageId, activity.getId());

        return SendEmailResponse.builder()
                .gmailMessageId(gmailMessageId)
                .activity(activity)
                .build();
    }

    // -----------------------------------------------------------------------
    // Private helpers
    // -----------------------------------------------------------------------

    @SuppressWarnings("deprecation")
    private Gmail buildGmailClient(String accessToken) {
        try {
            GoogleCredential credential = new GoogleCredential().setAccessToken(accessToken);
            return new Gmail.Builder(
                    GoogleNetHttpTransport.newTrustedTransport(),
                    JacksonFactory.getDefaultInstance(),
                    credential)
                    .setApplicationName(APPLICATION_NAME)
                    .build();
        } catch (GeneralSecurityException | IOException e) {
            throw new IllegalStateException("Failed to build Gmail client: " + e.getMessage(), e);
        }
    }

    private String sendViaGmailApi(Gmail gmail, SendEmailRequest req) {
        try {
            MimeMessage mime = buildMimeMessage(req);
            ByteArrayOutputStream buffer = new ByteArrayOutputStream();
            mime.writeTo(buffer);
            byte[] rawBytes = buffer.toByteArray();
            String encodedEmail = Base64.getUrlEncoder().encodeToString(rawBytes);

            Message message = new Message();
            message.setRaw(encodedEmail);

            Message sent = gmail.users().messages().send("me", message).execute();
            return sent.getId();
        } catch (MessagingException | IOException e) {
            throw new RuntimeException("Failed to send email via Gmail API: " + e.getMessage(), e);
        }
    }

    private MimeMessage buildMimeMessage(SendEmailRequest req) throws MessagingException {
        Properties props = new Properties();
        Session session = Session.getDefaultInstance(props, null);
        MimeMessage email = new MimeMessage(session);

        email.setFrom(new InternetAddress("me"));
        email.addRecipient(jakarta.mail.Message.RecipientType.TO,
                new InternetAddress(req.getTo()));

        if (req.getCc() != null && !req.getCc().isBlank()) {
            email.addRecipient(jakarta.mail.Message.RecipientType.CC,
                    new InternetAddress(req.getCc()));
        }
        if (req.getBcc() != null && !req.getBcc().isBlank()) {
            email.addRecipient(jakarta.mail.Message.RecipientType.BCC,
                    new InternetAddress(req.getBcc()));
        }

        email.setSubject(req.getSubject(), "UTF-8");
        email.setText(req.getBody(), "UTF-8");
        return email;
    }

    private ActivityResponse createEmailActivity(SendEmailRequest req, User currentUser) {
        List<AssociationRef> associations = req.getAssociations().stream()
                .map(a -> AssociationRef.builder()
                        .objectType(a.getObjectType())
                        .recordId(a.getRecordId())
                        .associationType("ACTIVITY_TO_" + a.getObjectType().name())
                        .build())
                .toList();

        ActivityCreateRequest createReq = ActivityCreateRequest.builder()
                .activityType(ActivityType.EMAIL)
                .subject(req.getSubject())
                .body(req.getBody())
                .emailTo(req.getTo())
                .emailCc(req.getCc())
                .emailBcc(req.getBcc())
                .activityDate(LocalDateTime.now())
                .associations(associations)
                .build();

        return activityService.create(createReq, currentUser);
    }
}
