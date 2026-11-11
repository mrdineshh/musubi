package com.econz.crm.contract;

import com.econz.crm.communication.GmailService;
import com.econz.crm.communication.dto.EmailAttachmentDto;
import com.econz.crm.communication.dto.SendEmailRequest;
import com.econz.crm.googleauth.GoogleOAuthProperties;
import com.econz.crm.user.User;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Component;

import java.time.LocalDateTime;
import java.time.format.DateTimeFormatter;
import java.util.Base64;
import java.util.List;
import java.util.Locale;

/**
 * Every email of the signing process. They go out through the sender's own Gmail connection (the person who sent the
 * contract), like campaign emails, and are not logged on any contact's timeline. Wording is plain on purpose: a signing
 * request must look like what it is.
 */
@Component
@RequiredArgsConstructor
public class ContractMailer {

    private static final DateTimeFormatter DATE = DateTimeFormatter.ofPattern("dd/MM/yyyy", Locale.ENGLISH);

    private final GmailService gmail;
    private final GoogleOAuthProperties properties;

    /** The page the customer opens. The token is the only secret in it. */
    public String signingLink(String token) {
        return base() + "/sign/" + token;
    }

    public String contractLink(Contract c) {
        return base() + "/contracts/" + c.getId();
    }

    /** The first request, and each reminder (same wording, a new link). The unsigned document is attached. */
    public void sendRequest(Contract c, ContractSigner signer, String token, LocalDateTime validUntil, ContractDocument doc, byte[] pdf,
                            User sender, boolean reminder) {
        String link = signingLink(token);
        String subject = (reminder ? "Reminder: " : "") + "Please sign " + c.getTitle() + " (" + c.getContractNumber() + ")";
        String intro = reminder
                ? "This is a reminder that " + c.getTitle() + " is still waiting for your signature."
                : sender.getDisplayName() + " at Econz has sent you " + c.getTitle() + " to review and sign.";
        String plain = "Hello " + signer.getName() + ",\n\n" + intro + "\n\nOpen this link to review and sign it:\n" + link
                + "\n\nYou will be asked to confirm your email address with a code we send you. The link works until "
                + validUntil.format(DATE) + ". A copy of the document is attached.\n\nContract: " + c.getContractNumber()
                + "\n\nIf you were not expecting this, you can ignore this email.\n\n" + sender.getDisplayName() + "\nEconz";
        String html = "<p>Hello " + esc(signer.getName()) + ",</p><p>" + esc(intro) + "</p>"
                + button(link, "Review and sign")
                + "<p style=\"color:#475569\">You will be asked to confirm your email address with a code we send you. The link works until <strong>"
                + validUntil.format(DATE) + "</strong>. A copy of the document is attached.</p>"
                + "<p style=\"color:#64748b;font-size:12px\">Contract " + esc(c.getContractNumber()) + ". If the button does not work, copy this link into your browser:<br>"
                + esc(link) + "</p><p style=\"color:#64748b;font-size:12px\">If you were not expecting this, you can ignore this email.</p>"
                + "<p>" + esc(sender.getDisplayName()) + "<br>Econz</p>";
        send(sender, signer.getEmail(), subject, plain, html, attachment(doc, pdf));
    }

    /** The one-time code that proves the signer owns the address. */
    public void sendCode(Contract c, ContractSigner signer, String code, User sender) {
        String subject = "Your signing code for " + c.getContractNumber();
        String plain = "Hello " + signer.getName() + ",\n\nYour code to sign " + c.getTitle() + " is " + code
                + ". It works for 10 minutes. Do not share it with anyone.\n\nEconz";
        String html = "<p>Hello " + esc(signer.getName()) + ",</p><p>Your code to sign <strong>" + esc(c.getTitle())
                + "</strong> is:</p><p style=\"font-size:26px;letter-spacing:6px;font-weight:700\">" + code
                + "</p><p style=\"color:#64748b\">It works for 10 minutes. Do not share it with anyone.</p><p>Econz</p>";
        send(sender, signer.getEmail(), subject, plain, html, null);
    }

    /** To the account or renewal manager when a contract goes out to the customer. */
    public void sendManagerCopy(Contract c, ContractSigner customer, User manager, User sender) {
        String domain = c.getDomain() == null ? "" : c.getDomain().getDomain();
        String subject = "Sent to customer: " + c.getContractNumber() + " " + c.getCustomerName();
        String value = c.getKind() == ContractKind.ORDER && c.getTotalValue() != null ? c.getCurrency() + " " + c.getTotalValue().toPlainString() : "";
        String plain = "Hello " + manager.getDisplayName() + ",\n\n" + sender.getDisplayName() + " sent " + c.getTitle() + " (" + c.getContractNumber()
                + ") to " + customer.getName() + " <" + customer.getEmail() + "> for signature.\n\nCustomer: " + c.getCustomerName()
                + (domain.isEmpty() ? "" : "\nDomain: " + domain) + (value.isEmpty() ? "" : "\nValue: " + value)
                + "\n\nOpen it in the CRM: " + contractLink(c) + "\n\nEconz CRM";
        String html = "<p>Hello " + esc(manager.getDisplayName()) + ",</p><p>" + esc(sender.getDisplayName()) + " sent <strong>" + esc(c.getTitle())
                + "</strong> (" + esc(c.getContractNumber()) + ") to " + esc(customer.getName()) + " &lt;" + esc(customer.getEmail()) + "&gt; for signature.</p>"
                + "<p>Customer: <strong>" + esc(c.getCustomerName()) + "</strong>" + (domain.isEmpty() ? "" : "<br>Domain: " + esc(domain))
                + (value.isEmpty() ? "" : "<br>Value: " + esc(value)) + "</p>" + button(contractLink(c), "Open in the CRM") + "<p>Econz CRM</p>";
        send(sender, manager.getEmail(), subject, plain, html, null);
    }

    /** The finished, signed document, to the customer and to the manager. */
    public void sendSignedCopy(Contract c, String toName, String toEmail, ContractDocument doc, byte[] pdf, User sender, boolean customer) {
        String subject = "Signed: " + c.getTitle() + " (" + c.getContractNumber() + ")";
        String intro = customer
                ? "Thank you. " + c.getTitle() + " is now signed by both sides. The signed copy is attached."
                : c.getCustomerName() + " signed " + c.getTitle() + ". The signed copy is attached, and the contract is complete.";
        String plain = "Hello " + toName + ",\n\n" + intro + "\n\nContract: " + c.getContractNumber() + "\n\nEconz";
        String html = "<p>Hello " + esc(toName) + ",</p><p>" + esc(intro) + "</p><p style=\"color:#64748b;font-size:12px\">Contract "
                + esc(c.getContractNumber()) + "</p><p>Econz</p>";
        send(sender, toEmail, subject, plain, html, attachment(doc, pdf));
    }

    // ─── Helpers ───────────────────────────────────────────────────────────────

    private void send(User sender, String to, String subject, String plain, String html, EmailAttachmentDto attachment) {
        SendEmailRequest req = SendEmailRequest.builder()
                .to(to).subject(subject).body(plain).bodyHtml(html)
                .attachments(attachment == null ? null : List.of(attachment))
                .build();
        gmail.sendUnlogged(req, sender);
    }

    private static EmailAttachmentDto attachment(ContractDocument doc, byte[] pdf) {
        return EmailAttachmentDto.builder().filename(doc.getFileName()).contentType("application/pdf")
                .dataBase64(Base64.getEncoder().encodeToString(pdf)).size((long) pdf.length).build();
    }

    private String base() {
        String b = properties.getFrontendUrl() == null ? "" : properties.getFrontendUrl().trim();
        return b.endsWith("/") ? b.substring(0, b.length() - 1) : b;
    }

    private static String button(String url, String label) {
        return "<p><a href=\"" + esc(url) + "\" style=\"display:inline-block;background:#104b7f;color:#ffffff;text-decoration:none;"
                + "padding:10px 18px;border-radius:8px;font-weight:700\">" + esc(label) + "</a></p>";
    }

    static String esc(String s) {
        if (s == null) return "";
        return s.replace("&", "&amp;").replace("<", "&lt;").replace(">", "&gt;").replace("\"", "&quot;");
    }
}
