package com.econz.crm.deal;

import com.econz.crm.common.exception.RelationshipConflictException;
import com.econz.crm.common.exception.ResourceNotFoundException;
import com.econz.crm.company.Company;
import com.econz.crm.company.CompanyService;
import com.econz.crm.contact.Contact;
import com.econz.crm.contact.ContactRepository;
import com.econz.crm.deal.dto.DealCreateRequest;
import com.econz.crm.deal.dto.DealResponse;
import com.econz.crm.deal.dto.DealUpdateRequest;
import com.econz.crm.event.CrmEventType;
import com.econz.crm.outbox.OutboxService;
import com.econz.crm.ownership.OwnershipService;
import com.econz.crm.rbac.RbacService;
import com.econz.crm.user.User;
import com.econz.crm.user.UserRepository;
import lombok.RequiredArgsConstructor;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.util.*;

@Service
@RequiredArgsConstructor
public class DealService {

    private final DealRepository dealRepository;
    private final CompanyService companyService;
    private final ContactRepository contactRepository;
    private final UserRepository userRepository;
    private final OutboxService outboxService;
    private final OwnershipService ownershipService;
    private final RbacService rbacService;

    // ─── Create ───────────────────────────────────────────────────────────────

    @Transactional
    public DealResponse create(DealCreateRequest req, User actor) {
        Company company = companyService.findOrThrow(req.getCompanyId());
        User dealOwner = resolveOwner(req.getDealOwnerId(), actor);

        // Validate all contactIds belong to company
        List<Contact> contacts = resolveAndValidateContacts(req.getContactIds(), company);

        Deal deal = Deal.builder()
                .dealName(req.getDealName().trim())
                .company(company)
                .amount(req.getAmount())
                .pipeline(req.getPipeline())
                .dealStage(req.getDealStage())
                .closeDate(req.getCloseDate())
                .dealOwner(dealOwner)
                .dealType(req.getDealType())
                .topLine(req.getTopLine())
                .bottomLine(req.getBottomLine())
                .currency(req.getCurrency())
                .description(req.getDescription())
                .createdBy(actor)
                .build();

        for (Contact c : contacts) {
            DealContact dc = DealContact.builder()
                    .deal(deal)
                    .contact(c)
                    .id(new DealContactId(deal.getId(), c.getId()))
                    .build();
            deal.getDealContacts().add(dc);
        }

        Deal saved = dealRepository.save(deal); // cascade saves deal_contacts
        ownershipService.recordInitialOwnership("DEAL", saved.getId(), dealOwner, actor);
        DealResponse response = DealResponse.from(saved);
        outboxService.appendEvent(
                CrmEventType.DEAL_CREATED, "DEAL", response.getId(),
                actor.getId(),
                java.util.Map.of("dealName", response.getDealName(),
                        "companyId", response.getCompanyId() != null ? response.getCompanyId().toString() : ""));
        return response;
    }

    // ─── Read ─────────────────────────────────────────────────────────────────

    @Transactional(readOnly = true)
    public DealResponse getById(UUID id, User actor) {
        Deal d = findOrThrow(id);
        return DealResponse.from(d);
    }

    @Transactional(readOnly = true)
    public Page<DealResponse> getAll(String search, UUID companyId, UUID contactId,
                                     String pipeline, String dealStage, String dealType,
                                     UUID ownerId, User actor, Pageable pageable) {
        return dealRepository.findAllWithFilters(
                blankToNull(search), companyId, contactId, blankToNull(pipeline),
                blankToNull(dealStage), blankToNull(dealType), ownerId,
                pageable
        ).map(DealResponse::from);
    }

    @Transactional(readOnly = true)
    public List<DealResponse> getByCompanyId(UUID companyId) {
        companyService.findOrThrow(companyId);
        return dealRepository.findByCompanyId(companyId).stream()
                .map(DealResponse::from).toList();
    }

    @Transactional(readOnly = true)
    public List<DealResponse> getByContactId(UUID contactId) {
        return dealRepository.findByContactId(contactId).stream()
                .map(DealResponse::from).toList();
    }

    // ─── Update ───────────────────────────────────────────────────────────────

    @Transactional
    public DealResponse update(UUID id, DealUpdateRequest req, User actor) {
        Deal deal = findOrThrow(id);

        if (req.getDealName() != null) {
            if (req.getDealName().isBlank()) throw new IllegalArgumentException("Deal name cannot be blank.");
            deal.setDealName(req.getDealName().trim());
        }

        // Determine the effective company (may be changing)
        Company effectiveCompany = deal.getCompany();
        if (req.getCompanyId() != null && !req.getCompanyId().equals(deal.getCompany().getId())) {
            effectiveCompany = companyService.findOrThrow(req.getCompanyId());
        }

        // If contacts are being replaced
        if (req.getContactIds() != null) {
            if (req.getContactIds().isEmpty()) {
                throw new RelationshipConflictException("At least one contact is required.");
            }
            List<Contact> newContacts = resolveAndValidateContacts(req.getContactIds(), effectiveCompany);
            deal.getDealContacts().clear(); // orphanRemoval deletes old rows
            for (Contact c : newContacts) {
                DealContact dc = DealContact.builder()
                        .deal(deal)
                        .contact(c)
                        .id(new DealContactId(deal.getId(), c.getId()))
                        .build();
                deal.getDealContacts().add(dc);
            }
        } else if (req.getCompanyId() != null && !req.getCompanyId().equals(deal.getCompany().getId())) {
            // Company changed but contacts not provided — validate existing contacts still belong to new company
            Company finalEffectiveCompany = effectiveCompany;
            boolean incompatible = deal.getDealContacts().stream()
                    .anyMatch(dc -> !dc.getContact().getCompany().getId().equals(finalEffectiveCompany.getId()));
            if (incompatible) {
                throw new RelationshipConflictException(
                    "Cannot change company: existing contacts do not belong to the new company. " +
                    "Update contactIds at the same time to provide valid contacts for the new company.");
            }
        }

        if (req.getCompanyId() != null) deal.setCompany(effectiveCompany);

        // Scalar field updates
        if (req.getAmount() != null)        deal.setAmount(req.getAmount());
        if (req.getPipeline() != null)      deal.setPipeline(req.getPipeline());
        if (req.getDealStage() != null)     deal.setDealStage(req.getDealStage());
        if (req.getCloseDate() != null)     deal.setCloseDate(req.getCloseDate());
        if (req.getDealType() != null)      deal.setDealType(req.getDealType());
        if (req.getTopLine() != null)       deal.setTopLine(req.getTopLine());
        if (req.getBottomLine() != null)    deal.setBottomLine(req.getBottomLine());
        if (req.getCurrency() != null)      deal.setCurrency(req.getCurrency());
        if (req.getDescription() != null)   deal.setDescription(req.getDescription());
        if (req.getDealOwnerId() != null) {
            User owner = userRepository.findById(req.getDealOwnerId())
                    .orElseThrow(() -> ResourceNotFoundException.of("User", "id", req.getDealOwnerId()));
            deal.setDealOwner(owner);
        }

        deal.setUpdatedBy(actor);

        DealResponse response = DealResponse.from(dealRepository.save(deal));
        outboxService.appendEvent(
                CrmEventType.DEAL_UPDATED, "DEAL", response.getId(),
                actor.getId(),
                java.util.Map.of("dealName", response.getDealName()));
        return response;
    }

    // ─── Delete ───────────────────────────────────────────────────────────────

    @Transactional
    public void delete(UUID id, User actor) {
        Deal deal = findOrThrow(id);
        UUID deletedId = deal.getId();
        dealRepository.delete(deal);
        outboxService.appendEvent(
                CrmEventType.DEAL_DELETED, "DEAL", deletedId, null,
                java.util.Map.of("deletedId", deletedId.toString(),
                        "dealName", deal.getDealName()));
    }

    // ─── Helpers ──────────────────────────────────────────────────────────────

    public Deal findOrThrow(UUID id) {
        return dealRepository.findById(id)
                .orElseThrow(() -> ResourceNotFoundException.of("Deal", "id", id));
    }

    private User resolveOwner(UUID dealOwnerId, User actor) {
        if (dealOwnerId != null) {
            if (dealOwnerId.equals(actor.getId())) {
                return actor;
            }
            rbacService.requirePermission(actor, "deal.assign_owner");
            User explicitOwner = userRepository.findById(dealOwnerId)
                    .orElseThrow(() -> new ResourceNotFoundException("User not found: " + dealOwnerId));
            if (!explicitOwner.isActive()) {
                throw new IllegalStateException("Cannot assign an inactive user as owner: " + explicitOwner.getEmail());
            }
            return explicitOwner;
        }

        return actor;
    }

    private List<Contact> resolveAndValidateContacts(List<UUID> contactIds, Company company) {
        return contactIds.stream().map(contactId -> {
            Contact contact = contactRepository.findById(contactId)
                    .orElseThrow(() -> ResourceNotFoundException.of("Contact", "id", contactId));
            if (!contact.getCompany().getId().equals(company.getId())) {
                throw new RelationshipConflictException(
                    "Contact " + contactId + " does not belong to company " + company.getId() +
                    ". All contacts must belong to the deal's company.");
            }
            return contact;
        }).toList();
    }

    private String blankToNull(String s) {
        return (s == null || s.isBlank()) ? null : s;
    }
}
