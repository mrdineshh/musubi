package com.econz.crm.email;

import org.springframework.data.jpa.repository.JpaRepository;

import java.util.Optional;
import java.util.UUID;

public interface UserOAuthTokenRepository extends JpaRepository<UserOAuthToken, UUID> {

    Optional<UserOAuthToken> findByUserId(UUID userId);
}
