package com.econz.crm.campaign;

import com.econz.crm.access.RecordAccessService;
import com.econz.crm.common.exception.ResourceNotFoundException;
import com.econz.crm.user.User;
import org.junit.jupiter.api.Test;

import java.util.Optional;
import java.util.UUID;

import static org.junit.jupiter.api.Assertions.assertSame;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

/** A campaign outside the user's visibility must look exactly like one that does not exist. */
class CampaignAccessGuardTest {

    private final CampaignRepository campaigns = mock(CampaignRepository.class);
    private final RecordAccessService access = mock(RecordAccessService.class);
    private final CampaignAccessGuard guard = new CampaignAccessGuard(campaigns, access);
    private final User user = User.builder().id(UUID.randomUUID()).name("U").email("u@x.com").build();

    private Campaign campaign() {
        Campaign c = new Campaign();
        c.setId(UUID.randomUUID());
        when(campaigns.findById(c.getId())).thenReturn(Optional.of(c));
        return c;
    }

    @Test
    void aVisibleCampaignIsReturned() {
        Campaign c = campaign();
        when(access.canViewCampaign(user, c)).thenReturn(true);
        assertSame(c, guard.requireView(user, c.getId()));
    }

    @Test
    void aCampaignTheUserMayNotSeeIsReportedAsNotFound() {
        Campaign c = campaign();
        when(access.canViewCampaign(user, c)).thenReturn(false);
        assertThrows(ResourceNotFoundException.class, () -> guard.requireView(user, c.getId()));
    }

    @Test
    void anUnknownCampaignIsNotFound() {
        UUID id = UUID.randomUUID();
        when(campaigns.findById(id)).thenReturn(Optional.empty());
        assertThrows(ResourceNotFoundException.class, () -> guard.requireView(user, id));
    }
}
