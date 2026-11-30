package com.econz.crm.access;

import com.econz.crm.association.Association;
import com.econz.crm.association.AssociationRepository;
import com.econz.crm.association.ObjectType;
import com.econz.crm.association.dto.AssociationRef;
import com.econz.crm.common.exception.ForbiddenException;
import com.econz.crm.email.EmailThreadAccess;
import com.econz.crm.user.User;
import org.junit.jupiter.api.Test;

import java.util.List;
import java.util.UUID;

import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.doThrow;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.verifyNoInteractions;
import static org.mockito.Mockito.when;

/** Only records the actor can reach may be newly linked; links already there are not checked again. */
class RecordLinkGuardTest {

    private final EmailThreadAccess gate = mock(EmailThreadAccess.class);
    private final AssociationRepository associations = mock(AssociationRepository.class);
    private final RecordLinkGuard guard = new RecordLinkGuard(gate, associations);
    private final User actor = User.builder().id(UUID.randomUUID()).build();
    private final UUID activity = UUID.randomUUID();
    private final UUID hidden = UUID.randomUUID();

    private static AssociationRef ref(ObjectType type, UUID id) {
        AssociationRef ref = new AssociationRef();
        ref.setObjectType(type);
        ref.setRecordId(id);
        return ref;
    }

    @Test
    void everyRecordOfANewActivityIsChecked() {
        UUID visible = UUID.randomUUID();
        doThrow(new ForbiddenException("no")).when(gate).requireRecord(actor, "DEAL", hidden);

        assertThrows(ForbiddenException.class, () -> guard.requireNewLinks(actor, null,
                List.of(ref(ObjectType.COMPANY, visible), ref(ObjectType.DEAL, hidden))));

        verify(gate).requireRecord(actor, "COMPANY", visible);
    }

    @Test
    void aLinkTheActivityAlreadyHasIsNotCheckedAgain() {
        when(associations.findByFromObjectTypeAndFromRecordId(ObjectType.ACTIVITY, activity)).thenReturn(List.of(
                Association.builder().toObjectType(ObjectType.DEAL).toRecordId(hidden).build()));
        doThrow(new ForbiddenException("no")).when(gate).requireRecord(any(), any(), any());

        guard.requireNewLinks(actor, activity, List.of(ref(ObjectType.DEAL, hidden)));

        assertThrows(ForbiddenException.class,
                () -> guard.requireNewLinks(actor, activity, List.of(ref(ObjectType.CONTACT, UUID.randomUUID()))));
    }

    @Test
    void systemCallsWithoutAnActorAreNotChecked() {
        guard.requireNewLinks(null, null, List.of(ref(ObjectType.DEAL, hidden)));
        verifyNoInteractions(gate);
    }
}
