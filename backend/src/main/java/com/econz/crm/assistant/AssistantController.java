package com.econz.crm.assistant;

import com.econz.crm.assistant.dto.AssistantDtos.*;
import com.econz.crm.assistant.gemini.GeminiException;
import com.econz.crm.auth.CurrentUser;
import com.econz.crm.common.response.ApiResponse;
import com.econz.crm.common.response.ErrorResponse;
import com.econz.crm.user.User;
import jakarta.validation.Valid;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.servlet.mvc.method.annotation.SseEmitter;

import java.io.IOException;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.concurrent.ExecutorService;

@RestController
@RequestMapping("/api/v1/assistant")
@RequiredArgsConstructor
@Slf4j
public class AssistantController {

    /** A little longer than the Cloud Run request timeout, which is what actually ends a stalled stream. */
    private static final long STREAM_TIMEOUT_MS = 330_000L;

    private final AssistantService service;
    private final AssistantProperties props;
    private final AssistantRateLimiter limiter;
    private final ExecutorService assistantExecutor;

    @PostMapping("/chat")
    public ResponseEntity<?> chat(@CurrentUser User user, @Valid @RequestBody ChatRequest request) {
        if (!props.enabled()) return disabled();
        return ResponseEntity.ok(ApiResponse.of(service.chat(user, request)));
    }

    /**
     * Same as /chat, but streams Server-Sent Events: {@code status} events ("Querying deals…") while the answer is
     * prepared, then one {@code result} event carrying the ChatResponse (or one {@code error} event).
     * Usage limits are checked before the stream opens, so a refusal is a normal HTTP 429.
     */
    @PostMapping("/chat/stream")
    public SseEmitter chatStream(@CurrentUser User user, @Valid @RequestBody ChatRequest request) {
        // The return type must be SseEmitter (not ResponseEntity<?>): Spring MVC only streams when it can see that type.
        // A disabled assistant is reported through the exception handler below as a normal JSON 503.
        if (!props.enabled()) throw new AssistantDisabledException();

        limiter.acquire(user);
        SseEmitter emitter = new SseEmitter(STREAM_TIMEOUT_MS);
        try {
            assistantExecutor.execute(() -> {
                try {
                    ChatResponse res = service.chatUnthrottled(user, request,
                            status -> send(emitter, "status", Map.of("text", status)));
                    send(emitter, "result", ApiResponse.of(res));
                } catch (GeminiException e) {
                    log.warn("[Assistant] model call failed: {}", e.getMessage(), e.getCause());
                    send(emitter, "error", Map.of("code", "ASSISTANT_UNAVAILABLE", "message", e.getMessage()));
                } catch (Exception e) {
                    log.error("[Assistant] streamed turn failed", e);
                    send(emitter, "error", Map.of("code", "ASSISTANT_ERROR",
                            "message", "Something went wrong while answering. Please try again."));
                } finally {
                    limiter.release(user);
                    emitter.complete();
                }
            });
        } catch (RuntimeException e) {
            limiter.release(user); // the task never started
            throw e;
        }
        return emitter;
    }

    @GetMapping("/conversations")
    public ApiResponse<List<ConversationDto>> conversations(@CurrentUser User user) {
        return ApiResponse.of(service.list(user));
    }

    @GetMapping("/conversations/{id}/messages")
    public ApiResponse<List<MessageDto>> messages(@CurrentUser User user, @PathVariable UUID id) {
        return ApiResponse.of(service.messages(user, id));
    }

    @PatchMapping("/conversations/{id}")
    public ApiResponse<ConversationDto> rename(@CurrentUser User user, @PathVariable UUID id,
                                               @Valid @RequestBody RenameRequest request) {
        return ApiResponse.of(service.rename(user, id, request.title()));
    }

    @DeleteMapping("/conversations/{id}")
    public ResponseEntity<Void> delete(@CurrentUser User user, @PathVariable UUID id) {
        service.delete(user, id);
        return ResponseEntity.noContent().build();
    }

    // ─── Errors ──────────────────────────────────────────────────────────────

    /** Model/credential/quota problems surface as 502 with a message that is safe to show. */
    @ExceptionHandler(GeminiException.class)
    public ResponseEntity<ErrorResponse> handleGemini(GeminiException ex) {
        log.warn("[Assistant] model call failed: {}", ex.getMessage(), ex.getCause());
        return ResponseEntity.status(HttpStatus.BAD_GATEWAY)
                .contentType(MediaType.APPLICATION_JSON)
                .body(ErrorResponse.of("ASSISTANT_UNAVAILABLE", ex.getMessage()));
    }

    @ExceptionHandler(RateLimitException.class)
    public ResponseEntity<ErrorResponse> handleRateLimit(RateLimitException ex) {
        return ResponseEntity.status(HttpStatus.TOO_MANY_REQUESTS)
                .header("Retry-After", String.valueOf(ex.getRetryAfterSeconds()))
                .contentType(MediaType.APPLICATION_JSON)
                .body(ErrorResponse.of("RATE_LIMITED", ex.getMessage()));
    }

    /** Thrown before a stream opens when the assistant is switched off. */
    static final class AssistantDisabledException extends RuntimeException {
        AssistantDisabledException() {
            super("The AI assistant is turned off on this server.", null, false, false);
        }
    }

    @ExceptionHandler(AssistantDisabledException.class)
    public ResponseEntity<ErrorResponse> handleDisabled(AssistantDisabledException ex) {
        return disabled();
    }

    private static ResponseEntity<ErrorResponse> disabled() {
        return ResponseEntity.status(HttpStatus.SERVICE_UNAVAILABLE)
                .contentType(MediaType.APPLICATION_JSON)
                .body(ErrorResponse.of("ASSISTANT_DISABLED", "The AI assistant is turned off on this server."));
    }

    /** A client that has gone away must not break the turn: the answer is still saved. */
    private static void send(SseEmitter emitter, String event, Object data) {
        try {
            emitter.send(SseEmitter.event().name(event).data(data, MediaType.APPLICATION_JSON));
        } catch (IOException | IllegalStateException e) {
            // connection closed by the client
        }
    }
}
