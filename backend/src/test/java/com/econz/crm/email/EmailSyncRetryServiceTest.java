package com.econz.crm.email;

import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.InjectMocks;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;

import java.time.LocalDateTime;
import java.time.ZoneOffset;
import java.util.Optional;
import java.util.UUID;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.*;

/** A failing mailbox change is parked and retried with back-off; it must never block the sync and is never dropped. */
@ExtendWith(MockitoExtension.class)
class EmailSyncRetryServiceTest {

    @Mock EmailSyncRetryRepository repository;
    @InjectMocks EmailSyncRetryService service;

    private final UUID userId = UUID.randomUUID();

    @Test
    @DisplayName("a failed change is parked as PENDING and scheduled for a retry")
    void enqueueParksItem() {
        when(repository.findByUserIdAndKindAndGmailMessageId(userId, "ADDED", "m1")).thenReturn(Optional.empty());

        service.enqueue(userId, EmailSyncRetry.ADDED, "m1", "boom");

        verify(repository).save(argThat((EmailSyncRetry r) ->
                r.getStatus().equals("PENDING") && r.getGmailMessageId().equals("m1") && "boom".equals(r.getLastError())
                        && r.getNextAttemptAt().isAfter(LocalDateTime.now(ZoneOffset.UTC))));
    }

    @Test
    @DisplayName("enqueueing the same change twice keeps one row")
    void enqueueIsIdempotent() {
        EmailSyncRetry existing = EmailSyncRetry.builder().userId(userId).kind("ADDED").gmailMessageId("m1").build();
        when(repository.findByUserIdAndKindAndGmailMessageId(userId, "ADDED", "m1")).thenReturn(Optional.of(existing));

        service.enqueue(userId, EmailSyncRetry.ADDED, "m1", "again");

        assertEquals("again", existing.getLastError());
        verify(repository, times(1)).save(existing);
    }

    @Test
    @DisplayName("a repeated failure backs off exponentially")
    void backoffGrows() {
        EmailSyncRetry r = EmailSyncRetry.builder().id(UUID.randomUUID()).userId(userId).attempts(1).build();
        when(repository.findById(r.getId())).thenReturn(Optional.of(r));
        LocalDateTime before = LocalDateTime.now(ZoneOffset.UTC);

        service.recordFailure(r, "still failing");

        assertEquals(2, r.getAttempts());
        assertEquals("PENDING", r.getStatus());
        assertTrue(r.getNextAttemptAt().isAfter(before.plusMinutes(3)), "attempt 2 waits about 4 minutes");
    }

    @Test
    @DisplayName("after the maximum number of attempts the item is parked as GAVE_UP, not deleted")
    void givesUpButKeepsTheItem() {
        EmailSyncRetry r = EmailSyncRetry.builder().id(UUID.randomUUID()).userId(userId)
                .attempts(EmailSyncRetryService.MAX_ATTEMPTS - 1).build();
        when(repository.findById(r.getId())).thenReturn(Optional.of(r));

        service.recordFailure(r, "permanent");

        assertEquals("GAVE_UP", r.getStatus());
        verify(repository).save(r);
        verify(repository, never()).delete(any());
        verify(repository, never()).deleteById(any());
    }

    @Test
    @DisplayName("success removes the item from the queue")
    void successRemovesItem() {
        EmailSyncRetry r = EmailSyncRetry.builder().id(UUID.randomUUID()).build();
        service.recordSuccess(r);
        verify(repository).deleteById(r.getId());
    }

    @Test
    @DisplayName("back-off: 2, 4, 8 ... minutes, capped at 6 hours")
    void backoffSchedule() {
        assertEquals(2, EmailSyncRetryService.backoffMinutes(1));
        assertEquals(4, EmailSyncRetryService.backoffMinutes(2));
        assertEquals(8, EmailSyncRetryService.backoffMinutes(3));
        assertEquals(360, EmailSyncRetryService.backoffMinutes(20));
    }
}
