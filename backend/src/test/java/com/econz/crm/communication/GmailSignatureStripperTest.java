package com.econz.crm.communication;

import org.junit.jupiter.api.Test;

import static org.junit.jupiter.api.Assertions.assertEquals;

class GmailSignatureStripperTest {

    @Test
    void testSnippetWithThanksAndRegards() {
        String input = "Ok Thanks &amp; Regards, Vaishnavi NM Intern – CRM Application Vaishnavi NM Intern – CRM Application Econz IT Services Pvt Ltd 102/1, 2nd Floor, Outer Ring Rd, BTM 2nd...";
        String cleaned = GmailService.cleanEmailBody(input);
        assertEquals("Ok", cleaned);
    }

    @Test
    void testMultilineBodyWithSignature() {
        String input = "Hello Team,\n\nPlease review the attached proposal.\n\nThanks & Regards,\nPardhesh\nEconz CRM";
        String cleaned = GmailService.cleanEmailBody(input);
        assertEquals("Hello Team,\n\nPlease review the attached proposal.", cleaned);
    }

    @Test
    void testRfcDelimiter() {
        String input = "Sure, let's proceed with option B.\n\n-- \nPardhesh M\nSoftware Engineer";
        String cleaned = GmailService.cleanEmailBody(input);
        assertEquals("Sure, let's proceed with option B.", cleaned);
    }

    @Test
    void testQuotedReply() {
        String input = "I have updated the records.\n\nOn Thu, Sep 17, 2026 at 2:30 PM Sujeeth <sujeeth.k@econz.net> wrote:\n> Can you update the records?";
        String cleaned = GmailService.cleanEmailBody(input);
        assertEquals("I have updated the records.", cleaned);
    }

    @Test
    void testMobileFooter() {
        String input = "Got it, will check now.\n\nSent from my iPhone";
        String cleaned = GmailService.cleanEmailBody(input);
        assertEquals("Got it, will check now.", cleaned);
    }

    @Test
    void testSingleThankYouMessagePreserved() {
        String input = "Thank you";
        String cleaned = GmailService.cleanEmailBody(input);
        assertEquals("Thank you", cleaned);
    }
}
