package com.econz.crm.campaign;

import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.repository.EntityGraph;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;
import org.springframework.stereotype.Repository;

import java.util.UUID;

@Repository
public interface CampaignRepository extends JpaRepository<Campaign, UUID> {

    @EntityGraph(attributePaths = "owner")
    @Query("""
            SELECT c FROM Campaign c
            WHERE (CAST(:search AS string) IS NULL OR LOWER(c.name) LIKE LOWER(CONCAT('%', CAST(:search AS string), '%')))
            AND (:status IS NULL OR c.status = :status)
            AND (CAST(:ownerId AS uuid) IS NULL OR c.owner.id = :ownerId)
            """)
    Page<Campaign> search(
            @Param("search") String search,
            @Param("status") CampaignStatus status,
            @Param("ownerId") UUID ownerId,
            Pageable pageable);

    long countByStatus(CampaignStatus status);
}
