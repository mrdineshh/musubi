package com.econz.crm.contract;

import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;
import org.springframework.stereotype.Repository;

import java.util.List;
import java.util.Optional;
import java.util.UUID;

@Repository
public interface ProductFamilyRepository extends JpaRepository<ProductFamily, UUID> {
    List<ProductFamily> findAllByOrderByPositionAscNameAsc();
    boolean existsByCategoryIdAndNameIgnoreCase(UUID categoryId, String name);
    boolean existsByCategoryId(UUID categoryId);
}
