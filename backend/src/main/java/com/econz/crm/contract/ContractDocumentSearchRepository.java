package com.econz.crm.contract;

import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.Repository;
import org.springframework.data.repository.query.Param;

import java.util.UUID;

/** Documents across all contracts the user may see, for the Documents page. */
@org.springframework.stereotype.Repository
public interface ContractDocumentSearchRepository extends Repository<ContractDocument, UUID> {

    @Query("SELECT d FROM ContractDocument d, Contract c WHERE d.contractId = c.id "
            + "AND (CAST(:search AS string) IS NULL "
            + "     OR LOWER(c.title) LIKE LOWER(CONCAT('%', CAST(:search AS string), '%')) "
            + "     OR LOWER(c.contractNumber) LIKE LOWER(CONCAT('%', CAST(:search AS string), '%')) "
            + "     OR LOWER(c.customerName) LIKE LOWER(CONCAT('%', CAST(:search AS string), '%'))) "
            + "AND (:kind IS NULL OR c.kind = :kind) "
            + "AND " + ContractRepository.VISIBLE)
    Page<ContractDocument> search(
            @Param("search") String search,
            @Param("kind") ContractKind kind,
            @Param("canAll") boolean canAll,
            @Param("canOwned") boolean canOwned,
            @Param("canCreated") boolean canCreated,
            @Param("canShared") boolean canShared,
            @Param("canTeam") boolean canTeam,
            @Param("actorId") UUID actorId,
            Pageable pageable);
}
