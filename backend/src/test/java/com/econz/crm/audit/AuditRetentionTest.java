package com.econz.crm.audit;

import com.fasterxml.jackson.databind.ObjectMapper;
import jakarta.persistence.Entity;
import jakarta.persistence.EntityManager;
import jakarta.persistence.MappedSuperclass;
import org.hibernate.SessionFactory;
import org.hibernate.boot.MetadataSources;
import org.hibernate.boot.registry.StandardServiceRegistry;
import org.hibernate.boot.registry.StandardServiceRegistryBuilder;
import org.junit.jupiter.api.Test;
import org.mockito.ArgumentCaptor;
import org.springframework.beans.factory.config.BeanDefinition;
import org.springframework.context.annotation.ClassPathScanningCandidateComponentProvider;
import org.springframework.core.type.filter.AnnotationTypeFilter;
import org.springframework.data.jpa.repository.support.JpaRepositoryFactory;
import org.springframework.test.util.ReflectionTestUtils;

import java.time.LocalDateTime;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

/** Old audit log entries are removed after the retention period. */
class AuditRetentionTest {

    private final AuditLogRepository repository = mock(AuditLogRepository.class);
    private final AuditLogService service = new AuditLogService(repository, new ObjectMapper(), mock(AuditNames.class));

    @Test
    void removesEntriesOlderThanTwelveMonthsAndRecordsIt() {
        when(repository.deleteOlderThan(any())).thenReturn(3);
        LocalDateTime before = LocalDateTime.now().minusMonths(12);

        assertEquals(3, service.purgeExpired());

        ArgumentCaptor<LocalDateTime> cutoff = ArgumentCaptor.forClass(LocalDateTime.class);
        verify(repository).deleteOlderThan(cutoff.capture());
        assertTrue(!cutoff.getValue().isBefore(before) && cutoff.getValue().isBefore(before.plusMinutes(1)));
        ArgumentCaptor<AuditLog> entry = ArgumentCaptor.forClass(AuditLog.class);
        verify(repository).save(entry.capture());
        assertEquals("AUDIT_LOG_PURGED", entry.getValue().getAction());
    }

    @Test
    void writesNothingWhenThereIsNothingToRemove() {
        assertEquals(0, service.purgeExpired());
        verify(repository, never()).save(any());
    }

    @Test
    void zeroMonthsKeepsEverything() {
        ReflectionTestUtils.setField(service, "retentionMonths", 0);
        assertEquals(0, service.purgeExpired());
        verify(repository, never()).deleteOlderThan(any());
    }

    /** Spring Data parses the delete query here, so a mistake fails the build instead of the backend's start. */
    @Test
    void theDeleteQueryIsValid() {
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
        try (SessionFactory sessions = sources.buildMetadata().buildSessionFactory();
             EntityManager em = sessions.createEntityManager()) {
            assertNotNull(new JpaRepositoryFactory(em).getRepository(AuditLogRepository.class));
        }
    }
}
