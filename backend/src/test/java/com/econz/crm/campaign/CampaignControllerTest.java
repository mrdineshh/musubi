package com.econz.crm.campaign;

import com.econz.crm.campaign.CampaignDtos.AudienceMember;
import com.econz.crm.rbac.RbacService;
import com.econz.crm.user.User;
import org.junit.jupiter.api.Test;
import org.mockito.ArgumentCaptor;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.PageImpl;
import org.springframework.data.domain.Pageable;
import org.springframework.data.domain.Sort;

import java.util.List;
import java.util.UUID;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.*;

/** Paging parameters must name real properties of the entity being paged, or the query fails at run time. */
class CampaignControllerTest {

    private final CampaignService campaignService = mock(CampaignService.class);
    private final CampaignController controller = new CampaignController(
            campaignService, mock(CampaignSendService.class), mock(CampaignJourneyService.class), mock(CampaignEmailTestService.class),
            mock(RbacService.class), mock(CampaignAccessGuard.class),
            mock(com.econz.crm.audit.AuditLogService.class));
    private final User user = User.builder().id(UUID.randomUUID()).name("U").email("u@x.com").build();

    @Test
    void audienceIsPagedBySortingOnAFieldTheEntityHas() throws Exception {
        when(campaignService.audience(any(), any(), any())).thenReturn(new PageImpl<AudienceMember>(List.of()));

        controller.audience(user, UUID.randomUUID(), 0, 25);

        ArgumentCaptor<Pageable> pageable = ArgumentCaptor.forClass(Pageable.class);
        verify(campaignService).audience(any(), pageable.capture(), any());
        for (Sort.Order order : pageable.getValue().getSort()) {
            assertNotNull(CampaignContact.class.getDeclaredField(order.getProperty()),
                    "CampaignContact has no property " + order.getProperty());
        }
        assertTrue(pageable.getValue().getSort().isSorted());
    }

    @Test
    void audiencePageSizeIsCapped() {
        when(campaignService.audience(any(), any(), any())).thenReturn(Page.empty());

        controller.audience(user, UUID.randomUUID(), -3, 100000);

        ArgumentCaptor<Pageable> pageable = ArgumentCaptor.forClass(Pageable.class);
        verify(campaignService).audience(any(), pageable.capture(), any());
        assertEquals(0, pageable.getValue().getPageNumber());
        assertEquals(100, pageable.getValue().getPageSize());
    }
}
