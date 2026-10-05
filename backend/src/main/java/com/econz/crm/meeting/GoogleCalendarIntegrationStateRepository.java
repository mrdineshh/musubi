package com.econz.crm.meeting;

import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.stereotype.Repository;

import java.util.Optional;
import java.util.UUID;

@Repository
public interface GoogleCalendarIntegrationStateRepository extends JpaRepository<GoogleCalendarIntegrationState, UUID> {

    Optional<GoogleCalendarIntegrationState> findByUserId(UUID userId);

    boolean existsByUserId(UUID userId);
}
