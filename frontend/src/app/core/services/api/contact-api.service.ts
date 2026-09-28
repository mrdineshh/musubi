import { Injectable, inject } from '@angular/core';
import { Observable } from 'rxjs';
import { ApiClientService, ApiResponse, PagedApiResponse, QueryParams } from './api-client.service';

import { OwnerSummary } from './ownership-api.service';
import { TeamSummaryDto } from './team-api.service';

export interface Contact {
  id: string;
  firstName: string;
  lastName: string;
  email: string;
  phone?: string;
  mobilePhone?: string;
  jobTitle?: string;
  companyId: string;
  companyName?: string;
  company?: { id: string; companyName: string };
  lifecycleStage?: string;
  leadStatus?: string;
  address?: string;
  city?: string;
  stateRegion?: string;
  countryRegion?: string;
  country?: string;
  postalCode?: string;
  timeZone?: string;
  owner?: OwnerSummary;
  assignedTeam?: TeamSummaryDto | null;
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

export interface ContactCreateRequest {
  firstName: string;
  lastName: string;
  email: string;
  phone?: string;
  mobilePhone?: string;
  jobTitle?: string;
  companyId: string;
  lifecycleStage?: string;
  leadStatus?: string;
  address?: string;
  city?: string;
  stateRegion?: string;
  country?: string;
  postalCode?: string;
  timeZone?: string;
  ownerId?: string | null;
  assignedTeamId?: string | null;
  unassignTeam?: boolean;
}

export interface ContactFilters extends QueryParams {
  companyId?: string;
  lifecycleStage?: string;
  leadStatus?: string;
  ownerId?: string;
  teamId?: string;
  viewId?: string;
}

@Injectable({ providedIn: 'root' })
export class ContactApiService {
  private api = inject(ApiClientService);

  list(params?: ContactFilters): Observable<PagedApiResponse<Contact>> {
    return this.api.get<PagedApiResponse<Contact>>('/contacts', params);
  }

  get(id: string): Observable<ApiResponse<Contact>> {
    return this.api.get<ApiResponse<Contact>>(`/contacts/${id}`);
  }

  create(body: ContactCreateRequest): Observable<ApiResponse<Contact>> {
    return this.api.post<ApiResponse<Contact>>('/contacts', body);
  }

  update(id: string, body: Partial<ContactCreateRequest>): Observable<ApiResponse<Contact>> {
    return this.api.patch<ApiResponse<Contact>>(`/contacts/${id}`, body);
  }

  delete(id: string): Observable<void> {
    return this.api.delete<void>(`/contacts/${id}`);
  }

  getCompany(id: string): Observable<ApiResponse<unknown>> {
    return this.api.get<ApiResponse<unknown>>(`/contacts/${id}/company`);
  }

  getDeals(id: string): Observable<ApiResponse<unknown[]>> {
    return this.api.get<ApiResponse<unknown[]>>(`/contacts/${id}/deals`);
  }



  exportToGoogleSheets(googleToken: string, params?: ContactFilters): Observable<ApiResponse<string>> {
    return this.api.postWithHeaders<ApiResponse<string>>(
      '/contacts/export/google-sheets',
      {},
      { 'Google-Access-Token': googleToken },
      params
    );
  }
}
