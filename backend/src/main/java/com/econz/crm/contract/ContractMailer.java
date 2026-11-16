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
    private final ContractMailThreadRepository mailThreads;

    /** Every contract email carries this header. The mail sync recognises it and never logs the message on a timeline. */
    public static final String MARKER_HEADER = "X-Econz-Contract";

    /** The page the customer opens. The token is the only secret in it. */
    public String signingLink(String token) {
        // The token goes after "#": a fragment is never sent to any server, so it stays out of every request log.
        return base() + "/sign#" + token;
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
                : c.getReviewRound() > 1
                ? sender.getDisplayName() + " at Econz has sent you a revised version of " + c.getTitle() + ", changed after your comments. Please review it and sign."
                : sender.getDisplayName() + " at Econz has sent you " + c.getTitle() + " to review and sign.";
        String until = istDate(validUntil);
        String plain = "Hello " + signer.getName() + ",\n\n" + intro + "\n\nOpen this link to review and sign it:\n" + link
                + "\n\nYou will be asked to confirm your email address with a code we send you. The link works until "
                + until + ". A copy of the document is attached.\n\nContract: " + c.getContractNumber()
                + "\n\nIf you were not expecting this, you can ignore this email.\n\n" + sender.getDisplayName() + "\nEconz";
        String body = para("Hello " + esc(signer.getName()) + ",") + para(esc(intro))
                + facts(new String[][] {{"Contract", c.getContractNumber()}, {"Document", c.getTitle()},
                        {"For", c.getCustomerName()}, {"Link works until", until}})
                + button(link, "Review and sign")
                + note("You will be asked to confirm your email address with a code we send you. A copy of the document is attached.")
                + note("If the button does not work, copy this link into your browser:<br><span style=\"word-break:break-all\">" + esc(link) + "</span>")
                + note("If you were not expecting this, you can ignore this email.")
                + para(esc(sender.getDisplayName()) + "<br>Econz");
        send(sender, signer.getEmail(), subject, plain, layout(reminder ? "Reminder to sign" : "Your signature is requested", body), attachment(doc, pdf));
    }

    /**
     * For a customer who signs in their own tool: the document Econz has already signed, with no watermark and no link.
     * They sign it however they like and reply with the signed copy.
     */
    public void sendDocumentForSigning(Contract c, ContractSigner signer, ContractDocument doc, byte[] pdf, User sender, boolean reminder) {
        String subject = (reminder ? "Reminder: " : "") + "Please sign " + c.getTitle() + " (" + c.getContractNumber() + ")";
        String intro = reminder
                ? "This is a reminder that " + c.getTitle() + " is still waiting for your signature."
                : sender.getDisplayName() + " at Econz has sent you " + c.getTitle() + " for signature. Econz has already signed it.";
        String plain = "Hello " + signer.getName() + ",\n\n" + intro + "\n\nThe document is attached. Please sign it with your own signing tool and reply "
                + "to this email with the signed copy attached.\n\nContract: " + c.getContractNumber() + "\n\n" + sender.getDisplayName() + "\nEconz";
        String body = para("Hello " + esc(signer.getName()) + ",") + para(esc(intro))
                + facts(new String[][] {{"Contract", c.getContractNumber()}, {"Document", c.getTitle()}, {"For", c.getCustomerName()}})
                + para("The document is attached. Please sign it with your own signing tool and <strong>reply to this email with the signed copy attached</strong>.")
                + note("If you would rather sign online, tell us and we will send you a signing link instead.")
                + para(esc(sender.getDisplayName()) + "<br>Econz");
        send(sender, signer.getEmail(), c.getCcEmails(), subject, plain, layout(reminder ? "Reminder to sign" : "Your signature is requested", body), attachment(doc, pdf));
    }

    /** The one-time code that proves the signer owns the address. */
    public void sendCode(Contract c, ContractSigner signer, String code, User sender) {
        String subject = "Your signing code for " + c.getContractNumber();
        String plain = "Hello " + signer.getName() + ",\n\nYour code to sign " + c.getTitle() + " is " + code
                + ". It works for 10 minutes. Do not share it with anyone.\n\nEconz";
        String body = para("Hello " + esc(signer.getName()) + ",")
                + para("Use this code to continue signing <strong>" + esc(c.getTitle()) + "</strong> (" + esc(c.getContractNumber()) + "):")
                + "<table role=\"presentation\" align=\"center\" style=\"margin:18px auto\"><tr><td style=\"background:#eef6fb;border:1px solid #c9dff0;"
                + "border-radius:12px;padding:14px 28px;font-size:32px;letter-spacing:10px;font-weight:700;color:#0b3a6b;font-family:Consolas,Menlo,monospace\">"
                + esc(code) + "</td></tr></table>"
                + note("The code works for 10 minutes. Do not share it with anyone. Econz will never ask you for it.")
                + note("If you did not try to sign a contract, you can ignore this email.");
        send(sender, signer.getEmail(), subject, plain, layout("Your signing code", body), null);
    }

    /** To the account or renewal manager when a contract goes out to the customer. */
    public void sendManagerCopy(Contract c, ContractSigner customer, User manager, User sender) {
        String domain = c.getDomain() == null ? "" : c.getDomain().getDomain();
        String subject = "Sent to customer: " + c.getContractNumber() + " " + c.getCustomerName();
        String value = c.getKind() == ContractKind.ORDER && c.getTotalValue() != null ? com.econz.crm.common.util.MoneyFormat.withCurrency(c.getTotalValue(), c.getCurrency().name()) : "";
        String plain = "Hello " + manager.getDisplayName() + ",\n\n" + sender.getDisplayName() + " sent " + c.getTitle() + " (" + c.getContractNumber()
                + ") to " + customer.getName() + " <" + customer.getEmail() + "> for signature.\n\nCustomer: " + c.getCustomerName()
                + (domain.isEmpty() ? "" : "\nDomain: " + domain) + (value.isEmpty() ? "" : "\nValue: " + value)
                + "\n\nOpen it in the CRM: " + contractLink(c) + "\n\nEconz CRM";
        java.util.List<String[]> rows = new java.util.ArrayList<>();
        rows.add(new String[] {"Contract", c.getContractNumber() + " " + c.getTitle()});
        rows.add(new String[] {"Customer", c.getCustomerName()});
        if (!domain.isEmpty()) rows.add(new String[] {"Domain", domain});
        if (!value.isEmpty()) rows.add(new String[] {"Value", value});
        rows.add(new String[] {"Sent to", customer.getName() + " <" + customer.getEmail() + ">"});
        rows.add(new String[] {"Sent by", sender.getDisplayName()});
        String body = para("Hello " + esc(manager.getDisplayName()) + ",")
                + para(esc(sender.getDisplayName()) + " sent <strong>" + esc(c.getTitle()) + "</strong> to your customer for signature.")
                + facts(rows.toArray(new String[0][])) + button(contractLink(c), "Open in the CRM");
        send(sender, manager.getEmail(), subject, plain, layout("Contract sent to customer", body), null);
    }

    /** Econz answered the customer's comments without changing the contract: the same document, a new link. */
    public void sendReviewAnswered(Contract c, ContractSigner signer, String token, LocalDateTime validUntil, ContractDocument doc, byte[] pdf, User sender) {
        String link = signingLink(token);
        String subject = "Econz replied to your comments on " + c.getTitle() + " (" + c.getContractNumber() + ")";
        String intro = sender.getDisplayName() + " at Econz has replied to your comments on " + c.getTitle() + ". The agreement itself has not changed.";
        String until = istDate(validUntil);
        String plain = "Hello " + signer.getName() + ",\n\n" + intro + "\n\nOpen this link to read the replies, and to sign or comment again:\n" + link
                + "\n\nYou will be asked to confirm your email address with a code we send you. The link works until " + until
                + ".\n\nContract: " + c.getContractNumber() + "\n\n" + sender.getDisplayName() + "\nEconz";
        String body = para("Hello " + esc(signer.getName()) + ",") + para(esc(intro))
                + facts(new String[][] {{"Contract", c.getContractNumber()}, {"Document", c.getTitle()}, {"For", c.getCustomerName()},
                        {"Link works until", until}})
                + button(link, "Read the replies")
                + note("From the same page you can sign, or comment again. You will be asked to confirm your email address with a code we send you.")
                + note("If the button does not work, copy this link into your browser:<br><span style=\"word-break:break-all\">" + esc(link) + "</span>")
                + para(esc(sender.getDisplayName()) + "<br>Econz");
        send(sender, signer.getEmail(), subject, plain, layout("Econz replied to your comments", body), attachment(doc, pdf));
    }

    /** To the sender and the account or renewal manager when the customer sends the contract back with comments. */
    public void sendChangesRequested(Contract c, ContractSigner customer, String summary, String message, User to, User sender) {
        String subject = "Changes requested: " + c.getContractNumber() + " " + c.getCustomerName();
        String link = contractLink(c) + "/review";
        String plain = "Hello " + to.getDisplayName() + ",\n\n" + customer.getName() + " (" + c.getCustomerName() + ") sent " + c.getTitle()
                + " (" + c.getContractNumber() + ") back with " + summary + " instead of signing."
                + (message == null || message.isBlank() ? "" : "\n\nTheir message: " + message)
                + "\n\nRead and answer the comments: " + link + "\n\nEconz CRM";
        java.util.List<String[]> rows = new java.util.ArrayList<>();
        rows.add(new String[] {"Contract", c.getContractNumber() + " " + c.getTitle()});
        rows.add(new String[] {"Customer", c.getCustomerName()});
        rows.add(new String[] {"Sent back by", customer.getName() + " <" + customer.getEmail() + ">"});
        rows.add(new String[] {"Comments", summary});
        if (message != null && !message.isBlank()) rows.add(new String[] {"Message", message});
        String body = para("Hello " + esc(to.getDisplayName()) + ",")
                + para(esc(customer.getName()) + " sent <strong>" + esc(c.getTitle()) + "</strong> back with comments instead of signing.")
                + facts(rows.toArray(new String[0][]))
                + note("Answer the comments, then send it back unchanged, or reopen the contract to change it (it is approved and signed again before it goes back).")
                + button(link, "Read the comments");
        send(sender, to.getEmail(), subject, plain, layout("Customer asked for changes", body), null);
    }

    /** To the sender and the account or renewal manager when the customer declines to sign. */
    public void sendDeclined(Contract c, ContractSigner customer, String reason, User to, User sender) {
        String subject = "Declined by customer: " + c.getContractNumber() + " " + c.getCustomerName();
        String plain = "Hello " + to.getDisplayName() + ",\n\n" + customer.getName() + " (" + c.getCustomerName() + ") declined to sign "
                + c.getTitle() + " (" + c.getContractNumber() + ").\n\nTheir reason: " + reason
                + "\n\nThe contract is back with RevOps as Rejected: " + contractLink(c) + "\n\nEconz CRM";
        String body = para("Hello " + esc(to.getDisplayName()) + ",")
                + para(esc(customer.getName()) + " declined to sign <strong>" + esc(c.getTitle()) + "</strong>.")
                + facts(new String[][] {{"Contract", c.getContractNumber()}, {"Customer", c.getCustomerName()},
                        {"Declined by", customer.getName() + " <" + customer.getEmail() + ">"}, {"Reason", reason}})
                + note("The contract is now Rejected. It can be reopened, changed and sent again.")
                + button(contractLink(c), "Open in the CRM");
        send(sender, to.getEmail(), subject, plain, layout("Customer declined to sign", body), null);
    }

    /** The finished, signed document, to the customer and to the manager. */
    public void sendSignedCopy(Contract c, String toName, String toEmail, ContractDocument doc, byte[] pdf, User sender, boolean customer) {
        String subject = "Signed: " + c.getTitle() + " (" + c.getContractNumber() + ")";
        String intro = customer
                ? "Thank you. " + c.getTitle() + " is now signed by both sides. The signed copy is attached."
                : c.getCustomerName() + " signed " + c.getTitle() + ". The signed copy is attached, and the contract is complete.";
        String plain = "Hello " + toName + ",\n\n" + intro + "\n\nContract: " + c.getContractNumber() + "\n\nEconz";
        String body = para("Hello " + esc(toName) + ",") + para(esc(intro))
                + facts(new String[][] {{"Contract", c.getContractNumber()}, {"Document", c.getTitle()}, {"Customer", c.getCustomerName()}})
                + note("The signed copy is attached to this email as a PDF.") + para("Econz");
        send(sender, toEmail, customer ? c.getCcEmails() : null, subject, plain, layout("Contract signed", body), attachment(doc, pdf));
    }

    // ─── Helpers ───────────────────────────────────────────────────────────────

    private void send(User sender, String to, String subject, String plain, String html, EmailAttachmentDto attachment) {
        send(sender, to, null, subject, plain, html, attachment);
    }

    private void send(User sender, String to, String cc, String subject, String plain, String html, EmailAttachmentDto attachment) {
        SendEmailRequest req = SendEmailRequest.builder()
                .to(to).cc(cc == null || cc.isBlank() ? null : cc).subject(subject).body(plain).bodyHtml(html)
                .attachments(attachment == null ? null : List.of(attachment))
                .extraHeaders(java.util.Map.of(MARKER_HEADER, "1"))
                .build();
        GmailService.UnloggedSend sent = gmail.sendUnloggedWithThread(req, sender);
        // The conversation is remembered too, so a customer's reply (which quotes the link and does not carry the header)
        // is skipped as well.
        if (sent != null && sent.threadId() != null && !mailThreads.existsByUserIdAndGmailThreadId(sender.getId(), sent.threadId())) {
            ContractMailThread t = new ContractMailThread();
            t.setUserId(sender.getId());
            t.setGmailThreadId(sent.threadId());
            mailThreads.save(t);
        }
    }

    private static EmailAttachmentDto attachment(ContractDocument doc, byte[] pdf) {
        return EmailAttachmentDto.builder().filename(doc.getFileName()).contentType("application/pdf")
                .dataBase64(Base64.getEncoder().encodeToString(pdf)).size((long) pdf.length).build();
    }

    private String base() {
        String b = properties.getFrontendUrl() == null ? "" : properties.getFrontendUrl().trim();
        return b.endsWith("/") ? b.substring(0, b.length() - 1) : b;
    }

    private static final java.time.ZoneId IST = java.time.ZoneId.of("Asia/Kolkata");

    /** Times are kept in UTC; the dates people read are Indian Standard Time. */
    static String istDate(LocalDateTime utc) {
        return utc.atZone(java.time.ZoneOffset.UTC).withZoneSameInstant(IST).format(DATE);
    }

    private static String para(String html) {
        return "<p style=\"margin:0 0 14px;font-size:15px;line-height:1.55;color:#1e293b\">" + html + "</p>";
    }

    private static String note(String html) {
        return "<p style=\"margin:0 0 12px;font-size:12.5px;line-height:1.5;color:#64748b\">" + html + "</p>";
    }

    /** A small two-column table of label and value. Values are escaped here. */
    private static String facts(String[][] rows) {
        StringBuilder sb = new StringBuilder("<table role=\"presentation\" width=\"100%\" cellpadding=\"0\" cellspacing=\"0\" "
                + "style=\"margin:6px 0 18px;border:1px solid #e4e7eb;border-radius:10px;border-collapse:separate;background:#f8fafc\">");
        for (String[] r : rows) {
            sb.append("<tr><td style=\"padding:9px 14px;font-size:12.5px;color:#64748b;width:38%;border-bottom:1px solid #edf0f3\">").append(esc(r[0]))
                    .append("</td><td style=\"padding:9px 14px;font-size:13.5px;font-weight:600;color:#0a2342;border-bottom:1px solid #edf0f3\">")
                    .append(esc(r[1])).append("</td></tr>");
        }
        return sb.append("</table>").toString();
    }

    private static String button(String url, String label) {
        return "<table role=\"presentation\" style=\"margin:6px 0 18px\"><tr><td style=\"border-radius:10px;background:#0b3a6b\">"
                + "<a href=\"" + esc(url) + "\" style=\"display:inline-block;padding:12px 26px;color:#ffffff;text-decoration:none;font-weight:700;"
                + "font-size:15px;border-radius:10px;background:linear-gradient(135deg,#0b3a6b 0%,#1b8fc4 100%)\">" + esc(label) + "</a></td></tr></table>";
    }

    /** The frame every email shares: a branded header, a white card, a quiet footer. */
    private static String layout(String heading, String bodyHtml) {
        return "<!DOCTYPE html><html><body style=\"margin:0;padding:0;background:#eef2f6\">"
                + "<table role=\"presentation\" width=\"100%\" cellpadding=\"0\" cellspacing=\"0\" style=\"background:#eef2f6;padding:24px 12px\"><tr><td align=\"center\">"
                + "<table role=\"presentation\" width=\"100%\" cellpadding=\"0\" cellspacing=\"0\" style=\"max-width:560px;font-family:'Segoe UI',Arial,sans-serif\">"
                + "<tr><td style=\"background:#0b3a6b;background-image:linear-gradient(135deg,#061c36 0%,#0b3a6b 60%,#1b8fc4 100%);"
                + "border-radius:14px 14px 0 0;padding:20px 28px\"><div style=\"font-size:13px;font-weight:800;letter-spacing:3px;color:#ffffff\">ECONZ</div>"
                + "<div style=\"margin-top:6px;font-size:20px;font-weight:700;color:#ffffff\">" + esc(heading) + "</div></td></tr>"
                + "<tr><td style=\"background:#ffffff;border:1px solid #e4e7eb;border-top:0;border-radius:0 0 14px 14px;padding:26px 28px\">"
                + bodyHtml + "</td></tr>"
                + "<tr><td style=\"padding:14px 8px;text-align:center;font-size:11.5px;color:#94a3b8\">Sent through Econz CRM. Please do not forward this email: it may contain a personal signing link.</td></tr>"
                + "</table></td></tr></table></body></html>";
    }

    static String esc(String s) {
        if (s == null) return "";
        return s.replace("&", "&amp;").replace("<", "&lt;").replace(">", "&gt;").replace("\"", "&quot;");
    }
}
