package com.econz.crm.contact;

import com.econz.crm.common.exception.DuplicateResourceException;
import com.econz.crm.common.exception.RelationshipConflictException;
import com.econz.crm.common.exception.ResourceNotFoundException;
import com.econz.crm.company.Company;
import com.econz.crm.company.CompanyService;
import com.econz.crm.contact.dto.ContactCreateRequest;
import com.econz.crm.contact.dto.ContactResponse;
import com.econz.crm.contact.dto.ContactUpdateRequest;
import com.econz.crm.event.CrmEventType;
import com.econz.crm.outbox.OutboxService;
import com.econz.crm.user.User;
import lombok.RequiredArgsConstructor;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.util.List;
import java.util.UUID;

@Service
@RequiredArgsConstructor
public class ContactService {

    private final ContactRepository contactRepository;
    private final CompanyService companyService;
    private final JdbcTemplate jdbcTemplate;
    private final OutboxService outboxService;

    // ─── Create ──────────────────────────────────────────────────────────────

    @Transactional
    public ContactResponse create(ContactCreateRequest req, User actor) {
        Company company = companyService.findOrThrow(req.getCompanyId());
        checkEmailDuplicate(req.getEmail(), null);

        Contact contact = Contact.builder()
                .firstName(req.getFirstName().trim())
                .lastName(req.getLastName().trim())
                .email(normalizeEmail(req.getEmail()))
                .phone(req.getPhone())
                .mobilePhone(req.getMobilePhone())
                .jobTitle(req.getJobTitle())
                .company(company)
                .lifecycleStage(req.getLifecycleStage())
                .address(req.getAddress())
                .city(req.getCity())
                .stateRegion(req.getStateRegion())
                .country(req.getCountry())
                .postalCode(req.getPostalCode())
                .timeZone(req.getTimeZone())
                .createdBy(actor)
                .updatedBy(actor)
                .build();

        ContactResponse response = ContactResponse.from(contactRepository.save(contact));
        outboxService.appendEvent(
                CrmEventType.CONTACT_CREATED, "CONTACT", response.getId(),
                actor.getId(),
                java.util.Map.of("email", response.getEmail(),
                        "companyId", response.getCompanyId() != null ? response.getCompanyId().toString() : ""));
        return response;
    }

    // ─── Read ─────────────────────────────────────────────────────────────────

    @Transactional(readOnly = true)
    public ContactResponse getById(UUID id) {
        return ContactResponse.from(findOrThrow(id));
    }

    @Transactional(readOnly = true)
    public Page<ContactResponse> getAll(String search, UUID companyId,
                                        String lifecycleStage, Pageable pageable) {
        return contactRepository.findAllWithFilters(
                blankToNull(search), companyId, blankToNull(lifecycleStage), pageable
        ).map(ContactResponse::from);
    }

    @Transactional(readOnly = true)
    public List<ContactResponse> getByCompanyId(UUID companyId) {
        companyService.findOrThrow(companyId); // 404 if company not found
        return contactRepository.findByCompanyId(companyId)
                .stream().map(ContactResponse::from).toList();
    }

    // ─── Update ───────────────────────────────────────────────────────────────

    @Transactional
    public ContactResponse update(UUID id, ContactUpdateRequest req, User actor) {
        Contact contact = findOrThrow(id);

        if (req.getFirstName() != null) {
            if (req.getFirstName().isBlank()) throw new IllegalArgumentException("First name cannot be blank.");
            contact.setFirstName(req.getFirstName().trim());
        }
        if (req.getLastName() != null) {
            if (req.getLastName().isBlank()) throw new IllegalArgumentException("Last name cannot be blank.");
            contact.setLastName(req.getLastName().trim());
        }
        if (req.getEmail() != null) {
            checkEmailDuplicate(req.getEmail(), id);
            contact.setEmail(normalizeEmail(req.getEmail()));
        }
        if (req.getCompanyId() != null && !req.getCompanyId().equals(contact.getCompany().getId())) {
            // Block company change if contact is linked to any deals
            boolean inDeals = isContactInDeals(id);
            if (inDeals) {
                throw new RelationshipConflictException(
                    "Cannot change company: contact is associated with one or more deals. " +
                    "Remove the contact from all deals first.");
            }
            Company newCompany = companyService.findOrThrow(req.getCompanyId());
            contact.setCompany(newCompany);
        }
        if (req.getPhone() != null)          contact.setPhone(req.getPhone());
        if (req.getMobilePhone() != null)    contact.setMobilePhone(req.getMobilePhone());
        if (req.getJobTitle() != null)       contact.setJobTitle(req.getJobTitle());
        if (req.getLifecycleStage() != null) contact.setLifecycleStage(req.getLifecycleStage());
        if (req.getAddress() != null)        contact.setAddress(req.getAddress());
        if (req.getCity() != null)           contact.setCity(req.getCity());
        if (req.getStateRegion() != null)    contact.setStateRegion(req.getStateRegion());
        if (req.getCountry() != null)        contact.setCountry(req.getCountry());
        if (req.getPostalCode() != null)     contact.setPostalCode(req.getPostalCode());
        if (req.getTimeZone() != null)       contact.setTimeZone(req.getTimeZone());

        contact.setUpdatedBy(actor);

        ContactResponse response = ContactResponse.from(contactRepository.save(contact));
        outboxService.appendEvent(
                CrmEventType.CONTACT_UPDATED, "CONTACT", response.getId(),
                actor.getId(),
                java.util.Map.of("email", response.getEmail()));
        return response;
    }

    // ─── Delete ───────────────────────────────────────────────────────────────

    @Transactional
    public void delete(UUID id) {
        findOrThrow(id);

        if (isContactInDeals(id)) {
            throw new RelationshipConflictException(
                "Cannot delete contact: it is associated with one or more deals. " +
                "Remove the contact from all deals first.");
        }

        contactRepository.deleteById(id);
        outboxService.appendEvent(
                CrmEventType.CONTACT_DELETED, "CONTACT", id, null,
                java.util.Map.of("deletedId", id.toString()));
    }

    // ─── Helpers ──────────────────────────────────────────────────────────────

    public Contact findOrThrow(UUID id) {
        return contactRepository.findById(id)
                .orElseThrow(() -> ResourceNotFoundException.of("Contact", "id", id));
    }

    private void checkEmailDuplicate(String email, UUID excludeId) {
        String normalized = normalizeEmail(email);
        boolean exists = (excludeId == null)
                ? contactRepository.existsByEmailIgnoreCase(normalized)
                : contactRepository.existsByEmailIgnoreCaseAndIdNot(normalized, excludeId);
        if (exists) {
            throw new DuplicateResourceException(
                "A contact with email '" + normalized + "' already exists.");
        }
    }

    private boolean isContactInDeals(UUID contactId) {
        Integer count = jdbcTemplate.queryForObject(
            "SELECT COUNT(*) FROM deal_contacts WHERE contact_id = ?", Integer.class, contactId);
        return count != null && count > 0;
    }

    private String normalizeEmail(String email) {
        return email == null ? null : email.trim().toLowerCase();
    }

    private String blankToNull(String s) {
        return (s == null || s.isBlank()) ? null : s;
    }
}
