package com.econz.crm.company;

import com.econz.crm.common.exception.DuplicateResourceException;
import com.econz.crm.common.exception.RelationshipConflictException;
import com.econz.crm.common.exception.ResourceNotFoundException;
import com.econz.crm.company.dto.CompanyCreateRequest;
import com.econz.crm.company.dto.CompanyResponse;
import com.econz.crm.company.dto.CompanyUpdateRequest;
import com.econz.crm.event.CrmEventType;
import com.econz.crm.outbox.OutboxService;
import com.econz.crm.ownership.OwnershipService;
import com.econz.crm.rbac.RbacService;
import com.econz.crm.user.User;
import com.econz.crm.user.UserRepository;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.net.MalformedURLException;
import java.net.URI;
import java.util.*;

@Service
@RequiredArgsConstructor
@Slf4j
public class CompanyService {

    private final CompanyRepository companyRepository;
    private final JdbcTemplate jdbcTemplate;
    private final OutboxService outboxService;
    private final OwnershipService ownershipService;
    private final UserRepository userRepository;
    private final RbacService rbacService;

    // ─── Create ──────────────────────────────────────────────────────────────

    @Transactional
    public CompanyResponse create(CompanyCreateRequest req, User actor) {
        validateUrlIfPresent(req.getWebsite(), "website");
        validateUrlIfPresent(req.getLinkedinCompanyPage(), "linkedinCompanyPage");
        checkDomainDuplicate(req.getDomain(), null);

        // Resolve owner: explicit selection > default to actor
        User owner = resolveOwner(req.getOwnerId(), actor);

        Company company = Company.builder()
                .companyName(req.getCompanyName().trim())
                .domain(normalizeDomain(req.getDomain()))
                .website(req.getWebsite())
                .industry(req.getIndustry())
                .numberOfEmployees(req.getNumberOfEmployees())
                .annualRevenue(req.getAnnualRevenue())
                .phone(req.getPhone())
                .address(req.getAddress())
                .city(req.getCity())
                .stateRegion(req.getStateRegion())
                .countryRegion(req.getCountryRegion())
                .postalCode(req.getPostalCode())
                .companyType(req.getCompanyType())
                .lifecycleStage(req.getLifecycleStage())
                .description(req.getDescription())
                .linkedinCompanyPage(req.getLinkedinCompanyPage())
                .lastContacted(req.getLastContacted())
                .owner(owner)
                .createdBy(actor)
                .updatedBy(actor)
                .build();

        Company saved = companyRepository.save(company);
        // Record initial ownership in history
        ownershipService.recordInitialOwnership("COMPANY", saved.getId(), owner, actor);
        CompanyResponse response = CompanyResponse.from(saved);
        outboxService.appendEvent(
                CrmEventType.COMPANY_CREATED, "COMPANY", response.getId(),
                actor.getId(),
                java.util.Map.of("companyName", response.getCompanyName(),
                        "domain", response.getDomain() != null ? response.getDomain() : ""));
        return response;
    }

    // ─── Read ─────────────────────────────────────────────────────────────────

    @Transactional(readOnly = true)
    public CompanyResponse getById(UUID id, User actor) {
        Company c = findOrThrow(id);
        return CompanyResponse.from(c);
    }

    @Transactional(readOnly = true)
    public Page<CompanyResponse> getAll(String search, String industry, String companyType,
                                        String lifecycleStage, String ownerId, User actor, Pageable pageable) {
        UUID ownerUuid = parseOwnerFilter(ownerId);
        boolean filterUnassigned = "unassigned".equalsIgnoreCase(ownerId);

        return companyRepository.findAllWithFilters(
                blankToNull(search), blankToNull(industry),
                blankToNull(companyType), blankToNull(lifecycleStage),
                ownerUuid, filterUnassigned,
                pageable
        ).map(CompanyResponse::from);
    }

    // ─── Update ───────────────────────────────────────────────────────────────

    @Transactional
    public CompanyResponse update(UUID id, CompanyUpdateRequest req, User actor) {
        Company company = findOrThrow(id);

        if (req.getCompanyName() != null) {
            if (req.getCompanyName().isBlank()) {
                throw new IllegalArgumentException("Company name cannot be blank.");
            }
            company.setCompanyName(req.getCompanyName().trim());
        }
        if (req.getDomain() != null) {
            checkDomainDuplicate(req.getDomain(), id);
            company.setDomain(normalizeDomain(req.getDomain()));
        }
        if (req.getWebsite() != null) {
            validateUrlIfPresent(req.getWebsite(), "website");
            company.setWebsite(req.getWebsite());
        }
        if (req.getLinkedinCompanyPage() != null) {
            validateUrlIfPresent(req.getLinkedinCompanyPage(), "linkedinCompanyPage");
            company.setLinkedinCompanyPage(req.getLinkedinCompanyPage());
        }
        if (req.getIndustry() != null)          company.setIndustry(req.getIndustry());
        if (req.getNumberOfEmployees() != null)  company.setNumberOfEmployees(req.getNumberOfEmployees());
        if (req.getAnnualRevenue() != null)      company.setAnnualRevenue(req.getAnnualRevenue());
        if (req.getPhone() != null)              company.setPhone(req.getPhone());
        if (req.getAddress() != null)            company.setAddress(req.getAddress());
        if (req.getCity() != null)               company.setCity(req.getCity());
        if (req.getStateRegion() != null)        company.setStateRegion(req.getStateRegion());
        if (req.getCountryRegion() != null)      company.setCountryRegion(req.getCountryRegion());
        if (req.getPostalCode() != null)         company.setPostalCode(req.getPostalCode());
        if (req.getCompanyType() != null)        company.setCompanyType(req.getCompanyType());
        if (req.getLifecycleStage() != null)     company.setLifecycleStage(req.getLifecycleStage());
        if (req.getDescription() != null)        company.setDescription(req.getDescription());
        if (req.getLastContacted() != null)      company.setLastContacted(req.getLastContacted());

        company.setUpdatedBy(actor);

        CompanyResponse response = CompanyResponse.from(companyRepository.save(company));
        outboxService.appendEvent(
                CrmEventType.COMPANY_UPDATED, "COMPANY", response.getId(),
                actor.getId(),
                java.util.Map.of("companyName", response.getCompanyName()));
        return response;
    }

    // ─── Delete ───────────────────────────────────────────────────────────────

    @Transactional
    public void delete(UUID id, User actor) {
        Company company = findOrThrow(id);

        // Block deletion if contacts reference this company
        Integer contactCount = jdbcTemplate.queryForObject(
                "SELECT COUNT(*) FROM contacts WHERE company_id = ?", Integer.class, id);
        if (contactCount != null && contactCount > 0) {
            throw new RelationshipConflictException(
                    "Cannot delete company: it has " + contactCount + " associated contact(s). Remove them first.");
        }

        // Block deletion if deals reference this company
        Integer dealCount = jdbcTemplate.queryForObject(
                "SELECT COUNT(*) FROM deals WHERE company_id = ?", Integer.class, id);
        if (dealCount != null && dealCount > 0) {
            throw new RelationshipConflictException(
                    "Cannot delete company: it has " + dealCount + " associated deal(s). Remove them first.");
        }

        companyRepository.delete(company);
        outboxService.appendEvent(
                CrmEventType.COMPANY_DELETED, "COMPANY", id,
                actor.getId(),
                java.util.Map.of("deletedId", id.toString()));
    }

    // ─── Helpers ──────────────────────────────────────────────────────────────

    public Company findOrThrow(UUID id) {
        return companyRepository.findById(id)
                .orElseThrow(() -> ResourceNotFoundException.of("Company", "id", id));
    }

    private User resolveOwner(UUID ownerId, User actor) {
        if (ownerId != null) {
            if (ownerId.equals(actor.getId())) {
                return actor;
            }
            rbacService.requirePermission(actor, "company.assign_owner");
            User explicitOwner = userRepository.findById(ownerId)
                    .orElseThrow(() -> new ResourceNotFoundException("User not found: " + ownerId));
            if (!explicitOwner.isActive()) {
                throw new IllegalStateException("Cannot assign an inactive user as owner: " + explicitOwner.getEmail());
            }
            return explicitOwner;
        }

        return actor;
    }

    private UUID parseOwnerFilter(String ownerId) {
        if (ownerId == null || ownerId.isBlank() || "unassigned".equalsIgnoreCase(ownerId)) return null;
        try { return UUID.fromString(ownerId); } catch (IllegalArgumentException e) { return null; }
    }

    private void checkDomainDuplicate(String domain, UUID excludeId) {
        if (domain == null || domain.isBlank()) return;
        String normalized = normalizeDomain(domain);
        boolean exists = (excludeId == null)
                ? companyRepository.existsByDomainIgnoreCase(normalized)
                : companyRepository.existsByDomainIgnoreCaseAndIdNot(normalized, excludeId);
        if (exists) {
            throw new DuplicateResourceException(
                    "A company with domain '" + normalized + "' already exists.");
        }
    }

    private void validateUrlIfPresent(String url, String fieldName) {
        if (url == null || url.isBlank()) return;
        try {
            URI.create(url).toURL();
        } catch (MalformedURLException | IllegalArgumentException e) {
            throw new IllegalArgumentException("Invalid URL format for " + fieldName + ": " + url);
        }
    }

    private String normalizeDomain(String domain) {
        if (domain == null || domain.isBlank()) return null;
        return domain.trim().toLowerCase()
                .replaceFirst("^https?://", "")
                .replaceFirst("^www\\.", "")
                .replaceAll("/.*$", "");
    }

    private String blankToNull(String s) {
        return (s == null || s.isBlank()) ? null : s;
    }
}
