package com.econz.crm.bug;

import jakarta.persistence.*;
import lombok.Getter;
import lombok.NoArgsConstructor;
import lombok.Setter;

import java.util.UUID;

/** The image attached to a bug report. Kept in its own table so listing reports never loads image bytes. */
@Entity
@Table(name = "bug_report_screenshots")
@Getter
@Setter
@NoArgsConstructor
public class BugReportScreenshot {

    @Id
    @Column(name = "bug_report_id")
    private UUID bugReportId;

    @Column(name = "content_type", nullable = false, length = 50)
    private String contentType;

    @Column(nullable = false)
    private byte[] data;

    public BugReportScreenshot(UUID bugReportId, String contentType, byte[] data) {
        this.bugReportId = bugReportId;
        this.contentType = contentType;
        this.data = data;
    }
}
