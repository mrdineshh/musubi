import { Injectable, inject } from '@angular/core';
import { Observable } from 'rxjs';
import { ApiClientService, ApiResponse } from './api-client.service';

export interface DashboardKpis {
  totalCompanies: number;
  totalContacts: number;
  totalDeals: number;
  totalDealValue: number;
  totalDealValueFormatted: string;
  totalTopLine: number;
  totalTopLineFormatted: string;
  totalBottomLine: number;
  totalBottomLineFormatted: string;
  totalOpenDeals: number;
  dealWinRate: number;
  dealWinRateFormatted: string;
  averageDealValue: number;
  averageDealValueFormatted: string;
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

/** Team performance & creation analytics for managed/accessible teams. */
export interface TeamAnalytics {
  teamId: string;
  teamName: string;
  activitiesByRep: BreakdownMetric[];
  dealsByRep: BreakdownMetric[];
  dealValueByRep: BreakdownMetric[];
  teamPipeline: StageMetric[];
  companiesCreated: number;
  contactsCreated: number;
  dealsCreated: number;
}

/** Totals over the campaigns the viewer can see, all time. Rates are fractions of sent emails; null while nothing was sent. */
export interface CampaignStats {
  totalCampaigns: number;
  activeCampaigns: number;
  emailsSent: number;
  opened: number;
  clicked: number;
  replied: number;
  unsubscribed: number;
  openRate: number | null;
  replyRate: number | null;
  /** The campaigns with the most emails sent. */
  topCampaigns?: { id: string; name: string; status: string; sent: number; opened: number; replied: number; openRate: number | null }[];
}

export interface DashboardResponse {
  /** Only present for users who may view campaigns. */
  campaigns?: CampaignStats | null;
  // Common KPIs (8 topics, all roles)
  kpis: DashboardKpis;

  // Common pipeline charts
  dealsByStage: StageMetric[];
  dealValueByStage: StageMetric[];

  // Activity & Email charts
  activitiesByType?: TypeCount[];
  activitiesOverTime: TimeSeriesPoint[];
  sentVsReceivedEmails?: DirectionCount[];
  emailActivityOverTime?: EmailTimeSeriesPoint[];

  // Organization Record Creation (Admin, Super Admin)
  companiesCreatedOverTime?: TimeSeriesPoint[];
  contactsCreatedOverTime?: TimeSeriesPoint[];
  dealsCreatedOverTime?: TimeSeriesPoint[];

  // Personal Record Creation: "Created by Me" (Sales Rep, Sales Manager)
  companiesCreatedByMeOverTime?: TimeSeriesPoint[];
  contactsCreatedByMeOverTime?: TimeSeriesPoint[];
  dealsCreatedByMeOverTime?: TimeSeriesPoint[];

  // Viewer Specific Visualizations
  contactsByLifecycleStage?: BreakdownMetric[];
  companiesByIndustry?: BreakdownMetric[];

  // Role Analytics (Admin, Super Admin)
  usersByRole?: BreakdownMetric[];
  activitiesByRole?: BreakdownMetric[];
  companiesCreatedByRole?: BreakdownMetric[];
  contactsCreatedByRole?: BreakdownMetric[];
  dealsCreatedByRole?: BreakdownMetric[];
  recordsCreatedByRole?: BreakdownMetric[];

  // Owner / Rep & Team Breakdowns (Super Admin, Admin)
  dealsByOwner?: BreakdownMetric[];
  dealValueByOwner?: BreakdownMetric[];
  activitiesByOwner?: BreakdownMetric[];
  recordsByTeam?: BreakdownMetric[];
  dealValueByTeam?: BreakdownMetric[];

  // Team Analytics (Sales Manager, Admin, Super Admin)
  teamAnalytics?: TeamAnalytics[];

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
