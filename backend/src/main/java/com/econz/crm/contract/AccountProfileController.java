package com.econz.crm.contract;

import com.econz.crm.auth.CurrentUser;
import com.econz.crm.common.response.ApiResponse;
import com.econz.crm.contract.dto.ContractDtos.*;
import com.econz.crm.user.User;
import jakarta.validation.Valid;
import lombok.RequiredArgsConstructor;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;

import java.util.UUID;

/** A company's legal and tax profile and Econz account team. */
@RestController
@RequestMapping("/api/v1/companies/{companyId}")
@RequiredArgsConstructor
public class AccountProfileController {

    private final AccountProfileService service;

    @GetMapping("/account-profile")
    public ResponseEntity<ApiResponse<AccountProfileView>> get(@PathVariable UUID companyId, @CurrentUser User user) {
        return ResponseEntity.ok(ApiResponse.of(service.get(companyId, user)));
    }

    @PutMapping("/account-profile")
    public ResponseEntity<ApiResponse<AccountProfileView>> save(@PathVariable UUID companyId,
                                                                @RequestBody @Valid AccountProfileRequest req,
                                                                @CurrentUser User user) {
        return ResponseEntity.ok(ApiResponse.of(service.save(companyId, req, user)));
    }

    @PostMapping("/domains")
    public ResponseEntity<ApiResponse<AccountProfileView>> addDomain(@PathVariable UUID companyId,
                                                                     @RequestBody @Valid DomainRequest req,
                                                                     @CurrentUser User user) {
        return ResponseEntity.ok(ApiResponse.of(service.addDomain(companyId, req.domain(), user)));
    }

    @PutMapping("/domains/{domainId}/status")
    public ResponseEntity<ApiResponse<AccountProfileView>> setDomainStatus(@PathVariable UUID companyId, @PathVariable UUID domainId,
                                                                           @RequestBody @Valid DomainStatusRequest req,
                                                                           @CurrentUser User user) {
        return ResponseEntity.ok(ApiResponse.of(service.setDomainStatus(companyId, domainId, req.status(), req.reason(), user)));
    }

    /** What marking the domain as lost would do, so the person can confirm knowing it. */
    @GetMapping("/domains/{domainId}/loss-impact")
    public ResponseEntity<ApiResponse<LossImpact>> lossImpact(@PathVariable UUID companyId, @PathVariable UUID domainId, @CurrentUser User user) {
        return ResponseEntity.ok(ApiResponse.of(service.lossImpact(companyId, domainId, user)));
    }

    @DeleteMapping("/domains/{domainId}")
    public ResponseEntity<ApiResponse<AccountProfileView>> removeDomain(@PathVariable UUID companyId, @PathVariable UUID domainId,
                                                                        @CurrentUser User user) {
        return ResponseEntity.ok(ApiResponse.of(service.removeDomain(companyId, domainId, user)));
    }

    @PutMapping("/account-team")
    public ResponseEntity<ApiResponse<AccountProfileView>> saveTeam(@PathVariable UUID companyId,
                                                                    @RequestBody AccountTeamRequest req,
                                                                    @CurrentUser User user) {
        return ResponseEntity.ok(ApiResponse.of(service.saveTeam(companyId, req, user)));
    }
}
