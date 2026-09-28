package com.econz.crm.user.dto;

import java.time.LocalDateTime;
import java.util.UUID;

public record UserTeamMembershipDto(
    UUID teamId,
    String teamName,
    String teamDescription,
    boolean isPrimary,
    boolean isManager,
    String managerName,
    boolean isTeamActive,
    LocalDateTime joinedAt
) {}
