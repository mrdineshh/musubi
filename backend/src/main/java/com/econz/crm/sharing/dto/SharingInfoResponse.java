package com.econz.crm.sharing.dto;

import java.util.List;

public record SharingInfoResponse(
        List<TeamAccessSummary> teams,
        List<UserShareSummary> users
) {}
