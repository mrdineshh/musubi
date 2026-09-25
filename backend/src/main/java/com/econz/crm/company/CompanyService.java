package com.econz.crm.company;

import com.econz.crm.access.RecordAccessService;
import com.econz.crm.audit.AuditLogService;
import com.econz.crm.common.exception.DuplicateResourceException;
import com.econz.crm.common.exception.ForbiddenException;
import com.econz.crm.common.exception.RelationshipConflictException;
import com.econz.crm.common.exception.ResourceNotFoundException;
import com.econz.crm.company.dto.CompanyCreateRequest;
import com.econz.crm.company.dto.CompanyResponse;
import com.econz.crm.company.dto.CompanyUpdateRequest;
import com.econz.crm.event.CrmEventType;
import com.econz.crm.outbox.OutboxService;
import com.econz.crm.ownership.OwnershipService;
import com.econz.crm.rbac.RbacService;
import com.econz.crm.team.Team;
import com.econz.crm.team.TeamMemberRepository;
import com.econz.crm.team.TeamRepository;
import com.econz.crm.user.User;
import com.econz.crm.user.UserRepository;
import com.econz.crm.user.UserVisibilityConfig;
import com.econz.crm.user.UserVisibilityConfigRepository;
import com.econz.crm.user.UserVisibilityService;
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
    private final TeamRepository teamRepository;
    private final TeamMemberRepository teamMemberRepository;
    private final JdbcTemplate jdbcTemplate;
    private final OutboxService outboxService;
    private final OwnershipService ownershipService;
    private final UserRepository userRepository;
    private final RbacService rbacService;
    private final RecordAccessService recordAccessService;
    private final UserVisibilityConfigRepository visibilityConfigRepository;
    private final UserVisibilityService visibilityService;
    private final AuditLogService auditLogService;

    // ─── Create ──────────────────────────────────────────────────────────────

    @Transactional
    public CompanyResponse create(CompanyCreateRequest req, User actor) {
        validateUrlIfPresent(req.getWebsite(), "website");
        validateUrlIfPresent(req.getLinkedinCompanyPage(), "linkedinCompanyPage");
        checkDomainDuplicate(req.getDomain(), null);

        // Resolve owner: explicit selection > default to actor
        User owner = resolveOwner(req.getOwnerId(), actor);
        Team assignedTeam = resolveAssignedTeam(req.getAssignedTeamId(), actor);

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
                .assignedTeam(assignedTeam)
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
        auditLogService.log(actor, "COMPANY_CREATED", "COMPANY", saved.getId(),
                "Company created: " + saved.getCompanyName(),
                null,
                java.util.Map.of("companyName", saved.getCompanyName(),
                        "domain", saved.getDomain() != null ? saved.getDomain() : "",
                        "ownerId", owner.getId().toString()),
                null);
        return response;
    }

    // ─── Read ─────────────────────────────────────────────────────────────────

    @Transactional(readOnly = true)
    public CompanyResponse getById(UUID id, User actor) {
        Company c = findOrThrow(id);
        // Enforce visibility: non-admins must pass access check
        if (!rbacService.isAdmin(actor) && !recordAccessService.canViewCompany(actor, c)) {
            throw new ForbiddenException("You do not have access to this company.");
        }
        return CompanyResponse.from(c, actor, recordAccessService, rbacService);
    }

    @Transactional(readOnly = true)
    public Page<CompanyResponse> getAll(String search, String industry, String companyType,
                                        String lifecycleStage, String ownerId, String teamId, User actor, Pageable pageable) {
        UUID ownerUuid = parseOwnerFilter(ownerId);
        boolean filterUnassigned = "unassigned".equalsIgnoreCase(ownerId);
        UUID teamUuid = parseTeamFilter(teamId);
        boolean filterUnassignedTeam = "unassigned".equalsIgnoreCase(teamId);

        // Resolve visibility flags — Admin/Super Admin always bypass with canSeeAll=true
        boolean canSeeAll, canSeeOwned, canSeeCreated, canSeeShared, canSeeTeam;
        if (rbacService.isAdmin(actor)) {
            canSeeAll = true; canSeeOwned = true; canSeeCreated = true;
            canSeeShared = true; canSeeTeam = true;
        } else {
            UserVisibilityConfig cfg = visibilityConfigRepository.findByUserId(actor.getId())
                    .orElse(visibilityService.buildDefaultConfig(actor));
            canSeeAll = cfg.isCanSeeAll();
            canSeeOwned = cfg.isCanSeeOwned();
            canSeeCreated = cfg.isCanSeeCreated();
            canSeeShared = cfg.isCanSeeShared();
            canSeeTeam = cfg.isCanSeeTeam();
        }

        return companyRepository.findAllVisibilityScoped(
                actor.getId(),
                canSeeAll, canSeeOwned, canSeeCreated, canSeeShared, canSeeTeam,
                blankToNull(search), blankToNull(industry),
                blankToNull(companyType), blankToNull(lifecycleStage),
                ownerUuid, filterUnassigned,
                teamUuid, filterUnassignedTeam,
                pageable
        ).map(c -> CompanyResponse.from(c, actor, recordAccessService, rbacService));
    }

    // ─── Update ───────────────────────────────────────────────────────────────

    @Transactional
    public CompanyResponse update(UUID id, CompanyUpdateRequest req, User actor) {
        Company company = findOrThrow(id);

        // Enforce edit access — non-admins must have edit path via ownership/sharing/team
        if (!rbacService.isAdmin(actor) && !recordAccessService.canEditCompany(actor, company)) {
            throw new ForbiddenException("You do not have permission to edit this company.");
        }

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

        // Team assignment: Sales Representatives cannot change team — skip silently
        if (!rbacService.isSalesRepresentative(actor)) {
            if (Boolean.TRUE.equals(req.getUnassignTeam())) {
                company.setAssignedTeam(null);
            } else if (req.getAssignedTeamId() != null) {
                company.setAssignedTeam(resolveAssignedTeam(req.getAssignedTeamId(), actor));
            }
        }

        company.setUpdatedBy(actor);

        Company updatedCompany = companyRepository.save(company);
        CompanyResponse response = CompanyResponse.from(updatedCompany);
        outboxService.appendEvent(
                CrmEventType.COMPANY_UPDATED, "COMPANY", response.getId(),
                actor.getId(),
                java.util.Map.of("companyName", response.getCompanyName()));
        auditLogService.log(actor, "COMPANY_UPDATED", "COMPANY", id,
                "Company updated: " + updatedCompany.getCompanyName(),
                null, null, null);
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

        String companyName = company.getCompanyName();
        companyRepository.delete(company);
        outboxService.appendEvent(
                CrmEventType.COMPANY_DELETED, "COMPANY", id,
                actor.getId(),
                java.util.Map.of("deletedId", id.toString()));
        auditLogService.log(actor, "COMPANY_DELETED", "COMPANY", id,
                "Company deleted: " + companyName,
                java.util.Map.of("id", id.toString(), "name", companyName),
                null, null);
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
            // Gap 3: SALES_MANAGER can only assign ownership to members of their managed teams
            if (rbacService.isSalesManager(actor)) {
                boolean isManagedTeamMember = teamRepository
                        .findActiveByManagerId(actor.getId(), null)
                        .stream()
                        .anyMatch(t -> teamMemberRepository.existsByTeamIdAndUserId(t.getId(), explicitOwner.getId()));
                if (!isManagedTeamMember) {
                    throw new ForbiddenException(
                            "As a Sales Manager, you can only assign ownership to members of your managed teams.");
                }
            }
            return explicitOwner;
        }

        return actor;
    }

    private UUID parseOwnerFilter(String ownerId) {
        if (ownerId == null || ownerId.isBlank() || "unassigned".equalsIgnoreCase(ownerId)) return null;
        try { return UUID.fromString(ownerId); } catch (IllegalArgumentException e) { return null; }
    }

    private UUID parseTeamFilter(String teamId) {
        if (teamId == null || teamId.isBlank() || "unassigned".equalsIgnoreCase(teamId)) return null;
        try { return UUID.fromString(teamId); } catch (IllegalArgumentException e) { return null; }
    }

    private Team resolveAssignedTeam(UUID teamId, User actor) {
        if (teamId == null) return null;
        // Gap 1: SALES_REPRESENTATIVE cannot assign records to any team
        if (rbacService.isSalesRepresentative(actor)) {
            throw new ForbiddenException("Sales representatives cannot assign records to teams.");
        }
        Team team = teamRepository.findById(teamId)
                .orElseThrow(() -> new ResourceNotFoundException("Team not found: " + teamId));
        if (!team.isActive()) {
            throw new IllegalStateException("Cannot assign an inactive team: " + team.getName());
        }
        if (rbacService.isSalesManager(actor) && !team.getManager().getId().equals(actor.getId())) {
            throw new ForbiddenException("You can only assign records to teams you manage.");
        }
        return team;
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
