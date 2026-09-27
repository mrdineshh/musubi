package com.econz.crm.view;

import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.stereotype.Repository;

import java.util.List;
import java.util.UUID;

@Repository
public interface SavedViewFilterGroupRepository extends JpaRepository<SavedViewFilterGroup, UUID> {
    List<SavedViewFilterGroup> findByViewIdOrderByGroupOrderAsc(UUID viewId);
    void deleteByViewId(UUID viewId);
}
