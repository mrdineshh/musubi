package com.econz.crm.common.exception;

import com.econz.crm.common.response.ErrorResponse;
import lombok.extern.slf4j.Slf4j;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.http.converter.HttpMessageNotReadableException;
import org.springframework.validation.FieldError;
import org.springframework.web.bind.MethodArgumentNotValidException;
import org.springframework.web.bind.annotation.ExceptionHandler;
import org.springframework.web.bind.annotation.RestControllerAdvice;
import org.springframework.web.method.annotation.MethodArgumentTypeMismatchException;

import java.util.List;

@RestControllerAdvice
@Slf4j
public class GlobalExceptionHandler {

    // ─── 404 ──────────────────────────────────────────────────────────────────
    @ExceptionHandler(ResourceNotFoundException.class)
    public ResponseEntity<ErrorResponse> handleNotFound(ResourceNotFoundException ex) {
        return ResponseEntity.status(HttpStatus.NOT_FOUND)
                .body(ErrorResponse.of("NOT_FOUND", ex.getMessage()));
    }

    // ─── 409 Duplicate ────────────────────────────────────────────────────────
    @ExceptionHandler(DuplicateResourceException.class)
    public ResponseEntity<ErrorResponse> handleDuplicate(DuplicateResourceException ex) {
        return ResponseEntity.status(HttpStatus.CONFLICT)
                .body(ErrorResponse.of("DUPLICATE_RESOURCE", ex.getMessage()));
    }

    // ─── 409 Relationship conflict ────────────────────────────────────────────
    @ExceptionHandler(RelationshipConflictException.class)
    public ResponseEntity<ErrorResponse> handleRelationshipConflict(RelationshipConflictException ex) {
        return ResponseEntity.status(HttpStatus.CONFLICT)
                .body(ErrorResponse.of("RELATIONSHIP_CONFLICT", ex.getMessage()));
    }

    // ─── Google connection (409/503 — deliberately NOT 401, which the web app treats as a CRM sign-out) ───
    @ExceptionHandler(com.econz.crm.googleauth.GoogleReauthRequiredException.class)
    public ResponseEntity<ErrorResponse> handleGoogleReauth(com.econz.crm.googleauth.GoogleReauthRequiredException ex) {
        return ResponseEntity.status(HttpStatus.CONFLICT)
                .body(ErrorResponse.of("GOOGLE_REAUTH_REQUIRED", ex.getMessage()));
    }

    @ExceptionHandler(com.econz.crm.googleauth.GoogleTokenUnavailableException.class)
    public ResponseEntity<ErrorResponse> handleGoogleUnavailable(com.econz.crm.googleauth.GoogleTokenUnavailableException ex) {
        log.warn("Google token endpoint unavailable: {}", ex.getMessage());
        return ResponseEntity.status(HttpStatus.SERVICE_UNAVAILABLE)
                .body(ErrorResponse.of("GOOGLE_UNAVAILABLE", "Google is temporarily unavailable. Please try again shortly."));
    }

    // ─── 401 ──────────────────────────────────────────────────────────────────
    @ExceptionHandler(UnauthorizedException.class)
    public ResponseEntity<ErrorResponse> handleUnauthorized(UnauthorizedException ex) {
        return ResponseEntity.status(HttpStatus.UNAUTHORIZED)
                .body(ErrorResponse.of("UNAUTHORIZED", ex.getMessage()));
    }

    // ─── 403 ──────────────────────────────────────────────────────────────────
    @ExceptionHandler(ForbiddenException.class)
    public ResponseEntity<ErrorResponse> handleForbidden(ForbiddenException ex) {
        return ResponseEntity.status(HttpStatus.FORBIDDEN)
                .body(ErrorResponse.of("FORBIDDEN", ex.getMessage()));
    }

    // ─── 400 Bean Validation ──────────────────────────────────────────────────
    @ExceptionHandler(MethodArgumentNotValidException.class)
    public ResponseEntity<ErrorResponse> handleValidation(MethodArgumentNotValidException ex) {
        List<ErrorResponse.FieldError> details = ex.getBindingResult().getAllErrors().stream()
                .map(e -> {
                    String field = (e instanceof FieldError fe) ? fe.getField() : e.getObjectName();
                    return new ErrorResponse.FieldError(field, e.getDefaultMessage());
                })
                .toList();
        return ResponseEntity.status(HttpStatus.BAD_REQUEST)
                .body(ErrorResponse.of("VALIDATION_ERROR", "One or more fields are invalid.", details));
    }

    // ─── 400 Bad argument ─────────────────────────────────────────────────────
    @ExceptionHandler(com.econz.crm.contact.InternalContactNotAllowedException.class)
    public ResponseEntity<ErrorResponse> handleInternalContact(com.econz.crm.contact.InternalContactNotAllowedException ex) {
        return ResponseEntity.status(HttpStatus.BAD_REQUEST)
                .body(ErrorResponse.of("INTERNAL_CONTACT_NOT_ALLOWED", ex.getMessage()));
    }

    @ExceptionHandler(IllegalArgumentException.class)
    public ResponseEntity<ErrorResponse> handleIllegalArg(IllegalArgumentException ex) {
        return ResponseEntity.status(HttpStatus.BAD_REQUEST)
                .body(ErrorResponse.of("BAD_REQUEST", ex.getMessage()));
    }

    // ─── 400 Type mismatch (e.g. invalid UUID path var) ──────────────────────
    @ExceptionHandler(MethodArgumentTypeMismatchException.class)
    public ResponseEntity<ErrorResponse> handleTypeMismatch(MethodArgumentTypeMismatchException ex) {
        String msg = "Invalid value '" + ex.getValue() + "' for parameter '" + ex.getName() + "'.";
        return ResponseEntity.status(HttpStatus.BAD_REQUEST)
                .body(ErrorResponse.of("BAD_REQUEST", msg));
    }

    // ─── 400 Unreadable request body ─────────────────────────────────────────
    @ExceptionHandler(HttpMessageNotReadableException.class)
    public ResponseEntity<ErrorResponse> handleUnreadable(HttpMessageNotReadableException ex) {
        return ResponseEntity.status(HttpStatus.BAD_REQUEST)
                .body(ErrorResponse.of("BAD_REQUEST", "Request body is missing or malformed."));
    }

    // ─── 404 Unknown URL (otherwise swallowed by the catch-all below as a 500) ──
    @ExceptionHandler(org.springframework.web.servlet.resource.NoResourceFoundException.class)
    public ResponseEntity<ErrorResponse> handleNoResource(org.springframework.web.servlet.resource.NoResourceFoundException ex) {
        return ResponseEntity.status(HttpStatus.NOT_FOUND)
                .body(ErrorResponse.of("NOT_FOUND", "Resource not found."));
    }

    // ─── 409 A database rule refused the change ──────────────────────────────
    // Usually a delete of something other records still point at (a company with a contract, say). Services check the
    // common cases first with a precise message; this is the safety net, so the user still learns why, never "unexpected".
    @ExceptionHandler(org.springframework.dao.DataIntegrityViolationException.class)
    public ResponseEntity<ErrorResponse> handleDataIntegrity(org.springframework.dao.DataIntegrityViolationException ex) {
        String detail = String.valueOf(ex.getMostSpecificCause().getMessage());
        log.warn("Data integrity violation: {}", detail);
        return ResponseEntity.status(HttpStatus.CONFLICT)
                .body(ErrorResponse.of("CONFLICT", DataIntegrityMessages.explain(detail)));
    }

    // ─── 500 Catch-all ────────────────────────────────────────────────────────
    @ExceptionHandler(Exception.class)
    public ResponseEntity<ErrorResponse> handleGeneric(Exception ex) {
        // The request itself was wrong (a parameter missing, a method or content type not supported, too large): Spring
        // says which status that is, so it is answered with it instead of looking like a fault of the server.
        if (ex instanceof org.springframework.web.ErrorResponse mistake && mistake.getStatusCode().is4xxClientError()) {
            HttpStatus status = HttpStatus.valueOf(mistake.getStatusCode().value());
            String detail = mistake.getBody().getDetail();
            return ResponseEntity.status(status).headers(mistake.getHeaders())
                    .body(ErrorResponse.of(status.name(), detail != null ? detail : status.getReasonPhrase()));
        }
        log.error("Unhandled exception", ex);
        return ResponseEntity.status(HttpStatus.INTERNAL_SERVER_ERROR)
                .body(ErrorResponse.of("INTERNAL_ERROR", "An unexpected error occurred. Please try again."));
    }
}
