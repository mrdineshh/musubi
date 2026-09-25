package com.econz.crm.team;

import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;
import org.springframework.stereotype.Repository;

import java.util.List;
import java.util.Optional;
import java.util.UUID;

@Repository
public interface TeamRepository extends JpaRepository<Team, UUID> {

    /** All teams — for SUPER_ADMIN / ADMIN with optional search. */
    @Query("""
        SELECT t FROM Team t
        WHERE (CAST(:search AS string) IS NULL
               OR LOWER(t.name) LIKE LOWER(CONCAT('%', CAST(:search AS string), '%')))
        ORDER BY t.name ASC
        """)
    List<Team> findAllWithSearch(@Param("search") String search);

    /** Active teams only — for SUPER_ADMIN / ADMIN active filter. */
    @Query("""
        SELECT t FROM Team t
        WHERE t.isActive = TRUE
          AND (CAST(:search AS string) IS NULL
               OR LOWER(t.name) LIKE LOWER(CONCAT('%', CAST(:search AS string), '%')))
        ORDER BY t.name ASC
        """)
    List<Team> findActiveWithSearch(@Param("search") String search);

    /** Active teams managed by a specific user — for SALES_MANAGER role. */
    @Query("""
        SELECT t FROM Team t
        WHERE t.isActive = TRUE
          AND t.manager.id = :managerId
          AND (CAST(:search AS string) IS NULL
               OR LOWER(t.name) LIKE LOWER(CONCAT('%', CAST(:search AS string), '%')))
        ORDER BY t.name ASC
        """)
    List<Team> findActiveByManagerId(@Param("managerId") UUID managerId,
                                     @Param("search") String search);

    /** Active teams where a user is a member — for SALES_REPRESENTATIVE / VIEWER. */
    @Query("""
        SELECT tm.team FROM TeamMember tm
        WHERE tm.user.id = :userId
          AND tm.team.isActive = TRUE
          AND (CAST(:search AS string) IS NULL
               OR LOWER(tm.team.name) LIKE LOWER(CONCAT('%', CAST(:search AS string), '%')))
        ORDER BY tm.team.name ASC
        """)
    List<Team> findActiveTeamsForUser(@Param("userId") UUID userId,
                                      @Param("search") String search);

    /** All active teams — used by team picker dropdown in frontend. */
    @Query("SELECT t FROM Team t WHERE t.isActive = TRUE ORDER BY t.name ASC")
    List<Team> findAllActive();

    /** Global name uniqueness check (across ALL statuses). */
    boolean existsByNameIgnoreCase(String name);

    /** Global name uniqueness excluding the current team (for updates). */
    boolean existsByNameIgnoreCaseAndIdNot(String name, UUID id);

    /** Convenience: load with manager eagerly (avoids N+1 in list views). */
    @Query("SELECT t FROM Team t JOIN FETCH t.manager WHERE t.id = :id")
    Optional<Team> findByIdWithManager(@Param("id") UUID id);

    /**
     * Returns true if the user is the manager of ANY team (active or inactive).
     * Used to prevent role downgrades or deactivations while a user is managing teams.
     */
    boolean existsByManagerId(UUID managerId);

    /**
     * Returns true if the user is the manager of at least one ACTIVE team.
     */
    @Query("SELECT COUNT(t) > 0 FROM Team t WHERE t.manager.id = :managerId AND t.isActive = TRUE")
    boolean existsActiveByManagerId(@Param("managerId") UUID managerId);

    /**
     * Used by RecordSharingService to validate that a Sales Manager is assigning
     * a team they manage (active or not — existence check only).
     */
    @Query("SELECT COUNT(t) > 0 FROM Team t WHERE t.id = :teamId AND t.manager.id = :managerId")
    boolean existsByIdAndManagerId(@Param("teamId") UUID teamId, @Param("managerId") UUID managerId);
}
