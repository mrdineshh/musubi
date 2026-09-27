package com.econz.crm.view;

import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;
import org.springframework.stereotype.Repository;

import java.util.List;
import java.util.UUID;

@Repository
public interface SavedViewRepository extends JpaRepository<SavedView, UUID> {

    /** All views for a given object type visible to everyone (EVERYONE sharing or created_by). */
    @Query("""
        SELECT v FROM SavedView v
        WHERE v.objectType = :objectType
          AND (
            v.sharingLevel = 'EVERYONE'
            OR v.createdBy.id = :userId
            OR (v.sharingLevel IN ('TEAM','CUSTOM') AND EXISTS (
                SELECT 1 FROM SavedViewShare s
                WHERE s.view.id = v.id AND s.shareType = 'USER' AND s.user.id = :userId
            ))
            OR (v.sharingLevel IN ('TEAM','CUSTOM') AND EXISTS (
                SELECT 1 FROM SavedViewShare s
                JOIN TeamMember tm ON tm.team.id = s.team.id
                WHERE s.view.id = v.id AND s.shareType = 'TEAM' AND tm.user.id = :userId
            ))
          )
        ORDER BY v.isSystem DESC, v.createdAt ASC
        """)
    List<SavedView> findAccessibleByObjectType(
        @Param("objectType") String objectType,
        @Param("userId") UUID userId
    );

    /** All views for a given object type (admin use — no access filter). */
    List<SavedView> findByObjectTypeOrderByIsSystemDescCreatedAtAsc(String objectType);

    /** Lookup by creator for listing own views. */
    List<SavedView> findByCreatedByIdAndObjectType(UUID createdById, String objectType);
}
