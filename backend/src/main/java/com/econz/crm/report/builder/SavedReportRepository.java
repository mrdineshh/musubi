package com.econz.crm.report.builder;

import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;
import org.springframework.stereotype.Repository;

import java.util.List;
import java.util.UUID;

@Repository
public interface SavedReportRepository extends JpaRepository<SavedReport, UUID> {

    /** Reports the user owns plus everything shared with everyone, newest first. */
    @Query("""
            SELECT r FROM SavedReport r JOIN FETCH r.owner
            WHERE r.owner.id = :userId OR r.sharing = 'EVERYONE'
            ORDER BY r.updatedAt DESC
            """)
    List<SavedReport> findVisibleTo(@Param("userId") UUID userId);
}
