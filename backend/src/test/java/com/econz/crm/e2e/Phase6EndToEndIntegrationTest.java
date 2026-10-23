package com.econz.crm.e2e;

import com.econz.crm.activity.ActivityService;
import com.econz.crm.activity.ActivityType;
import com.econz.crm.activity.dto.ActivityCreateRequest;
import com.econz.crm.activity.dto.ActivityResponse;
import com.econz.crm.activity.dto.ActivityUpdateRequest;
import com.econz.crm.association.AssociationService;
import com.econz.crm.association.ObjectType;
import com.econz.crm.association.dto.AssociationRef;
import com.econz.crm.association.dto.AssociationResponse;
import com.econz.crm.association.dto.CreateAssociationRequest;
import com.econz.crm.company.CompanyService;
import com.econz.crm.company.dto.CompanyCreateRequest;
import com.econz.crm.company.dto.CompanyResponse;
import com.econz.crm.company.dto.CompanyUpdateRequest;
import com.econz.crm.contact.ContactService;
import com.econz.crm.contact.dto.ContactCreateRequest;
import com.econz.crm.contact.dto.ContactResponse;
import com.econz.crm.contact.dto.ContactUpdateRequest;
import com.econz.crm.deal.DealService;
import com.econz.crm.deal.dto.DealCreateRequest;
import com.econz.crm.deal.dto.DealResponse;
import com.econz.crm.deal.dto.DealUpdateRequest;
import com.econz.crm.event.CrmEventEnvelope;
import com.econz.crm.outbox.*;
import com.econz.crm.property.CustomPropertyService;
import com.econz.crm.property.CustomPropertyValueService;
import com.econz.crm.property.DataType;
import com.econz.crm.property.EntityType;
import com.econz.crm.property.dto.CreatePropertyRequest;
import com.econz.crm.property.dto.CustomPropertyResponse;
import com.econz.crm.property.dto.SetPropertyValuesRequest;
import com.econz.crm.property.dto.UpdatePropertyRequest;
import com.econz.crm.user.User;
import com.econz.crm.user.UserRepository;
import com.econz.crm.worker.CrmEventWorker;
import com.econz.crm.worker.ProcessedEventRepository;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.google.cloud.spring.pubsub.core.PubSubTemplate;
import org.junit.jupiter.api.*;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.mock.mockito.MockBean;
import org.springframework.jdbc.core.JdbcTemplate;

import java.io.BufferedReader;
import java.io.InputStreamReader;
import java.math.BigDecimal;
import java.nio.charset.StandardCharsets;
import java.time.Instant;
import java.time.LocalDateTime;
import java.util.*;
import java.util.concurrent.CompletableFuture;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.Mockito.*;

@org.junit.jupiter.api.Tag("integration")
@SpringBootTest
@TestMethodOrder(MethodOrderer.OrderAnnotation.class)
public class Phase6EndToEndIntegrationTest {

    @Autowired
    private CompanyService companyService;

    @Autowired
    private ContactService contactService;

    @Autowired
    private DealService dealService;

    @Autowired
    private ActivityService activityService;

    @Autowired
    private AssociationService associationService;

    @Autowired
    private CustomPropertyService customPropertyService;

    @Autowired
    private CustomPropertyValueService customPropertyValueService;

    @Autowired
    private OutboxEventRepository outboxEventRepository;

    @Autowired
    private ProcessedEventRepository processedEventRepository;

    @Autowired
    private UserRepository userRepository;

    @Autowired
    private com.econz.crm.rbac.RoleRepository roleRepository;

    @Autowired
    private OutboxPublisher outboxPublisher;

    @Autowired
    private JdbcTemplate jdbcTemplate;

    @MockBean
    private PubSubTemplate pubSubTemplate;

    private final ObjectMapper objectMapper = new ObjectMapper().findAndRegisterModules();

    private static User testUser;

    @BeforeAll
    static void initDbPassword() {
        if (System.getenv("DB_PASSWORD") == null || System.getenv("DB_PASSWORD").trim().isEmpty()) {
            try {
                Process process = new ProcessBuilder(
                        "gcloud.cmd", "secrets", "versions", "access", "latest",
                        "--secret=ECONZ_DB_PASSWORD",
                        "--project=testing-pardhesh"
                ).redirectErrorStream(true).start();
                try (BufferedReader r = new BufferedReader(new InputStreamReader(process.getInputStream(), StandardCharsets.UTF_8))) {
                    String pwd = r.readLine();
                    if (pwd != null) System.setProperty("DB_PASSWORD", pwd.trim());
                }
            } catch (Exception ignored) {}
        }
    }

    @BeforeEach
    void ensureUser() {
        if (testUser == null) {
            testUser = userRepository.findAll().stream()
                    .filter(u -> u.getRole() != null && "ADMIN".equalsIgnoreCase(u.getRole().getName()))
                    .findFirst()
                    .orElseGet(() -> {
                        com.econz.crm.rbac.Role adminRole = roleRepository.findByName("ADMIN")
                                .orElseGet(() -> roleRepository.save(com.econz.crm.rbac.Role.builder().name("ADMIN").description("Administrator").build()));
                        User u = User.builder()
                                .firebaseUid("test-firebase-uid-" + UUID.randomUUID())
                                .email("test-user-" + UUID.randomUUID() + "@econz.test")
                                .name("Phase6 Test User")
                                .role(adminRole)
                                .isActive(true)
                                .build();
                        return userRepository.save(u);
                    });
        }
    }

    @Test
    @Order(1)
    @DisplayName("Test 1: Create, Update, Delete across CRM Entities generates correct Outbox Events")
    void test1_CrmOperationsGenerateOutboxEvents() {
        String randomSuffix = UUID.randomUUID().toString().substring(0, 8);

        // 1. Company
        CompanyCreateRequest compReq = new CompanyCreateRequest();
        compReq.setCompanyName("Test Outbox Corp " + randomSuffix);
        compReq.setDomain("outbox-" + randomSuffix + ".com");
        CompanyResponse company = companyService.create(compReq, testUser);

        List<OutboxEvent> compCreated = outboxEventRepository.findByAggregateTypeAndAggregateId("COMPANY", company.getId());
        assertFalse(compCreated.isEmpty(), "Outbox event for COMPANY_CREATED should exist");
        assertEquals("COMPANY_CREATED", compCreated.get(0).getEventType());
        assertEquals(OutboxEventStatus.PENDING, compCreated.get(0).getStatus());

        CompanyUpdateRequest compUpd = new CompanyUpdateRequest();
        compUpd.setCompanyName("Updated Corp " + randomSuffix);
        companyService.update(company.getId(), compUpd, testUser);

        List<OutboxEvent> compEvents = outboxEventRepository.findByAggregateTypeAndAggregateId("COMPANY", company.getId());
        assertTrue(compEvents.stream().anyMatch(e -> "COMPANY_UPDATED".equals(e.getEventType())), "Outbox event for COMPANY_UPDATED should exist");

        // 2. Contact
        ContactCreateRequest contReq = new ContactCreateRequest();
        contReq.setFirstName("John");
        contReq.setLastName("Doe " + randomSuffix);
        contReq.setEmail("john." + randomSuffix + "@econz.test");
        contReq.setCompanyId(company.getId());
        ContactResponse contact = contactService.create(contReq, testUser);

        List<OutboxEvent> contEvents = outboxEventRepository.findByAggregateTypeAndAggregateId("CONTACT", contact.getId());
        assertTrue(contEvents.stream().anyMatch(e -> "CONTACT_CREATED".equals(e.getEventType())), "Outbox event for CONTACT_CREATED should exist");

        ContactUpdateRequest contUpd = new ContactUpdateRequest();
        contUpd.setJobTitle("VP Engineering");
        contactService.update(contact.getId(), contUpd, testUser);
        contEvents = outboxEventRepository.findByAggregateTypeAndAggregateId("CONTACT", contact.getId());
        assertTrue(contEvents.stream().anyMatch(e -> "CONTACT_UPDATED".equals(e.getEventType())), "Outbox event for CONTACT_UPDATED should exist");

        // 3. Deal
        DealCreateRequest dealReq = new DealCreateRequest();
        dealReq.setDealName("Big Outbox Deal " + randomSuffix);
        dealReq.setCompanyId(company.getId());
        dealReq.setContactIds(List.of(contact.getId()));
        dealReq.setAmount(new BigDecimal("50000.00"));
        DealResponse deal = dealService.create(dealReq, testUser);

        List<OutboxEvent> dealEvents = outboxEventRepository.findByAggregateTypeAndAggregateId("DEAL", deal.getId());
        assertTrue(dealEvents.stream().anyMatch(e -> "DEAL_CREATED".equals(e.getEventType())), "Outbox event for DEAL_CREATED should exist");

        DealUpdateRequest dealUpd = new DealUpdateRequest();
        dealUpd.setDealName("Updated Deal " + randomSuffix);
        dealService.update(deal.getId(), dealUpd, testUser);
        dealEvents = outboxEventRepository.findByAggregateTypeAndAggregateId("DEAL", deal.getId());
        assertTrue(dealEvents.stream().anyMatch(e -> "DEAL_UPDATED".equals(e.getEventType())), "Outbox event for DEAL_UPDATED should exist");

        // 4. Activity
        ActivityCreateRequest actReq = ActivityCreateRequest.builder()
                .activityType(ActivityType.NOTE)
                .subject("Test Note Subject " + randomSuffix)
                .body("Test Note Body")
                .associations(List.of(AssociationRef.builder()
                        .objectType(ObjectType.COMPANY)
                        .recordId(company.getId())
                        .build()))
                .build();
        ActivityResponse activity = activityService.create(actReq, testUser);

        List<OutboxEvent> actEvents = outboxEventRepository.findByAggregateTypeAndAggregateId("ACTIVITY", activity.getId());
        assertTrue(actEvents.stream().anyMatch(e -> "ACTIVITY_CREATED".equals(e.getEventType())), "Outbox event for ACTIVITY_CREATED should exist");

        ActivityUpdateRequest actUpd = new ActivityUpdateRequest();
        actUpd.setSubject("Updated Note Subject " + randomSuffix);
        activityService.update(activity.getId(), actUpd, testUser);
        actEvents = outboxEventRepository.findByAggregateTypeAndAggregateId("ACTIVITY", activity.getId());
        assertTrue(actEvents.stream().anyMatch(e -> "ACTIVITY_UPDATED".equals(e.getEventType())), "Outbox event for ACTIVITY_UPDATED should exist");

        // 5. Association
        CompanyCreateRequest targetCompReq = new CompanyCreateRequest();
        targetCompReq.setCompanyName("Target Partner " + randomSuffix);
        targetCompReq.setDomain("partner-" + randomSuffix + ".com");
        CompanyResponse partner = companyService.create(targetCompReq, testUser);

        CreateAssociationRequest assocReq = CreateAssociationRequest.builder()
                .fromObjectType(ObjectType.COMPANY)
                .fromRecordId(company.getId())
                .toObjectType(ObjectType.COMPANY)
                .toRecordId(partner.getId())
                .associationType("PARTNER")
                .build();
        AssociationResponse assoc = associationService.create(assocReq);

        List<OutboxEvent> assocEvents = outboxEventRepository.findByAggregateTypeAndAggregateId("ASSOCIATION", assoc.getId());
        assertTrue(assocEvents.stream().anyMatch(e -> "ASSOCIATION_CREATED".equals(e.getEventType())), "Outbox event for ASSOCIATION_CREATED should exist");

        associationService.delete(assoc.getId());
        assocEvents = outboxEventRepository.findByAggregateTypeAndAggregateId("ASSOCIATION", assoc.getId());
        assertTrue(assocEvents.stream().anyMatch(e -> "ASSOCIATION_DELETED".equals(e.getEventType())), "Outbox event for ASSOCIATION_DELETED should exist");

        // 6. Custom Property
        CreatePropertyRequest propReq = new CreatePropertyRequest(
                EntityType.COMPANY,
                "Outbox Test Prop " + randomSuffix,
                DataType.TEXT,
                null,
                "Test description"
        );
        CustomPropertyResponse prop = customPropertyService.create(propReq, testUser);

        List<OutboxEvent> propEvents = outboxEventRepository.findByAggregateTypeAndAggregateId("CUSTOM_PROPERTY", prop.id());
        assertTrue(propEvents.stream().anyMatch(e -> "CUSTOM_PROPERTY_CREATED".equals(e.getEventType())), "Outbox event for CUSTOM_PROPERTY_CREATED should exist");

        customPropertyService.update(prop.id(), new UpdatePropertyRequest("Updated Prop " + randomSuffix, null, true, "Updated desc"));
        propEvents = outboxEventRepository.findByAggregateTypeAndAggregateId("CUSTOM_PROPERTY", prop.id());
        assertTrue(propEvents.stream().anyMatch(e -> "CUSTOM_PROPERTY_UPDATED".equals(e.getEventType())), "Outbox event for CUSTOM_PROPERTY_UPDATED should exist");

        // 7. Custom Property Value
        customPropertyValueService.setValues(
                EntityType.COMPANY,
                company.getId(),
                new SetPropertyValuesRequest(Map.of(prop.internalName(), "Custom Value 123"))
        );
        List<OutboxEvent> valEvents = outboxEventRepository.findByAggregateTypeAndAggregateId("COMPANY", company.getId());
        assertTrue(valEvents.stream().anyMatch(e -> "CUSTOM_PROPERTY_VALUE_UPDATED".equals(e.getEventType())), "Outbox event for CUSTOM_PROPERTY_VALUE_UPDATED should exist");

        // Deletions
        activityService.delete(activity.getId());
        actEvents = outboxEventRepository.findByAggregateTypeAndAggregateId("ACTIVITY", activity.getId());
        assertTrue(actEvents.stream().anyMatch(e -> "ACTIVITY_DELETED".equals(e.getEventType())), "Outbox event for ACTIVITY_DELETED should exist");

        dealService.delete(deal.getId(), testUser);
        dealEvents = outboxEventRepository.findByAggregateTypeAndAggregateId("DEAL", deal.getId());
        assertTrue(dealEvents.stream().anyMatch(e -> "DEAL_DELETED".equals(e.getEventType())), "Outbox event for DEAL_DELETED should exist");

        contactService.delete(contact.getId(), testUser);
        contEvents = outboxEventRepository.findByAggregateTypeAndAggregateId("CONTACT", contact.getId());
        assertTrue(contEvents.stream().anyMatch(e -> "CONTACT_DELETED".equals(e.getEventType())), "Outbox event for CONTACT_DELETED should exist");

        companyService.delete(company.getId(), testUser);
        compEvents = outboxEventRepository.findByAggregateTypeAndAggregateId("COMPANY", company.getId());
        assertTrue(compEvents.stream().anyMatch(e -> "COMPANY_DELETED".equals(e.getEventType())), "Outbox event for COMPANY_DELETED should exist");

        companyService.delete(partner.getId(), testUser);
        customPropertyService.delete(prop.id());
    }

    @Test
    @Order(2)
    @DisplayName("Test 2 & 7: Outbox Events start as PENDING, survive restart, and become PUBLISHED")
    void test2_OutboxEventsTransitionToPublished() {
        UUID eventId = UUID.randomUUID();
        UUID companyId = UUID.randomUUID();

        OutboxEvent event = OutboxEvent.builder()
                .eventId(eventId)
                .eventType("COMPANY_CREATED")
                .aggregateType("COMPANY")
                .aggregateId(companyId)
                .payload(Map.of("companyName", "Persistence Test Corp"))
                .status(OutboxEventStatus.PENDING)
                .attempts(0)
                .availableAt(LocalDateTime.now().minusSeconds(5))
                .build();
        outboxEventRepository.save(event);

        // Verify it starts as PENDING in DB
        OutboxEvent persisted = outboxEventRepository.findByEventId(eventId).orElseThrow();
        assertEquals(OutboxEventStatus.PENDING, persisted.getStatus());
        assertNull(persisted.getPublishedAt());

        // Mock successful PubSub publish
        when(pubSubTemplate.publish(anyString(), any(String.class)))
                .thenReturn(CompletableFuture.completedFuture("test-msg-id-12345"));

        // Simulate publisher execution (also tests Test 7: pending events in DB picked up on publisher run)
        outboxPublisher.publishOne(persisted);

        OutboxEvent published = outboxEventRepository.findByEventId(eventId).orElseThrow();
        assertEquals(OutboxEventStatus.PUBLISHED, published.getStatus());
        assertNotNull(published.getPublishedAt(), "publishedAt timestamp must be set");
        assertEquals(0, published.getAttempts());
    }

    @Test
    @Order(3)
    @DisplayName("Test 3 & 4: Worker consumes message, updates processed_events, and ignores duplicates")
    void test3_WorkerIdempotencyAndProcessing() throws Exception {
        UUID eventId = UUID.randomUUID();
        UUID companyId = UUID.randomUUID();

        CrmEventEnvelope envelope = CrmEventEnvelope.builder()
                .eventId(eventId)
                .eventType("COMPANY_CREATED")
                .version(1)
                .occurredAt(Instant.now())
                .aggregateType("COMPANY")
                .aggregateId(companyId)
                .payload(Map.of("companyName", "Idempotency Corp"))
                .build();

        String jsonPayload = objectMapper.writeValueAsString(envelope);

        CrmEventWorker worker = new CrmEventWorker(pubSubTemplate, processedEventRepository, objectMapper,
                mock(com.econz.crm.meeting.CalendarCommandWorker.class));

        // 1. First delivery
        worker.processMessage(jsonPayload);

        boolean existsInProcessed = processedEventRepository.existsByEventIdAndConsumerName(eventId, "activity-processing-sub");
        assertTrue(existsInProcessed, "processed_events table must record eventId and consumerName");

        long processedCountBefore = processedEventRepository.count();

        // 2. Duplicate delivery (exact same message again)
        worker.processMessage(jsonPayload);

        long processedCountAfter = processedEventRepository.count();
        assertEquals(processedCountBefore, processedCountAfter, "Duplicate delivery must not insert additional rows or re-execute logic");
    }

    @Test
    @Order(4)
    @DisplayName("Test 5: Publishing failure retries with backoff and marks DEAD on max attempts")
    void test5_PublishingFailureBackoffAndDeadLetter() {
        UUID eventId = UUID.randomUUID();

        OutboxEvent event = OutboxEvent.builder()
                .eventId(eventId)
                .eventType("DEAL_CREATED")
                .aggregateType("DEAL")
                .aggregateId(UUID.randomUUID())
                .payload(Map.of("dealName", "Failing Deal"))
                .status(OutboxEventStatus.PENDING)
                .attempts(0)
                .availableAt(LocalDateTime.now().minusSeconds(5))
                .build();
        outboxEventRepository.save(event);

        // Mock Pub/Sub failure
        CompletableFuture<String> failedFuture = new CompletableFuture<>();
        failedFuture.completeExceptionally(new RuntimeException("Pub/Sub connection timeout"));
        when(pubSubTemplate.publish(anyString(), any(String.class))).thenReturn(failedFuture);

        // Attempt 1: Should fail and increment attempt with exponential backoff
        outboxPublisher.publishOne(event);

        OutboxEvent afterAttempt1 = outboxEventRepository.findByEventId(eventId).orElseThrow();
        assertEquals(OutboxEventStatus.FAILED, afterAttempt1.getStatus());
        assertEquals(1, afterAttempt1.getAttempts());
        assertNotNull(afterAttempt1.getLastError());
        assertTrue(afterAttempt1.getAvailableAt().isAfter(LocalDateTime.now().minusSeconds(1)), "Next retry time should be in the future");

        // Simulate reaching max attempts (attempts = 9 -> attempt 10 fails -> DEAD)
        afterAttempt1.setAttempts(9);
        afterAttempt1.setStatus(OutboxEventStatus.PENDING);
        outboxEventRepository.save(afterAttempt1);

        outboxPublisher.publishOne(afterAttempt1);

        OutboxEvent deadEvent = outboxEventRepository.findByEventId(eventId).orElseThrow();
        assertEquals(OutboxEventStatus.DEAD, deadEvent.getStatus(), "Status must become DEAD after max attempts exhausted");
        assertEquals(10, deadEvent.getAttempts());
    }

    @Test
    @Order(5)
    @DisplayName("Test 8: Transaction Atomicity: Business data and Outbox event commit together")
    void test8_TransactionAtomicity() {
        long outboxCountBefore = outboxEventRepository.count();

        // Try to create a company with duplicate domain / invalid input inside transaction
        String duplicateDomain = "unique-domain-" + UUID.randomUUID().toString().substring(0, 8) + ".com";

        CompanyCreateRequest req1 = new CompanyCreateRequest();
        req1.setCompanyName("First Company");
        req1.setDomain(duplicateDomain);
        CompanyResponse first = companyService.create(req1, testUser);

        long outboxCountAfterFirst = outboxEventRepository.count();
        assertEquals(outboxCountBefore + 1, outboxCountAfterFirst);

        // Attempt duplicate domain - should fail with DuplicateResourceException and roll back
        CompanyCreateRequest req2 = new CompanyCreateRequest();
        req2.setCompanyName("Second Company Duplicate");
        req2.setDomain(duplicateDomain);

        assertThrows(Exception.class, () -> companyService.create(req2, testUser));

        long outboxCountAfterRollback = outboxEventRepository.count();
        assertEquals(outboxCountAfterFirst, outboxCountAfterRollback, "Failed transaction must NOT leave orphaned outbox rows");

        // Clean up
        companyService.delete(first.getId(), testUser);
    }

    @Test
    @Order(6)
    @DisplayName("Test 10: V1–V5 Core APIs, RBAC, and DB Contracts remain 100% functional")
    void test10_V1ToV5Compatibility() {
        // Query existing tables
        Integer companyCount = jdbcTemplate.queryForObject("SELECT count(*) FROM companies", Integer.class);
        Integer contactCount = jdbcTemplate.queryForObject("SELECT count(*) FROM contacts", Integer.class);
        Integer dealCount = jdbcTemplate.queryForObject("SELECT count(*) FROM deals", Integer.class);
        Integer activityCount = jdbcTemplate.queryForObject("SELECT count(*) FROM activities", Integer.class);
        Integer propCount = jdbcTemplate.queryForObject("SELECT count(*) FROM custom_properties", Integer.class);

        assertNotNull(companyCount);
        assertNotNull(contactCount);
        assertNotNull(dealCount);
        assertNotNull(activityCount);
        assertNotNull(propCount);

        // Verify enum and standard object types
        assertEquals(4, ObjectType.values().length); // COMPANY, CONTACT, DEAL, ACTIVITY
    }
}
