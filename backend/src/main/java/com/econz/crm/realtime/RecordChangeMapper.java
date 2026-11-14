package com.econz.crm.realtime;

import com.econz.crm.activity.Activity;
import com.econz.crm.association.Association;
import com.econz.crm.association.ObjectType;
import com.econz.crm.campaign.Campaign;
import com.econz.crm.campaign.CampaignContact;
import com.econz.crm.company.Company;
import com.econz.crm.contact.Contact;
import com.econz.crm.contract.CompanyAccountProfile;
import com.econz.crm.contract.CompanyAccountTeamMember;
import com.econz.crm.contract.CompanyDomain;
import com.econz.crm.contract.Contract;
import com.econz.crm.contract.ContractEvent;
import com.econz.crm.deal.Deal;
import com.econz.crm.deal.DealContact;
import com.econz.crm.email.EmailMessage;
import com.econz.crm.meeting.Meeting;
import com.econz.crm.property.CustomPropertyValue;
import com.econz.crm.sharing.RecordTeamAccess;
import com.econz.crm.sharing.RecordUserShare;

import java.util.UUID;
import java.util.function.Consumer;

import static com.econz.crm.realtime.RecordChange.ACTIVITY;
import static com.econz.crm.realtime.RecordChange.RECORD;
import static com.econz.crm.realtime.RecordChange.RELATED;

/**
 * Says which records an inserted, updated or deleted entity changes, as seen from the pages users have open.
 * Activities, meetings and email messages are reported by activity id: the records they are linked to are looked up
 * when the transaction has committed (the links may be written later in the same transaction).
 */
final class RecordChangeMapper {

    private RecordChangeMapper() {}

    static void map(Object entity, Consumer<RecordChange> changes, Consumer<UUID> activities) {
        if (entity instanceof Company c) {
            add(changes, "COMPANY", c.getId(), RECORD);
        } else if (entity instanceof Contact c) {
            add(changes, "CONTACT", c.getId(), RECORD);
            if (c.getCompany() != null) add(changes, "COMPANY", c.getCompany().getId(), RELATED);
        } else if (entity instanceof Deal d) {
            add(changes, "DEAL", d.getId(), RECORD);
            if (d.getCompany() != null) add(changes, "COMPANY", d.getCompany().getId(), RELATED);
        } else if (entity instanceof Activity a) {
            if (a.getId() != null) activities.accept(a.getId());
        } else if (entity instanceof Meeting m) {
            if (m.getActivity() != null && m.getActivity().getId() != null) activities.accept(m.getActivity().getId());
        } else if (entity instanceof EmailMessage e) {
            if (e.getActivity() != null && e.getActivity().getId() != null) activities.accept(e.getActivity().getId());
        } else if (entity instanceof Association a) {
            mapAssociation(a, changes);
        } else if (entity instanceof DealContact dc) {
            if (dc.getDeal() != null) add(changes, "DEAL", dc.getDeal().getId(), RELATED);
            if (dc.getContact() != null) add(changes, "CONTACT", dc.getContact().getId(), RELATED);
        } else if (entity instanceof CustomPropertyValue v) {
            if (v.getEntityType() != null) add(changes, v.getEntityType().name(), v.getEntityId(), RECORD);
        } else if (entity instanceof RecordTeamAccess t) {
            add(changes, t.getObjectType(), t.getRecordId(), RECORD);
        } else if (entity instanceof RecordUserShare s) {
            add(changes, s.getObjectType(), s.getRecordId(), RECORD);
        } else if (entity instanceof Contract c) {
            add(changes, "CONTRACT", c.getId(), RECORD);
            if (c.getCompany() != null) add(changes, "COMPANY", c.getCompany().getId(), RELATED);
        } else if (entity instanceof ContractEvent e) {
            add(changes, "CONTRACT", e.getContractId(), RECORD);
        } else if (entity instanceof Campaign c) {
            add(changes, "CAMPAIGN", c.getId(), RECORD);
        } else if (entity instanceof CampaignContact cc) {
            // Only the campaign: an audience import adds thousands of contacts in one go.
            if (cc.getCampaign() != null) add(changes, "CAMPAIGN", cc.getCampaign().getId(), RELATED);
        } else if (entity instanceof CompanyAccountProfile p) {
            add(changes, "COMPANY", p.getCompanyId(), RECORD);
        } else if (entity instanceof CompanyDomain d) {
            add(changes, "COMPANY", d.getCompanyId(), RECORD);
        } else if (entity instanceof CompanyAccountTeamMember m) {
            add(changes, "COMPANY", m.getCompanyId(), RECORD);
        }
    }

    /** A link to an activity changes the other record's timeline; any other link changes both records' related lists. */
    private static void mapAssociation(Association a, Consumer<RecordChange> changes) {
        if (a.getFromObjectType() == null || a.getToObjectType() == null) return;
        boolean fromActivity = a.getFromObjectType() == ObjectType.ACTIVITY;
        boolean toActivity = a.getToObjectType() == ObjectType.ACTIVITY;
        if (!fromActivity) {
            add(changes, a.getFromObjectType().name(), a.getFromRecordId(), toActivity ? ACTIVITY : RELATED);
        }
        if (!toActivity) {
            add(changes, a.getToObjectType().name(), a.getToRecordId(), fromActivity ? ACTIVITY : RELATED);
        }
    }

    private static void add(Consumer<RecordChange> changes, String type, UUID id, String kind) {
        if (type == null || id == null) return;
        changes.accept(new RecordChange(type, id, kind));
    }
}
