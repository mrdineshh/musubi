package com.econz.crm.team;

import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;
import org.springframework.stereotype.Repository;

import java.util.List;
import java.util.Optional;
import java.util.UUID;

@Repository
public interface TeamMemberRepository extends JpaRepository<TeamMember, UUID> {

    /** All members of a team, with user eagerly fetched. */
    @Query("SELECT tm FROM TeamMember tm JOIN FETCH tm.user WHERE tm.team.id = :teamId ORDER BY tm.joinedAt ASC")
    List<TeamMember> findByTeamId(@Param("teamId") UUID teamId);

    /** All team memberships for a user with team and team manager fetched. */
    @Query("SELECT tm FROM TeamMember tm JOIN FETCH tm.team t LEFT JOIN FETCH t.manager WHERE tm.user.id = :userId ORDER BY tm.joinedAt ASC")
    List<TeamMember> findByUserId(@Param("userId") UUID userId);

    /** The user's current primary team membership (at most one due to DB index). */
    @Query("SELECT tm FROM TeamMember tm WHERE tm.user.id = :userId AND tm.isPrimary = TRUE")
    Optional<TeamMember> findPrimaryByUserId(@Param("userId") UUID userId);

    /** Specific membership row for a user in a team. */
    @Query("SELECT tm FROM TeamMember tm WHERE tm.team.id = :teamId AND tm.user.id = :userId")
    Optional<TeamMember> findByTeamIdAndUserId(@Param("teamId") UUID teamId,
                                               @Param("userId") UUID userId);

    /** Check if a user is a member of a team. */
    boolean existsByTeamIdAndUserId(UUID teamId, UUID userId);

    /**
     * Clears is_primary for all members of a team.
     * Called when a team is deactivated so primary flags are not left dangling.
     */
    @Modifying
    @Query("UPDATE TeamMember tm SET tm.isPrimary = FALSE WHERE tm.team.id = :teamId AND tm.isPrimary = TRUE")
    int clearPrimaryFlagsForTeam(@Param("teamId") UUID teamId);

    /**
     * Clears is_primary for a specific user (used before setting a new primary team).
     */
    @Modifying
    @Query("UPDATE TeamMember tm SET tm.isPrimary = FALSE WHERE tm.user.id = :userId AND tm.isPrimary = TRUE")
    int clearPrimaryForUser(@Param("userId") UUID userId);

    /** Count members of a team. */
    long countByTeamId(UUID teamId);

    @Modifying
    @Query("DELETE FROM TeamMember tm WHERE tm.team.id = :teamId")
    void deleteByTeamId(@Param("teamId") UUID teamId);
}
