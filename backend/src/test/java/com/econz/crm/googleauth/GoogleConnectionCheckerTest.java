package com.econz.crm.googleauth;

import com.econz.crm.email.UserOAuthToken;
import com.econz.crm.email.UserOAuthTokenRepository;
import com.econz.crm.user.User;
import org.junit.jupiter.api.Test;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.support.SimpleTransactionStatus;

import java.util.List;
import java.util.UUID;

import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.*;

class GoogleConnectionCheckerTest {

    private static User user() {
        return User.builder().id(UUID.randomUUID()).email("u@econz.net").name("U").build();
    }

    @Test
    void checksEveryConnectedUserEvenWhenOneCheckFails() {
        UserOAuthTokenRepository tokens = mock(UserOAuthTokenRepository.class);
        GoogleTokenService tokenService = mock(GoogleTokenService.class);
        PlatformTransactionManager tm = mock(PlatformTransactionManager.class);
        when(tm.getTransaction(any())).thenReturn(new SimpleTransactionStatus());
        User a = user();
        User b = user();
        when(tokens.findAllRefreshable()).thenReturn(List.of(
                UserOAuthToken.builder().user(a).build(), UserOAuthToken.builder().user(b).build()));
        doThrow(new RuntimeException("boom")).when(tokenService).verify(a);

        new GoogleConnectionChecker(tokens, tokenService, tm).checkAll();

        verify(tokenService).verify(a);
        verify(tokenService).verify(b);
    }
}
