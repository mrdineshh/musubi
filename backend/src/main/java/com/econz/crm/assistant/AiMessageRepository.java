package com.econz.crm.assistant;

import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;

import java.util.List;
import java.util.UUID;

public interface AiMessageRepository extends JpaRepository<AiMessage, UUID> {

    List<AiMessage> findByConversationIdOrderByCreatedAtAsc(UUID conversationId);

    /** Newest first; callers reverse it to get chronological order. */
    @Query("SELECT m FROM AiMessage m WHERE m.conversation.id = :conversationId ORDER BY m.createdAt DESC")
    List<AiMessage> findRecent(UUID conversationId, Pageable pageable);

    /** Model tokens (prompt + answer) used by a user's saved answers since the given time. */
    @Query("""
            SELECT COALESCE(SUM(COALESCE(m.promptTokens, 0) + COALESCE(m.completionTokens, 0)), 0)
            FROM AiMessage m
            WHERE m.conversation.user.id = :userId AND m.createdAt >= :since
            """)
    Long sumTokensSince(@org.springframework.data.repository.query.Param("userId") UUID userId,
                        @org.springframework.data.repository.query.Param("since") java.time.LocalDateTime since);
}
