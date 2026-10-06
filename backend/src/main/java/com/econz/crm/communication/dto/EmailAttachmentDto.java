package com.econz.crm.communication.dto;

import lombok.*;

@Getter
@Setter
@NoArgsConstructor
@AllArgsConstructor
@Builder
public class EmailAttachmentDto {
    private String filename;
    private String contentType;
    private String dataBase64;
    private Long size;
}
