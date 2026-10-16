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
}
