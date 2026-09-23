package com.econz.crm.rbac.dto;

import java.util.List;
import java.util.Set;
import java.util.UUID;

public record EffectivePermissionsResponse(
        UUID userId,
        String roleName,
        Set<String> effectivePermissions,
        Set<String> rolePermissions,
        List<UserPermissionResponse> userOverrides
) {}
