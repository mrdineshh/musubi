package com.econz.crm.notification;

import com.econz.crm.campaign.CampaignRepository;
import com.econz.crm.company.CompanyRepository;
import com.econz.crm.contact.ContactRepository;
import com.econz.crm.deal.DealRepository;
import com.econz.crm.user.User;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.PageRequest;
import org.springframework.data.domain.Sort;
import org.springframework.stereotype.Service;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.TransactionDefinition;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.transaction.support.TransactionSynchronization;
import org.springframework.transaction.support.TransactionSynchronizationManager;
import org.springframework.transaction.support.TransactionTemplate;

import java.time.LocalDateTime;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.stream.Collectors;

/**
 * Creates and serves in-app notifications.
 *
 * {@link #notify} never throws and never joins the caller's transaction: a failed notification must not undo or
 * block the business action that raised it. Called inside a transaction, it waits for the commit, so nobody is told
 * about something that was rolled back.
 */
@Service
@RequiredArgsConstructor
@Slf4j
public class NotificationService {

    private static final int MAX_MESSAGE = 1000;

    private final NotificationRepository notificationRepository;
    private final NotificationPreferenceRepository preferenceRepository;
    private final PlatformTransactionManager txManager;
    private final CompanyRepository companyRepository;
    private final ContactRepository contactRepository;
    private final DealRepository dealRepository;
    private final CampaignRepository campaignRepository;
    private final com.econz.crm.contract.ContractRepository contractRepository;

    /** What to say; who it goes to is a separate argument. */
    public record Draft(NotificationType type, String module, String title, String message, String priority,
                        UUID recordId, String recordLabel, String linkUrl, String dedupeKey) {
        public static Draft of(NotificationType type, String module, String title, String message,
                               UUID recordId, String recordLabel, String linkUrl) {
            return new Draft(type, module, title, message, "NORMAL", recordId, recordLabel, linkUrl, null);
        }
        public Draft withPriority(String p) {
            return new Draft(type, module, title, message, p, recordId, recordLabel, linkUrl, dedupeKey);
        }
        public Draft withDedupe(String key) {
            return new Draft(type, module, title, message, priority, recordId, recordLabel, linkUrl, key);
        }
    }

    public static String linkFor(String objectType, UUID id) {
        if (objectType == null || id == null) return null;
        return switch (objectType.toUpperCase()) {
            case "COMPANY" -> "/companies/" + id;
            case "CONTACT" -> "/contacts/" + id;
            case "DEAL" -> "/deals/" + id;
            case "CAMPAIGN" -> "/campaigns/" + id;
            case "CONTRACT" -> "/contracts/" + id;
            default -> null;
        };
    }

    /** A record's display name, or the object type if it can't be found. */
    @Transactional(readOnly = true)
    public String labelFor(String objectType, UUID id) {
        try {
            return switch (objectType.toUpperCase()) {
                case "COMPANY" -> companyRepository.findById(id).map(c -> c.getCompanyName()).orElse("a company");
                case "CONTACT" -> contactRepository.findById(id)
                        .map(c -> (c.getFirstName() + " " + c.getLastName()).trim()).orElse("a contact");
                case "DEAL" -> dealRepository.findById(id).map(d -> d.getDealName()).orElse("a deal");
                case "CAMPAIGN" -> campaignRepository.findById(id).map(c -> c.getName()).orElse("a campaign");
                case "CONTRACT" -> contractRepository.findById(id).map(c -> c.getContractNumber()).orElse("a contract");
                default -> objectType.toLowerCase();
            };
        } catch (Exception e) {
            return objectType.toLowerCase();
        }
    }

    /** Notify one user. The actor is never notified about their own action. */
    public void notify(User recipient, User actor, Draft draft) {
        if (recipient == null || draft == null) return;
        if (actor != null && actor.getId() != null && actor.getId().equals(recipient.getId())) return;
        if (!recipient.isActive()) return;
        UUID recipientId = recipient.getId();
        String actorName = actor != null ? actor.getDisplayName() : null;

        Runnable insert = () -> {
            try {
                TransactionTemplate tx = new TransactionTemplate(txManager);
                tx.setPropagationBehavior(TransactionDefinition.PROPAGATION_REQUIRES_NEW);
                tx.executeWithoutResult(s -> insertIfWanted(recipientId, actorName, draft));
            } catch (Exception e) {
                log.warn("[Notification] Could not create {} for user {}: {}", draft.type(), recipientId, e.getMessage());
            }
        };

        if (TransactionSynchronizationManager.isSynchronizationActive()) {
            TransactionSynchronizationManager.registerSynchronization(new TransactionSynchronization() {
                @Override public void afterCommit() { insert.run(); }
            });
        } else {
            insert.run();
        }
    }

    private void insertIfWanted(UUID userId, String actorName, Draft d) {
        boolean off = preferenceRepository.findById(new NotificationPreference.Key(userId, d.type().name()))
                .map(p -> !p.isEnabled()).orElse(false);
        if (off) return;
        if (d.dedupeKey() != null && notificationRepository.existsByUserIdAndDedupeKey(userId, d.dedupeKey())) return;

        Notification n = new Notification();
        n.setUserId(userId);
        n.setType(d.type().name());
        n.setModule(d.module() != null ? d.module() : d.type().defaultModule());
        n.setTitle(truncate(d.title(), 255));
        n.setMessage(truncate(d.message(), MAX_MESSAGE));
        n.setPriority(d.priority() != null ? d.priority() : "NORMAL");
        n.setRecordId(d.recordId());
        n.setRecordLabel(truncate(d.recordLabel(), 255));
        n.setLinkUrl(d.linkUrl());
        n.setActorName(actorName);
        n.setDedupeKey(d.dedupeKey());
        notificationRepository.save(n);
    }

    private static String truncate(String s, int max) {
        if (s == null) return null;
        return s.length() <= max ? s : s.substring(0, max - 1) + "…";
    }

    // ── Reading and managing a user's own notifications ──────────────────────

    @Transactional(readOnly = true)
    public Page<Notification> list(UUID userId, boolean unreadOnly, int page, int size) {
        PageRequest pr = PageRequest.of(Math.max(page, 0), Math.min(Math.max(size, 1), 100),
                Sort.by(Sort.Direction.DESC, "createdAt"));
        return unreadOnly ? notificationRepository.findByUserIdAndReadAtIsNull(userId, pr)
                : notificationRepository.findByUserId(userId, pr);
    }

    @Transactional(readOnly = true)
    public long unreadCount(UUID userId) {
        return notificationRepository.countByUserIdAndReadAtIsNull(userId);
    }

    @Transactional
    public void markRead(UUID userId, UUID id) {
        notificationRepository.findByIdAndUserId(id, userId).ifPresent(n -> {
            if (n.getReadAt() == null) n.setReadAt(LocalDateTime.now());
        });
    }

    @Transactional
    public void markAllRead(UUID userId) {
        notificationRepository.markAllRead(userId, LocalDateTime.now());
    }

    @Transactional
    public void delete(UUID userId, UUID id) {
        notificationRepository.findByIdAndUserId(id, userId).ifPresent(notificationRepository::delete);
    }

    @Transactional
    public void deleteAll(UUID userId) {
        notificationRepository.deleteAllForUser(userId);
    }

    // ── Preferences ──────────────────────────────────────────────────────────

    public record PreferenceView(String type, String label, String module, boolean enabled) {}

    @Transactional(readOnly = true)
    public List<PreferenceView> preferences(UUID userId) {
        Map<String, Boolean> saved = preferenceRepository.findByUserId(userId).stream()
                .collect(Collectors.toMap(NotificationPreference::getType, NotificationPreference::isEnabled));
        return java.util.Arrays.stream(NotificationType.values())
                .map(t -> new PreferenceView(t.name(), t.label(), t.defaultModule(), saved.getOrDefault(t.name(), true)))
                .toList();
    }

    @Transactional
    public List<PreferenceView> savePreferences(UUID userId, Map<String, Boolean> changes) {
        changes.forEach((type, enabled) -> {
            try {
                NotificationType.valueOf(type);
            } catch (IllegalArgumentException e) {
                throw new IllegalArgumentException("Unknown notification type: " + type);
            }
            if (enabled == null || enabled) preferenceRepository.deleteById(new NotificationPreference.Key(userId, type));
            else preferenceRepository.save(new NotificationPreference(userId, type, false));
        });
        return preferences(userId);
    }
}
