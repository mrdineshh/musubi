package com.econz.crm.email;

import com.econz.crm.access.RecordAccessService;
import com.econz.crm.association.ObjectType;
import com.econz.crm.common.exception.ForbiddenException;
import com.econz.crm.company.CompanyRepository;
import com.econz.crm.contact.ContactRepository;
import com.econz.crm.deal.DealRepository;
import com.econz.crm.rbac.RbacService;
import com.econz.crm.user.User;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Component;
import org.springframework.transaction.annotation.Transactional;

/**
 * Record-level access to an email conversation. The same model as every other activity: a user may see a conversation
 * if they are an admin, if it is in their own mailbox, or if they may access at least one CRM record it is attached to
 * (Contact, Company or Deal) through ownership, sharing or team access.
 */
@Component
@RequiredArgsConstructor
public class EmailThreadAccess {

    private final RbacService rbacService;
    private final RecordAccessService recordAccessService;
    private final EmailThreadAssociationRepository associationRepository;
    private final EmailThreadMailboxRepository mailboxRepository;
    private final ContactRepository contactRepository;
    private final CompanyRepository companyRepository;
    private final DealRepository dealRepository;

    @Transactional(readOnly = true)
    public boolean canAccess(User user, EmailThread thread) {
        if (user == null || thread == null) return false;
        if (rbacService.isAdmin(user)) return true;
        if (!mailboxRepository.findByThreadIdAndUserId(thread.getId(), user.getId()).isEmpty()) return true;

        for (EmailThreadAssociation a : associationRepository.findByThreadId(thread.getId())) {
            boolean ok = switch (ObjectType.valueOf(a.getObjectType())) {
                case CONTACT -> contactRepository.findById(a.getRecordId())
                        .map(c -> recordAccessService.canViewContact(user, c) || recordAccessService.canActivityOnContact(user, c))
                        .orElse(false);
                case COMPANY -> companyRepository.findById(a.getRecordId())
                        .map(c -> recordAccessService.canViewCompany(user, c) || recordAccessService.canActivityOnCompany(user, c))
                        .orElse(false);
                case DEAL -> dealRepository.findById(a.getRecordId())
                        .map(d -> recordAccessService.canViewDeal(user, d) || recordAccessService.canActivityOnDeal(user, d))
                        .orElse(false);
                default -> false;
            };
            if (ok) return true;
        }
        return false;
    }

    /** The user may only link a conversation to a record they can themselves access. */
    @Transactional(readOnly = true)
    public void requireRecord(User user, String objectType, java.util.UUID recordId) {
        if (rbacService.isAdmin(user)) return;
        boolean ok;
        switch (ObjectType.valueOf(objectType)) {
            case CONTACT -> ok = contactRepository.findById(recordId)
                    .map(c -> recordAccessService.canViewContact(user, c) || recordAccessService.canActivityOnContact(user, c)).orElse(false);
            case COMPANY -> ok = companyRepository.findById(recordId)
                    .map(c -> recordAccessService.canViewCompany(user, c) || recordAccessService.canActivityOnCompany(user, c)).orElse(false);
            case DEAL -> ok = dealRepository.findById(recordId)
                    .map(d -> recordAccessService.canViewDeal(user, d) || recordAccessService.canActivityOnDeal(user, d)).orElse(false);
            default -> ok = false;
        }
        if (!ok) throw new ForbiddenException("You do not have access to that record.");
    }

    public void require(User user, EmailThread thread) {
        if (!canAccess(user, thread)) {
            throw new ForbiddenException("You do not have access to this email conversation.");
        }
    }
}
