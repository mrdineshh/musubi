package com.econz.crm.user.signature;

import com.econz.crm.auth.CurrentUser;
import com.econz.crm.common.response.ApiResponse;
import com.econz.crm.user.User;
import com.econz.crm.user.signature.dto.UserSignatureCreateRequest;
import com.econz.crm.user.signature.dto.UserSignatureDto;
import com.econz.crm.user.signature.dto.UserSignatureUpdateRequest;
import jakarta.validation.Valid;
import lombok.RequiredArgsConstructor;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;

import java.util.List;
import java.util.UUID;

@RestController
@RequestMapping("/api/v1/users/me/signatures")
@RequiredArgsConstructor
public class UserSignatureController {

    private final UserSignatureService userSignatureService;

    @GetMapping
    public ApiResponse<List<UserSignatureDto>> listSignatures(@CurrentUser User currentUser) {
        List<UserSignatureDto> signatures = userSignatureService.getSignaturesForUser(currentUser);
        return ApiResponse.of(signatures);
    }

    @GetMapping("/default")
    public ApiResponse<UserSignatureDto> getDefaultSignature(@CurrentUser User currentUser) {
        UserSignatureDto defaultSig = userSignatureService.getDefaultSignatureForUser(currentUser).orElse(null);
        return ApiResponse.of(defaultSig);
    }

    @GetMapping("/{id}")
    public ApiResponse<UserSignatureDto> getSignature(
            @PathVariable UUID id,
            @CurrentUser User currentUser) {
        UserSignatureDto sig = userSignatureService.getSignatureById(id, currentUser);
        return ApiResponse.of(sig);
    }

    @PostMapping
    public ResponseEntity<ApiResponse<UserSignatureDto>> createSignature(
            @Valid @RequestBody UserSignatureCreateRequest req,
            @CurrentUser User currentUser) {
        UserSignatureDto created = userSignatureService.createSignature(req, currentUser);
        return ResponseEntity.status(HttpStatus.CREATED).body(ApiResponse.of(created));
    }

    @PutMapping("/{id}")
    public ApiResponse<UserSignatureDto> updateSignature(
            @PathVariable UUID id,
            @Valid @RequestBody UserSignatureUpdateRequest req,
            @CurrentUser User currentUser) {
        UserSignatureDto updated = userSignatureService.updateSignature(id, req, currentUser);
        return ApiResponse.of(updated);
    }

    @PutMapping("/{id}/default")
    public ApiResponse<UserSignatureDto> setDefaultSignature(
            @PathVariable UUID id,
            @CurrentUser User currentUser) {
        UserSignatureDto updated = userSignatureService.setDefaultSignature(id, currentUser);
        return ApiResponse.of(updated);
    }

    @DeleteMapping("/{id}")
    public ApiResponse<Void> deleteSignature(
            @PathVariable UUID id,
            @CurrentUser User currentUser) {
        userSignatureService.deleteSignature(id, currentUser);
        return ApiResponse.of(null);
    }
}
