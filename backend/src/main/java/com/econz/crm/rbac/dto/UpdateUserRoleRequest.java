package com.econz.crm.rbac.dto;

import java.util.UUID;

public record UpdateUserRoleRequest(
        UUID roleId,
        Boolean unassignRole,
        String name,
        String email
) {}
