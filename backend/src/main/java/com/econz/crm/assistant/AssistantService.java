package com.econz.crm.assistant;

import com.econz.crm.assistant.AssistantOrchestrator.HistoryTurn;
import com.econz.crm.assistant.AssistantOrchestrator.Outcome;
import com.econz.crm.assistant.dto.AssistantBlocks;
import com.econz.crm.assistant.dto.AssistantDtos.*;
import com.econz.crm.common.exception.ResourceNotFoundException;
import com.econz.crm.user.User;
import lombok.RequiredArgsConstructor;
import org.springframework.data.domain.PageRequest;
import org.springframework.stereotype.Service;
import org.springframework.transaction.support.TransactionTemplate;

import java.time.LocalDateTime;
import java.util.ArrayList;
import java.util.Collections;
import java.util.List;
import java.util.UUID;
import java.util.function.Consumer;

/**
 * Conversation persistence around the orchestrator. A conversation only ever belongs to, and is only ever
 * readable by, the user who started it.
 */
@Service
@RequiredArgsConstructor
public class AssistantService {

    private static final int TITLE_MAX = 60;
    private static final int HISTORY_TEXT_MAX = 6000;

    private final AiConversationRepository conversations;
    private final AiMessageRepository messages;
    private final AssistantOrchestrator orchestrator;
    private final AssistantProperties props;
    private final AssistantRateLimiter limiter;
    private final TransactionTemplate tx;

    @org.springframework.beans.factory.annotation.Autowired(required = false)
    private com.econz.crm.audit.AuditLogService auditLogs;

    /**
     * Nothing is saved if the model call fails, so a failed attempt leaves no half-conversation behind and the
     * user can simply resend.
     */
    public ChatResponse chat(User user, ChatRequest req) {
        return chat(user, req, status -> { });
    }

    /** @param progress receives live status lines while the answer is being prepared */
    public ChatResponse chat(User user, ChatRequest req, Consumer<String> progress) {
        limiter.acquire(user); // throws RateLimitException before any model cost is incurred
        try {
            return chatUnthrottled(user, req, progress);
        } finally {
            limiter.release(user);
        }
    }

    /**
     * The chat turn without the usage-limit check, for callers that already hold a permit from
     * {@link AssistantRateLimiter#acquire} (the streaming endpoint takes it before the response starts so a
     * refusal can be a proper HTTP 429).
     */
    public ChatResponse chatUnthrottled(User user, ChatRequest req, Consumer<String> progress) {
        String text = req.message().trim();

        List<HistoryTurn> history = new ArrayList<>();
        if (req.conversationId() != null) {
            history = tx.execute(s -> {
                requireOwned(req.conversationId(), user);
                List<AiMessage> recent = new ArrayList<>(messages.findRecent(req.conversationId(), PageRequest.of(0, props.historyMessages())));
                Collections.reverse(recent);
                List<HistoryTurn> turns = new ArrayList<>();
                for (AiMessage m : recent) turns.add(new HistoryTurn(m.getRole(), clip(m.getContent())));
                return turns;
            });
        }

        Outcome outcome = orchestrator.run(user, history, text, req.context(), progress);

        ChatResponse answer = tx.execute(s -> {
            AiConversation conv = req.conversationId() != null
                    ? requireOwned(req.conversationId(), user)
                    : conversations.save(AiConversation.builder()
                            .user(user).title(titleFrom(text)).updatedAt(LocalDateTime.now()).build());

            messages.save(AiMessage.builder().conversation(conv).role("user").content(text).build());
            AssistantBlocks blocks = outcome.blocks().isEmpty() ? null : outcome.blocks();
            AiMessage reply = messages.save(AiMessage.builder()
                    .conversation(conv).role("assistant").content(outcome.text()).blocks(blocks)
                    .model(outcome.model()).promptTokens(outcome.promptTokens()).completionTokens(outcome.completionTokens())
                    .build());

            conv.setUpdatedAt(LocalDateTime.now());
            conversations.save(conv);
            return new ChatResponse(conv.getId(), conv.getTitle(), toDto(reply));
        });
        // the audit log says only that an answer was given: never the question or the answer
        if (auditLogs != null) {
            auditLogs.log(user, "ASSISTANT_RESPONSE", "ASSISTANT", null, "Assistant response generated", null, null, null);
        }
        return answer;
    }

    public List<ConversationDto> list(User user) {
        return tx.execute(s -> conversations.findByUserIdAndArchivedFalseOrderByUpdatedAtDesc(user.getId()).stream()
                .map(c -> new ConversationDto(c.getId(), c.getTitle(), c.getCreatedAt(), c.getUpdatedAt()))
                .toList());
    }

    public List<MessageDto> messages(User user, UUID conversationId) {
        return tx.execute(s -> {
            requireOwned(conversationId, user);
            return messages.findByConversationIdOrderByCreatedAtAsc(conversationId).stream().map(AssistantService::toDto).toList();
        });
    }

    public ConversationDto rename(User user, UUID conversationId, String title) {
        return tx.execute(s -> {
            AiConversation c = requireOwned(conversationId, user);
            c.setTitle(title.trim());
            conversations.save(c);
            return new ConversationDto(c.getId(), c.getTitle(), c.getCreatedAt(), c.getUpdatedAt());
        });
    }

    public void delete(User user, UUID conversationId) {
        tx.executeWithoutResult(s -> conversations.delete(requireOwned(conversationId, user)));
    }

    // ─── Helpers ─────────────────────────────────────────────────────────────

    private AiConversation requireOwned(UUID id, User user) {
        return conversations.findByIdAndUserId(id, user.getId())
                .orElseThrow(() -> new ResourceNotFoundException("Conversation not found"));
    }

    private static MessageDto toDto(AiMessage m) {
        return new MessageDto(m.getId(), m.getRole(), m.getContent(), m.getBlocks(), m.getCreatedAt());
    }

    private static String titleFrom(String text) {
        String oneLine = text.replaceAll("\\s+", " ").trim();
        return oneLine.length() <= TITLE_MAX ? oneLine : oneLine.substring(0, TITLE_MAX - 1).trim() + "…";
    }

    private static String clip(String s) {
        return s.length() <= HISTORY_TEXT_MAX ? s : s.substring(0, HISTORY_TEXT_MAX) + "…";
    }
}
