import { Injectable, inject } from '@angular/core';
import { Observable } from 'rxjs';
import { ApiClientService, ApiResponse, PagedApiResponse, QueryParams } from './api-client.service';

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
  address?: string;
  city?: string;
  stateRegion?: string;
  countryRegion?: string;
  country?: string;
  postalCode?: string;
  timeZone?: string;
  createdAt: string;
  updatedAt: string;
  createdByName?: string;
  updatedByName?: string;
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
  address?: string;
  city?: string;
  stateRegion?: string;
  country?: string;
  postalCode?: string;
  timeZone?: string;
}

export interface ContactFilters extends QueryParams {
  companyId?: string;
  lifecycleStage?: string;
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
      { 'X-Google-Access-Token': googleToken },
      params
    );
  }
}
