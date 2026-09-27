package com.econz.crm.view;

import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.stereotype.Repository;

import java.util.List;
import java.util.UUID;

@Repository
public interface SavedViewFilterRepository extends JpaRepository<SavedViewFilter, UUID> {
    List<SavedViewFilter> findByFilterGroupIdOrderByFilterOrderAsc(UUID filterGroupId);
    void deleteByViewId(UUID viewId);
}
