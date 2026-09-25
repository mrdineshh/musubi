package com.econz.crm.user;

import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.stereotype.Repository;

import java.util.Optional;
import java.util.UUID;

@Repository
public interface UserVisibilityConfigRepository extends JpaRepository<UserVisibilityConfig, UUID> {

    Optional<UserVisibilityConfig> findByUserId(UUID userId);

    boolean existsByUserId(UUID userId);
}
