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
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;

import java.util.List;
import java.util.UUID;

@RestController
@RequestMapping("/api/v1/assistant")
@RequiredArgsConstructor
@Slf4j
public class AssistantController {

    private final AssistantService service;
    private final AssistantProperties props;

    @PostMapping("/chat")
    public ResponseEntity<?> chat(@CurrentUser User user, @Valid @RequestBody ChatRequest request) {
        if (!props.enabled()) {
            return ResponseEntity.status(HttpStatus.SERVICE_UNAVAILABLE)
                    .body(ErrorResponse.of("ASSISTANT_DISABLED", "The AI assistant is turned off on this server."));
        }
        return ResponseEntity.ok(ApiResponse.of(service.chat(user, request)));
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

    /** Model/credential/quota problems surface as 502 with a message that is safe to show. */
    @ExceptionHandler(GeminiException.class)
    public ResponseEntity<ErrorResponse> handleGemini(GeminiException ex) {
        log.warn("[Assistant] model call failed: {}", ex.getMessage(), ex.getCause());
        return ResponseEntity.status(HttpStatus.BAD_GATEWAY)
                .body(ErrorResponse.of("ASSISTANT_UNAVAILABLE", ex.getMessage()));
    }
}
