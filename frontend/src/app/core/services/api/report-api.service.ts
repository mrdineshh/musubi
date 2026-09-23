import { Injectable, inject } from '@angular/core';
import { Observable } from 'rxjs';
import { ApiClientService, ApiResponse, QueryParams } from './api-client.service';

// ─── Shared Report Types ──────────────────────────────────────────────────────

export interface ReportRow {
  columns: Record<string, string | number | null>;
  entityId?: string | null;
  entityType?: string | null;
}

export interface ReportResponse {
  headers: string[];
  rows: ReportRow[];
  page: number;
  size: number;
  totalElements: number;
  totalPages: number;
  aggregates: Record<string, string>;
}

// ─── Filter Types ─────────────────────────────────────────────────────────────

export interface ReportFilterParams {
  reportKey?: string;
  title?: string;
  page?: number;
  size?: number;
  dateFrom?: string;
  dateTo?: string;
  stage?: string;
  dealStage?: string;
  ownerId?: string;
  companyId?: string;
  industry?: string;
  lifecycleStage?: string;
  leadStatus?: string;
  companyType?: string;
  activityType?: string;
  status?: string;
  direction?: string;
  recordType?: string;
  userId?: string;
  [key: string]: string | number | undefined;
}

export interface CustomReportRequest {
  objectType: string;
  title?: string;
  fields?: string[];
  dateFrom?: string;
  dateTo?: string;
  stage?: string;
  industry?: string;
  lifecycleStage?: string;
  leadStatus?: string;
  companyType?: string;
  activityType?: string;
  status?: string;
  direction?: string;
  ownerId?: string;
  companyId?: string;
  groupBy?: string;
  calculation?: string;
  calculationField?: string;
  sortField?: string;
  sortDirection?: string;
  page?: number;
  size?: number;
}

export interface DrilldownRequest {
  /** Key of the report the user was viewing, e.g. "contacts-by-lead-status" */
  reportKey: string;
  /** Column map of the clicked row used as dimension filter, e.g. {"Lead Status": "New"} */
  rowContext: Record<string, string>;
  // Active page-level filters
  dateFrom?: string;
  dateTo?: string;
  stage?: string;
  dealStage?: string;
  ownerId?: string;
  companyId?: string;
  industry?: string;
  lifecycleStage?: string;
  leadStatus?: string;
  companyType?: string;
  activityType?: string;
  status?: string;
  direction?: string;
  recordType?: string;
  userId?: string;
  page?: number;
  size?: number;
}

// ─── Service ─────────────────────────────────────────────────────────────────

@Injectable({ providedIn: 'root' })
export class ReportApiService {
  private api = inject(ApiClientService);

  // ── Unified Predefined Endpoints ──────────────────────────────────────────

  executeReport(params: ReportFilterParams): Observable<ApiResponse<ReportResponse>> {
    return this.api.get<ApiResponse<ReportResponse>>('/reports/execute', params as unknown as QueryParams);
  }

  getReportByKey(reportKey: string, params?: ReportFilterParams): Observable<ApiResponse<ReportResponse>> {
    return this.api.get<ApiResponse<ReportResponse>>(
      `/reports/${encodeURIComponent(reportKey)}`,
      params as unknown as QueryParams
    );
  }

  exportPredefinedToSheets(googleToken: string, params: ReportFilterParams): Observable<ApiResponse<string>> {
    return this.api.postWithHeaders<ApiResponse<string>>(
      '/reports/export/google-sheets',
      {},
      { 'Google-Access-Token': googleToken },
      params as unknown as QueryParams
    );
  }

  // ── Custom Report Builder Endpoints ───────────────────────────────────────

  executeCustomReport(payload: CustomReportRequest): Observable<ApiResponse<ReportResponse>> {
    return this.api.post<ApiResponse<ReportResponse>>('/reports/custom', payload);
  }

  exportCustomToSheets(googleToken: string, payload: CustomReportRequest): Observable<ApiResponse<string>> {
    return this.api.postWithHeaders<ApiResponse<string>>(
      '/reports/custom/export/google-sheets',
      payload,
      { 'Google-Access-Token': googleToken }
    );
  }

  // ── Universal Drill-Down Endpoints ───────────────────────────────────────────

  executeDrilldown(payload: DrilldownRequest): Observable<ApiResponse<ReportResponse>> {
    return this.api.post<ApiResponse<ReportResponse>>('/reports/drilldown', payload);
  }

  exportDrilldownToSheets(googleToken: string, payload: DrilldownRequest): Observable<ApiResponse<string>> {
    return this.api.postWithHeaders<ApiResponse<string>>(
      '/reports/drilldown/export/google-sheets',
      payload,
      { 'Google-Access-Token': googleToken }
    );
  }

  // ── Backward Compatible View Endpoints ───────────────────────────────────

  getDealsReport(filters?: QueryParams): Observable<ApiResponse<ReportResponse>> {
    return this.api.get<ApiResponse<ReportResponse>>('/reports/deals', filters);
  }

  getActivitiesReport(filters?: QueryParams): Observable<ApiResponse<ReportResponse>> {
    return this.api.get<ApiResponse<ReportResponse>>('/reports/activities', filters);
  }

  getContactsReport(filters?: QueryParams): Observable<ApiResponse<ReportResponse>> {
    return this.api.get<ApiResponse<ReportResponse>>('/reports/contacts', filters);
  }

  getCompaniesReport(filters?: QueryParams): Observable<ApiResponse<ReportResponse>> {
    return this.api.get<ApiResponse<ReportResponse>>('/reports/companies', filters);
  }

  // ── Backward Compatible Export Endpoints ──────────────────────────────────

  exportDealsToSheets(googleToken: string, filters?: QueryParams): Observable<ApiResponse<string>> {
    return this.api.postWithHeaders<ApiResponse<string>>(
      '/reports/deals/export/google-sheets', {}, { 'Google-Access-Token': googleToken }, filters
    );
  }

  exportActivitiesToSheets(googleToken: string, filters?: QueryParams): Observable<ApiResponse<string>> {
    return this.api.postWithHeaders<ApiResponse<string>>(
      '/reports/activities/export/google-sheets', {}, { 'Google-Access-Token': googleToken }, filters
    );
  }

  exportContactsToSheets(googleToken: string, filters?: QueryParams): Observable<ApiResponse<string>> {
    return this.api.postWithHeaders<ApiResponse<string>>(
      '/reports/contacts/export/google-sheets', {}, { 'Google-Access-Token': googleToken }, filters
    );
  }

  exportCompaniesToSheets(googleToken: string, filters?: QueryParams): Observable<ApiResponse<string>> {
    return this.api.postWithHeaders<ApiResponse<string>>(
      '/reports/companies/export/google-sheets', {}, { 'Google-Access-Token': googleToken }, filters
    );
  }
}
