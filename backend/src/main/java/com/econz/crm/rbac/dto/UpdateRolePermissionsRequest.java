package com.econz.crm.rbac.dto;

import java.util.List;
import java.util.UUID;

public record UpdateRolePermissionsRequest(
        List<UUID> permissionIds
) {}
