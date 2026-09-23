package com.econz.crm.rbac.dto;

import jakarta.validation.constraints.NotNull;
import java.util.UUID;

public record UserPermissionOverrideRequest(
        @NotNull UUID permissionId,
        @NotNull Boolean granted
) {}
