package com.econz.crm.rbac.dto;

import jakarta.validation.constraints.NotNull;

public record SetExtensionAccessRequest(@NotNull Boolean enabled) {}
