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

/** Generic breakdown metric for owner/team/role-specific charts. */
export interface BreakdownMetric {
  id: string;
  label: string;
  count: number;
  secondaryCount?: number;
  totalAmount?: string;
  totalAmountRaw?: number;
  color: string;
}

export interface DashboardResponse {
  // Common KPIs
  kpis: DashboardKpis;

  // Common charts
  dealsByStage: StageMetric[];
  dealValueByStage: StageMetric[];
  activitiesByType: TypeCount[];

  // Time-series charts
  companiesCreatedOverTime: TimeSeriesPoint[];
  contactsCreatedOverTime: TimeSeriesPoint[];
  dealsCreatedOverTime: TimeSeriesPoint[];
  activitiesOverTime: TimeSeriesPoint[];

  // Email charts
  sentVsReceivedEmails: DirectionCount[];
  emailActivityOverTime: EmailTimeSeriesPoint[];

  // Role-specific: Breakdown by owner/rep (SALES_MANAGER, ADMIN, SUPER_ADMIN)
  dealsByOwner?: BreakdownMetric[];
  dealValueByOwner?: BreakdownMetric[];
  activitiesByOwner?: BreakdownMetric[];

  // Role-specific: Team breakdowns (ADMIN, SUPER_ADMIN, SALES_MANAGER)
  dealValueByTeam?: BreakdownMetric[];

  // Role-specific: Super Admin user/system stats
  usersByRole?: BreakdownMetric[];
  activitiesByRole?: BreakdownMetric[];
  recordsCreatedByRole?: BreakdownMetric[];

  // Metadata
  dateFrom: string;
  dateTo: string;
  asOf: string;

  /** The current user's role — used by frontend to render role-specific sections. */
  userRole: string;

  /** Human-readable data scope explanation for the banner. */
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
