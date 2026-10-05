package com.econz.crm.user.signature.dto;

import com.econz.crm.user.signature.UserSignature;
import lombok.*;

import java.time.LocalDateTime;
import java.util.UUID;

@Getter
@Setter
@NoArgsConstructor
@AllArgsConstructor
@Builder
public class UserSignatureDto {

    private UUID id;
    private UUID userId;
    private String name;
    private String htmlContent;
    private boolean isDefault;
    private LocalDateTime createdAt;
    private LocalDateTime updatedAt;

    public static UserSignatureDto from(UserSignature s) {
        if (s == null) return null;
        return UserSignatureDto.builder()
                .id(s.getId())
                .userId(s.getUser() != null ? s.getUser().getId() : null)
                .name(s.getName())
                .htmlContent(s.getHtmlContent())
                .isDefault(s.isDefault())
                .createdAt(s.getCreatedAt())
                .updatedAt(s.getUpdatedAt())
                .build();
    }
}
