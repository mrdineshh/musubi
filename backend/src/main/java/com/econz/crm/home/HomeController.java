package com.econz.crm.home;

import com.econz.crm.auth.CurrentUser;
import com.econz.crm.common.response.ApiResponse;
import com.econz.crm.user.User;
import lombok.RequiredArgsConstructor;
import org.springframework.web.bind.annotation.*;

import java.util.UUID;

/** The Home page and each person's own choices for it. Open to everyone signed in, with or without a role. */
@RestController
@RequestMapping("/api/v1/home")
@RequiredArgsConstructor
public class HomeController {

    private final HomeService home;
    private final HomePreferenceService preferences;

    @GetMapping
    public ApiResponse<HomeDtos.HomeView> home(@RequestParam(required = false) UUID team, @CurrentUser User user) {
        return ApiResponse.of(home.home(user, team));
    }

    @GetMapping("/preferences")
    public ApiResponse<HomePreferenceService.PrefsView> preferences(@CurrentUser User user) {
        return ApiResponse.of(preferences.view(user));
    }

    @PutMapping("/preferences")
    public ApiResponse<HomePreferenceService.PrefsView> save(@RequestBody HomePreferenceService.PrefsRequest request,
                                                             @CurrentUser User user) {
        return ApiResponse.of(preferences.save(user, request));
    }

    /** Back to the role's default. */
    @DeleteMapping("/preferences")
    public ApiResponse<HomePreferenceService.PrefsView> reset(@CurrentUser User user) {
        return ApiResponse.of(preferences.reset(user));
    }
}
