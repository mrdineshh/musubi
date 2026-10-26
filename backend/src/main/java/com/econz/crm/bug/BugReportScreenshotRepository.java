package com.econz.crm.bug;

import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.stereotype.Repository;

import java.util.UUID;

@Repository
public interface BugReportScreenshotRepository extends JpaRepository<BugReportScreenshot, UUID> {
}
