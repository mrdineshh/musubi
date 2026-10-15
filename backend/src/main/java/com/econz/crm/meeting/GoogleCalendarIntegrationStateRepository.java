package com.econz.crm.meeting;

import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.stereotype.Repository;

import java.util.List;
import java.util.Optional;
import java.util.UUID;

@Repository
public interface GoogleCalendarIntegrationStateRepository extends JpaRepository<GoogleCalendarIntegrationState, UUID> {

    Optional<GoogleCalendarIntegrationState> findByUserId(UUID userId);

    boolean existsByUserId(UUID userId);

    /**
     * Atomically takes the sync lease for a user. Returns 1 if this caller now owns it, 0 if another sync (on any
     * instance) holds an unexpired lease. A lease that is never released (crash) simply expires.
     */
    @org.springframework.data.jpa.repository.Modifying
    @org.springframework.transaction.annotation.Transactional
    @org.springframework.data.jpa.repository.Query(
            "UPDATE GoogleCalendarIntegrationState s SET s.syncLockUntil = :until " +
            "WHERE s.user.id = :userId AND (s.syncLockUntil IS NULL OR s.syncLockUntil < :now)")
    int tryAcquireSyncLease(@org.springframework.data.repository.query.Param("userId") UUID userId,
                            @org.springframework.data.repository.query.Param("now") java.time.Instant now,
                            @org.springframework.data.repository.query.Param("until") java.time.Instant until);

    @org.springframework.data.jpa.repository.Modifying
    @org.springframework.transaction.annotation.Transactional
    @org.springframework.data.jpa.repository.Query(
            "UPDATE GoogleCalendarIntegrationState s SET s.syncLockUntil = NULL WHERE s.user.id = :userId")
    int releaseSyncLease(@org.springframework.data.repository.query.Param("userId") UUID userId);

    /**
     * Returns all integration states with a given status.
     * Used by the reconciliation scheduler to iterate all connected users.
     */
    // The user is fetched with the state: the schedulers that iterate these run outside a transaction.
    @org.springframework.data.jpa.repository.Query(
            "SELECT s FROM GoogleCalendarIntegrationState s JOIN FETCH s.user WHERE s.integrationStatus = :integrationStatus")
    List<GoogleCalendarIntegrationState> findAllByIntegrationStatus(
            @org.springframework.data.repository.query.Param("integrationStatus") CalendarIntegrationStatus integrationStatus);
}
