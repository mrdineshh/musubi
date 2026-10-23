package com.econz.crm.sharing;

import com.econz.crm.access.RecordAccessService;
import com.econz.crm.common.exception.ForbiddenException;
import com.econz.crm.common.exception.ResourceNotFoundException;
import com.econz.crm.company.Company;
import com.econz.crm.company.CompanyRepository;
import com.econz.crm.sharing.dto.SharingInfoResponse;
import com.econz.crm.user.User;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.InjectMocks;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;

import java.util.List;
import java.util.Optional;
import java.util.UUID;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.mockito.Mockito.*;

@ExtendWith(MockitoExtension.class)
class RecordSharingServiceTest {

    @Mock RecordTeamAccessRepository teamAccessRepo;
    @Mock RecordUserShareRepository userShareRepo;
    @Mock CompanyRepository companyRepository;
    @Mock RecordAccessService recordAccessService;
    @InjectMocks RecordSharingService service;

    private final UUID recordId = UUID.randomUUID();
    private final User actor = new User();

    @Test
    void sharingInfoIsForbiddenWhenActorCannotViewTheRecord() {
        Company company = new Company();
        when(companyRepository.findById(recordId)).thenReturn(Optional.of(company));
        when(recordAccessService.canViewCompany(actor, company)).thenReturn(false);

        assertThrows(ForbiddenException.class, () -> service.getSharingInfo("companies", recordId, actor));
        verifyNoInteractions(teamAccessRepo, userShareRepo);
    }

    @Test
    void sharingInfoIsReturnedWhenActorCanViewTheRecord() {
        Company company = new Company();
        when(companyRepository.findById(recordId)).thenReturn(Optional.of(company));
        when(recordAccessService.canViewCompany(actor, company)).thenReturn(true);
        when(teamAccessRepo.findByObjectTypeAndRecordId("COMPANY", recordId)).thenReturn(List.of());
        when(userShareRepo.findByObjectTypeAndRecordId("COMPANY", recordId)).thenReturn(List.of());

        SharingInfoResponse info = service.getSharingInfo("companies", recordId, actor);

        assertEquals(0, info.teams().size());
        assertEquals(0, info.users().size());
    }

    @Test
    void sharingInfoOfAMissingRecordIsNotFound() {
        when(companyRepository.findById(recordId)).thenReturn(Optional.empty());

        assertThrows(ResourceNotFoundException.class, () -> service.getSharingInfo("company", recordId, actor));
    }
}
