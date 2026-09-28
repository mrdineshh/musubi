import { Injectable, inject } from '@angular/core';
import { Observable } from 'rxjs';
import { ApiClientService, ApiResponse, PagedApiResponse, QueryParams } from './api-client.service';

import { OwnerSummary } from './ownership-api.service';
import { TeamSummaryDto } from './team-api.service';

export interface Deal {
  id: string;
  dealName: string;
  amount?: number;
  pipeline?: string;
  dealStage?: string;
  closeDate?: string;
  dealOwnerId?: string;
  dealOwnerName?: string;
  owner?: OwnerSummary;
  assignedTeam?: TeamSummaryDto | null;
  dealType?: string;
  topLine?: number;
  bottomLine?: number;
  currency?: string;
  description?: string;
  companyId: string;
  companyName?: string;
  company?: { id: string; companyName: string };
  contactIds?: string[];
  contacts?: { id: string; firstName: string; lastName: string; email?: string; jobTitle?: string }[];
  createdAt: string;
  updatedAt: string;
  createdById?: string;
  createdByName?: string;
  updatedByName?: string;
  canView?: boolean;
  canEdit?: boolean;
  canDelete?: boolean;
  canActivity?: boolean;
}

export interface DealCreateRequest {
  dealName: string;
  companyId: string;
  contactIds: string[];
  amount?: number;
  pipeline?: string;
  dealStage?: string;
  closeDate?: string;
  dealOwnerId?: string;
  assignedTeamId?: string | null;
  unassignTeam?: boolean;
  dealType?: string;
  topLine?: number;
  bottomLine?: number;
  currency?: string;
  description?: string;
}

export interface DealFilters extends QueryParams {
  companyId?: string;
  contactId?: string;
  pipeline?: string;
  dealStage?: string;
  dealType?: string;
  ownerId?: string;
  teamId?: string;
  viewId?: string;
}

@Injectable({ providedIn: 'root' })
export class DealApiService {
  private api = inject(ApiClientService);

  list(params?: DealFilters): Observable<PagedApiResponse<Deal>> {
    return this.api.get<PagedApiResponse<Deal>>('/deals', params);
  }

  get(id: string): Observable<ApiResponse<Deal>> {
    return this.api.get<ApiResponse<Deal>>(`/deals/${id}`);
  }

  create(body: DealCreateRequest): Observable<ApiResponse<Deal>> {
    return this.api.post<ApiResponse<Deal>>('/deals', body);
  }

  update(id: string, body: Partial<DealCreateRequest>): Observable<ApiResponse<Deal>> {
    return this.api.patch<ApiResponse<Deal>>(`/deals/${id}`, body);
  }

  delete(id: string): Observable<void> {
    return this.api.delete<void>(`/deals/${id}`);
  }

  getCompany(id: string): Observable<ApiResponse<unknown>> {
    return this.api.get<ApiResponse<unknown>>(`/deals/${id}/company`);
  }

  getContacts(id: string): Observable<ApiResponse<unknown[]>> {
    return this.api.get<ApiResponse<unknown[]>>(`/deals/${id}/contacts`);
  }



  exportToGoogleSheets(googleToken: string, params?: DealFilters): Observable<ApiResponse<string>> {
    return this.api.postWithHeaders<ApiResponse<string>>(
      '/deals/export/google-sheets',
      {},
      { 'Google-Access-Token': googleToken },
      params
    );
  }
}
