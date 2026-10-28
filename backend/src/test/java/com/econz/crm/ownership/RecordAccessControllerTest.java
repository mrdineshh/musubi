package com.econz.crm.ownership;

import com.econz.crm.ownership.dto.BulkReassignRequest;
import com.econz.crm.rbac.RbacService;
import com.econz.crm.user.User;
import org.junit.jupiter.api.Test;

import java.util.UUID;

import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.*;

class RecordAccessControllerTest {

    @Test
    void reassigningCampaignsNeedsThePermissionToManageCampaigns() {
        OwnershipService service = mock(OwnershipService.class);
        RbacService rbac = mock(RbacService.class);
        User admin = User.builder().id(UUID.randomUUID()).email("a@x.com").build();

        new RecordAccessController(service, rbac)
                .bulkReassign(new BulkReassignRequest("CAMPAIGN", null, UUID.randomUUID(), UUID.randomUUID(), null, false), admin);

        verify(rbac).requirePermission(admin, "campaign.manage");
        verify(service).bulkReassign(any(), eq(admin));
    }
}
