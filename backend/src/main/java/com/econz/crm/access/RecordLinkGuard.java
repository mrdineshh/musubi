package com.econz.crm.access;

import com.econz.crm.association.AssociationRepository;
import com.econz.crm.association.ObjectType;
import com.econz.crm.association.dto.AssociationRef;
import com.econz.crm.email.EmailThreadAccess;
import com.econz.crm.user.User;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Component;

import java.util.List;
import java.util.UUID;
import java.util.stream.Collectors;

/**
 * Linking an activity or meeting to a record shows it on that record's timeline, so the person doing the linking must be
 * able to see or work on every record they add. Links the activity already has are left alone: editing something that a
 * colleague also linked elsewhere stays possible.
 */
@Component
@RequiredArgsConstructor
public class RecordLinkGuard {

    private final EmailThreadAccess recordGate;
    private final AssociationRepository associationRepository;

    /**
     * @param activityId the activity being changed, or null for one being created
     * @throws com.econz.crm.common.exception.ForbiddenException for a new link to a record the actor has no access to
     */
    public void requireNewLinks(User actor, UUID activityId, List<AssociationRef> refs) {
        if (actor == null || refs == null || refs.isEmpty()) return;
        var linked = activityId == null ? java.util.Set.<String>of()
                : associationRepository.findByFromObjectTypeAndFromRecordId(ObjectType.ACTIVITY, activityId).stream()
                        .map(a -> a.getToObjectType() + ":" + a.getToRecordId())
                        .collect(Collectors.toSet());
        for (AssociationRef ref : refs) {
            ObjectType type = ref.getObjectType();
            if (type != ObjectType.COMPANY && type != ObjectType.CONTACT && type != ObjectType.DEAL) continue;
            if (!linked.contains(type + ":" + ref.getRecordId())) {
                recordGate.requireRecord(actor, type.name(), ref.getRecordId());
            }
        }
    }
}
