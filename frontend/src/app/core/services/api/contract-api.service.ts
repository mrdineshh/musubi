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
  ContractsDashboard,
  ContractCurrency,
  ContractRegion,
  FxRate,
  ContractOverview,
  ProductCategory,
  ProductFamily,
  Sku,
  SkuRequest,
  ContractRequest,
  ContractSummary,
  DealType,
  DocumentRow,
  DocumentView,
  SignatureValue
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

  dashboard(region?: ContractRegion): Observable<ApiResponse<ContractsDashboard>> {
    return this.api.get<ApiResponse<ContractsDashboard>>(`${this.base}/dashboard`, region ? { region } : {});
  }

  fxRates(): Observable<ApiResponse<FxRate[]>> {
    return this.api.get<ApiResponse<FxRate[]>>(`${this.base}/fx-rates`);
  }

  setFxRate(currency: ContractCurrency, rateToInr: number): Observable<ApiResponse<FxRate>> {
    return this.api.put<ApiResponse<FxRate>>(`${this.base}/fx-rates/${currency}`, { rateToInr });
  }

  useAutomaticFxRate(currency: ContractCurrency): Observable<ApiResponse<FxRate[]>> {
    return this.api.post<ApiResponse<FxRate[]>>(`${this.base}/fx-rates/${currency}/auto`, {});
  }

  refreshFxRates(): Observable<ApiResponse<FxRate[]>> {
    return this.api.post<ApiResponse<FxRate[]>>(`${this.base}/fx-rates/refresh`, {});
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

  awaitingManager(): Observable<ApiResponse<ContractSummary[]>> {
    return this.api.get<ApiResponse<ContractSummary[]>>(`${this.base}/awaiting-manager`);
  }

  approve(id: string): Observable<ApiResponse<Contract>> {
    return this.api.post<ApiResponse<Contract>>(`${this.base}/${id}/approve`, {});
  }

  reject(id: string, reason: string): Observable<ApiResponse<Contract>> {
    return this.api.post<ApiResponse<Contract>>(`${this.base}/${id}/reject`, { reason });
  }

  // ─── Signing, sending and documents ────────────────────────────────────────

  /** The Head of RevOps signs for Econz. */
  signInternal(id: string, signature: SignatureValue): Observable<ApiResponse<Contract>> {
    return this.api.post<ApiResponse<Contract>>(`${this.base}/${id}/sign`, { type: signature.type, typedName: signature.typedName, pngBase64: signature.pngBase64 });
  }

  /** The customer signs in their own tool. emailCustomer: send them the clean document now (otherwise the manager sends it). */
  switchToOwnTool(id: string, emailCustomer: boolean): Observable<ApiResponse<Contract>> {
    return this.api.post<ApiResponse<Contract>>(`${this.base}/${id}/own-tool`, { emailCustomer });
  }

  /** The customer's signed copy (PDF). Completes the contract. */
  uploadSignedCopy(id: string, file: File): Observable<ApiResponse<Contract>> {
    const form = new FormData();
    form.append('file', file, file.name);
    return this.api.post<ApiResponse<Contract>>(`${this.base}/${id}/signed-copy`, form);
  }

  customerDeclined(id: string, reason: string): Observable<ApiResponse<Contract>> {
    return this.api.post<ApiResponse<Contract>>(`${this.base}/${id}/customer-declined`, { reason });
  }

  send(id: string): Observable<ApiResponse<Contract>> {
    return this.api.post<ApiResponse<Contract>>(`${this.base}/${id}/send`, {});
  }

  remind(id: string): Observable<ApiResponse<Contract>> {
    return this.api.post<ApiResponse<Contract>>(`${this.base}/${id}/remind`, {});
  }

  previewDocument(id: string): Observable<ApiResponse<DocumentView>> {
    return this.api.post<ApiResponse<DocumentView>>(`${this.base}/${id}/documents`, {});
  }

  /** The PDF itself (the request carries the sign-in, so it is fetched rather than linked). */
  documentBlob(contractId: string, documentId: string): Observable<Blob> {
    return this.api.getBlob(`${this.base}/${contractId}/documents/${documentId}/download`);
  }

  documents(filter?: { page?: number; size?: number; search?: string; kind?: string }): Observable<PagedApiResponse<DocumentRow>> {
    return this.api.get<PagedApiResponse<DocumentRow>>(`${this.base}/documents`, { ...filter });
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

  updateDealType(code: string, partnerDiscount: number, active: boolean): Observable<ApiResponse<DealType>> {
    return this.api.put<ApiResponse<DealType>>(`${this.base}/catalog/deal-types/${code}`, { partnerDiscount, active });
  }

  saveCategory(id: string | null, name: string, active: boolean): Observable<ApiResponse<ProductCategory>> {
    const body = { name, active };
    return id
      ? this.api.put<ApiResponse<ProductCategory>>(`${this.base}/catalog/categories/${id}`, body)
      : this.api.post<ApiResponse<ProductCategory>>(`${this.base}/catalog/categories`, body);
  }

  saveFamily(id: string | null, categoryId: string, name: string, active: boolean): Observable<ApiResponse<ProductFamily>> {
    const body = { categoryId, name, active };
    return id
      ? this.api.put<ApiResponse<ProductFamily>>(`${this.base}/catalog/families/${id}`, body)
      : this.api.post<ApiResponse<ProductFamily>>(`${this.base}/catalog/families`, body);
  }

  saveSku(id: string | null, body: SkuRequest): Observable<ApiResponse<Sku>> {
    return id
      ? this.api.put<ApiResponse<Sku>>(`${this.base}/catalog/skus/${id}`, body)
      : this.api.post<ApiResponse<Sku>>(`${this.base}/catalog/skus`, body);
  }

  // ─── Company account profile and team ──────────────────────────────────────

  accountProfile(companyId: string): Observable<ApiResponse<AccountProfile>> {
    return this.api.get<ApiResponse<AccountProfile>>(`/companies/${companyId}/account-profile`);
  }

  saveAccountProfile(companyId: string, body: AccountProfileRequest): Observable<ApiResponse<AccountProfile>> {
    return this.api.put<ApiResponse<AccountProfile>>(`/companies/${companyId}/account-profile`, body);
  }

  addDomain(companyId: string, domain: string): Observable<ApiResponse<AccountProfile>> {
    return this.api.post<ApiResponse<AccountProfile>>(`/companies/${companyId}/domains`, { domain });
  }

  setDomainStatus(companyId: string, domainId: string, status: 'ACTIVE' | 'LOST', reason?: string): Observable<ApiResponse<AccountProfile>> {
    return this.api.put<ApiResponse<AccountProfile>>(`/companies/${companyId}/domains/${domainId}/status`, { status, reason: reason ?? null });
  }

  removeDomain(companyId: string, domainId: string): Observable<ApiResponse<AccountProfile>> {
    return this.api.delete<ApiResponse<AccountProfile>>(`/companies/${companyId}/domains/${domainId}`);
  }

  saveAccountTeam(companyId: string, members: Partial<Record<AccountTeamRole, string | null>>): Observable<ApiResponse<AccountProfile>> {
    return this.api.put<ApiResponse<AccountProfile>>(`/companies/${companyId}/account-team`, { members });
  }
}
