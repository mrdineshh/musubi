package com.econz.crm.communication;

import com.econz.crm.communication.dto.SendEmailRequest;
import jakarta.validation.Validation;
import jakarta.validation.Validator;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

import static org.junit.jupiter.api.Assertions.*;

/**
 * Emails are sent through the user's server-side Google connection, so the browser must not be required to send a
 * Google token. (A required token field made every send fail with "One or more fields are invalid".)
 */
class SendEmailRequestValidationTest {

    private final Validator validator = Validation.buildDefaultValidatorFactory().getValidator();

    @Test
    @DisplayName("a send request without any Google token is valid")
    void tokenIsOptional() {
        SendEmailRequest req = SendEmailRequest.builder()
                .to("client@example.com").subject("Hello").body("Hi").build();
        assertTrue(validator.validate(req).isEmpty(), () -> "unexpected violations: " + validator.validate(req));
    }

    @Test
    @DisplayName("recipient, subject and body are still required")
    void otherFieldsStillRequired() {
        SendEmailRequest req = SendEmailRequest.builder().build();
        assertEquals(3, validator.validate(req).size());
    }
}
