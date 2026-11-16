package com.econz.crm.team.dto;

import com.econz.crm.team.TeamMember;

import java.time.LocalDateTime;
import java.util.UUID;

/** Represents a single team member in a team member list response. */
public record TeamMemberResponse(
        UUID userId,
        String name,
        String email,
        String profilePicture,
        String role,
        boolean isPrimary,
        boolean isManager,
        LocalDateTime joinedAt
) {
    public static TeamMemberResponse from(TeamMember tm, UUID managerUserId) {
        String roleName = (tm.getUser().getRole() != null)
                ? tm.getUser().getRole().getName()
                : null;
        return new TeamMemberResponse(
                tm.getUser().getId(),
                tm.getUser().getDisplayName(),
                tm.getUser().getEmail(),
                tm.getUser().getProfilePicture(),
                roleName,
                tm.isPrimary(),
                tm.getUser().getId().equals(managerUserId),
                tm.getJoinedAt()
        );
    }
}
