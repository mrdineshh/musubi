import { Injectable, inject } from '@angular/core';
import { Observable } from 'rxjs';
import { ApiClientService, ApiResponse, PagedApiResponse } from './api-client.service';
import {
  AccountProfile,
  AccountProfileRequest,
  AccountTeamRole,
  Contract,
  ContractCatalog,
  ContractFilter,
  ContractOverview,
  ContractProduct,
  ContractRequest,
  ContractSummary,
  DealType
} from '../../../features/contracts/models/contract.model';

@Injectable({ providedIn: 'root' })
export class ContractApiService {
  private api = inject(ApiClientService);
  private readonly base = '/contracts';

  list(filter?: ContractFilter): Observable<PagedApiResponse<ContractSummary>> {
    return this.api.get<PagedApiResponse<ContractSummary>>(this.base, { ...filter });
  }

  overview(): Observable<ApiResponse<ContractOverview>> {
    return this.api.get<ApiResponse<ContractOverview>>(`${this.base}/overview`);
  }

  byCompany(companyId: string): Observable<ApiResponse<ContractSummary[]>> {
    return this.api.get<ApiResponse<ContractSummary[]>>(`${this.base}/by-company/${companyId}`);
  }

  get(id: string): Observable<ApiResponse<Contract>> {
    return this.api.get<ApiResponse<Contract>>(`${this.base}/${id}`);
  }

  create(body: ContractRequest): Observable<ApiResponse<Contract>> {
    return this.api.post<ApiResponse<Contract>>(this.base, body);
  }

  update(id: string, body: ContractRequest): Observable<ApiResponse<Contract>> {
    return this.api.put<ApiResponse<Contract>>(`${this.base}/${id}`, body);
  }

  delete(id: string): Observable<void> {
    return this.api.delete<void>(`${this.base}/${id}`);
  }

  submit(id: string): Observable<ApiResponse<Contract>> {
    return this.api.post<ApiResponse<Contract>>(`${this.base}/${id}/submit`, {});
  }

  approve(id: string): Observable<ApiResponse<Contract>> {
    return this.api.post<ApiResponse<Contract>>(`${this.base}/${id}/approve`, {});
  }

  reject(id: string, reason: string): Observable<ApiResponse<Contract>> {
    return this.api.post<ApiResponse<Contract>>(`${this.base}/${id}/reject`, { reason });
  }

  reopen(id: string): Observable<ApiResponse<Contract>> {
    return this.api.post<ApiResponse<Contract>>(`${this.base}/${id}/reopen`, {});
  }

  cancel(id: string, note?: string): Observable<ApiResponse<Contract>> {
    return this.api.post<ApiResponse<Contract>>(`${this.base}/${id}/cancel`, { note: note ?? null });
  }

  // ─── Catalogue ─────────────────────────────────────────────────────────────

  catalog(): Observable<ApiResponse<ContractCatalog>> {
    return this.api.get<ApiResponse<ContractCatalog>>(`${this.base}/catalog`);
  }

  updateDealType(code: string, incentiveRate: number, active: boolean): Observable<ApiResponse<DealType>> {
    return this.api.put<ApiResponse<DealType>>(`${this.base}/catalog/deal-types/${code}`, { incentiveRate, active });
  }

  createProduct(name: string): Observable<ApiResponse<ContractProduct>> {
    return this.api.post<ApiResponse<ContractProduct>>(`${this.base}/catalog/products`, { name, active: true });
  }

  updateProduct(id: string, name: string, active: boolean): Observable<ApiResponse<ContractProduct>> {
    return this.api.put<ApiResponse<ContractProduct>>(`${this.base}/catalog/products/${id}`, { name, active });
  }

  // ─── Company account profile and team ──────────────────────────────────────

  accountProfile(companyId: string): Observable<ApiResponse<AccountProfile>> {
    return this.api.get<ApiResponse<AccountProfile>>(`/companies/${companyId}/account-profile`);
  }

  saveAccountProfile(companyId: string, body: AccountProfileRequest): Observable<ApiResponse<AccountProfile>> {
    return this.api.put<ApiResponse<AccountProfile>>(`/companies/${companyId}/account-profile`, body);
  }

  saveAccountTeam(companyId: string, members: Partial<Record<AccountTeamRole, string | null>>): Observable<ApiResponse<AccountProfile>> {
    return this.api.put<ApiResponse<AccountProfile>>(`/companies/${companyId}/account-team`, { members });
  }
}
