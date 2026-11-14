package com.econz.crm.realtime;

import com.econz.crm.activity.Activity;
import com.econz.crm.association.Association;
import com.econz.crm.association.ObjectType;
import com.econz.crm.campaign.Campaign;
import com.econz.crm.campaign.CampaignContact;
import com.econz.crm.company.Company;
import com.econz.crm.contact.Contact;
import com.econz.crm.contract.ContractEvent;
import com.econz.crm.meeting.Meeting;
import org.junit.jupiter.api.Test;

import java.util.ArrayList;
import java.util.List;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;

class RecordChangeMapperTest {

    private final List<RecordChange> changes = new ArrayList<>();
    private final List<UUID> activities = new ArrayList<>();

    private void map(Object entity) {
        RecordChangeMapper.map(entity, changes::add, activities::add);
    }

    @Test
    void contactChangesItselfAndItsCompanysRelatedList() {
        Company company = new Company();
        company.setId(UUID.randomUUID());
        Contact contact = new Contact();
        contact.setId(UUID.randomUUID());
        contact.setCompany(company);

        map(contact);

        assertThat(changes).containsExactly(
                new RecordChange("CONTACT", contact.getId(), RecordChange.RECORD),
                new RecordChange("COMPANY", company.getId(), RecordChange.RELATED));
    }

    @Test
    void linkToAnActivityChangesTheOtherRecordsTimeline() {
        UUID contactId = UUID.randomUUID();
        Association link = new Association();
        link.setFromObjectType(ObjectType.ACTIVITY);
        link.setFromRecordId(UUID.randomUUID());
        link.setToObjectType(ObjectType.CONTACT);
        link.setToRecordId(contactId);

        map(link);

        assertThat(changes).containsExactly(new RecordChange("CONTACT", contactId, RecordChange.ACTIVITY));
    }

    @Test
    void linkBetweenTwoRecordsChangesBothRelatedLists() {
        UUID dealId = UUID.randomUUID();
        UUID contactId = UUID.randomUUID();
        Association link = new Association();
        link.setFromObjectType(ObjectType.DEAL);
        link.setFromRecordId(dealId);
        link.setToObjectType(ObjectType.CONTACT);
        link.setToRecordId(contactId);

        map(link);

        assertThat(changes).containsExactly(
                new RecordChange("DEAL", dealId, RecordChange.RELATED),
                new RecordChange("CONTACT", contactId, RecordChange.RELATED));
    }

    @Test
    void activitiesAndMeetingsAreReportedByActivityId() {
        Activity activity = new Activity();
        activity.setId(UUID.randomUUID());
        Meeting meeting = new Meeting();
        meeting.setActivity(activity);

        map(activity);
        map(meeting);

        assertThat(changes).isEmpty();
        assertThat(activities).containsExactly(activity.getId(), activity.getId());
    }

    @Test
    void contractTimelineEventChangesTheContract() {
        ContractEvent event = new ContractEvent();
        event.setContractId(UUID.randomUUID());

        map(event);

        assertThat(changes).containsExactly(new RecordChange("CONTRACT", event.getContractId(), RecordChange.RECORD));
    }

    @Test
    void audienceMemberChangesOnlyTheCampaign() {
        Campaign campaign = new Campaign();
        campaign.setId(UUID.randomUUID());
        CampaignContact member = new CampaignContact();
        member.setCampaign(campaign);

        map(member);

        assertThat(changes).containsExactly(new RecordChange("CAMPAIGN", campaign.getId(), RecordChange.RELATED));
    }

    @Test
    void unrelatedEntitiesAndMissingIdsAreIgnored() {
        map("not an entity");
        map(new Contact());

        assertThat(changes).isEmpty();
        assertThat(activities).isEmpty();
    }
}
