package com.econz.crm.assistant.dto;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;

import java.time.LocalDateTime;
import java.util.UUID;

/** Request/response records for the assistant REST API. */
public final class AssistantDtos {

    private AssistantDtos() {}

    /** What page the user is on; lets "this deal" resolve to a record. */
    public record PageContext(String currentUrl, String moduleName, String recordId) {}

    public record ChatRequest(
            UUID conversationId,
            @NotBlank @Size(max = 4000) String message,
            PageContext context) {}

    public record ChatResponse(
            UUID conversationId,
            String conversationTitle,
            MessageDto message) {}

    public record MessageDto(
            UUID id,
            String role,
            String content,
            AssistantBlocks blocks,
            LocalDateTime createdAt) {}

    public record ConversationDto(
            UUID id,
            String title,
            LocalDateTime createdAt,
            LocalDateTime updatedAt) {}

    public record RenameRequest(@NotBlank @Size(max = 200) String title) {}
}
