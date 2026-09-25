package com.econz.crm.sharing;

import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.stereotype.Repository;
import org.springframework.transaction.annotation.Transactional;

import java.util.List;
import java.util.Optional;
import java.util.UUID;

@Repository
public interface RecordTeamAccessRepository extends JpaRepository<RecordTeamAccess, UUID> {

    List<RecordTeamAccess> findByObjectTypeAndRecordId(String objectType, UUID recordId);

    Optional<RecordTeamAccess> findByObjectTypeAndRecordIdAndTeamId(
            String objectType, UUID recordId, UUID teamId);

    boolean existsByObjectTypeAndRecordIdAndTeamId(
            String objectType, UUID recordId, UUID teamId);

    @Modifying
    @Transactional
    void deleteByObjectTypeAndRecordIdAndTeamId(
            String objectType, UUID recordId, UUID teamId);

    /** Used by RecordAccessService to evaluate TEAM path: find all view-allowed entries for a record. */
    List<RecordTeamAccess> findByObjectTypeAndRecordIdAndCanViewTrue(
            String objectType, UUID recordId);

    /** Used by RecordAccessService to evaluate EDIT on TEAM path. */
    List<RecordTeamAccess> findByObjectTypeAndRecordIdAndCanEditTrue(
            String objectType, UUID recordId);

    /** Used by RecordAccessService to evaluate ACTIVITY on TEAM path. */
    List<RecordTeamAccess> findByObjectTypeAndRecordIdAndCanActivityTrue(
            String objectType, UUID recordId);

    @Modifying
    @Transactional
    @org.springframework.data.jpa.repository.Query("DELETE FROM RecordTeamAccess rta WHERE rta.team.id = :teamId")
    void deleteByTeamId(@org.springframework.data.repository.query.Param("teamId") UUID teamId);
}
