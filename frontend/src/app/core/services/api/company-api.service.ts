import { Injectable, inject } from '@angular/core';
import { Observable } from 'rxjs';
import { ApiClientService, ApiResponse, PagedApiResponse, QueryParams } from './api-client.service';

import { OwnerSummary } from './ownership-api.service';
import { TeamSummaryDto } from './team-api.service';

export interface Company {
  id: string;
  companyName: string;
  domain?: string;
  website?: string;
  industry?: string;
  numberOfEmployees?: number;
  annualRevenue?: number;
  phone?: string;
  address?: string;
  city?: string;
  stateRegion?: string;
  countryRegion?: string;
  postalCode?: string;
  companyType?: string;
  lifecycleStage?: string;
  description?: string;
  linkedinCompanyPage?: string;
  lastContacted?: string;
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

export interface CompanyCreateRequest {
  companyName: string;
  domain?: string;
  website?: string;
  industry?: string;
  numberOfEmployees?: number;
  annualRevenue?: number;
  phone?: string;
  address?: string;
  city?: string;
  stateRegion?: string;
  countryRegion?: string;
  postalCode?: string;
  companyType?: string;
  lifecycleStage?: string;
  description?: string;
  linkedinCompanyPage?: string;
  ownerId?: string | null;
  assignedTeamId?: string | null;
  unassignTeam?: boolean;
}

export interface CompanyFilters extends QueryParams {
  industry?: string;
  companyType?: string;
  lifecycleStage?: string;
  ownerId?: string;
  teamId?: string;
  viewId?: string;
}

@Injectable({ providedIn: 'root' })
export class CompanyApiService {
  private api = inject(ApiClientService);

  list(params?: CompanyFilters): Observable<PagedApiResponse<Company>> {
    return this.api.get<PagedApiResponse<Company>>('/companies', params);
  }

  get(id: string): Observable<ApiResponse<Company>> {
    return this.api.get<ApiResponse<Company>>(`/companies/${id}`);
  }

  create(body: CompanyCreateRequest): Observable<ApiResponse<Company>> {
    return this.api.post<ApiResponse<Company>>('/companies', body);
  }

  update(id: string, body: Partial<CompanyCreateRequest>): Observable<ApiResponse<Company>> {
    return this.api.patch<ApiResponse<Company>>(`/companies/${id}`, body);
  }

  delete(id: string): Observable<void> {
    return this.api.delete<void>(`/companies/${id}`);
  }

  getContacts(id: string): Observable<ApiResponse<any[]>> {
    return this.api.get<ApiResponse<any[]>>(`/companies/${id}/contacts`);
  }

  getDeals(id: string): Observable<ApiResponse<any[]>> {
    return this.api.get<ApiResponse<any[]>>(`/companies/${id}/deals`);
  }

  exportToGoogleSheets(googleToken: string, params?: CompanyFilters): Observable<ApiResponse<string>> {
    return this.api.postWithHeaders<ApiResponse<string>>(
      '/companies/export/google-sheets',
      {},
      { 'Google-Access-Token': googleToken },
      params
    );
  }
}
