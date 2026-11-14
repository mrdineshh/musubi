package com.econz.crm.realtime;

import com.econz.crm.activity.Activity;
import com.econz.crm.activity.ActivityType;
import com.econz.crm.association.Association;
import com.econz.crm.association.ObjectType;
import com.econz.crm.company.Company;
import com.econz.crm.contact.Contact;
import com.zaxxer.hikari.HikariDataSource;
import jakarta.persistence.Entity;
import jakarta.persistence.MappedSuperclass;
import org.hibernate.Session;
import org.hibernate.SessionFactory;
import org.hibernate.boot.MetadataSources;
import org.hibernate.boot.registry.StandardServiceRegistry;
import org.hibernate.boot.registry.StandardServiceRegistryBuilder;
import org.junit.jupiter.api.AfterAll;
import org.junit.jupiter.api.BeforeAll;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.config.BeanDefinition;
import org.springframework.context.annotation.ClassPathScanningCandidateComponentProvider;
import org.springframework.core.type.filter.AnnotationTypeFilter;
import org.springframework.jdbc.core.JdbcTemplate;

import java.time.LocalDateTime;
import java.util.List;
import java.util.UUID;
import java.util.function.Consumer;

import static org.assertj.core.api.Assertions.assertThat;
import static org.junit.jupiter.api.Assumptions.assumeTrue;

/**
 * Runs the change listener inside real Hibernate against a real Postgres: saves records, commits (or rolls back) and
 * checks the notes the feed then holds. Needs a throwaway database, so it only runs when one is given:
 * {@code mvn test -Dtest=RecordChangeListenerIT -Drealtime.it.url=jdbc:postgresql://localhost:55433/postgres
 * -Drealtime.it.password=t}. The schema is created from the entities (create-drop): never point it at a real database.
 */
class RecordChangeListenerIT {

    private static SessionFactory sessionFactory;
    private static HikariDataSource dataSource;
    /** Auto-commit connections for setting up and reading the feed. */
    private static HikariDataSource plain;

    @BeforeAll
    static void start() {
        String url = System.getProperty("realtime.it.url");
        assumeTrue(url != null && !url.isBlank(), "no test database given");

        dataSource = new HikariDataSource();
        dataSource.setJdbcUrl(url);
        dataSource.setUsername(System.getProperty("realtime.it.user", "postgres"));
        dataSource.setPassword(System.getProperty("realtime.it.password", ""));
        dataSource.setAutoCommit(false);
        plain = new HikariDataSource();
        plain.setJdbcUrl(url);
        plain.setUsername(dataSource.getUsername());
        plain.setPassword(dataSource.getPassword());
        plain.setMaximumPoolSize(2);

        ClassPathScanningCandidateComponentProvider scanner = new ClassPathScanningCandidateComponentProvider(false);
        scanner.addIncludeFilter(new AnnotationTypeFilter(Entity.class));
        scanner.addIncludeFilter(new AnnotationTypeFilter(MappedSuperclass.class));
        StandardServiceRegistry registry = new StandardServiceRegistryBuilder()
                .applySetting("hibernate.dialect", "org.hibernate.dialect.PostgreSQLDialect")
                .applySetting("hibernate.connection.datasource", dataSource)
                .applySetting("hibernate.hbm2ddl.auto", "create-drop")
                .build();
        MetadataSources sources = new MetadataSources(registry);
        for (BeanDefinition bd : scanner.findCandidateComponents("com.econz.crm")) {
            sources.addAnnotatedClassName(bd.getBeanClassName());
        }
        sessionFactory = sources.buildMetadata().buildSessionFactory();

        new JdbcTemplate(autoCommit()).execute("""
                CREATE TABLE IF NOT EXISTS record_changes (
                    id BIGSERIAL PRIMARY KEY, object_type VARCHAR(20) NOT NULL, record_id UUID NOT NULL,
                    kind VARCHAR(20) NOT NULL, created_at TIMESTAMPTZ NOT NULL DEFAULT now())
                """);
        new RecordChangeListener(sessionFactory, new RecordChangeWriter(dataSource)).register();
    }

    private static javax.sql.DataSource autoCommit() {
        return plain;
    }

    @AfterAll
    static void stop() {
        if (sessionFactory != null) sessionFactory.close();
        if (dataSource != null) dataSource.close();
        if (plain != null) plain.close();
    }

    @BeforeEach
    void clearFeed() {
        new JdbcTemplate(autoCommit()).update("DELETE FROM record_changes");
    }

    private void inTransaction(Consumer<Session> work, boolean commit) {
        try (Session s = sessionFactory.openSession()) {
            s.beginTransaction();
            work.accept(s);
            s.flush();
            if (commit) s.getTransaction().commit(); else s.getTransaction().rollback();
        }
    }

    private List<String> notes() {
        return new JdbcTemplate(autoCommit()).queryForList(
                "SELECT object_type || ':' || record_id || ':' || kind FROM record_changes ORDER BY id", String.class);
    }

    private Company company() {
        Company c = new Company();
        c.setCompanyName("Acme " + UUID.randomUUID());
        c.setDomain("acme-" + UUID.randomUUID() + ".com");
        return c;
    }

    private Contact contact(Company company) {
        Contact c = new Contact();
        c.setFirstName("Asha");
        c.setLastName("Rao");
        c.setEmail("asha." + UUID.randomUUID() + "@example.com");
        c.setCompany(company);
        return c;
    }

    @Test
    void committedSavesAreNotedAndRollbacksAreNot() {
        Company company = company();
        inTransaction(s -> s.persist(company), true);
        assertThat(notes()).containsExactly("COMPANY:" + company.getId() + ":RECORD");

        clearFeed();
        Contact contact = contact(company);
        inTransaction(s -> s.persist(contact), true);
        assertThat(notes()).containsExactlyInAnyOrder(
                "CONTACT:" + contact.getId() + ":RECORD",
                "COMPANY:" + company.getId() + ":RELATED");

        clearFeed();
        inTransaction(s -> s.merge(contact).setJobTitle("Rolled back"), false);
        assertThat(notes()).isEmpty();
    }

    @Test
    void activityLinkedToAContactChangesItsTimeline() {
        Company company = company();
        Contact contact = contact(company);
        inTransaction(s -> { s.persist(company); s.persist(contact); }, true);

        clearFeed();
        Activity activity = new Activity();
        activity.setActivityType(ActivityType.NOTE);
        activity.setSubject("Called about renewal");
        activity.setActivityDate(LocalDateTime.now());
        inTransaction(s -> {
            s.persist(activity);
            Association link = new Association();
            link.setFromObjectType(ObjectType.ACTIVITY);
            link.setFromRecordId(activity.getId());
            link.setToObjectType(ObjectType.CONTACT);
            link.setToRecordId(contact.getId());
            link.setAssociationType("ACTIVITY_TO_CONTACT");
            s.persist(link);
        }, true);
        assertThat(notes()).contains("CONTACT:" + contact.getId() + ":ACTIVITY");

        // Editing the activity later finds the contact through the stored link.
        clearFeed();
        inTransaction(s -> s.merge(activity).setSubject("Called about renewal (edited)"), true);
        assertThat(notes()).containsExactly("CONTACT:" + contact.getId() + ":ACTIVITY");
    }

    @Test
    void changingOnlyARolesPermissionsIsNoted() {
        com.econz.crm.rbac.Permission perm = com.econz.crm.rbac.Permission.builder()
                .name("it.perm." + UUID.randomUUID()).module("IT").description("x").build();
        com.econz.crm.rbac.Role role = com.econz.crm.rbac.Role.builder().name("IT_" + UUID.randomUUID().toString().substring(0, 8)).build();
        inTransaction(s -> { s.persist(perm); s.persist(role); }, true);

        clearFeed();
        inTransaction(s -> s.merge(role).getPermissions().add(s.merge(perm)), true);
        assertThat(notes()).contains("ROLE:" + RecordChangeMapper.ALL + ":RECORD");
    }

    @Test
    void feedHandsOutNewNotesAfterTheCursor() {
        RecordChangeFeed feed = new RecordChangeFeed(new JdbcTemplate(autoCommit()));
        long start = feed.since(null).cursor();

        Company company = company();
        inTransaction(s -> s.persist(company), true);

        RecordChangeFeed.Page page = feed.since(start);
        assertThat(page.changes()).extracting(RecordChangeFeed.Change::recordId).contains(company.getId());
        assertThat(page.cursor()).isGreaterThan(start);
        assertThat(page.overflow()).isFalse();
    }
}
