package com.econz.crm.meeting;

import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.InjectMocks;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;

import java.time.Instant;
import java.util.List;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.Mockito.*;

@ExtendWith(MockitoExtension.class)
class CalendarStaleJobReaperTest {

    @Mock
    private CalendarSyncJobRepository syncJobRepository;

    @InjectMocks
    private CalendarStaleJobReaper reaper;

    private static CalendarSyncJob job(Instant startedAt) {
        return CalendarSyncJob.builder().status(CalendarSyncJobStatus.RUNNING).startedAt(startedAt).build();
    }

    @Test
    @DisplayName("jobs RUNNING for more than 15 minutes are marked FAILED; recent ones are left alone")
    void reapsOnlyStaleJobs() {
        CalendarSyncJob stale = job(Instant.now().minusSeconds(3600));
        CalendarSyncJob recent = job(Instant.now().minusSeconds(30));
        when(syncJobRepository.findByStatus(CalendarSyncJobStatus.RUNNING)).thenReturn(List.of(stale, recent));

        reaper.reapStaleJobs();

        assertEquals(CalendarSyncJobStatus.FAILED, stale.getStatus());
        assertNotNull(stale.getCompletedAt());
        assertTrue(stale.getErrorMessage().contains("Interrupted"));
        assertEquals(CalendarSyncJobStatus.RUNNING, recent.getStatus());
        verify(syncJobRepository).save(stale);
        verify(syncJobRepository, never()).save(recent);
    }

    @Test
    @DisplayName("nothing to do when no job is stuck")
    void noStaleJobs() {
        when(syncJobRepository.findByStatus(CalendarSyncJobStatus.RUNNING)).thenReturn(List.of());
        reaper.reapStaleJobs();
        verify(syncJobRepository, never()).save(any());
    }
}
