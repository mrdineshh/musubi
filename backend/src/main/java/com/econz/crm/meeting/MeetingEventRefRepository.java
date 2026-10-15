package com.econz.crm.meeting;

import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.stereotype.Repository;

import java.util.Optional;
import java.util.UUID;

@Repository
public interface MeetingEventRefRepository extends JpaRepository<MeetingEventRef, UUID> {

    Optional<MeetingEventRef> findByUserIdAndGoogleEventId(UUID userId, String googleEventId);

    boolean existsByUserIdAndGoogleEventId(UUID userId, String googleEventId);
}
