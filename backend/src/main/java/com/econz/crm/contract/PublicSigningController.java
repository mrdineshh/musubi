package com.econz.crm.contract;

import com.econz.crm.common.response.ApiResponse;
import com.econz.crm.contract.ContractSigningService.PublicInfo;
import com.econz.crm.contract.dto.ContractDtos.SignatureRequest;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.validation.Valid;
import jakarta.validation.constraints.NotNull;
import lombok.RequiredArgsConstructor;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;

import java.util.Map;

/**
 * What the customer's signing page calls. No CRM login: the token in the emailed link identifies the signer, a code
 * emailed to them proves the address, and the session that comes back lets them see the document and sign. See
 * {@link ContractSigningService}.
 */
@RestController
@RequestMapping("/api/v1/public/sign/{token}")
@RequiredArgsConstructor
public class PublicSigningController {

    static final String SESSION_HEADER = "X-Signing-Session";

    private final ContractSigningService signing;

    public record CodeRequest(String code) {}

    public record SignBody(@NotNull @Valid SignatureRequest signature, boolean consent) {}

    @GetMapping
    public ResponseEntity<ApiResponse<PublicInfo>> info(@PathVariable String token) {
        return ResponseEntity.ok(ApiResponse.of(signing.info(token)));
    }

    @PostMapping("/code")
    public ResponseEntity<Void> requestCode(@PathVariable String token) {
        signing.requestCode(token);
        return ResponseEntity.noContent().build();
    }

    @PostMapping("/verify")
    public ResponseEntity<ApiResponse<Map<String, String>>> verify(@PathVariable String token, @RequestBody CodeRequest req) {
        return ResponseEntity.ok(ApiResponse.of(Map.of("session", signing.verifyCode(token, req.code()))));
    }

    @GetMapping("/document")
    public ResponseEntity<byte[]> document(@PathVariable String token, @RequestHeader(value = SESSION_HEADER, required = false) String session) {
        return ResponseEntity.ok()
                .contentType(MediaType.APPLICATION_PDF)
                .header(HttpHeaders.CONTENT_DISPOSITION, "inline; filename=\"contract.pdf\"")
                .header(HttpHeaders.CACHE_CONTROL, "no-store")
                .body(signing.document(token, session));
    }

    @PostMapping("/sign")
    public ResponseEntity<Void> sign(@PathVariable String token, @RequestHeader(value = SESSION_HEADER, required = false) String session,
                                     @RequestBody @Valid SignBody body, HttpServletRequest http) {
        signing.sign(token, session, body.signature(), body.consent(), clientIp(http), http.getHeader("User-Agent"));
        return ResponseEntity.noContent().build();
    }

    private static String clientIp(HttpServletRequest http) {
        String forwarded = http.getHeader("X-Forwarded-For");
        if (forwarded != null && !forwarded.isBlank()) return forwarded.split(",")[0].trim();
        return http.getRemoteAddr();
    }
}
