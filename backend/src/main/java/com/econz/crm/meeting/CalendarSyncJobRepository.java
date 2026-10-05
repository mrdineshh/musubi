package com.econz.crm.meeting;

import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;
import org.springframework.stereotype.Repository;

import java.util.List;
import java.util.Optional;
import java.util.UUID;

@Repository
public interface CalendarSyncJobRepository extends JpaRepository<CalendarSyncJob, UUID> {

    Optional<CalendarSyncJob> findTopByUserIdOrderByStartedAtDesc(UUID userId);

    List<CalendarSyncJob> findByUserIdOrderByStartedAtDesc(UUID userId, Pageable pageable);

    List<CalendarSyncJob> findByStatus(CalendarSyncJobStatus status);

    @Query("SELECT j FROM CalendarSyncJob j WHERE j.user.id = :userId ORDER BY j.startedAt DESC")
    List<CalendarSyncJob> findRecentJobsByUserId(@Param("userId") UUID userId, Pageable pageable);
}
