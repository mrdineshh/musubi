package com.econz.crm.deal;

import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;
import org.springframework.stereotype.Repository;

import java.util.UUID;

@Repository
public interface DealContactRepository extends JpaRepository<DealContact, DealContactId> {

    boolean existsByContactId(UUID contactId);

    void deleteByDealId(UUID dealId);

    @Query("SELECT COUNT(dc) FROM DealContact dc WHERE dc.deal.id = :dealId")
    long countByDealId(@Param("dealId") UUID dealId);
}
