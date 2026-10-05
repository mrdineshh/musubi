package com.econz.crm.user.signature;

import com.econz.crm.common.exception.ResourceNotFoundException;
import com.econz.crm.common.service.HtmlSanitizerService;
import com.econz.crm.user.User;
import com.econz.crm.user.signature.dto.UserSignatureCreateRequest;
import com.econz.crm.user.signature.dto.UserSignatureDto;
import com.econz.crm.user.signature.dto.UserSignatureUpdateRequest;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.LocalDateTime;
import java.util.List;
import java.util.Optional;
import java.util.UUID;

@Slf4j
@Service
@RequiredArgsConstructor
public class UserSignatureService {

    private final UserSignatureRepository userSignatureRepository;
    private final HtmlSanitizerService htmlSanitizerService;

    @Transactional(readOnly = true)
    public List<UserSignatureDto> getSignaturesForUser(User user) {
        return userSignatureRepository.findByUserIdOrderByCreatedAtDesc(user.getId())
                .stream()
                .map(UserSignatureDto::from)
                .toList();
    }

    @Transactional(readOnly = true)
    public Optional<UserSignatureDto> getDefaultSignatureForUser(User user) {
        return userSignatureRepository.findByUserIdAndIsDefaultTrue(user.getId())
                .map(UserSignatureDto::from);
    }

    @Transactional(readOnly = true)
    public UserSignatureDto getSignatureById(UUID id, User user) {
        UserSignature signature = userSignatureRepository.findByIdAndUserId(id, user.getId())
                .orElseThrow(() -> ResourceNotFoundException.of("UserSignature", "id", id));
        return UserSignatureDto.from(signature);
    }

    @Transactional
    public UserSignatureDto createSignature(UserSignatureCreateRequest req, User user) {
        boolean shouldBeDefault = Boolean.TRUE.equals(req.getIsDefault());

        // If this is the user's first signature, automatically make it default
        List<UserSignature> existing = userSignatureRepository.findByUserIdOrderByCreatedAtDesc(user.getId());
        if (existing.isEmpty()) {
            shouldBeDefault = true;
        }

        if (shouldBeDefault) {
            userSignatureRepository.clearDefaultsForUser(user.getId());
        }

        String sanitizedHtml = htmlSanitizerService.sanitize(req.getHtmlContent());

        UserSignature signature = UserSignature.builder()
                .user(user)
                .name(req.getName().trim())
                .htmlContent(sanitizedHtml)
                .isDefault(shouldBeDefault)
                .createdAt(LocalDateTime.now())
                .updatedAt(LocalDateTime.now())
                .build();

        UserSignature saved = userSignatureRepository.save(signature);
        log.info("[UserSignatureService] Created signature id={} name='{}' default={} for userId={}",
                saved.getId(), saved.getName(), saved.isDefault(), user.getId());
        return UserSignatureDto.from(saved);
    }

    @Transactional
    public UserSignatureDto updateSignature(UUID id, UserSignatureUpdateRequest req, User user) {
        UserSignature signature = userSignatureRepository.findByIdAndUserId(id, user.getId())
                .orElseThrow(() -> ResourceNotFoundException.of("UserSignature", "id", id));

        if (req.getName() != null && !req.getName().isBlank()) {
            signature.setName(req.getName().trim());
        }

        if (req.getHtmlContent() != null) {
            String sanitized = htmlSanitizerService.sanitize(req.getHtmlContent());
            signature.setHtmlContent(sanitized);
        }

        if (req.getIsDefault() != null) {
            if (Boolean.TRUE.equals(req.getIsDefault())) {
                userSignatureRepository.clearDefaultsForUser(user.getId());
                signature.setDefault(true);
            } else {
                signature.setDefault(false);
            }
        }

        signature.setUpdatedAt(LocalDateTime.now());
        UserSignature updated = userSignatureRepository.save(signature);
        log.info("[UserSignatureService] Updated signature id={} for userId={}", updated.getId(), user.getId());
        return UserSignatureDto.from(updated);
    }

    @Transactional
    public UserSignatureDto setDefaultSignature(UUID id, User user) {
        UserSignature signature = userSignatureRepository.findByIdAndUserId(id, user.getId())
                .orElseThrow(() -> ResourceNotFoundException.of("UserSignature", "id", id));

        userSignatureRepository.clearDefaultsForUser(user.getId());
        signature.setDefault(true);
        signature.setUpdatedAt(LocalDateTime.now());
        UserSignature updated = userSignatureRepository.save(signature);
        log.info("[UserSignatureService] Set signature id={} as default for userId={}", id, user.getId());
        return UserSignatureDto.from(updated);
    }

    @Transactional
    public void deleteSignature(UUID id, User user) {
        UserSignature signature = userSignatureRepository.findByIdAndUserId(id, user.getId())
                .orElseThrow(() -> ResourceNotFoundException.of("UserSignature", "id", id));

        boolean wasDefault = signature.isDefault();
        userSignatureRepository.delete(signature);
        log.info("[UserSignatureService] Deleted signature id={} for userId={}", id, user.getId());

        // If the deleted signature was default, make the most recent remaining one default if available
        if (wasDefault) {
            List<UserSignature> remaining = userSignatureRepository.findByUserIdOrderByCreatedAtDesc(user.getId());
            if (!remaining.isEmpty()) {
                UserSignature newDefault = remaining.get(0);
                newDefault.setDefault(true);
                userSignatureRepository.save(newDefault);
                log.info("[UserSignatureService] Assigned new default signature id={} for userId={}", newDefault.getId(), user.getId());
            }
        }
    }
}
