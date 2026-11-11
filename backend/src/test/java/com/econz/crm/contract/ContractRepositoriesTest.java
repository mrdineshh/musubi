package com.econz.crm.contract;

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
 * Builds Hibernate's model of every entity and creates the contract repositories without a database, so a wrong
 * property name or invalid JPQL fails here and not when the backend starts on the shared database.
 */
class ContractRepositoriesTest {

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
    void contractRepositoriesAreValid() {
        JpaRepositoryFactory factory = new JpaRepositoryFactory(em);
        assertNotNull(factory.getRepository(ContractRepository.class));
        assertNotNull(factory.getRepository(ContractDealTypeRepository.class));
        assertNotNull(factory.getRepository(ProductCategoryRepository.class));
        assertNotNull(factory.getRepository(ProductFamilyRepository.class));
        assertNotNull(factory.getRepository(ProductSkuRepository.class));
        assertNotNull(factory.getRepository(CompanyDomainRepository.class));
        assertNotNull(factory.getRepository(ContractEventRepository.class));
        assertNotNull(factory.getRepository(CompanyAccountProfileRepository.class));
        assertNotNull(factory.getRepository(CompanyAccountTeamRepository.class));
        assertNotNull(factory.getRepository(ContractDocumentRepository.class));
        assertNotNull(factory.getRepository(ContractDocumentDataRepository.class));
        assertNotNull(factory.getRepository(ContractSignerRepository.class));
        assertNotNull(factory.getRepository(ContractDocumentSearchRepository.class));
    }
}
