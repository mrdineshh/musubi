package com.econz.crm.rbac.dto;

import com.econz.crm.team.dto.TeamSummaryResponse;

import java.time.LocalDateTime;
import java.util.UUID;

public record UserAdminResponse(
        UUID id,
        String name,
        String email,
        String profilePicture,
        String phone,
        String jobRole,
        String location,
        String roleName,
        UUID roleId,
        boolean isActive,
        LocalDateTime createdAt,
        LocalDateTime updatedAt,
        TeamSummaryResponse primaryTeam
) {}
