package com.econz.crm.home;

import com.econz.crm.contract.Contract;
import com.econz.crm.contract.ContractStatus;
import org.junit.jupiter.api.Test;

import static org.assertj.core.api.Assertions.assertThat;

class HomeServiceTextTest {

    private static Contract contract(ContractStatus status, String reason) {
        Contract c = new Contract();
        c.setStatus(status);
        c.setRejectionReason(reason);
        return c;
    }

    @Test
    void saysWhoSentTheContractBack() {
        assertThat(HomeService.sentBackReason(contract(ContractStatus.CHANGES_REQUESTED, null)))
                .isEqualTo("the customer asked for changes");
        assertThat(HomeService.sentBackReason(contract(ContractStatus.REJECTED, "Declined by Priya Nair (customer): price")))
                .isEqualTo("the customer declined to sign");
        assertThat(HomeService.sentBackReason(contract(ContractStatus.REJECTED, "The customer declined to sign: budget")))
                .isEqualTo("the customer declined to sign");
        assertThat(HomeService.sentBackReason(contract(ContractStatus.REJECTED, "Discount too high")))
                .isEqualTo("rejected at approval, see the reason");
    }

    @Test
    void whatChangedLeavesOutRemindersAndRequests() {
        assertThat(HomeService.CHANGE_TYPES).doesNotContain("MEETING_REMINDER", "NEW_USER", "CONTRACT_SUBMITTED")
                .contains("EMAIL_RECEIVED", "DEAL_UPDATED", "CONTRACT_UPDATED");
    }
}
