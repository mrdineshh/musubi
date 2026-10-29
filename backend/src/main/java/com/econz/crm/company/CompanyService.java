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
import com.econz.crm.view.SavedView;
import com.econz.crm.view.SavedViewAccessService;
import com.econz.crm.view.SavedViewService;
import com.econz.crm.view.ViewFilterExecutor;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.domain.Specification;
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
    private final SavedViewService savedViewService;
    private final SavedViewAccessService savedViewAccessService;
    private final ViewFilterExecutor viewFilterExecutor;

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
                                        String lifecycleStage, String ownerId, String teamId,
                                        UUID viewId, User actor, Pageable pageable) {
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

        // ── If no viewId: existing JPQL path (unchanged) ──────────────────────
        if (viewId == null) {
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

        // ── With viewId: AND view filters into visibility-scoped Specification ─
        SavedView view = savedViewService.findOrThrow(viewId);
        if (!savedViewAccessService.canReadView(actor, view)) {
            throw new ForbiddenException("You do not have access to this view.");
        }

        // Build visibility predicate as a Specification
        final boolean fCanSeeAll = canSeeAll;
        final boolean fCanSeeOwned = canSeeOwned;
        final boolean fCanSeeCreated = canSeeCreated;
        final boolean fCanSeeShared = canSeeShared;
        final boolean fCanSeeTeam = canSeeTeam;
        final UUID actorId = actor.getId();

        Specification<Company> visibilitySpec = (root, query, cb) -> {
            var predicates = new java.util.ArrayList<jakarta.persistence.criteria.Predicate>();
            if (fCanSeeAll) { predicates.add(cb.conjunction()); }
            else {
                var orParts = new java.util.ArrayList<jakarta.persistence.criteria.Predicate>();
                if (fCanSeeOwned) orParts.add(cb.equal(root.get("owner").get("id"), actorId));
                if (fCanSeeCreated) orParts.add(cb.equal(root.get("createdBy").get("id"), actorId));
                if (fCanSeeShared) {
                    var sub = query.subquery(com.econz.crm.sharing.RecordUserShare.class);
                    var rus = sub.from(com.econz.crm.sharing.RecordUserShare.class);
                    sub.select(rus).where(
                        cb.equal(rus.get("objectType"), "COMPANY"),
                        cb.equal(rus.get("recordId"), root.get("id")),
                        cb.equal(rus.get("user").get("id"), actorId)
                    );
                    orParts.add(cb.exists(sub));
                }
                if (fCanSeeTeam) {
                    var sub = query.subquery(com.econz.crm.sharing.RecordTeamAccess.class);
                    var rta = sub.from(com.econz.crm.sharing.RecordTeamAccess.class);
                    var tm = sub.from(com.econz.crm.team.TeamMember.class);
                    sub.select(rta).where(
                        cb.equal(rta.get("objectType"), "COMPANY"),
                        cb.equal(rta.get("recordId"), root.get("id")),
                        cb.equal(tm.get("team").get("id"), rta.get("team").get("id")),
                        cb.equal(tm.get("user").get("id"), actorId),
                        cb.isTrue(rta.get("team").get("isActive"))
                    );
                    orParts.add(cb.exists(sub));
                }
                if (orParts.isEmpty()) return cb.disjunction();
                predicates.add(cb.or(orParts.toArray(new jakarta.persistence.criteria.Predicate[0])));
            }
            return predicates.isEmpty() ? cb.conjunction()
                : cb.and(predicates.toArray(new jakarta.persistence.criteria.Predicate[0]));
        };

        Specification<Company> viewSpec = viewFilterExecutor.buildSpec(view, "COMPANY", actor.getId());

        // Apply additional URL-level filters on top of view filters
        Specification<Company> urlFilterSpec = buildUrlFilterSpec(
                search, industry, companyType, lifecycleStage,
                ownerUuid, filterUnassigned, teamUuid, filterUnassignedTeam);

        return companyRepository.findAll(
                visibilitySpec.and(viewSpec).and(urlFilterSpec), pageable
        ).map(c -> CompanyResponse.from(c, actor, recordAccessService, rbacService));
    }

    /**
     * Builds a Specification for the URL-level filter params (search, industry, etc.)
     * so they can be stacked on top of a view's filter Specification.
     */
    private Specification<Company> buildUrlFilterSpec(
            String search, String industry, String companyType, String lifecycleStage,
            UUID ownerUuid, boolean filterUnassigned, UUID teamUuid, boolean filterUnassignedTeam) {
        return (root, query, cb) -> {
            var preds = new java.util.ArrayList<jakarta.persistence.criteria.Predicate>();
            if (search != null && !search.isBlank()) {
                String pattern = "%" + search.toLowerCase() + "%";
                preds.add(cb.or(
                    cb.like(cb.lower(root.get("companyName")), pattern),
                    cb.like(cb.lower(root.get("domain")), pattern)
                ));
            }
            if (industry != null)     preds.add(cb.equal(root.get("industry"), industry));
            if (companyType != null)  preds.add(cb.equal(root.get("companyType"), companyType));
            if (lifecycleStage != null) preds.add("__none__".equals(lifecycleStage)
                ? cb.or(cb.isNull(root.get("lifecycleStage")), cb.equal(root.get("lifecycleStage"), ""))
                : cb.equal(root.get("lifecycleStage"), lifecycleStage));
            if (filterUnassigned)     preds.add(cb.isNull(root.get("owner")));
            else if (ownerUuid != null) preds.add(cb.equal(root.get("owner").get("id"), ownerUuid));
            if (filterUnassignedTeam) preds.add(cb.isNull(root.get("assignedTeam")));
            else if (teamUuid != null) preds.add(cb.equal(root.get("assignedTeam").get("id"), teamUuid));
            return preds.isEmpty() ? cb.conjunction()
                : cb.and(preds.toArray(new jakarta.persistence.criteria.Predicate[0]));
        };
    }

    @Transactional(readOnly = true)
    public List<Company> getForExport(String search, String industry, String companyType,
                                      String lifecycleStage, String ownerId, String teamId,
                                      UUID viewId, String sort, String direction, User actor) {
        UUID ownerUuid = parseOwnerFilter(ownerId);
        boolean filterUnassigned = "unassigned".equalsIgnoreCase(ownerId);
        UUID teamUuid = parseTeamFilter(teamId);
        boolean filterUnassignedTeam = "unassigned".equalsIgnoreCase(teamId);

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

        final boolean fCanSeeAll = canSeeAll, fCanSeeOwned = canSeeOwned,
            fCanSeeCreated = canSeeCreated, fCanSeeShared = canSeeShared, fCanSeeTeam = canSeeTeam;
        final UUID actorId = actor.getId();

        Specification<Company> visibilitySpec = (root, query, cb) -> {
            var predicates = new java.util.ArrayList<jakarta.persistence.criteria.Predicate>();
            if (fCanSeeAll) { predicates.add(cb.conjunction()); }
            else {
                var orParts = new java.util.ArrayList<jakarta.persistence.criteria.Predicate>();
                if (fCanSeeOwned) orParts.add(cb.equal(root.get("owner").get("id"), actorId));
                if (fCanSeeCreated) orParts.add(cb.equal(root.get("createdBy").get("id"), actorId));
                if (fCanSeeShared) {
                    var sub = query.subquery(com.econz.crm.sharing.RecordUserShare.class);
                    var rus = sub.from(com.econz.crm.sharing.RecordUserShare.class);
                    sub.select(rus).where(
                        cb.equal(rus.get("objectType"), "COMPANY"),
                        cb.equal(rus.get("recordId"), root.get("id")),
                        cb.equal(rus.get("user").get("id"), actorId)
                    );
                    orParts.add(cb.exists(sub));
                }
                if (fCanSeeTeam) {
                    var sub = query.subquery(com.econz.crm.sharing.RecordTeamAccess.class);
                    var rta = sub.from(com.econz.crm.sharing.RecordTeamAccess.class);
                    var tm = sub.from(com.econz.crm.team.TeamMember.class);
                    sub.select(rta).where(
                        cb.equal(rta.get("objectType"), "COMPANY"),
                        cb.equal(rta.get("recordId"), root.get("id")),
                        cb.equal(tm.get("team").get("id"), rta.get("team").get("id")),
                        cb.equal(tm.get("user").get("id"), actorId),
                        cb.isTrue(rta.get("team").get("isActive"))
                    );
                    orParts.add(cb.exists(sub));
                }
                if (orParts.isEmpty()) return cb.disjunction();
                predicates.add(cb.or(orParts.toArray(new jakarta.persistence.criteria.Predicate[0])));
            }
            return predicates.isEmpty() ? cb.conjunction()
                : cb.and(predicates.toArray(new jakarta.persistence.criteria.Predicate[0]));
        };

        Specification<Company> urlFilterSpec = buildUrlFilterSpec(
                search, industry, companyType, lifecycleStage,
                ownerUuid, filterUnassigned, teamUuid, filterUnassignedTeam);

        Specification<Company> combined = visibilitySpec.and(urlFilterSpec);
        if (viewId != null) {
            SavedView view = savedViewService.findOrThrow(viewId);
            if (!savedViewAccessService.canReadView(actor, view)) {
                throw new ForbiddenException("You do not have access to this view.");
            }
            Specification<Company> viewSpec = viewFilterExecutor.buildSpec(view, "COMPANY", actor.getId());
            combined = combined.and(viewSpec);
        }

        org.springframework.data.domain.Sort sortObj = com.econz.crm.common.pagination.PageableUtils.buildSort(sort, direction);
        return companyRepository.findAll(combined, sortObj);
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

    /**
     * Find a company by exact normalized domain.
     * Used by the Chrome extension for domain-based company suggestion.
     * Returns empty if no match — caller decides whether to suggest.
     */
    public Optional<Company> findByDomain(String domain, User actor) {
        if (domain == null || domain.isBlank()) return Optional.empty();
        String normalized = domain.trim().toLowerCase().replaceAll("^www\\.", "");
        return companyRepository.findByDomainIgnoreCase(normalized);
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
