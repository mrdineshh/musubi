package com.econz.crm.common.exception;

import org.junit.jupiter.api.Test;
import org.springframework.http.HttpStatus;
import org.springframework.web.HttpRequestMethodNotSupportedException;
import org.springframework.web.bind.MissingServletRequestParameterException;
import org.springframework.web.multipart.MaxUploadSizeExceededException;
import org.springframework.web.server.ResponseStatusException;

import java.util.List;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;

/** A wrong request is answered as a wrong request, not as a fault of the server. */
class RequestMistakeHandlingTest {

    private final GlobalExceptionHandler handler = new GlobalExceptionHandler();

    @Test
    void aMissingParameterIsABadRequestThatNamesIt() {
        var answer = handler.handleGeneric(new MissingServletRequestParameterException("domain", "String"));
        assertEquals(HttpStatus.BAD_REQUEST, answer.getStatusCode());
        assertEquals("BAD_REQUEST", answer.getBody().getError().getCode());
        assertTrue(answer.getBody().getError().getMessage().contains("domain"));
    }

    @Test
    void anUnsupportedMethodSaysWhichAreAllowed() {
        var answer = handler.handleGeneric(new HttpRequestMethodNotSupportedException("DELETE", List.of("GET", "POST")));
        assertEquals(HttpStatus.METHOD_NOT_ALLOWED, answer.getStatusCode());
        assertTrue(answer.getHeaders().getAllow().stream().anyMatch(m -> m.name().equals("GET")));
        assertTrue(answer.getBody().getError().getMessage().contains("DELETE"));
    }

    @Test
    void otherRequestMistakesKeepTheirStatus() {
        assertEquals(413, handler.handleGeneric(new MaxUploadSizeExceededException(10)).getStatusCode().value());
        assertEquals(404, handler.handleGeneric(new ResponseStatusException(HttpStatus.NOT_FOUND)).getStatusCode().value());
    }

    @Test
    void realFaultsStayServerErrorsWithoutTheirDetails() {
        var answer = handler.handleGeneric(new IllegalStateException("secret internals"));
        assertEquals(HttpStatus.INTERNAL_SERVER_ERROR, answer.getStatusCode());
        assertEquals("An unexpected error occurred. Please try again.", answer.getBody().getError().getMessage());
        assertEquals(500, handler.handleGeneric(new ResponseStatusException(HttpStatus.BAD_GATEWAY, "x")).getStatusCode().value());
    }
}
