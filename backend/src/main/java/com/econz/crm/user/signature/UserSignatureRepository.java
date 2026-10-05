package com.econz.crm.user.signature;

import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;
import org.springframework.stereotype.Repository;

import java.util.List;
import java.util.Optional;
import java.util.UUID;

@Repository
public interface UserSignatureRepository extends JpaRepository<UserSignature, UUID> {

    List<UserSignature> findByUserIdOrderByCreatedAtDesc(UUID userId);

    Optional<UserSignature> findByUserIdAndIsDefaultTrue(UUID userId);

    Optional<UserSignature> findByIdAndUserId(UUID id, UUID userId);

    @Modifying
    @Query("UPDATE UserSignature s SET s.isDefault = false WHERE s.user.id = :userId")
    void clearDefaultsForUser(@Param("userId") UUID userId);
}
