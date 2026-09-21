package com.econz.crm.dashboard;

import com.econz.crm.auth.CurrentUser;
import com.econz.crm.common.response.ApiResponse;
import com.econz.crm.dashboard.dto.DashboardResponse;
import com.econz.crm.user.User;
import lombok.RequiredArgsConstructor;
import org.springframework.format.annotation.DateTimeFormat;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

import java.time.LocalDate;

@RestController
@RequestMapping("/api/v1/dashboard")
@RequiredArgsConstructor
public class DashboardController {

    private final DashboardService dashboardService;

    @GetMapping
    public ApiResponse<DashboardResponse> getDashboard(
            @RequestParam(required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate from,
            @RequestParam(required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate to,
            @CurrentUser User currentUser) {
        DashboardResponse data = dashboardService.getDashboardData(from, to, currentUser);
        return ApiResponse.of(data);
    }
}
