package com.econz.crm.association;

import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;
import org.springframework.stereotype.Repository;

import java.util.List;
import java.util.UUID;

@Repository
public interface AssociationRepository extends JpaRepository<Association, UUID> {

    boolean existsByFromObjectTypeAndFromRecordIdAndToObjectTypeAndToRecordIdAndAssociationType(
            ObjectType fromObjectType, UUID fromRecordId,
            ObjectType toObjectType, UUID toRecordId,
            String associationType
    );

    boolean existsByFromObjectTypeAndFromRecordIdAndToObjectTypeAndToRecordId(
            ObjectType fromObjectType, UUID fromRecordId,
            ObjectType toObjectType, UUID toRecordId
    );

    void deleteByFromObjectTypeAndFromRecordIdAndToObjectTypeAndToRecordId(
            ObjectType fromObjectType, UUID fromRecordId,
            ObjectType toObjectType, UUID toRecordId
    );

    List<Association> findByFromObjectTypeAndFromRecordId(ObjectType fromObjectType, UUID fromRecordId);

    List<Association> findByToObjectTypeAndToRecordId(ObjectType toObjectType, UUID toRecordId);

    List<Association> findByFromObjectTypeAndFromRecordIdAndToObjectType(
            ObjectType fromObjectType, UUID fromRecordId, ObjectType toObjectType
    );

    @Query("""
        SELECT a FROM Association a
        WHERE (a.fromObjectType = :objType AND a.fromRecordId = :recordId)
           OR (a.toObjectType = :objType AND a.toRecordId = :recordId)
        ORDER BY a.createdAt DESC
        """)
    List<Association> findAllForRecord(@Param("objType") ObjectType objType, @Param("recordId") UUID recordId);

    void deleteByFromObjectTypeAndFromRecordId(ObjectType fromObjectType, UUID fromRecordId);

    void deleteByToObjectTypeAndToRecordId(ObjectType toObjectType, UUID toRecordId);
}
