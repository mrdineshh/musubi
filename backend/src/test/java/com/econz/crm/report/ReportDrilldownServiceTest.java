package com.econz.crm.report;

import com.econz.crm.company.Company;
import com.econz.crm.contact.Contact;
import com.econz.crm.deal.Deal;
import com.econz.crm.report.dto.DrilldownRequestDto;
import com.econz.crm.report.dto.ReportResponse;
import com.econz.crm.user.User;
import jakarta.persistence.EntityManager;
import jakarta.persistence.TypedQuery;
import jakarta.persistence.criteria.CriteriaBuilder;
import jakarta.persistence.criteria.CriteriaQuery;
import jakarta.persistence.criteria.Root;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.InjectMocks;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.mockito.junit.jupiter.MockitoSettings;
import org.mockito.quality.Strictness;

import java.math.BigDecimal;
import java.time.LocalDateTime;
import java.util.List;
import java.util.Map;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

@ExtendWith(MockitoExtension.class)
@MockitoSettings(strictness = Strictness.LENIENT)
class ReportDrilldownServiceTest {

    @Mock
    private EntityManager em;

    @Mock
    private CriteriaBuilder cb;

    @Mock
    private CriteriaQuery<Company> companyCq;

    @Mock
    private Root<Company> companyRoot;

    @Mock
    private TypedQuery<Company> companyTypedQuery;

    @Mock
    private com.econz.crm.access.VisibilityScopeHelper visibilityScopeHelper;

    @InjectMocks
    private ReportQueryService reportQueryService;

    private User testUser;

    @BeforeEach
    void setUp() {
        testUser = User.builder()
                .id(UUID.randomUUID())
                .email("test@econz.com")
                .name("Test User")
                .build();
        when(visibilityScopeHelper.resolveFlags(any())).thenReturn(
                new com.econz.crm.access.VisibilityScopeHelper.VisibilityFlags(testUser.getId(), true, true, true, true, true)
        );
    }

    @Test
    @DisplayName("drilldownCompanies filters correctly by Industry dimension")
    void testDrilldownCompaniesByIndustry() {
        when(em.getCriteriaBuilder()).thenReturn(cb);
        when(cb.createQuery(Company.class)).thenReturn(companyCq);
        when(companyCq.from(Company.class)).thenReturn(companyRoot);
        when(em.createQuery(companyCq)).thenReturn(companyTypedQuery);

        UUID c1Id = UUID.randomUUID();
        UUID c2Id = UUID.randomUUID();
        Company c1 = Company.builder()
                .id(c1Id)
                .companyName("Acme Corp")
                .industry("Technology")
                .lifecycleStage("Lead")
                .createdAt(LocalDateTime.now())
                .build();
        Company c2 = Company.builder()
                .id(c2Id)
                .companyName("Aviation Inc")
                .industry("Airlines/Aviation")
                .lifecycleStage("Customer")
                .createdAt(LocalDateTime.now())
                .build();

        when(companyTypedQuery.getResultList()).thenReturn(List.of(c1, c2));

        DrilldownRequestDto req = DrilldownRequestDto.builder()
                .reportKey("companies-by-industry")
                .rowContext(Map.of("Industry", "Airlines/Aviation"))
                .page(0)
                .size(25)
                .build();

        ReportResponse res = reportQueryService.executeDrilldown(req, testUser);

        assertThat(res).isNotNull();
        assertThat(res.getRows()).hasSize(1);
        assertThat(res.getRows().get(0).getColumns().get("Company Name")).isEqualTo("Aviation Inc");
        assertThat(res.getRows().get(0).getEntityId()).isEqualTo(c2Id.toString());
        assertThat(res.getRows().get(0).getEntityType()).isEqualTo("company");
        assertThat(res.getTotalElements()).isEqualTo(1);
    }

    @Test
    @DisplayName("drilldownCompanies handles combined multi-dimension Industry and Lifecycle Stage")
    void testDrilldownCompaniesCombined() {
        when(em.getCriteriaBuilder()).thenReturn(cb);
        when(cb.createQuery(Company.class)).thenReturn(companyCq);
        when(companyCq.from(Company.class)).thenReturn(companyRoot);
        when(em.createQuery(companyCq)).thenReturn(companyTypedQuery);

        Company c1 = Company.builder()
                .id(UUID.randomUUID())
                .companyName("Tech Lead Corp")
                .industry("Technology")
                .lifecycleStage("Lead")
                .createdAt(LocalDateTime.now())
                .build();
        Company c2 = Company.builder()
                .id(UUID.randomUUID())
                .companyName("Tech Cust Corp")
                .industry("Technology")
                .lifecycleStage("Customer")
                .createdAt(LocalDateTime.now())
                .build();

        when(companyTypedQuery.getResultList()).thenReturn(List.of(c1, c2));

        DrilldownRequestDto req = DrilldownRequestDto.builder()
                .reportKey("companies-by-industry-lifecycle")
                .rowContext(Map.of("Industry", "Technology", "Lifecycle Stage", "Lead"))
                .page(0)
                .size(25)
                .build();

        ReportResponse res = reportQueryService.executeDrilldown(req, testUser);

        assertThat(res).isNotNull();
        assertThat(res.getRows()).hasSize(1);
        assertThat(res.getRows().get(0).getColumns().get("Company Name")).isEqualTo("Tech Lead Corp");
    }

    @Test
    @DisplayName("drilldownContacts filters correctly by Lead Status dimension")
    void testDrilldownContactsByLeadStatus() {
        CriteriaQuery<Contact> contactCq = mock(CriteriaQuery.class);
        Root<Contact> contactRoot = mock(Root.class);
        TypedQuery<Contact> contactTypedQuery = mock(TypedQuery.class);

        when(em.getCriteriaBuilder()).thenReturn(cb);
        when(cb.createQuery(Contact.class)).thenReturn(contactCq);
        when(contactCq.from(Contact.class)).thenReturn(contactRoot);
        when(em.createQuery(contactCq)).thenReturn(contactTypedQuery);

        UUID contactId = UUID.randomUUID();
        Contact contact = Contact.builder()
                .id(contactId)
                .firstName("John")
                .lastName("Doe")
                .email("john@example.com")
                .leadStatus("New")
                .lifecycleStage("Lead")
                .createdAt(LocalDateTime.now())
                .build();

        when(contactTypedQuery.getResultList()).thenReturn(List.of(contact));

        DrilldownRequestDto req = DrilldownRequestDto.builder()
                .reportKey("contacts-by-lead-status")
                .rowContext(Map.of("Lead Status", "New"))
                .page(0)
                .size(25)
                .build();

        ReportResponse res = reportQueryService.executeDrilldown(req, testUser);

        assertThat(res).isNotNull();
        assertThat(res.getRows()).hasSize(1);
        assertThat(res.getRows().get(0).getColumns().get("First Name")).isEqualTo("John");
        assertThat(res.getRows().get(0).getEntityId()).isEqualTo(contactId.toString());
        assertThat(res.getRows().get(0).getEntityType()).isEqualTo("contact");
    }

    @Test
    @DisplayName("drilldownDeals filters correctly by Stage dimension")
    void testDrilldownDealsByStage() {
        CriteriaQuery<Deal> dealCq = mock(CriteriaQuery.class);
        Root<Deal> dealRoot = mock(Root.class);
        TypedQuery<Deal> dealTypedQuery = mock(TypedQuery.class);

        when(em.getCriteriaBuilder()).thenReturn(cb);
        when(cb.createQuery(Deal.class)).thenReturn(dealCq);
        when(dealCq.from(Deal.class)).thenReturn(dealRoot);
        when(em.createQuery(dealCq)).thenReturn(dealTypedQuery);

        UUID dealId = UUID.randomUUID();
        Deal deal = Deal.builder()
                .id(dealId)
                .dealName("Enterprise SaaS Deal")
                .dealStage("Closed Won")
                .amount(new BigDecimal("500000.00"))
                .createdAt(LocalDateTime.now())
                .build();

        when(dealTypedQuery.getResultList()).thenReturn(List.of(deal));

        DrilldownRequestDto req = DrilldownRequestDto.builder()
                .reportKey("deal-value-by-stage")
                .rowContext(Map.of("Stage", "Closed Won"))
                .page(0)
                .size(25)
                .build();

        ReportResponse res = reportQueryService.executeDrilldown(req, testUser);

        assertThat(res).isNotNull();
        assertThat(res.getRows()).hasSize(1);
        assertThat(res.getRows().get(0).getColumns().get("Deal Name")).isEqualTo("Enterprise SaaS Deal");
        assertThat(res.getRows().get(0).getEntityId()).isEqualTo(dealId.toString());
        assertThat(res.getRows().get(0).getEntityType()).isEqualTo("deal");
    }
}
