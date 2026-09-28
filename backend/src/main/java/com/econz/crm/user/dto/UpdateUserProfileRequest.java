package com.econz.crm.user.dto;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;

public record UpdateUserProfileRequest(
    @NotBlank(message = "Name cannot be blank")
    @Size(max = 255, message = "Name must be under 255 characters")
    String name,
    String profilePicture
) {}
