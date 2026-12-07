package com.econz.crm.campaign;

import jakarta.persistence.Entity;
import jakarta.persistence.EntityManager;
import jakarta.persistence.MappedSuperclass;
import org.hibernate.SessionFactory;
import org.hibernate.boot.MetadataSources;
import org.hibernate.boot.registry.StandardServiceRegistry;
import org.hibernate.boot.registry.StandardServiceRegistryBuilder;
import org.junit.jupiter.api.AfterAll;
import org.junit.jupiter.api.BeforeAll;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.config.BeanDefinition;
import org.springframework.context.annotation.ClassPathScanningCandidateComponentProvider;
import org.springframework.core.type.filter.AnnotationTypeFilter;
import org.springframework.data.jpa.repository.support.JpaRepositoryFactory;

import static org.junit.jupiter.api.Assertions.assertNotNull;

/**
 * Builds Hibernate's model of every entity and creates the campaign repositories, without a database. Spring Data
 * parses each derived and @Query method at that point, so a wrong property name or invalid JPQL fails here instead of
 * when the backend starts on the shared database. (Native queries are not checked.)
 */
class CampaignRepositoriesTest {

    private static SessionFactory sessionFactory;
    private static EntityManager em;

    @BeforeAll
    static void startHibernate() {
        ClassPathScanningCandidateComponentProvider scanner = new ClassPathScanningCandidateComponentProvider(false);
        scanner.addIncludeFilter(new AnnotationTypeFilter(Entity.class));
        scanner.addIncludeFilter(new AnnotationTypeFilter(MappedSuperclass.class));

        StandardServiceRegistry registry = new StandardServiceRegistryBuilder()
                .applySetting("hibernate.dialect", "org.hibernate.dialect.PostgreSQLDialect")
                .applySetting("hibernate.boot.allow_jdbc_metadata_access", "false")
                .build();
        MetadataSources sources = new MetadataSources(registry);
        for (BeanDefinition bd : scanner.findCandidateComponents("com.econz.crm")) {
            sources.addAnnotatedClassName(bd.getBeanClassName());
        }
        sessionFactory = sources.buildMetadata().buildSessionFactory();
        em = sessionFactory.createEntityManager();
    }

    @AfterAll
    static void stopHibernate() {
        if (em != null) em.close();
        if (sessionFactory != null) sessionFactory.close();
    }

    @Test
    void campaignRepositoriesAreValid() {
        JpaRepositoryFactory factory = new JpaRepositoryFactory(em);
        assertNotNull(factory.getRepository(CampaignRepository.class));
        assertNotNull(factory.getRepository(CampaignContactRepository.class));
        assertNotNull(factory.getRepository(CampaignEmailRepository.class));
        assertNotNull(factory.getRepository(CampaignSendRepository.class));
        assertNotNull(factory.getRepository(CampaignUnsubscribeLinkRepository.class));
        assertNotNull(factory.getRepository(CampaignLinkRepository.class));
        assertNotNull(factory.getRepository(CampaignEventRepository.class));
        assertNotNull(factory.getRepository(EmailSuppressionRepository.class));
        assertNotNull(factory.getRepository(CampaignSenderApprovalRepository.class));
        assertNotNull(factory.getRepository(CampaignStepEntryRepository.class));
        assertNotNull(factory.getRepository(CampaignEmailAttachmentRepository.class));
    }

    /**
     * The campaign conditions of a Contacts view become subqueries over the audience and suppression tables. Built
     * against Hibernate's real model, a wrong attribute name or a bad subquery fails here, not on a user's Contacts page.
     */
    @Test
    void campaignConditionsOfAContactsViewBuildValidQueries() {
        String campaignId = java.util.UUID.randomUUID().toString();
        String[][] conditions = {
                {"__campaign__", "is_in", campaignId}, {"__campaign__", "is_not_in", campaignId},
                {"__campaign_any__", "in_any", null}, {"__campaign_any__", "in_none", null},
                {"__campaign_unsub__", "unsubscribed", null}, {"__campaign_unsub__", "subscribed", null}};
        for (String[] c : conditions) {
            com.econz.crm.view.SavedViewFilter filter = com.econz.crm.view.SavedViewFilter.builder()
                    .propertyKey(c[0]).operator(c[1]).value(c[2]).build();
            com.econz.crm.view.SavedViewFilterGroup group = com.econz.crm.view.SavedViewFilterGroup.builder()
                    .filters(new java.util.ArrayList<>(java.util.List.of(filter))).build();
            com.econz.crm.view.SavedView view = com.econz.crm.view.SavedView.builder()
                    .filterGroups(new java.util.ArrayList<>(java.util.List.of(group))).build();
            com.econz.crm.view.ViewFilterExecutor executor = new com.econz.crm.view.ViewFilterExecutor(
                    null, new com.fasterxml.jackson.databind.ObjectMapper());

            org.springframework.data.jpa.domain.Specification<com.econz.crm.contact.Contact> spec =
                    executor.buildSpec(view, "CONTACT", java.util.UUID.randomUUID());
            jakarta.persistence.criteria.CriteriaBuilder cb = em.getCriteriaBuilder();
            jakarta.persistence.criteria.CriteriaQuery<com.econz.crm.contact.Contact> cq = cb.createQuery(com.econz.crm.contact.Contact.class);
            jakarta.persistence.criteria.Root<com.econz.crm.contact.Contact> root = cq.from(com.econz.crm.contact.Contact.class);
            cq.select(root).where(spec.toPredicate(root, cq, cb));

            assertNotNull(em.createQuery(cq), c[0] + " " + c[1]);
            org.junit.jupiter.api.Assertions.assertTrue(executor.getInvalidFilters().isEmpty(),
                    c[0] + " " + c[1] + " was rejected: " + executor.getInvalidFilters());
        }
    }

    @Test
    void campaignConditionsAreIgnoredOutsideContacts() {
        com.econz.crm.view.SavedViewFilter filter = com.econz.crm.view.SavedViewFilter.builder()
                .propertyKey("__campaign_any__").operator("in_any").build();
        com.econz.crm.view.SavedViewFilterGroup group = com.econz.crm.view.SavedViewFilterGroup.builder()
                .filters(new java.util.ArrayList<>(java.util.List.of(filter))).build();
        com.econz.crm.view.SavedView view = com.econz.crm.view.SavedView.builder()
                .filterGroups(new java.util.ArrayList<>(java.util.List.of(group))).build();
        com.econz.crm.view.ViewFilterExecutor executor = new com.econz.crm.view.ViewFilterExecutor(
                null, new com.fasterxml.jackson.databind.ObjectMapper());

        org.springframework.data.jpa.domain.Specification<com.econz.crm.company.Company> spec =
                executor.buildSpec(view, "COMPANY", java.util.UUID.randomUUID());
        jakarta.persistence.criteria.CriteriaBuilder cb = em.getCriteriaBuilder();
        jakarta.persistence.criteria.CriteriaQuery<com.econz.crm.company.Company> cq = cb.createQuery(com.econz.crm.company.Company.class);
        jakarta.persistence.criteria.Root<com.econz.crm.company.Company> root = cq.from(com.econz.crm.company.Company.class);
        cq.select(root).where(spec.toPredicate(root, cq, cb));

        assertNotNull(em.createQuery(cq));
        org.junit.jupiter.api.Assertions.assertTrue(executor.getInvalidFilters().isEmpty());
    }

    @Test
    void bugReportRepositoriesAreValid() {
        JpaRepositoryFactory factory = new JpaRepositoryFactory(em);
        assertNotNull(factory.getRepository(com.econz.crm.bug.BugReportRepository.class));
        assertNotNull(factory.getRepository(com.econz.crm.bug.BugReportScreenshotRepository.class));
    }
}
