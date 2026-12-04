package com.econz.crm.realtime;

import jakarta.annotation.PostConstruct;
import jakarta.persistence.EntityManagerFactory;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.hibernate.engine.spi.SharedSessionContractImplementor;
import org.hibernate.engine.spi.SessionFactoryImplementor;
import org.hibernate.engine.spi.TransactionCompletionCallbacks;
import org.hibernate.event.service.spi.EventListenerRegistry;
import org.hibernate.event.spi.EventType;
import org.hibernate.event.spi.AbstractCollectionEvent;
import org.hibernate.event.spi.PostCollectionRecreateEvent;
import org.hibernate.event.spi.PostCollectionRecreateEventListener;
import org.hibernate.event.spi.PostCollectionRemoveEvent;
import org.hibernate.event.spi.PostCollectionRemoveEventListener;
import org.hibernate.event.spi.PostCollectionUpdateEvent;
import org.hibernate.event.spi.PostCollectionUpdateEventListener;
import org.hibernate.event.spi.PostDeleteEvent;
import org.hibernate.event.spi.PostDeleteEventListener;
import org.hibernate.event.spi.PostInsertEvent;
import org.hibernate.event.spi.PostInsertEventListener;
import org.hibernate.event.spi.PostUpdateEvent;
import org.hibernate.event.spi.PostUpdateEventListener;
import org.hibernate.persister.entity.EntityPersister;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.stereotype.Component;

import java.util.Collections;
import java.util.LinkedHashSet;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import java.util.WeakHashMap;

/**
 * Notes every insert, update and delete of the records users look at, whichever service made it, and hands the notes
 * to {@link RecordChangeWriter} once the transaction has committed (a rolled-back save writes nothing). This is what
 * lets open pages pick up other users' edits, logged emails, contract and campaign status changes without a reload.
 */
@Slf4j
@Component
@RequiredArgsConstructor
@ConditionalOnProperty(name = "realtime.changes.enabled", havingValue = "true", matchIfMissing = true)
class RecordChangeListener implements PostInsertEventListener, PostUpdateEventListener, PostDeleteEventListener,
        PostCollectionRecreateEventListener, PostCollectionUpdateEventListener, PostCollectionRemoveEventListener {

    private final EntityManagerFactory entityManagerFactory;
    private final RecordChangeWriter writer;

    /** What the current transaction of each session has changed so far. Weak keys: a session that never completes is not kept. */
    private final Map<SharedSessionContractImplementor, Pending> pending = Collections.synchronizedMap(new WeakHashMap<>());

    private static final class Pending {
        final Set<RecordChange> changes = new LinkedHashSet<>();
        final Set<UUID> activityIds = new LinkedHashSet<>();
    }

    @PostConstruct
    void register() {
        EventListenerRegistry registry = entityManagerFactory.unwrap(SessionFactoryImplementor.class)
                .getServiceRegistry().getService(EventListenerRegistry.class);
        if (registry == null) {
            log.warn("[RecordChanges] No Hibernate event registry; live updates are off");
            return;
        }
        registry.appendListeners(EventType.POST_INSERT, this);
        registry.appendListeners(EventType.POST_UPDATE, this);
        registry.appendListeners(EventType.POST_DELETE, this);
        // A change to a collection only (a role's permissions) fires these instead of an update of the owner.
        registry.appendListeners(EventType.POST_COLLECTION_RECREATE, this);
        registry.appendListeners(EventType.POST_COLLECTION_UPDATE, this);
        registry.appendListeners(EventType.POST_COLLECTION_REMOVE, this);
    }

    @Override
    public void onPostInsert(PostInsertEvent event) {
        note(event.getEntity(), event.getSession());
    }

    @Override
    public void onPostUpdate(PostUpdateEvent event) {
        note(event.getEntity(), event.getSession());
    }

    @Override
    public void onPostDelete(PostDeleteEvent event) {
        note(event.getEntity(), event.getSession());
    }

    @Override
    public void onPostRecreateCollection(PostCollectionRecreateEvent event) {
        noteOwner(event);
    }

    @Override
    public void onPostUpdateCollection(PostCollectionUpdateEvent event) {
        noteOwner(event);
    }

    @Override
    public void onPostRemoveCollection(PostCollectionRemoveEvent event) {
        noteOwner(event);
    }

    private void noteOwner(AbstractCollectionEvent event) {
        Object owner = event.getAffectedOwnerOrNull();
        if (owner != null) note(owner, event.getSession());
    }

    @Override
    public boolean requiresPostCommitHandling(EntityPersister persister) {
        return false;
    }

    private void note(Object entity, SharedSessionContractImplementor session) {
        try {
            Pending p = pendingFor(session);
            RecordChangeMapper.map(entity, p.changes::add, p.activityIds::add);
        } catch (RuntimeException e) {
            // Never let live updates break a save.
            log.debug("[RecordChanges] Skipped a change note: {}", e.getMessage());
        }
    }

    private Pending pendingFor(SharedSessionContractImplementor session) {
        synchronized (pending) {
            Pending p = pending.get(session);
            if (p == null) {
                p = new Pending();
                pending.put(session, p);
                // Runs once the transaction is over; Hibernate clears the process afterwards, so the next
                // transaction of the same session registers a fresh one.
                session.asEventSource().getActionQueue().registerCallback(
                        (TransactionCompletionCallbacks.AfterCompletionCallback) (success, s) -> complete(session, success));
            }
            return p;
        }
    }

    private void complete(SharedSessionContractImplementor session, boolean success) {
        Pending p = pending.remove(session);
        if (p == null || !success) return;
        writer.write(p.changes, p.activityIds);
    }
}
