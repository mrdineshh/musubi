package com.econz.crm.team.dto;

import com.econz.crm.team.Team;

import java.time.LocalDateTime;
import java.util.List;
import java.util.UUID;

/** Full team detail response including manager info and member list. */
public record TeamDetailResponse(
        UUID id,
        String name,
        String description,
        ManagerInfo manager,
        boolean isActive,
        long memberCount,
        List<TeamMemberResponse> members,
        LocalDateTime createdAt,
        LocalDateTime updatedAt
) {
    public record ManagerInfo(UUID id, String name, String email, String profilePicture) {}

    public static TeamDetailResponse from(Team team, List<TeamMemberResponse> members) {
        ManagerInfo mgr = new ManagerInfo(
                team.getManager().getId(),
                team.getManager().getDisplayName(),
                team.getManager().getEmail(),
                team.getManager().getProfilePicture()
        );
        return new TeamDetailResponse(
                team.getId(),
                team.getName(),
                team.getDescription(),
                mgr,
                team.isActive(),
                members.size(),
                members,
                team.getCreatedAt(),
                team.getUpdatedAt()
        );
    }

    /** List-view factory — excludes member list for efficiency. */
    public static TeamDetailResponse fromList(Team team, long memberCount) {
        ManagerInfo mgr = new ManagerInfo(
                team.getManager().getId(),
                team.getManager().getDisplayName(),
                team.getManager().getEmail(),
                team.getManager().getProfilePicture()
        );
        return new TeamDetailResponse(
                team.getId(),
                team.getName(),
                team.getDescription(),
                mgr,
                team.isActive(),
                memberCount,
                null,
                team.getCreatedAt(),
                team.getUpdatedAt()
        );
    }
}
