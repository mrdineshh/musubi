package com.econz.crm.user.dto;

import java.time.LocalDateTime;
import java.util.List;
import java.util.Set;
import java.util.UUID;

public record UserProfileResponse(
    UUID id,
    String name,
    String email,
    String profilePicture,
    String phone,
    String jobRole,
    String location,
    String role,
    boolean isActive,
    LocalDateTime createdAt,
    LocalDateTime updatedAt,
    List<UserTeamMembershipDto> teams,
    UserVisibilityConfigResponse visibility,
    Set<String> permissions
) {}
