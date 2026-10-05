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
     * Returns all integration states with a given status.
     * Used by the reconciliation scheduler to iterate all connected users.
     */
    List<GoogleCalendarIntegrationState> findAllByIntegrationStatus(CalendarIntegrationStatus integrationStatus);
}
