package com.econz.crm.property;

import com.econz.crm.access.RecordAccessService;
import com.econz.crm.audit.AuditLogService;
import com.econz.crm.common.exception.ForbiddenException;
import com.econz.crm.common.exception.ResourceNotFoundException;
import com.econz.crm.company.Company;
import com.econz.crm.company.CompanyRepository;
import com.econz.crm.contact.ContactRepository;
import com.econz.crm.deal.Deal;
import com.econz.crm.deal.DealRepository;
import com.econz.crm.property.dto.CustomPropertyValueResponse;
import com.econz.crm.property.dto.PropertyValuesBatchRequest;
import com.econz.crm.property.dto.SetPropertyValuesRequest;
import com.econz.crm.rbac.RbacService;
import com.econz.crm.user.User;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;

import java.util.Collection;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.UUID;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyCollection;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.*;

/** Custom property values: the batch read for list pages, and that a record's values are only for people who may see it. */
class CustomPropertyValueControllerTest {

    private CustomPropertyValueService valueService;
    private RbacService rbac;
    private RecordAccessService access;
    private CompanyRepository companies;
    private DealRepository deals;
    private CustomPropertyValueController controller;

    private final User user = User.builder().id(UUID.randomUUID()).name("Rep").email("rep@x.com").build();

    @BeforeEach
    void setUp() {
        valueService = mock(CustomPropertyValueService.class);
        rbac = mock(RbacService.class);
        access = mock(RecordAccessService.class);
        companies = mock(CompanyRepository.class);
        deals = mock(DealRepository.class);
        controller = new CustomPropertyValueController(valueService, rbac, mock(AuditLogService.class),
                access, companies, mock(ContactRepository.class), deals);
    }

    private Company company(UUID id) {
        Company c = new Company();
        c.setId(id);
        return c;
    }

    @Test
    void batchOnlyReturnsTheRecordsTheUserMayView() {
        UUID visible = UUID.randomUUID(), hidden = UUID.randomUUID();
        Company v = company(visible), h = company(hidden);
        when(companies.findAllById(any())).thenReturn(List.of(v, h));
        when(access.canViewCompany(user, v)).thenReturn(true);
        when(access.canViewCompany(user, h)).thenReturn(false);
        when(valueService.getValuesBatch(eq(EntityType.COMPANY), anyCollection())).thenReturn(Map.of(visible, List.<CustomPropertyValueResponse>of()));

        controller.getValuesBatch(new PropertyValuesBatchRequest(EntityType.COMPANY, List.of(visible, hidden)), user);

        verify(rbac).requirePermission(user, "company.view");
        @SuppressWarnings("unchecked")
        org.mockito.ArgumentCaptor<Collection<UUID>> ids = org.mockito.ArgumentCaptor.forClass(Collection.class);
        verify(valueService).getValuesBatch(eq(EntityType.COMPANY), ids.capture());
        assertEquals(List.of(visible), List.copyOf(ids.getValue()));
    }

    @Test
    void batchNeedsTheViewPermissionAndIsCapped() {
        doThrow(new ForbiddenException("no")).when(rbac).requirePermission(user, "deal.view");
        assertThrows(ForbiddenException.class,
                () -> controller.getValuesBatch(new PropertyValuesBatchRequest(EntityType.DEAL, List.of(UUID.randomUUID())), user));

        List<UUID> tooMany = java.util.stream.IntStream.range(0, 201).mapToObj(i -> UUID.randomUUID()).toList();
        assertThrows(IllegalArgumentException.class,
                () -> controller.getValuesBatch(new PropertyValuesBatchRequest(EntityType.COMPANY, tooMany), user));
        assertThrows(IllegalArgumentException.class,
                () -> controller.getValuesBatch(new PropertyValuesBatchRequest(null, List.of()), user));
    }

    @Test
    void readingOneRecordsValuesNeedsAccessToThatRecord() {
        UUID id = UUID.randomUUID();
        Company c = company(id);
        when(companies.findById(id)).thenReturn(Optional.of(c));
        when(access.canViewCompany(user, c)).thenReturn(false);

        assertThrows(ForbiddenException.class, () -> controller.getCompanyProperties(id, user));
        verify(valueService, never()).getValues(any(), any());

        when(access.canViewCompany(user, c)).thenReturn(true);
        controller.getCompanyProperties(id, user);
        verify(valueService).getValues(EntityType.COMPANY, id);
    }

    @Test
    void writingOneRecordsValuesNeedsEditAccessAndAnExistingRecord() {
        UUID id = UUID.randomUUID();
        Deal d = new Deal();
        d.setId(id);
        when(deals.findById(id)).thenReturn(Optional.of(d));
        when(access.canEditDeal(user, d)).thenReturn(false);

        assertThrows(ForbiddenException.class,
                () -> controller.setDealProperties(id, new SetPropertyValuesRequest(Map.of("x", "y")), user));
        verify(valueService, never()).setValues(any(), any(), any());

        UUID missing = UUID.randomUUID();
        when(deals.findById(missing)).thenReturn(Optional.empty());
        assertThrows(ResourceNotFoundException.class,
                () -> controller.setDealProperties(missing, new SetPropertyValuesRequest(Map.of()), user));
    }

    @Test
    void adminsAreNotBlockedByTheRecordCheck() {
        UUID id = UUID.randomUUID();
        when(rbac.isAdmin(user)).thenReturn(true);
        when(companies.findById(id)).thenReturn(Optional.of(company(id)));

        controller.getCompanyProperties(id, user);
        verify(valueService).getValues(EntityType.COMPANY, id);
    }
}
