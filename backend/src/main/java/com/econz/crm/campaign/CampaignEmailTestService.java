package com.econz.crm.campaign;

import com.econz.crm.campaign.CampaignDtos.EmailRequest;
import com.econz.crm.campaign.CampaignDtos.TestSendResult;
import com.econz.crm.common.exception.ForbiddenException;
import com.econz.crm.common.exception.ResourceNotFoundException;
import com.econz.crm.common.service.HtmlSanitizerService;
import com.econz.crm.communication.GmailService;
import com.econz.crm.communication.dto.SendEmailRequest;
import com.econz.crm.contact.Contact;
import com.econz.crm.googleauth.GoogleTokenService;
import com.econz.crm.rbac.RbacService;
import com.econz.crm.user.User;
import lombok.RequiredArgsConstructor;
import org.jsoup.Jsoup;
import org.jsoup.nodes.Document;
import org.springframework.stereotype.Service;

import java.util.UUID;

/**
 * Sends the email being designed to the person designing it, from their own Gmail, so they can see it in a real
 * inbox before it goes to the audience. Works on what is in the editor (nothing has to be saved first).
 *
 * A test is not a campaign send: nothing is logged, no contact receives it, links are not tracked and merge fields
 * use the sender's own name. It does use one message of the sender's daily Gmail allowance.
 */
@Service
@RequiredArgsConstructor
public class CampaignEmailTestService {

    private static final int MAX_BODY_CHARS = 500_000;

    private final CampaignRepository campaignRepository;
    private final MarketingHtmlSanitizer marketingSanitizer;
    private final HtmlSanitizerService htmlSanitizer;
    private final CampaignEmailRenderer renderer;
    private final RbacService rbacService;
    private final GoogleTokenService tokenService;
    private final GmailService gmailService;
    private final CampaignProperties props;
    private final CampaignEmailRepository emailRepository;
    private final CampaignAttachmentService attachmentService;

    public TestSendResult sendTest(UUID campaignId, EmailRequest req, User user) {
        return sendTest(campaignId, req, user, null);
    }

    /**
     * @param emailId the saved email being edited, if any: its attached files go with the test, as they would with
     *                the real send (files chosen but not yet saved are not included)
     */
    public TestSendResult sendTest(UUID campaignId, EmailRequest req, User user, UUID emailId) {
        Campaign campaign = campaignRepository.findById(campaignId)
                .orElseThrow(() -> ResourceNotFoundException.of("Campaign", "id", campaignId));
        if (!campaign.getOwner().getId().equals(user.getId()) && !rbacService.hasPermission(user, "campaign.manage")) {
            throw new ForbiddenException("Only the campaign owner can change this campaign.");
        }
        if (req == null || req.subject() == null || req.subject().isBlank()) {
            throw new IllegalArgumentException("Add a subject before sending a test.");
        }
        String body = req.bodyHtml() == null ? "" : req.bodyHtml();
        if (body.isBlank()) throw new IllegalArgumentException("Add the email content before sending a test.");
        if (body.length() > MAX_BODY_CHARS) throw new IllegalArgumentException("The email content is too large.");
        if (user.getEmail() == null || user.getEmail().isBlank()) {
            throw new IllegalArgumentException("Your account has no email address to send the test to.");
        }

        // The same cleaning as when the email is saved, so the test shows what would really be sent.
        CampaignEmail email = new CampaignEmail();
        CampaignEmail.ContentType type = req.contentType() == null ? CampaignEmail.ContentType.RICH_TEXT : req.contentType();
        email.setContentType(type);
        email.setSubject(req.subject().trim());
        if (type == CampaignEmail.ContentType.HTML) {
            if (!marketingSanitizer.hasVisibleContent(body)) {
                throw new IllegalArgumentException("The HTML has nothing to show: add some text or an image.");
            }
            email.setBodyHtml(marketingSanitizer.clean(body));
        } else {
            email.setBodyHtml(htmlSanitizer.sanitize(body));
        }

        tokenService.verify(user, true);
        if (!tokenService.hasServerConnection(user)) {
            throw new IllegalArgumentException("Connect your Google account in your profile before sending a test.");
        }

        // Merge fields use the sender's own name, as if they were the recipient.
        String name = user.getDisplayName() == null ? "" : user.getDisplayName().trim();
        int space = name.indexOf(' ');
        Contact sample = new Contact();
        sample.setFirstName(space < 0 ? name : name.substring(0, space));
        sample.setLastName(space < 0 ? "" : name.substring(space + 1));

        String base = props.getPublicBaseUrl() == null ? "" : props.getPublicBaseUrl().replaceAll("/+$", "");
        CampaignEmailRenderer.Tracking tracking = new CampaignEmailRenderer.Tracking(
                base + "/api/v1/public/campaign/unsubscribe/" + CampaignUnsubscribeController.TEST_PREVIEW_TOKEN, null, url -> url);
        CampaignEmailRenderer.Rendered r = renderer.render(email, sample, user, tracking,
                htmlSanitizer.convertToPlainText(email.getBodyHtml()));

        SendEmailRequest request = SendEmailRequest.builder()
                .to(user.getEmail())
                .subject("[Test] " + r.subject())
                .body("This is a test of your campaign email. It was sent only to you.\n\n" + r.text())
                .bodyHtml(withTestNotice(r.html()))
                .preformattedHtml(type == CampaignEmail.ContentType.HTML)
                .attachments(emailId != null && emailRepository.findByIdAndCampaignId(emailId, campaignId).isPresent()
                        ? attachmentService.forSending(emailId) : null)
                .build();
        gmailService.sendUnlogged(request, user);
        return new TestSendResult(user.getEmail());
    }

    /** A visible note at the top, so a test can never be mistaken for the real send. */
    static String withTestNotice(String html) {
        Document doc = Jsoup.parse(html);
        doc.outputSettings().prettyPrint(false);
        doc.body().prepend("<div style=\"background:#fff7e6;border:1px solid #f5d28a;color:#8a5a00;font:13px Arial,sans-serif;"
                + "padding:10px 14px;margin:0 0 12px;text-align:center\">Test email: sent only to you. Links are not tracked "
                + "and the unsubscribe link is a preview.</div>");
        return doc.outerHtml();
    }
}
