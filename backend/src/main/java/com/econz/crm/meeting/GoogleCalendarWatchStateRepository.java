package com.econz.crm.meeting;

import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;
import org.springframework.stereotype.Repository;

import java.time.Instant;
import java.util.List;
import java.util.Optional;
import java.util.UUID;

@Repository
public interface GoogleCalendarWatchStateRepository extends JpaRepository<GoogleCalendarWatchState, UUID> {

    Optional<GoogleCalendarWatchState> findByUserId(UUID userId);

    Optional<GoogleCalendarWatchState> findByChannelId(String channelId);

    /**
     * Find watch channels expiring before the given threshold.
     * Used by CalendarWatchRenewalScheduler to proactively renew channels.
     */
    @Query("""
        SELECT w FROM GoogleCalendarWatchState w
        WHERE w.watchActive = true
          AND w.watchExpiry < :threshold
        """)
    List<GoogleCalendarWatchState> findChannelsExpiringSoon(@Param("threshold") Instant threshold);

    boolean existsByUserId(UUID userId);
}
