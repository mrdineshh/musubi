package com.econz.crm.user.dto;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;

public record UpdateUserProfileRequest(
    @NotBlank(message = "Name cannot be blank")
    @Size(max = 255, message = "Name must be under 255 characters")
    String name,
    String profilePicture,
    @Size(max = 50, message = "Phone must be under 50 characters")
    String phone,
    @Size(max = 255, message = "Job role must be under 255 characters")
    String jobRole,
    @Size(max = 255, message = "Location must be under 255 characters")
    String location
) {}
