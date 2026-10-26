package com.econz.crm.bug;

import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;
import org.springframework.stereotype.Repository;

import java.time.LocalDateTime;
import java.util.UUID;

@Repository
public interface BugReportRepository extends JpaRepository<BugReport, UUID> {

    @Query("SELECT b FROM BugReport b WHERE (:status IS NULL OR b.status = :status) "
            + "AND (CAST(:search AS string) IS NULL OR LOWER(b.description) LIKE LOWER(CONCAT('%', CAST(:search AS string), '%')) "
            + "OR LOWER(b.reporterName) LIKE LOWER(CONCAT('%', CAST(:search AS string), '%')) "
            + "OR LOWER(b.pageUrl) LIKE LOWER(CONCAT('%', CAST(:search AS string), '%')))")
    Page<BugReport> search(@Param("status") BugStatus status, @Param("search") String search, Pageable pageable);

    long countByStatus(BugStatus status);

    long countByReporterIdAndCreatedAtAfter(UUID reporterId, LocalDateTime since);
}
