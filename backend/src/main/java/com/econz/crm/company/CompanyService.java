package com.econz.crm.company;

import com.econz.crm.common.exception.DuplicateResourceException;
import com.econz.crm.common.exception.RelationshipConflictException;
import com.econz.crm.common.exception.ResourceNotFoundException;
import com.econz.crm.company.dto.CompanyCreateRequest;
import com.econz.crm.company.dto.CompanyResponse;
import com.econz.crm.company.dto.CompanyUpdateRequest;
import com.econz.crm.event.CrmEventType;
import com.econz.crm.outbox.OutboxService;
import com.econz.crm.user.User;
import lombok.RequiredArgsConstructor;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.net.MalformedURLException;
import java.net.URI;
import java.util.UUID;

@Service
@RequiredArgsConstructor
public class CompanyService {

    private final CompanyRepository companyRepository;
    private final JdbcTemplate jdbcTemplate;
    private final OutboxService outboxService;

    // ─── Create ──────────────────────────────────────────────────────────────

    @Transactional
    public CompanyResponse create(CompanyCreateRequest req, User actor) {
        validateUrlIfPresent(req.getWebsite(), "website");
        validateUrlIfPresent(req.getLinkedinCompanyPage(), "linkedinCompanyPage");
        checkDomainDuplicate(req.getDomain(), null);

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
                .createdBy(actor)
                .updatedBy(actor)
                .build();

        CompanyResponse response = CompanyResponse.from(companyRepository.save(company));
        outboxService.appendEvent(
                CrmEventType.COMPANY_CREATED, "COMPANY", response.getId(),
                actor.getId(),
                java.util.Map.of("companyName", response.getCompanyName(),
                        "domain", response.getDomain() != null ? response.getDomain() : ""));
        return response;
    }

    // ─── Read ─────────────────────────────────────────────────────────────────

    @Transactional(readOnly = true)
    public CompanyResponse getById(UUID id) {
        return CompanyResponse.from(findOrThrow(id));
    }

    @Transactional(readOnly = true)
    public Page<CompanyResponse> getAll(String search, String industry, String companyType,
                                        String lifecycleStage, Pageable pageable) {
        return companyRepository.findAllWithFilters(
                blankToNull(search), blankToNull(industry),
                blankToNull(companyType), blankToNull(lifecycleStage),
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
    public void delete(UUID id) {
        findOrThrow(id); // 404 if not exists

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

        companyRepository.deleteById(id);
        outboxService.appendEvent(
                CrmEventType.COMPANY_DELETED, "COMPANY", id, null,
                java.util.Map.of("deletedId", id.toString()));
    }

    // ─── Helpers ──────────────────────────────────────────────────────────────

    public Company findOrThrow(UUID id) {
        return companyRepository.findById(id)
                .orElseThrow(() -> ResourceNotFoundException.of("Company", "id", id));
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
            throw new IllegalArgumentException("Invalid URL for field '" + fieldName + "': " + url);
        }
    }

    private String normalizeDomain(String domain) {
        if (domain == null) return null;
        return domain.trim().toLowerCase();
    }

    private String blankToNull(String s) {
        return (s == null || s.isBlank()) ? null : s;
    }
}
