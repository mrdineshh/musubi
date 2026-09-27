package com.econz.crm.view;

import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;
import org.springframework.stereotype.Repository;

import java.util.List;
import java.util.Optional;
import java.util.UUID;

@Repository
public interface UserViewPreferenceRepository extends JpaRepository<UserViewPreference, UUID> {

    List<UserViewPreference> findByUserIdAndObjectTypeOrderByPinOrderAsc(UUID userId, String objectType);

    Optional<UserViewPreference> findByUserIdAndObjectTypeAndViewId(UUID userId, String objectType, UUID viewId);

    /** Find the current default view for a user and object type. */
    Optional<UserViewPreference> findByUserIdAndObjectTypeAndIsDefaultTrue(UUID userId, String objectType);

    /** Clear default flag for all views of this user+objectType before setting a new default. */
    @Modifying
    @Query("""
        UPDATE UserViewPreference uvp
        SET uvp.isDefault = false
        WHERE uvp.user.id = :userId AND uvp.objectType = :objectType
        """)
    void clearDefaultFor(@Param("userId") UUID userId, @Param("objectType") String objectType);
}
