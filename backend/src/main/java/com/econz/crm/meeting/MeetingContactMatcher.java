package com.econz.crm.meeting;

import com.econz.crm.contact.Contact;
import com.econz.crm.contact.ContactRepository;
import com.econz.crm.user.User;
import com.econz.crm.user.UserRepository;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.stereotype.Component;

import java.util.Locale;
import java.util.Optional;

/**
 * Core attendee email resolution component.
 *
 * Implements the exact normalized email matching required by the spec:
 *
 * For each attendee email in a Meeting:
 *   1. Check if the email belongs to an internal CRM User.
 *      → If yes: link as CRM User. DO NOT show in Chrome extension.
 *   2. Check if the email belongs to an existing CRM Contact.
 *      → If yes: link as CRM Contact. Auto-associate with Meeting. Show in extension as "known".
 *   3. Otherwise: unknown external attendee.
 *      → Keep as external. Show in Chrome extension for optional manual Contact creation.
 *      → NEVER auto-create a Contact.
 *
 * Email normalization: trim + lowercase. No fuzzy matching. Email is the sole identity key.
 */
@Component
@RequiredArgsConstructor
@Slf4j
public class MeetingContactMatcher {

    private final UserRepository userRepository;
    private final ContactRepository contactRepository;

    /**
     * Normalizes an email address for matching:
     *   - Trim leading/trailing whitespace.
     *   - Convert to lowercase (Locale.ROOT for consistent behavior).
     *
     * @param rawEmail raw email address (may contain display name or extra whitespace)
     * @return normalized email, or null if input is blank
     */
    public static String normalizeEmail(String rawEmail) {
        if (rawEmail == null || rawEmail.isBlank()) return null;
        // Strip display-name format: "John Doe <john@example.com>" → "john@example.com"
        String stripped = rawEmail.trim();
        int lt = stripped.lastIndexOf('<');
        int gt = stripped.lastIndexOf('>');
        if (lt >= 0 && gt > lt) {
            stripped = stripped.substring(lt + 1, gt).trim();
        }
        return stripped.toLowerCase(Locale.ROOT);
    }

    /**
     * Cleans and sanitizes an attendee display name by removing Google Calendar button junk,
     * action phrases ("Mark required", "Mark optional", "closeRemove", etc.), email addresses, and punctuation.
     *
     * @param rawName raw display name string
     * @return clean display name, or null if empty or invalid
     */
    public static String cleanDisplayName(String rawName) {
        if (rawName == null || rawName.isBlank()) return null;
        String s = rawName.trim();
        // Remove email addresses if inside display name
        s = s.replaceAll("(?i)[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\\.[a-zA-Z]{2,}", " ");
        // Strip Google Calendar concatenated action phrases first
        s = s.replaceAll("(?i)(Mark required|Mark optional|closeRemove|Remove guest|Show schedule|Hide schedule|schedule of)", " ");
        // Strip standalone action words and status tags
        s = s.replaceAll("(?i)\\b(needs action|Attending|Awaiting|organizer|Remove|close|optional|required|guest|Yes|No|Maybe)\\b", " ");
        // Strip non-name symbols like quotes, brackets, extra punctuation
        s = s.replaceAll("[\"'\\[\\]()<>{};:]+", " ");
        s = s.replaceAll("\\s+", " ").trim();
        if (s.length() < 2 || s.length() > 60) return null;
        if (s.matches("^[0-9\\W_]+$")) return null;
        return s;
    }

    /**
     * Resolves an attendee email to its CRM identity.
     *
     * @param rawEmail    raw email from Google Calendar attendee list
     * @param displayName display name from Google Calendar (may be null)
     * @return an {@link AttendeeResolution} describing who this attendee is
     */
    public AttendeeResolution resolve(String rawEmail, String displayName) {
        String email = normalizeEmail(rawEmail);
        if (email == null) {
            log.warn("[MeetingContactMatcher] Skipping attendee with blank email");
            return AttendeeResolution.invalid();
        }

        // Step 1: Internal CRM User check
        Optional<User> userOpt = userRepository.findByEmailIgnoreCase(email);
        if (userOpt.isPresent()) {
            User u = userOpt.get();
            String uName = u.getDisplayName() != null && !u.getDisplayName().isBlank() ? u.getDisplayName() : u.getEmail();
            log.debug("[MeetingContactMatcher] {} → CRM User (id={})", email, u.getId());
            return AttendeeResolution.forCrmUser(u, email, uName);
        }

        // Step 2: Existing CRM Contact check
        Optional<Contact> contactOpt = contactRepository.findByEmailIgnoreCase(email);
        if (contactOpt.isPresent()) {
            Contact c = contactOpt.get();
            String cName = (c.getFirstName() + (c.getLastName() != null && !c.getLastName().isBlank() ? " " + c.getLastName() : "")).trim();
            log.debug("[MeetingContactMatcher] {} → CRM Contact (id={})", email, c.getId());
            return AttendeeResolution.forCrmContact(c, email, cName);
        }

        // Step 3: Unknown external attendee
        String cleanName = cleanDisplayName(displayName);
        log.debug("[MeetingContactMatcher] {} → Unknown external attendee (not in CRM)", email);
        return AttendeeResolution.forExternal(email, cleanName);
    }

    // ─── Resolution result ────────────────────────────────────────────────────

    public enum ResolutionType {
        /** Internal CRM User — hidden from Chrome extension. */
        CRM_USER,
        /** Matched CRM Contact — auto-associated with Meeting, shown in extension as "known". */
        CRM_CONTACT,
        /** Unknown external person — listed in Chrome extension for optional manual add. */
        EXTERNAL_UNKNOWN,
        /** Blank or invalid email — skip processing entirely. */
        INVALID
    }

    /**
     * Result of resolving a single attendee email.
     */
    public record AttendeeResolution(
            ResolutionType type,
            String normalizedEmail,
            String displayName,
            User crmUser,
            Contact contact
    ) {
        static AttendeeResolution forCrmUser(User user, String email, String name) {
            return new AttendeeResolution(ResolutionType.CRM_USER, email, name, user, null);
        }

        static AttendeeResolution forCrmContact(Contact contact, String email, String name) {
            return new AttendeeResolution(ResolutionType.CRM_CONTACT, email, name, null, contact);
        }

        static AttendeeResolution forExternal(String email, String name) {
            return new AttendeeResolution(ResolutionType.EXTERNAL_UNKNOWN, email, name, null, null);
        }

        static AttendeeResolution invalid() {
            return new AttendeeResolution(ResolutionType.INVALID, null, null, null, null);
        }

        public boolean isCrmUser()       { return type == ResolutionType.CRM_USER; }
        public boolean isCrmContact()    { return type == ResolutionType.CRM_CONTACT; }
        public boolean isExternalUnknown() { return type == ResolutionType.EXTERNAL_UNKNOWN; }
        public boolean isInvalid()       { return type == ResolutionType.INVALID; }
    }
}
