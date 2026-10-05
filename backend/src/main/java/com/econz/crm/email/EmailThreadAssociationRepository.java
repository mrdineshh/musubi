package com.econz.crm.email;

import org.springframework.data.jpa.repository.JpaRepository;

import java.util.List;
import java.util.UUID;

public interface EmailThreadAssociationRepository extends JpaRepository<EmailThreadAssociation, UUID> {

    List<EmailThreadAssociation> findByThreadId(UUID threadId);

    List<EmailThreadAssociation> findByThread(EmailThread thread);

    boolean existsByThreadAndObjectTypeAndRecordId(EmailThread thread, String objectType, UUID recordId);

    void deleteByThreadAndObjectTypeAndRecordId(EmailThread thread, String objectType, UUID recordId);
}
