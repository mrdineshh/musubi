import { Injectable, inject } from '@angular/core';
import { Observable } from 'rxjs';
import { ApiClientService, ApiResponse } from './api-client.service';

export interface DashboardKpis {
  totalCompanies: number;
  totalContacts: number;
  totalDeals: number;
  totalDealValue: number;
  totalDealValueFormatted: string;
  totalTopLine?: number;
  totalTopLineFormatted?: string;
  totalBottomLine?: number;
  totalBottomLineFormatted?: string;
  totalActivities: number;
  trackedEmails: number;
}

export interface StageMetric {
  stage: string;
  count: number;
  totalAmount: number;
  totalAmountFormatted: string;
  totalTopLine?: number;
  totalTopLineFormatted?: string;
  totalBottomLine?: number;
  totalBottomLineFormatted?: string;
  percentage: number;
  color: string;
}

export interface TypeCount {
  type: string;
  label: string;
  count: number;
  percentage: number;
  color: string;
}

export interface DirectionCount {
  direction: string;
  label: string;
  count: number;
  percentage: number;
  color: string;
}

export interface TimeSeriesPoint {
  period: string;
  date: string;
  count: number;
}

export interface EmailTimeSeriesPoint {
  period: string;
  date: string;
  sentCount: number;
  receivedCount: number;
  totalCount: number;
}

export interface DashboardResponse {
  kpis: DashboardKpis;
  dealsByStage: StageMetric[];
  dealValueByStage: StageMetric[];
  companiesCreatedOverTime: TimeSeriesPoint[];
  contactsCreatedOverTime: TimeSeriesPoint[];
  dealsCreatedOverTime: TimeSeriesPoint[];
  activitiesByType: TypeCount[];
  activitiesOverTime: TimeSeriesPoint[];
  sentVsReceivedEmails: DirectionCount[];
  emailActivityOverTime: EmailTimeSeriesPoint[];
  dateFrom: string;
  dateTo: string;
  asOf: string;
  dataScopeNotice: string;
}

@Injectable({
  providedIn: 'root'
})
export class DashboardApiService {
  private api = inject(ApiClientService);

  getDashboard(from?: string, to?: string): Observable<ApiResponse<DashboardResponse>> {
    let url = '/dashboard';
    const params: string[] = [];
    if (from) params.push(`from=${encodeURIComponent(from)}`);
    if (to) params.push(`to=${encodeURIComponent(to)}`);
    if (params.length > 0) {
      url += `?${params.join('&')}`;
    }
    return this.api.get<ApiResponse<DashboardResponse>>(url);
  }
}
