package com.econz.crm.email;

import jakarta.persistence.LockModeType;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Lock;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import java.util.List;
import java.util.Optional;
import java.util.UUID;

public interface UserOAuthTokenRepository extends JpaRepository<UserOAuthToken, UUID> {

    Optional<UserOAuthToken> findByUserId(UUID userId);

    /**
     * Row-locking lookup used while refreshing an access token, so that several Cloud Run
     * instances never refresh the same user's token at the same time.
     */
    @Lock(LockModeType.PESSIMISTIC_WRITE)
    @Query("SELECT t FROM UserOAuthToken t WHERE t.user.id = :userId")
    Optional<UserOAuthToken> findByUserIdForUpdate(@Param("userId") UUID userId);

    /** Users whose server-side connection has a refresh token and is not flagged for reconnect. */
    @Query("SELECT t FROM UserOAuthToken t WHERE t.refreshToken IS NOT NULL AND t.reauthRequired = false")
    List<UserOAuthToken> findAllRefreshable();
}
