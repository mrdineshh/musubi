package com.econz.crm.rbac.dto;

import java.util.UUID;

/** One row of Admin > Extension access: whether the browser extension is switched on for this user. */
public record ExtensionAccessResponse(
        UUID id,
        String name,
        String email,
        String profilePicture,
        String roleName,
        /** true when the extension is visible to this person */
        boolean enabled,
        /** true for Super Admins: they always have it and it cannot be switched off */
        boolean locked
) {}
