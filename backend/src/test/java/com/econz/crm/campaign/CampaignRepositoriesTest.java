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
        assertNotNull(factory.getRepository(CampaignLinkRepository.class));
        assertNotNull(factory.getRepository(CampaignEventRepository.class));
        assertNotNull(factory.getRepository(EmailSuppressionRepository.class));
        assertNotNull(factory.getRepository(CampaignSenderApprovalRepository.class));
        assertNotNull(factory.getRepository(CampaignStepEntryRepository.class));
    }

    @Test
    void bugReportRepositoriesAreValid() {
        JpaRepositoryFactory factory = new JpaRepositoryFactory(em);
        assertNotNull(factory.getRepository(com.econz.crm.bug.BugReportRepository.class));
        assertNotNull(factory.getRepository(com.econz.crm.bug.BugReportScreenshotRepository.class));
    }
}
