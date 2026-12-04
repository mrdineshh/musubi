import { Injectable, inject } from '@angular/core';
import { Observable } from 'rxjs';
import { ApiClientService, ApiResponse, PagedApiResponse } from './api-client.service';

export interface TemplateDoc {
  id: string; kind: ContractKind; name: string; description: string | null; isDefault: boolean; archived: boolean;
  currentVersion: number; currentVersionId: string | null; updatedAt: string; updatedBy: string | null; versionCount: number; usedBy: number;
}
export interface TemplateVersion { id: string; docId: string; kind: ContractKind; version: number; note: string | null; createdAt: string; createdBy: string | null; body: string | null; }
export interface TemplateOption { id: string; name: string; description: string | null; isDefault: boolean; }
export interface TemplateReference { fields: { name: string; meaning: string }[]; blocks: string[]; }
export interface WordingVersion { id: string; version: number; note: string | null; backToTemplate: boolean; createdAt: string; createdBy: string | null; body: string | null; }
/** A contract's review page: the agreement as a page, the comment threads and the contract's own wording. */
export interface ContractReview {
  contractId: string; contractNumber: string; title: string; customerName: string; kind: ContractKind; status: ContractStatus; statusLabel: string;
  round: number; parts: AgreementPart[]; threads: ReviewComment[]; openThreads: number;
  canComment: boolean; canSendBack: boolean; canRevise: boolean; canEditWording: boolean;
  ownWording: boolean; templateName: string | null; wordingText: string; wordingVersions: WordingVersion[];
  signatures?: SignatureMark[];
}
import { AgreementPart, ReviewComment, SignatureMark } from '../../../shared/components/agreement-review/agreement-review.model';
import {
  AccountProfile,
  AccountProfileRequest,
  AccountTeamRole,
  Contract,
  ContractCatalog,
  PriceNotice,
  ContractFilter,
  LossImpact,
  ContractKind,
  ContractsDashboard,
  ContractCurrency,
  ContractRegion,
  ContractStatus,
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

  /** The "Create contract" button on a deal that has none: a draft made from the deal. */
  fromDeal(dealId: string): Observable<ApiResponse<Contract>> {
    return this.api.post<ApiResponse<Contract>>(`${this.base}/from-deal/${dealId}`, {});
  }

  /** The contracts linked to one deal. */
  /** The contracts a contact is the signing authority of. */
  byContact(contactId: string): Observable<ApiResponse<ContractSummary[]>> {
    return this.api.get<ApiResponse<ContractSummary[]>>(`${this.base}/by-contact/${contactId}`);
  }

  byDeal(dealId: string): Observable<ApiResponse<ContractSummary[]>> {
    return this.api.get<ApiResponse<ContractSummary[]>>(`${this.base}/by-deal/${dealId}`);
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
  /** The agreement as an editable Word document, made from the contract as it stands. */
  wordCopy(contractId: string): Observable<Blob> {
    return this.api.getBlob(`${this.base}/${contractId}/agreement.docx`);
  }

  // ─── Agreement templates (people who manage contracts) ─────────────────────

  templateReference(): Observable<ApiResponse<TemplateReference>> {
    return this.api.get<ApiResponse<TemplateReference>>('/contract-templates/reference');
  }

  templates(): Observable<ApiResponse<TemplateDoc[]>> {
    return this.api.get<ApiResponse<TemplateDoc[]>>('/contract-templates');
  }

  /** The templates a new order or NDA can use (anyone who can see contracts). */
  templateOptions(kind: ContractKind): Observable<ApiResponse<TemplateOption[]>> {
    return this.api.get<ApiResponse<TemplateOption[]>>('/contract-templates/options', { kind });
  }

  createTemplate(kind: ContractKind, name: string, description: string | null, copyFrom: string | null): Observable<ApiResponse<TemplateDoc>> {
    return this.api.post<ApiResponse<TemplateDoc>>('/contract-templates', { kind, name, description, copyFrom });
  }

  updateTemplate(id: string, name: string, description: string | null): Observable<ApiResponse<TemplateDoc>> {
    return this.api.put<ApiResponse<TemplateDoc>>(`/contract-templates/${id}`, { name, description });
  }

  makeTemplateDefault(id: string): Observable<ApiResponse<TemplateDoc>> {
    return this.api.post<ApiResponse<TemplateDoc>>(`/contract-templates/${id}/default`, {});
  }

  archiveTemplate(id: string, archived: boolean): Observable<ApiResponse<TemplateDoc>> {
    return this.api.post<ApiResponse<TemplateDoc>>(`/contract-templates/${id}/archive`, { archived });
  }

  templateVersions(id: string): Observable<ApiResponse<TemplateVersion[]>> {
    return this.api.get<ApiResponse<TemplateVersion[]>>(`/contract-templates/${id}/versions`);
  }

  templateVersion(versionId: string): Observable<ApiResponse<TemplateVersion>> {
    return this.api.get<ApiResponse<TemplateVersion>>(`/contract-templates/versions/${versionId}`);
  }

  saveTemplateVersion(id: string, body: string, note: string | null): Observable<ApiResponse<TemplateVersion>> {
    return this.api.post<ApiResponse<TemplateVersion>>(`/contract-templates/${id}/versions`, { body, note });
  }

  previewTemplate(id: string, body: string | null): Observable<Blob> {
    return this.api.postBlob(`/contract-templates/${id}/preview`, { body });
  }

  documentBlob(contractId: string, documentId: string): Observable<Blob> {
    return this.api.getBlob(`${this.base}/${contractId}/documents/${documentId}/download`);
  }

  documents(filter?: { page?: number; size?: number; search?: string; kind?: string }): Observable<PagedApiResponse<DocumentRow>> {
    return this.api.get<PagedApiResponse<DocumentRow>>(`${this.base}/documents`, { ...filter });
  }

  // ─── Review with the customer ──────────────────────────────────────────────

  review(id: string): Observable<ApiResponse<ContractReview>> {
    return this.api.get<ApiResponse<ContractReview>>(`${this.base}/${id}/review`);
  }

  addComment(id: string, c: { anchorKey: string | null; anchorLabel: string | null; quote: string | null; body: string; internal: boolean }): Observable<ApiResponse<ReviewComment>> {
    return this.api.post<ApiResponse<ReviewComment>>(`${this.base}/${id}/comments`, c);
  }

  replyComment(id: string, threadId: string, body: string, internal: boolean): Observable<ApiResponse<ReviewComment>> {
    return this.api.post<ApiResponse<ReviewComment>>(`${this.base}/${id}/comments/${threadId}/replies`, { body, internal });
  }

  resolveComment(id: string, threadId: string, resolved: boolean): Observable<unknown> {
    return this.api.post(`${this.base}/${id}/comments/${threadId}/resolve`, { resolved });
  }

  deleteComment(id: string, commentId: string): Observable<unknown> {
    return this.api.delete(`${this.base}/${id}/comments/${commentId}`);
  }

  sendBack(id: string): Observable<ApiResponse<Contract>> {
    return this.api.post<ApiResponse<Contract>>(`${this.base}/${id}/send-back`, {});
  }

  saveWording(id: string, body: string, note: string | null): Observable<ApiResponse<WordingVersion>> {
    return this.api.post<ApiResponse<WordingVersion>>(`${this.base}/${id}/wording`, { body, note });
  }

  resetWording(id: string): Observable<ApiResponse<WordingVersion>> {
    return this.api.post<ApiResponse<WordingVersion>>(`${this.base}/${id}/wording/reset`, {});
  }

  previewWording(id: string, body: string | null): Observable<Blob> {
    return this.api.postBlob(`${this.base}/${id}/wording/preview`, { body });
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

  setPriceNotice(needsUpdate: boolean): Observable<ApiResponse<PriceNotice>> {
    return this.api.put<ApiResponse<PriceNotice>>(`${this.base}/catalog/price-notice`, { needsUpdate });
  }

  updateDealType(code: string, partnerDiscount: number, active: boolean): Observable<ApiResponse<DealType>> {
    return this.api.put<ApiResponse<DealType>>(`${this.base}/catalog/deal-types/${code}`, { partnerDiscount, active });
  }

  saveCategory(id: string | null, name: string, active: boolean, annexureText?: string): Observable<ApiResponse<ProductCategory>> {
    const body = { name, active, annexureText: annexureText ?? null };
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

  deleteSku(id: string): Observable<unknown> {
    return this.api.delete(`${this.base}/catalog/skus/${id}`);
  }

  deleteFamily(id: string): Observable<unknown> {
    return this.api.delete(`${this.base}/catalog/families/${id}`);
  }

  deleteCategory(id: string): Observable<unknown> {
    return this.api.delete(`${this.base}/catalog/categories/${id}`);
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

  /** The customer will not renew one product of a completed order. */
  stopRenewal(contractId: string, lineId: string): Observable<ApiResponse<Contract>> {
    return this.api.post<ApiResponse<Contract>>(`${this.base}/${contractId}/lines/${lineId}/stop-renewal`, {});
  }

  /** What marking the domain as lost would do. */
  domainLossImpact(companyId: string, domainId: string): Observable<ApiResponse<LossImpact>> {
    return this.api.get<ApiResponse<LossImpact>>(`/companies/${companyId}/domains/${domainId}/loss-impact`);
  }

  removeDomain(companyId: string, domainId: string): Observable<ApiResponse<AccountProfile>> {
    return this.api.delete<ApiResponse<AccountProfile>>(`/companies/${companyId}/domains/${domainId}`);
  }

  saveAccountTeam(companyId: string, members: Partial<Record<AccountTeamRole, string | null>>): Observable<ApiResponse<AccountProfile>> {
    return this.api.put<ApiResponse<AccountProfile>>(`/companies/${companyId}/account-team`, { members });
  }
}
