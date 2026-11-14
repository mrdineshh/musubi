import { Component, OnInit, inject, signal, computed } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { BRAND_PALETTE } from '../../shared/utils/chart-palette';
import {
  DashboardApiService,
  DashboardResponse,
  StageMetric,
  TypeCount,
  DirectionCount,
  TimeSeriesPoint,
  EmailTimeSeriesPoint,
  BreakdownMetric,
  TeamAnalytics
} from '../../core/services/api/dashboard-api.service';
import { RbacService } from '../../core/auth/rbac.service';
import { ToastService } from '../../core/services/toast.service';
import { CrmCurrencyPipe } from '../../shared/pipes/crm-currency.pipe';
import { CrmNumberPipe } from '../../shared/pipes/crm-number.pipe';
import { CrmDatePipe } from '../../shared/pipes/crm-date.pipe';
import { CountUpDirective } from '../../shared/directives/count-up.directive';
import { formatCrmDate } from '../../shared/utils/date.utils';
import { DateInputComponent } from '../../shared/components/date-input/date-input.component';
import { LiveUpdatesService, onLiveChanges } from '../../core/services/live-updates.service';

const STAGE_COLORS: Record<string, string> = {
  'Lead': '#8da2bb',
  'Appointment Scheduled': '#65afdb',
  'Qualified': '#3495cd',
  'Qualified to Buy': '#1a6fa7',
  'Presentation Scheduled': '#14588d',
  'Decision Maker Bought-In': '#104b7f',
  'Proposal': '#c8a24a',
  'Negotiation': '#b5873a',
  'Contract Sent': '#8f6a2a',
  'Closed Won': '#0b3a6b',
  'Closed Lost': '#94a3b8'
};
const ACTIVITY_COLORS: Record<string, string> = {
  'Email': '#104b7f',   // deep green
  'Call': '#d08a2e',    // amber
  'Meeting': '#2081bc', // blue
  'Task': '#8e5ea2',    // plum
  'Note': '#999fa6'     // grey
};

/** Recolours every {color} series in the payload so charts follow the CRM theme. */
function applyBrandPalette(node: unknown): void {
  if (Array.isArray(node)) {
    node.forEach((item, i) => {
      if (item && typeof item === 'object' && 'color' in item) {
        const o = item as Record<string, any>;
        o['color'] = STAGE_COLORS[o['stage']] ?? ACTIVITY_COLORS[o['label']] ?? BRAND_PALETTE[i % BRAND_PALETTE.length];
      }
      applyBrandPalette(item);
    });
  } else if (node && typeof node === 'object') {
    Object.values(node as object).forEach(applyBrandPalette);
  }
}

@Component({
  selector: 'crm-dashboard-page',
  standalone: true,
  imports: [DateInputComponent, CommonModule, FormsModule, RouterLink, CrmCurrencyPipe, CrmNumberPipe, CountUpDirective],
  template: `
    <div class="dashboard-container">
      
      <!-- ─── HEADER & CONTROLS ────────────────────────────────────── -->
      <header class="dashboard-header">
        <div class="header-titles">
          <h1 class="page-title">{{ data()?.userRole === 'MARKETING' ? 'Marketing Dashboard' : (data()?.userRole === 'REVOPS' || data()?.userRole === 'REVOPS_ADMIN' ? 'RevOps Dashboard' : 'CRM Dashboard') }}</h1>
          <p class="page-subtitle">{{ data()?.userRole === 'MARKETING'
            ? 'How your campaigns are performing, and the companies and contacts you can reach.'
            : 'Role-aware overview of your sales pipeline, activities and CRM analytics.' }}</p>
        </div>

        <div class="header-actions">
          <!-- Date Range Preset Dropdown -->
          <div class="preset-select-wrap">
            <svg class="calendar-icon" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
              <rect x="3" y="4" width="18" height="18" rx="2" ry="2"></rect>
              <line x1="16" y1="2" x2="16" y2="6"></line>
              <line x1="8" y1="2" x2="8" y2="6"></line>
              <line x1="3" y1="10" x2="21" y2="10"></line>
            </svg>
            <select
              class="preset-select"
              [ngModel]="selectedPreset()"
              (ngModelChange)="onPresetChange($event)">
              <option value="today">Today</option>
              <option value="last7">Last 7 Days</option>
              <option value="last30">Last 30 Days (Default)</option>
              <option value="thisMonth">This Month</option>
              <option value="lastMonth">Last Month</option>
              <option value="thisYear">This Year</option>
              <option value="custom">Custom Range...</option>
            </select>
          </div>

          <!-- Custom Date Range Inputs (when Custom is selected) -->
          <div class="custom-range-inputs" *ngIf="selectedPreset() === 'custom'">
            <crm-date-input class="date-input" [(ngModel)]="customFrom"></crm-date-input>
            <span class="range-sep">to</span>
            <crm-date-input class="date-input" [(ngModel)]="customTo"></crm-date-input>
            <button class="btn-apply" (click)="applyCustomRange()">Apply</button>
          </div>

          <!-- Refresh Button -->
          <button class="btn-refresh" (click)="refresh()" [disabled]="loading()">
            <svg
              class="refresh-icon"
              [class.spinning]="loading()"
              width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
              <path d="M23 4v6h-6"></path>
              <path d="M1 20v-6h6"></path>
              <path d="M3.51 9a9 9 0 0 1 14.85-3.36L23 10M1 14l4.64 4.36A9 9 0 0 0 20.49 15"></path>
            </svg>
            <span>Refresh</span>
          </button>
        </div>
      </header>

      <!-- ─── PERMISSION SCOPE BANNER ────────────────────────────────── -->
      <div class="scope-notice-banner" *ngIf="!error()">
        <div class="scope-banner-left">
          <svg class="info-icon" width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
            <circle cx="12" cy="12" r="10"></circle>
            <line x1="12" y1="16" x2="12" y2="12"></line>
            <line x1="12" y1="8" x2="12.01" y2="8"></line>
          </svg>
          <span class="scope-text">{{ data()?.dataScopeNotice || 'Dashboard data is based on the records you have access to.' }}</span>
        </div>
        <span class="date-range-badge" *ngIf="data()?.dateFrom && data()?.dateTo">
          Period: {{ formatDateDisplay(data()!.dateFrom) }} – {{ formatDateDisplay(data()!.dateTo) }}
        </span>
      </div>

      <!-- ─── ERROR STATE ────────────────────────────────────────────── -->
      <div class="dashboard-error-card" *ngIf="!loading() && error()">
        <div class="error-icon-box">
          <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
            <circle cx="12" cy="12" r="10"></circle>
            <line x1="12" y1="8" x2="12" y2="12"></line>
            <line x1="12" y1="16" x2="12.01" y2="16"></line>
          </svg>
        </div>
        <h3>Unable to load dashboard data</h3>
        <p>There was a problem retrieving metrics. Please check your connection and try again.</p>
        <button class="btn-refresh" (click)="loadDashboard()">Retry</button>
      </div>

      <!-- ─── LOADING SKELETON STATE ─────────────────────────────────── -->
      <div class="dashboard-content" *ngIf="loading() && !data()">
        <div class="kpi-grid">
          <div class="kpi-card skeleton-card" *ngFor="let i of [1,2,3,4,5,6,7,8]">
            <div class="skeleton-shimmer line-skel title-skel"></div>
            <div class="skeleton-shimmer line-skel val-skel"></div>
            <div class="skeleton-shimmer line-skel sub-skel"></div>
          </div>
        </div>

        <div class="charts-3col">
          <div class="chart-card skeleton-card" *ngFor="let i of [1,2,3]">
            <div class="skeleton-shimmer chart-header-skel"></div>
            <div class="skeleton-shimmer chart-body-skel"></div>
          </div>
        </div>
      </div>

      <!-- ─── ACTIVE DASHBOARD CONTENT ───────────────────────────────── -->
      <div class="dashboard-content" *ngIf="!error() && data() as d">

        <!-- ═══════════════════════════════════════════════════════════════ -->
        <!-- 1. COMMON 8 KPI CARDS (ALL ROLES, VISIBILITY-SCOPED)           -->
        <!-- ═══════════════════════════════════════════════════════════════ -->
        <section class="kpi-grid">
          <!-- 1. Total Companies -->
          <div class="kpi-card">
            <div class="kpi-card-header">
              <span class="kpi-label">Total Companies</span>
              <div class="kpi-icon-badge bg-blue">
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                  <path d="M3 9l9-7 9 7v11a2 2 0 01-2 2H5a2 2 0 01-2-2z"/>
                  <polyline points="9 22 9 12 15 12 15 22"/>
                </svg>
              </div>
            </div>
            <div class="kpi-value-wrap">
              <h2 crmCountUp class="kpi-value">{{ (d.kpis.totalCompanies || 0) | crmNumber }}</h2>
              <span class="kpi-subtext">Active accessible companies</span>
            </div>
          </div>

          <!-- 2. Total Contacts -->
          <div class="kpi-card">
            <div class="kpi-card-header">
              <span class="kpi-label">Total Contacts</span>
              <div class="kpi-icon-badge bg-indigo">
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                  <path d="M17 21v-2a4 4 0 00-4-4H5a4 4 0 00-4 4v2"/>
                  <circle cx="9" cy="7" r="4"/>
                  <path d="M23 21v-2a4 4 0 00-3-3.87"/>
                  <path d="M16 3.13a4 4 0 010 7.75"/>
                </svg>
              </div>
            </div>
            <div class="kpi-value-wrap">
              <h2 crmCountUp class="kpi-value">{{ (d.kpis.totalContacts || 0) | crmNumber }}</h2>
              <span class="kpi-subtext">Accessible CRM contacts</span>
            </div>
          </div>

          <!-- 3. Total Deals -->
          <div *ngIf="rbac.can('deal.view')" class="kpi-card">
            <div class="kpi-card-header">
              <span class="kpi-label">Total Deals</span>
              <div class="kpi-icon-badge bg-emerald">
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                  <line x1="12" y1="1" x2="12" y2="23"/>
                  <path d="M17 5H9.5a3.5 3.5 0 000 7h5a3.5 3.5 0 010 7H6"/>
                </svg>
              </div>
            </div>
            <div class="kpi-value-wrap">
              <h2 crmCountUp class="kpi-value">{{ (d.kpis.totalDeals || 0) | crmNumber }}</h2>
              <span class="kpi-subtext">Pipeline opportunities</span>
            </div>
          </div>

          <!-- 4. Total Top Line -->
          <div *ngIf="rbac.can('deal.view')" class="kpi-card">
            <div class="kpi-card-header">
              <span class="kpi-label">Total Top Line</span>
              <div class="kpi-icon-badge bg-teal">
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                  <polyline points="23 6 13.5 15.5 8.5 10.5 1 18"></polyline>
                  <polyline points="17 6 23 6 23 12"></polyline>
                </svg>
              </div>
            </div>
            <div class="kpi-value-wrap">
              <h2 crmCountUp class="kpi-value font-currency" [title]="d.kpis.totalTopLineFormatted">{{ d.kpis.totalTopLine | crmCurrency:'INR':'standard':false }}</h2>
              <span class="kpi-subtext">Pipeline gross revenue</span>
            </div>
          </div>

          <!-- 5. Total Bottom Line -->
          <div *ngIf="rbac.can('deal.view')" class="kpi-card">
            <div class="kpi-card-header">
              <span class="kpi-label">Total Bottom Line</span>
              <div class="kpi-icon-badge bg-rose">
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                  <circle cx="12" cy="12" r="10"></circle>
                  <polyline points="12 6 12 12 16 14"></polyline>
                </svg>
              </div>
            </div>
            <div class="kpi-value-wrap">
              <h2 crmCountUp class="kpi-value font-currency" [title]="d.kpis.totalBottomLineFormatted">{{ d.kpis.totalBottomLine | crmCurrency:'INR':'standard':false }}</h2>
              <span class="kpi-subtext">Pipeline net profit</span>
            </div>
          </div>

          <!-- 6. Total Open Deals -->
          <div *ngIf="rbac.can('deal.view')" class="kpi-card">
            <div class="kpi-card-header">
              <span class="kpi-label">Total Open Deals</span>
              <div class="kpi-icon-badge bg-amber">
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                  <circle cx="12" cy="12" r="9"></circle>
                  <polyline points="12 7 12 12 15 15"></polyline>
                </svg>
              </div>
            </div>
            <div class="kpi-value-wrap">
              <h2 crmCountUp class="kpi-value">{{ (d.kpis.totalOpenDeals || 0) | crmNumber }}</h2>
              <span class="kpi-subtext">Active open pipeline deals</span>
            </div>
          </div>

          <!-- 7. Deal Win Rate -->
          <div *ngIf="rbac.can('deal.view')" class="kpi-card">
            <div class="kpi-card-header">
              <span class="kpi-label">Deal Win Rate</span>
              <div class="kpi-icon-badge bg-purple">
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                  <polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2"></polygon>
                </svg>
              </div>
            </div>
            <div class="kpi-value-wrap">
              <h2 crmCountUp class="kpi-value">{{ d.kpis.dealWinRateFormatted || '0.0%' }}</h2>
              <span class="kpi-subtext">Closed Won vs Closed Lost</span>
            </div>
          </div>

          <!-- 8. Average Deal Value -->
          <div *ngIf="rbac.can('deal.view')" class="kpi-card">
            <div class="kpi-card-header">
              <span class="kpi-label">Average Deal Value</span>
              <div class="kpi-icon-badge bg-cyan">
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                  <rect x="2" y="7" width="20" height="14" rx="2" ry="2"></rect>
                  <path d="M16 21V5a2 2 0 0 0-2-2h-4a2 2 0 0 0-2 2v16"></path>
                </svg>
              </div>
            </div>
            <div class="kpi-value-wrap">
              <h2 crmCountUp class="kpi-value font-currency" [title]="d.kpis.averageDealValueFormatted">{{ d.kpis.averageDealValue | crmCurrency:'INR':'standard':false }}</h2>
              <span class="kpi-subtext">Avg amount per accessible deal</span>
            </div>
          </div>
        </section>

        <!-- Campaigns: all-time totals over the campaigns this user can see -->
        <section class="kpi-grid" *ngIf="d.campaigns as c">
          <div class="kpi-card">
            <div class="kpi-card-header">
              <span class="kpi-label">Active Campaigns</span>
              <div class="kpi-icon-badge bg-emerald">
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M22 12h-4l-3 9L9 3l-3 9H2"></path></svg>
              </div>
            </div>
            <div class="kpi-value-wrap">
              <h2 crmCountUp class="kpi-value">{{ c.activeCampaigns | crmNumber }}</h2>
              <span class="kpi-subtext">of {{ c.totalCampaigns | crmNumber }} campaigns &middot; <a routerLink="/campaigns" class="view-report-link">Open</a></span>
            </div>
          </div>
          <div class="kpi-card">
            <div class="kpi-card-header">
              <span class="kpi-label">Campaign Emails Sent</span>
              <div class="kpi-icon-badge bg-blue">
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M4 4h16c1.1 0 2 .9 2 2v12c0 1.1-.9 2-2 2H4c-1.1 0-2-.9-2-2V6c0-1.1.9-2 2-2z"/><polyline points="22,6 12,13 2,6"/></svg>
              </div>
            </div>
            <div class="kpi-value-wrap">
              <h2 crmCountUp class="kpi-value">{{ c.emailsSent | crmNumber }}</h2>
              <span class="kpi-subtext">Kept out of the email activity charts</span>
            </div>
          </div>
          <div class="kpi-card">
            <div class="kpi-card-header">
              <span class="kpi-label">Campaign Open Rate</span>
              <div class="kpi-icon-badge bg-amber">
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"/><circle cx="12" cy="12" r="3"/></svg>
              </div>
            </div>
            <div class="kpi-value-wrap">
              <h2 class="kpi-value">{{ c.openRate === null ? '—' : (c.openRate | percent:'1.0-1') }}</h2>
              <span class="kpi-subtext">{{ c.opened | crmNumber }} opened &middot; {{ c.clicked | crmNumber }} clicked</span>
            </div>
          </div>
          <div class="kpi-card">
            <div class="kpi-card-header">
              <span class="kpi-label">Campaign Replies</span>
              <div class="kpi-icon-badge bg-purple">
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="9 14 4 9 9 4"/><path d="M20 20v-7a4 4 0 0 0-4-4H4"/></svg>
              </div>
            </div>
            <div class="kpi-value-wrap">
              <h2 crmCountUp class="kpi-value">{{ c.replied | crmNumber }}</h2>
              <span class="kpi-subtext">{{ c.replyRate === null ? 'No emails sent yet' : (c.replyRate | percent:'1.0-1') + ' reply rate' }} &middot; {{ c.unsubscribed | crmNumber }} unsubscribed</span>
            </div>
          </div>
        </section>

        <!-- Campaign performance: the campaigns with the most emails sent -->
        <section class="section-block" *ngIf="d.userRole === 'MARKETING' && d.campaigns?.topCampaigns?.length">
          <div class="section-title-wrap">
            <h3 class="section-heading">Campaign Performance</h3>
            <span class="section-subheading">The campaigns with the most emails sent, all time</span>
          </div>
          <div class="chart-card">
            <table class="cp-table">
              <thead><tr><th>Campaign</th><th>Status</th><th>Sent</th><th>Opened</th><th>Open rate</th><th>Replies</th></tr></thead>
              <tbody>
                <tr *ngFor="let t of d.campaigns!.topCampaigns">
                  <td><a [routerLink]="['/campaigns', t.id]" class="view-report-link">{{ t.name }}</a></td>
                  <td>{{ t.status | titlecase }}</td>
                  <td>{{ t.sent | crmNumber }}</td>
                  <td>{{ t.opened | crmNumber }}</td>
                  <td>{{ t.openRate === null ? '—' : (t.openRate | percent:'1.0-1') }}</td>
                  <td>{{ t.replied | crmNumber }}</td>
                </tr>
              </tbody>
            </table>
          </div>
        </section>

        <!-- ═══════════════════════════════════════════════════════════════ -->
        <!-- 2. PIPELINE: DEALS BY STAGE & DEAL VALUE BY STAGE               -->
        <!-- ═══════════════════════════════════════════════════════════════ -->
        <section *ngIf="d.userRole !== 'MARKETING'" [ngClass]="(d.activitiesByType ? 1 : 0) + (rbac.can('deal.view') ? 2 : 0) === 3 ? 'charts-3col' : 'charts-2col'">
          <!-- Deals by Stage -->
          <div *ngIf="rbac.can('deal.view')" class="chart-card fixed-height-card">
            <div class="chart-card-header">
              <div class="card-title-group">
                <h3 class="card-title">Deals by Stage</h3>
                <span class="card-subtitle">Distribution across sales pipeline</span>
              </div>
              <a [routerLink]="['/reports']" [queryParams]="{ report: 'deal-value-by-stage' }" class="view-report-link">
                <span>View Report</span>
                <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                  <line x1="5" y1="12" x2="19" y2="12"></line>
                  <polyline points="12 5 19 12 12 19"></polyline>
                </svg>
              </a>
            </div>

            <div class="stage-list" *ngIf="d.dealsByStage && d.dealsByStage.length > 0; else noDealsTpl">
              <div class="stage-item" *ngFor="let s of d.dealsByStage">
                <div class="stage-header-row">
                  <div class="stage-label-group">
                    <span class="stage-dot" [style.background-color]="s.color"></span>
                    <span class="stage-name" [title]="s.stage">{{ s.stage }}</span>
                  </div>
                  <span class="stage-count">{{ s.count | crmNumber }}</span>
                </div>
                <div class="stage-progress-track">
                  <div
                    class="stage-progress-fill"
                    [style.width.%]="getMaxStageCount() > 0 ? (s.count * 100) / getMaxStageCount() : 0"
                    [style.background-color]="s.color"></div>
                </div>
              </div>
            </div>
            <ng-template #noDealsTpl>
              <div class="chart-empty-state">No deal records available in your visibility scope.</div>
            </ng-template>
          </div>

          <!-- Deal Value by Stage -->
          <div *ngIf="rbac.can('deal.view')" class="chart-card fixed-height-card">
            <div class="chart-card-header">
              <div class="card-title-group">
                <h3 class="card-title">Deal Value by Stage</h3>
                <span class="card-subtitle">Monetary volume per pipeline stage</span>
              </div>
              <a [routerLink]="['/reports']" [queryParams]="{ report: 'deal-value-by-stage' }" class="view-report-link">
                <span>View Report</span>
                <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                  <line x1="5" y1="12" x2="19" y2="12"></line>
                  <polyline points="12 5 19 12 12 19"></polyline>
                </svg>
              </a>
            </div>

            <div class="stage-list" *ngIf="d.dealValueByStage && d.dealValueByStage.length > 0; else noDealValTpl">
              <div class="stage-item" *ngFor="let s of d.dealValueByStage">
                <div class="stage-header-row">
                  <div class="stage-label-group">
                    <span class="stage-dot" [style.background-color]="s.color"></span>
                    <span class="stage-name" [title]="s.stage">{{ s.stage }}</span>
                  </div>
                  <span class="stage-val-amount">{{ s.totalAmount | crmCurrency:'INR':'standard':false }}</span>
                </div>
                <div class="stage-progress-track">
                  <div
                    class="stage-progress-fill"
                    [style.width.%]="getMaxStageAmount() > 0 ? (s.totalAmount * 100) / getMaxStageAmount() : 0"
                    [style.background-color]="s.color"></div>
                </div>
              </div>
            </div>
            <ng-template #noDealValTpl>
              <div class="chart-empty-state">No deal value available for selected period.</div>
            </ng-template>
          </div>

          <!-- Activities by Type (Donut - Shown for Viewer, Admin, Super Admin) -->
          <div class="chart-card fixed-height-card" *ngIf="d.activitiesByType">
            <div class="chart-card-header">
              <div class="card-title-group">
                <h3 class="card-title">Activities by Type</h3>
                <span class="card-subtitle">Customer interaction volume</span>
              </div>
              <a [routerLink]="['/reports']" [queryParams]="{ report: 'activities-by-type' }" class="view-report-link">
                <span>View Report</span>
                <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                  <line x1="5" y1="12" x2="19" y2="12"></line>
                  <polyline points="12 5 19 12 12 19"></polyline>
                </svg>
              </a>
            </div>

            <div class="donut-card-body" *ngIf="getTotalActivitiesCount() > 0; else noActTpl">
              <div class="donut-visual-wrap">
                <svg viewBox="0 0 140 140" class="donut-svg">
                  <circle cx="70" cy="70" r="48" fill="none" stroke="#e6e9ed" stroke-width="16" />
                  <circle
                    *ngFor="let seg of getDonutSegments(d.activitiesByType)"
                    cx="70" cy="70" r="48"
                    fill="none"
                    [attr.stroke]="seg.color"
                    stroke-width="16"
                    [attr.stroke-dasharray]="seg.dashArray"
                    [attr.stroke-dashoffset]="seg.dashOffset"
                    class="donut-segment" />
                </svg>
                <div class="donut-center-content">
                  <span crmCountUp class="center-stat-val">{{ getTotalActivitiesCount() | crmNumber }}</span>
                  <span class="center-stat-label">Activities</span>
                </div>
              </div>

              <div class="donut-legend-list">
                <div class="legend-row" *ngFor="let t of d.activitiesByType">
                  <div class="legend-item-left">
                    <span class="legend-pill-dot" [style.background-color]="t.color"></span>
                    <span class="legend-type-title">{{ t.label }}</span>
                  </div>
                  <div class="legend-item-right">
                    <span class="legend-type-val">{{ t.count | crmNumber }}</span>
                    <span class="legend-type-pct">({{ t.percentage }}%)</span>
                  </div>
                </div>
              </div>
            </div>
            <ng-template #noActTpl>
              <div class="chart-empty-state">No activities logged in selected period.</div>
            </ng-template>
          </div>
        </section>

        <!-- ═══════════════════════════════════════════════════════════════ -->
        <!-- 3. PERSONAL "CREATED BY ME" (SALES REP & SALES MANAGER)         -->
        <!-- ═══════════════════════════════════════════════════════════════ -->
        <section class="section-block" *ngIf="d.companiesCreatedByMeOverTime || d.contactsCreatedByMeOverTime || (rbac.can('deal.view') && d.dealsCreatedByMeOverTime)">
          <div class="section-title-wrap">
            <h3 class="section-heading">My Creation Analytics</h3>
            <span class="section-subheading">Records created by you dynamically across the selected timeframe</span>
          </div>

          <div class="charts-3col">
            <!-- Companies Created by Me Over Time -->
            <div class="chart-card">
              <div class="chart-card-header">
                <div class="card-title-group">
                  <h3 class="card-title">Companies Created by Me</h3>
                  <span class="card-subtitle">My new company additions</span>
                </div>
              </div>

              <div class="sparkline-chart-container" *ngIf="d.companiesCreatedByMeOverTime && d.companiesCreatedByMeOverTime.length > 0; else noCompMeTpl">
                <div class="chart-svg-wrap">
                  <svg viewBox="0 0 340 120" class="sparkline-svg" preserveAspectRatio="none">
                    <defs>
                      <linearGradient id="compMeGrad" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="0%" stop-color="#104b7f" stop-opacity="0.22" />
                        <stop offset="100%" stop-color="#104b7f" stop-opacity="0.0" />
                      </linearGradient>
                    </defs>
                    <line x1="0" y1="30" x2="340" y2="30" stroke="#e6e9ed" stroke-dasharray="3,3" />
                    <line x1="0" y1="60" x2="340" y2="60" stroke="#e6e9ed" stroke-dasharray="3,3" />
                    <line x1="0" y1="90" x2="340" y2="90" stroke="#e6e9ed" stroke-dasharray="3,3" />
                    <path [attr.d]="getSmoothAreaPath(d.companiesCreatedByMeOverTime, 340, 110)" fill="url(#compMeGrad)" />
                    <path [attr.d]="getSmoothLinePath(d.companiesCreatedByMeOverTime, 340, 110)" fill="none" stroke="#104b7f" stroke-width="2.5" />
                    <circle
                      *ngFor="let pt of getActivePoints(d.companiesCreatedByMeOverTime, 340, 110)"
                      [attr.cx]="pt.x"
                      [attr.cy]="pt.y"
                      r="4"
                      fill="#ffffff"
                      stroke="#104b7f"
                      stroke-width="2.5"
                      class="chart-point">
                      <title>{{ pt.label }}: {{ pt.val }} companies</title>
                    </circle>
                  </svg>
                </div>
                <div class="chart-x-axis">
                  <span>{{ d.companiesCreatedByMeOverTime[0]?.period }}</span>
                  <span>{{ d.companiesCreatedByMeOverTime[getMidIndex(d.companiesCreatedByMeOverTime)]?.period }}</span>
                  <span>{{ d.companiesCreatedByMeOverTime[d.companiesCreatedByMeOverTime.length - 1]?.period }}</span>
                </div>
              </div>
              <ng-template #noCompMeTpl>
                <div class="chart-empty-state">No companies created by you during this period.</div>
              </ng-template>
            </div>

            <!-- Contacts Created by Me Over Time -->
            <div class="chart-card">
              <div class="chart-card-header">
                <div class="card-title-group">
                  <h3 class="card-title">Contacts Created by Me</h3>
                  <span class="card-subtitle">My new contact additions</span>
                </div>
              </div>

              <div class="sparkline-chart-container" *ngIf="d.contactsCreatedByMeOverTime && d.contactsCreatedByMeOverTime.length > 0; else noContMeTpl">
                <div class="chart-svg-wrap">
                  <svg viewBox="0 0 340 120" class="sparkline-svg" preserveAspectRatio="none">
                    <defs>
                      <linearGradient id="contMeGrad" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="0%" stop-color="#1c75ad" stop-opacity="0.22" />
                        <stop offset="100%" stop-color="#1c75ad" stop-opacity="0.0" />
                      </linearGradient>
                    </defs>
                    <line x1="0" y1="30" x2="340" y2="30" stroke="#e6e9ed" stroke-dasharray="3,3" />
                    <line x1="0" y1="60" x2="340" y2="60" stroke="#e6e9ed" stroke-dasharray="3,3" />
                    <line x1="0" y1="90" x2="340" y2="90" stroke="#e6e9ed" stroke-dasharray="3,3" />
                    <path [attr.d]="getSmoothAreaPath(d.contactsCreatedByMeOverTime, 340, 110)" fill="url(#contMeGrad)" />
                    <path [attr.d]="getSmoothLinePath(d.contactsCreatedByMeOverTime, 340, 110)" fill="none" stroke="#1c75ad" stroke-width="2.5" />
                    <circle
                      *ngFor="let pt of getActivePoints(d.contactsCreatedByMeOverTime, 340, 110)"
                      [attr.cx]="pt.x"
                      [attr.cy]="pt.y"
                      r="4"
                      fill="#ffffff"
                      stroke="#1c75ad"
                      stroke-width="2.5"
                      class="chart-point">
                      <title>{{ pt.label }}: {{ pt.val }} contacts</title>
                    </circle>
                  </svg>
                </div>
                <div class="chart-x-axis">
                  <span>{{ d.contactsCreatedByMeOverTime[0]?.period }}</span>
                  <span>{{ d.contactsCreatedByMeOverTime[getMidIndex(d.contactsCreatedByMeOverTime)]?.period }}</span>
                  <span>{{ d.contactsCreatedByMeOverTime[d.contactsCreatedByMeOverTime.length - 1]?.period }}</span>
                </div>
              </div>
              <ng-template #noContMeTpl>
                <div class="chart-empty-state">No contacts created by you during this period.</div>
              </ng-template>
            </div>

            <!-- Deals Created by Me Over Time -->
            <div class="chart-card" *ngIf="rbac.can('deal.view')">
              <div class="chart-card-header">
                <div class="card-title-group">
                  <h3 class="card-title">Deals Created by Me</h3>
                  <span class="card-subtitle">My new sales opportunities</span>
                </div>
              </div>

              <div class="sparkline-chart-container" *ngIf="d.dealsCreatedByMeOverTime && d.dealsCreatedByMeOverTime.length > 0; else noDealsMeTpl">
                <div class="chart-svg-wrap">
                  <svg viewBox="0 0 340 120" class="sparkline-svg" preserveAspectRatio="none">
                    <defs>
                      <linearGradient id="dealMeGrad" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="0%" stop-color="#b5873a" stop-opacity="0.22" />
                        <stop offset="100%" stop-color="#b5873a" stop-opacity="0.0" />
                      </linearGradient>
                    </defs>
                    <line x1="0" y1="30" x2="340" y2="30" stroke="#e6e9ed" stroke-dasharray="3,3" />
                    <line x1="0" y1="60" x2="340" y2="60" stroke="#e6e9ed" stroke-dasharray="3,3" />
                    <line x1="0" y1="90" x2="340" y2="90" stroke="#e6e9ed" stroke-dasharray="3,3" />
                    <path [attr.d]="getSmoothAreaPath(d.dealsCreatedByMeOverTime, 340, 110)" fill="url(#dealMeGrad)" />
                    <path [attr.d]="getSmoothLinePath(d.dealsCreatedByMeOverTime, 340, 110)" fill="none" stroke="#b5873a" stroke-width="2.5" />
                    <circle
                      *ngFor="let pt of getActivePoints(d.dealsCreatedByMeOverTime, 340, 110)"
                      [attr.cx]="pt.x"
                      [attr.cy]="pt.y"
                      r="4"
                      fill="#ffffff"
                      stroke="#b5873a"
                      stroke-width="2.5"
                      class="chart-point">
                      <title>{{ pt.label }}: {{ pt.val }} deals</title>
                    </circle>
                  </svg>
                </div>
                <div class="chart-x-axis">
                  <span>{{ d.dealsCreatedByMeOverTime[0]?.period }}</span>
                  <span>{{ d.dealsCreatedByMeOverTime[getMidIndex(d.dealsCreatedByMeOverTime)]?.period }}</span>
                  <span>{{ d.dealsCreatedByMeOverTime[d.dealsCreatedByMeOverTime.length - 1]?.period }}</span>
                </div>
              </div>
              <ng-template #noDealsMeTpl>
                <div class="chart-empty-state">No deals created by you during this period.</div>
              </ng-template>
            </div>
          </div>
        </section>

        <!-- ═══════════════════════════════════════════════════════════════ -->
        <!-- 4. ACTIVITIES OVER TIME (ALL ROLES)                             -->
        <!-- ═══════════════════════════════════════════════════════════════ -->
        <section class="section-block" *ngIf="d.userRole !== 'MARKETING'">
          <div class="chart-card">
            <div class="chart-card-header">
              <div class="card-title-group">
                <h3 class="card-title">Activities Over Time</h3>
                <span class="card-subtitle">Engagement & logged tasks within your visibility scope</span>
              </div>
              <a [routerLink]="['/reports']" [queryParams]="{ report: 'activities-over-time' }" class="view-report-link">
                <span>View Report</span>
                <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                  <line x1="5" y1="12" x2="19" y2="12"></line>
                  <polyline points="12 5 19 12 12 19"></polyline>
                </svg>
              </a>
            </div>

            <div class="sparkline-chart-container" *ngIf="d.activitiesOverTime && d.activitiesOverTime.length > 0; else noActOverTimeTpl">
              <div class="chart-svg-wrap">
                <svg viewBox="0 0 1080 140" class="sparkline-svg" preserveAspectRatio="none">
                  <defs>
                    <linearGradient id="actWideGrad" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="0%" stop-color="#1a6fa7" stop-opacity="0.22" />
                      <stop offset="100%" stop-color="#1a6fa7" stop-opacity="0.0" />
                    </linearGradient>
                  </defs>
                  <line x1="0" y1="35" x2="1080" y2="35" stroke="#e6e9ed" stroke-dasharray="3,3" />
                  <line x1="0" y1="70" x2="1080" y2="70" stroke="#e6e9ed" stroke-dasharray="3,3" />
                  <line x1="0" y1="105" x2="1080" y2="105" stroke="#e6e9ed" stroke-dasharray="3,3" />
                  <path [attr.d]="getSmoothAreaPath(d.activitiesOverTime, 1080, 130)" fill="url(#actWideGrad)" />
                  <path [attr.d]="getSmoothLinePath(d.activitiesOverTime, 1080, 130)" fill="none" stroke="#1a6fa7" stroke-width="2.5" />
                  <circle
                    *ngFor="let pt of getActivePoints(d.activitiesOverTime, 1080, 130)"
                    [attr.cx]="pt.x"
                    [attr.cy]="pt.y"
                    r="4"
                    fill="#ffffff"
                    stroke="#1a6fa7"
                    stroke-width="2.5"
                    class="chart-point">
                    <title>{{ pt.label }}: {{ pt.val }} activities</title>
                  </circle>
                </svg>
              </div>
              <div class="chart-x-axis">
                <span>{{ d.activitiesOverTime[0]?.period }}</span>
                <span>{{ d.activitiesOverTime[getMidIndex(d.activitiesOverTime)]?.period }}</span>
                <span>{{ d.activitiesOverTime[d.activitiesOverTime.length - 1]?.period }}</span>
              </div>
            </div>
            <ng-template #noActOverTimeTpl>
              <div class="chart-empty-state">No activities logged during the selected period.</div>
            </ng-template>
          </div>
        </section>

        <!-- ═══════════════════════════════════════════════════════════════ -->
        <!-- 5. MARKETING VISUALIZATIONS                         -->
        <!-- ═══════════════════════════════════════════════════════════════ -->
        <section class="charts-2col" *ngIf="d.userRole === 'MARKETING'">
          <!-- Contacts by Lifecycle Stage -->
          <div class="chart-card" *ngIf="d.contactsByLifecycleStage">
            <div class="chart-card-header">
              <div class="card-title-group">
                <h3 class="card-title">Contacts by Lifecycle Stage</h3>
                <span class="card-subtitle">Accessible contacts distribution</span>
              </div>
            </div>
            <div class="breakdown-chart" *ngIf="d.contactsByLifecycleStage.length > 0; else noLifecycleTpl">
              <div class="breakdown-row" *ngFor="let item of d.contactsByLifecycleStage">
                <span class="breakdown-label" [title]="item.label">{{ item.label }}</span>
                <div class="breakdown-bar-track">
                  <div class="breakdown-bar"
                    [style.width.%]="getMaxBreakdownCount(d.contactsByLifecycleStage) > 0 ? (item.count * 100) / getMaxBreakdownCount(d.contactsByLifecycleStage) : 0"
                    [style.background]="item.color">
                  </div>
                </div>
                <span class="breakdown-val">{{ item.count | crmNumber }}</span>
              </div>
            </div>
            <ng-template #noLifecycleTpl>
              <div class="chart-empty-state">No contacts found in current scope.</div>
            </ng-template>
          </div>

          <!-- Companies by Industry -->
          <div class="chart-card" *ngIf="d.companiesByIndustry">
            <div class="chart-card-header">
              <div class="card-title-group">
                <h3 class="card-title">Companies by Industry</h3>
                <span class="card-subtitle">Accessible companies grouped by sector</span>
              </div>
            </div>
            <div class="breakdown-chart" *ngIf="d.companiesByIndustry.length > 0; else noIndustryTpl">
              <div class="breakdown-row" *ngFor="let item of d.companiesByIndustry">
                <span class="breakdown-label" [title]="item.label">{{ item.label }}</span>
                <div class="breakdown-bar-track">
                  <div class="breakdown-bar"
                    [style.width.%]="getMaxBreakdownCount(d.companiesByIndustry) > 0 ? (item.count * 100) / getMaxBreakdownCount(d.companiesByIndustry) : 0"
                    [style.background]="item.color">
                  </div>
                </div>
                <span class="breakdown-val">{{ item.count | crmNumber }}</span>
              </div>
            </div>
            <ng-template #noIndustryTpl>
              <div class="chart-empty-state">No companies found in current scope.</div>
            </ng-template>
          </div>
        </section>

        <!-- ═══════════════════════════════════════════════════════════════ -->
        <!-- 6. SALES MANAGER: MANAGED TEAM PERFORMANCE AREA               -->
        <!-- ═══════════════════════════════════════════════════════════════ -->
        <section class="section-block" *ngIf="d.userRole === 'SALES_MANAGER'">
          <div class="section-title-wrap team-header-bar">
            <div>
              <h3 class="section-heading">Managed Team Performance</h3>
              <span class="section-subheading">Team-level pipeline, rep activity, and sales performance</span>
            </div>

            <!-- Team Selector / Carousel [ ← Team A → ] -->
            <div class="team-carousel-controls" *ngIf="d.teamAnalytics && d.teamAnalytics.length > 0">
              <button
                class="btn-carousel"
                (click)="prevTeam()"
                [disabled]="selectedTeamIdx() <= 0"
                title="Previous Managed Team">
                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                  <polyline points="15 18 9 12 15 6"></polyline>
                </svg>
              </button>

              <div class="team-badge">
                <span class="team-name">{{ currentTeamAnalytics()?.teamName }}</span>
                <span class="team-counter">({{ selectedTeamIdx() + 1 }} of {{ d.teamAnalytics.length }})</span>
              </div>

              <button
                class="btn-carousel"
                (click)="nextTeam()"
                [disabled]="selectedTeamIdx() >= d.teamAnalytics.length - 1"
                title="Next Managed Team">
                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                  <polyline points="9 18 15 12 9 6"></polyline>
                </svg>
              </button>
            </div>
          </div>

          <div *ngIf="currentTeamAnalytics() as team; else noManagedTeamsTpl">
            <div class="charts-2col">
              <!-- Deals by Rep -->
              <div class="chart-card">
                <div class="chart-card-header">
                  <div class="card-title-group">
                    <h3 class="card-title">Deals by Rep</h3>
                    <span class="card-subtitle">Deal count for {{ team.teamName }}</span>
                  </div>
                </div>
                <div class="breakdown-chart" *ngIf="team.dealsByRep.length > 0; else noTeamDealsTpl">
                  <div class="breakdown-row" *ngFor="let item of team.dealsByRep">
                    <span class="breakdown-label" [title]="item.label">{{ item.label }}</span>
                    <div class="breakdown-bar-track">
                      <div class="breakdown-bar"
                        [style.width.%]="getMaxBreakdownCount(team.dealsByRep) > 0 ? (item.count * 100) / getMaxBreakdownCount(team.dealsByRep) : 0"
                        [style.background]="item.color">
                      </div>
                    </div>
                    <span class="breakdown-val">{{ item.count | crmNumber }}</span>
                  </div>
                </div>
                <ng-template #noTeamDealsTpl>
                  <div class="chart-empty-state">No deals found for this team in selected period.</div>
                </ng-template>
              </div>

              <!-- Deal Value by Rep -->
              <div class="chart-card">
                <div class="chart-card-header">
                  <div class="card-title-group">
                    <h3 class="card-title">Deal Value by Rep</h3>
                    <span class="card-subtitle">Pipeline value per sales representative</span>
                  </div>
                </div>
                <div class="breakdown-chart" *ngIf="team.dealValueByRep.length > 0; else noTeamValTpl">
                  <div class="breakdown-row" *ngFor="let item of team.dealValueByRep">
                    <span class="breakdown-label" [title]="item.label">{{ item.label }}</span>
                    <div class="breakdown-bar-track">
                      <div class="breakdown-bar"
                        [style.width.%]="getMaxBreakdownRaw(team.dealValueByRep) > 0 ? (item.totalAmountRaw! * 100) / getMaxBreakdownRaw(team.dealValueByRep) : 0"
                        [style.background]="item.color">
                      </div>
                    </div>
                    <span class="breakdown-val" [title]="item.totalAmount">{{ item.totalAmountRaw != null ? (item.totalAmountRaw | crmCurrency:'INR':'standard':false) : item.totalAmount }}</span>
                  </div>
                </div>
                <ng-template #noTeamValTpl>
                  <div class="chart-empty-state">No deal value recorded for this team in selected period.</div>
                </ng-template>
              </div>
            </div>

            <!-- Team Pipeline -->
            <div class="chart-card team-pipeline-card">
              <div class="chart-card-header">
                <div class="card-title-group">
                  <h3 class="card-title">Team Pipeline</h3>
                  <span class="card-subtitle">Pipeline stage distribution for {{ team.teamName }}</span>
                </div>
              </div>
              <div class="stage-list" *ngIf="team.teamPipeline.length > 0; else noTeamPipeTpl">
                <div class="stage-item" *ngFor="let s of team.teamPipeline">
                  <div class="stage-header-row">
                    <div class="stage-label-group">
                      <span class="stage-dot" [style.background-color]="s.color"></span>
                      <span class="stage-name" [title]="s.stage">{{ s.stage }}</span>
                    </div>
                    <span class="stage-count">{{ s.count | crmNumber }} ({{ s.totalAmount != null ? (s.totalAmount | crmCurrency:'INR':'standard':false) : s.totalAmountFormatted }})</span>
                  </div>
                  <div class="stage-progress-track">
                    <div
                      class="stage-progress-fill"
                      [style.width.%]="getMaxTeamPipelineCount(team.teamPipeline) > 0 ? (s.count * 100) / getMaxTeamPipelineCount(team.teamPipeline) : 0"
                      [style.background-color]="s.color"></div>
                  </div>
                </div>
              </div>
              <ng-template #noTeamPipeTpl>
                <div class="chart-empty-state">No pipeline data for this team in selected period.</div>
              </ng-template>
            </div>
          </div>

          <ng-template #noManagedTeamsTpl>
            <div class="chart-card empty-panel">
              <div class="chart-empty-state">No active managed teams available in your current scope.</div>
            </div>
          </ng-template>
        </section>

        <!-- ═══════════════════════════════════════════════════════════════ -->
        <!-- 7. ADMIN & SUPER ADMIN: ORG RECORD CREATION OVER TIME           -->
        <!-- ═══════════════════════════════════════════════════════════════ -->
        <section class="section-block" *ngIf="d.companiesCreatedOverTime && (d.userRole === 'ADMIN' || d.userRole === 'SUPER_ADMIN')">
          <div class="section-title-wrap">
            <h3 class="section-heading">Organization Record Creation Over Time</h3>
            <span class="section-subheading">CRM data acquisition trends across the organization</span>
          </div>

          <div class="charts-3col">
            <!-- Companies Created Over Time -->
            <div class="chart-card">
              <div class="chart-card-header">
                <div class="card-title-group">
                  <h3 class="card-title">Companies Created Over Time</h3>
                  <span class="card-subtitle">New company account additions</span>
                </div>
                <a [routerLink]="['/reports']" [queryParams]="{ report: 'companies-created-over-time' }" class="view-report-link">
                  <span>View Report</span>
                  <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                    <line x1="5" y1="12" x2="19" y2="12"></line>
                    <polyline points="12 5 19 12 12 19"></polyline>
                  </svg>
                </a>
              </div>

              <div class="sparkline-chart-container" *ngIf="d.companiesCreatedOverTime.length > 0; else noCompOverTimeTpl">
                <div class="chart-svg-wrap">
                  <svg viewBox="0 0 340 120" class="sparkline-svg" preserveAspectRatio="none">
                    <defs>
                      <linearGradient id="compGrad" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="0%" stop-color="#104b7f" stop-opacity="0.22" />
                        <stop offset="100%" stop-color="#104b7f" stop-opacity="0.0" />
                      </linearGradient>
                    </defs>
                    <line x1="0" y1="30" x2="340" y2="30" stroke="#e6e9ed" stroke-dasharray="3,3" />
                    <line x1="0" y1="60" x2="340" y2="60" stroke="#e6e9ed" stroke-dasharray="3,3" />
                    <line x1="0" y1="90" x2="340" y2="90" stroke="#e6e9ed" stroke-dasharray="3,3" />
                    <path [attr.d]="getSmoothAreaPath(d.companiesCreatedOverTime, 340, 110)" fill="url(#compGrad)" />
                    <path [attr.d]="getSmoothLinePath(d.companiesCreatedOverTime, 340, 110)" fill="none" stroke="#104b7f" stroke-width="2.5" />
                    <circle
                      *ngFor="let pt of getActivePoints(d.companiesCreatedOverTime, 340, 110)"
                      [attr.cx]="pt.x"
                      [attr.cy]="pt.y"
                      r="4"
                      fill="#ffffff"
                      stroke="#104b7f"
                      stroke-width="2.5"
                      class="chart-point">
                      <title>{{ pt.label }}: {{ pt.val }} companies</title>
                    </circle>
                  </svg>
                </div>
                <div class="chart-x-axis">
                  <span>{{ d.companiesCreatedOverTime[0]?.period }}</span>
                  <span>{{ d.companiesCreatedOverTime[getMidIndex(d.companiesCreatedOverTime)]?.period }}</span>
                  <span>{{ d.companiesCreatedOverTime[d.companiesCreatedOverTime.length - 1]?.period }}</span>
                </div>
              </div>
              <ng-template #noCompOverTimeTpl>
                <div class="chart-empty-state">No company growth data in selected period.</div>
              </ng-template>
            </div>

            <!-- Contacts Created Over Time -->
            <div class="chart-card">
              <div class="chart-card-header">
                <div class="card-title-group">
                  <h3 class="card-title">Contacts Created Over Time</h3>
                  <span class="card-subtitle">New lead & contact additions</span>
                </div>
                <a [routerLink]="['/reports']" [queryParams]="{ report: 'contacts-created-over-time' }" class="view-report-link">
                  <span>View Report</span>
                  <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                    <line x1="5" y1="12" x2="19" y2="12"></line>
                    <polyline points="12 5 19 12 12 19"></polyline>
                  </svg>
                </a>
              </div>

              <div class="sparkline-chart-container" *ngIf="d.contactsCreatedOverTime && d.contactsCreatedOverTime.length > 0; else noContOverTimeTpl">
                <div class="chart-svg-wrap">
                  <svg viewBox="0 0 340 120" class="sparkline-svg" preserveAspectRatio="none">
                    <defs>
                      <linearGradient id="contGrad" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="0%" stop-color="#1c75ad" stop-opacity="0.22" />
                        <stop offset="100%" stop-color="#1c75ad" stop-opacity="0.0" />
                      </linearGradient>
                    </defs>
                    <line x1="0" y1="30" x2="340" y2="30" stroke="#e6e9ed" stroke-dasharray="3,3" />
                    <line x1="0" y1="60" x2="340" y2="60" stroke="#e6e9ed" stroke-dasharray="3,3" />
                    <line x1="0" y1="90" x2="340" y2="90" stroke="#e6e9ed" stroke-dasharray="3,3" />
                    <path [attr.d]="getSmoothAreaPath(d.contactsCreatedOverTime, 340, 110)" fill="url(#contGrad)" />
                    <path [attr.d]="getSmoothLinePath(d.contactsCreatedOverTime, 340, 110)" fill="none" stroke="#1c75ad" stroke-width="2.5" />
                    <circle
                      *ngFor="let pt of getActivePoints(d.contactsCreatedOverTime, 340, 110)"
                      [attr.cx]="pt.x"
                      [attr.cy]="pt.y"
                      r="4"
                      fill="#ffffff"
                      stroke="#1c75ad"
                      stroke-width="2.5"
                      class="chart-point">
                      <title>{{ pt.label }}: {{ pt.val }} contacts</title>
                    </circle>
                  </svg>
                </div>
                <div class="chart-x-axis">
                  <span>{{ d.contactsCreatedOverTime[0]?.period }}</span>
                  <span>{{ d.contactsCreatedOverTime[getMidIndex(d.contactsCreatedOverTime)]?.period }}</span>
                  <span>{{ d.contactsCreatedOverTime[d.contactsCreatedOverTime.length - 1]?.period }}</span>
                </div>
              </div>
              <ng-template #noContOverTimeTpl>
                <div class="chart-empty-state">No contact growth data in selected period.</div>
              </ng-template>
            </div>

            <!-- Deals Created Over Time -->
            <div class="chart-card">
              <div class="chart-card-header">
                <div class="card-title-group">
                  <h3 class="card-title">Deals Created Over Time</h3>
                  <span class="card-subtitle">New sales opportunity volume</span>
                </div>
                <a [routerLink]="['/reports']" [queryParams]="{ report: 'deals-created-over-time' }" class="view-report-link">
                  <span>View Report</span>
                  <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                    <line x1="5" y1="12" x2="19" y2="12"></line>
                    <polyline points="12 5 19 12 12 19"></polyline>
                  </svg>
                </a>
              </div>

              <div class="sparkline-chart-container" *ngIf="d.dealsCreatedOverTime && d.dealsCreatedOverTime.length > 0; else noDealsOverTimeTpl">
                <div class="chart-svg-wrap">
                  <svg viewBox="0 0 340 120" class="sparkline-svg" preserveAspectRatio="none">
                    <defs>
                      <linearGradient id="dealGrad" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="0%" stop-color="#b5873a" stop-opacity="0.22" />
                        <stop offset="100%" stop-color="#b5873a" stop-opacity="0.0" />
                      </linearGradient>
                    </defs>
                    <line x1="0" y1="30" x2="340" y2="30" stroke="#e6e9ed" stroke-dasharray="3,3" />
                    <line x1="0" y1="60" x2="340" y2="60" stroke="#e6e9ed" stroke-dasharray="3,3" />
                    <line x1="0" y1="90" x2="340" y2="90" stroke="#e6e9ed" stroke-dasharray="3,3" />
                    <path [attr.d]="getSmoothAreaPath(d.dealsCreatedOverTime, 340, 110)" fill="url(#dealGrad)" />
                    <path [attr.d]="getSmoothLinePath(d.dealsCreatedOverTime, 340, 110)" fill="none" stroke="#b5873a" stroke-width="2.5" />
                    <circle
                      *ngFor="let pt of getActivePoints(d.dealsCreatedOverTime, 340, 110)"
                      [attr.cx]="pt.x"
                      [attr.cy]="pt.y"
                      r="4"
                      fill="#ffffff"
                      stroke="#b5873a"
                      stroke-width="2.5"
                      class="chart-point">
                      <title>{{ pt.label }}: {{ pt.val }} deals</title>
                    </circle>
                  </svg>
                </div>
                <div class="chart-x-axis">
                  <span>{{ d.dealsCreatedOverTime[0]?.period }}</span>
                  <span>{{ d.dealsCreatedOverTime[getMidIndex(d.dealsCreatedOverTime)]?.period }}</span>
                  <span>{{ d.dealsCreatedOverTime[d.dealsCreatedOverTime.length - 1]?.period }}</span>
                </div>
              </div>
              <ng-template #noDealsOverTimeTpl>
                <div class="chart-empty-state">No deal creation data in selected period.</div>
              </ng-template>
            </div>
          </div>
        </section>

        <!-- ═══════════════════════════════════════════════════════════════ -->
        <!-- 8. ADMIN & SUPER ADMIN: ROLE ANALYTICS & CREATION BY ROLE       -->
        <!-- ═══════════════════════════════════════════════════════════════ -->
        <section class="section-block" *ngIf="d.userRole === 'ADMIN' || d.userRole === 'SUPER_ADMIN'">
          <div class="section-title-wrap">
            <h3 class="section-heading">Role Distribution & Production Analytics</h3>
            <span class="section-subheading">Activity, user allocation, and creation volume broken down by user role</span>
          </div>

          <div class="charts-2col">
            <!-- Users by Role -->
            <div class="chart-card" *ngIf="d.usersByRole && d.usersByRole.length > 0">
              <div class="chart-card-header">
                <div class="card-title-group">
                  <h3 class="card-title">Users by Role</h3>
                  <span class="card-subtitle">Active CRM users per role</span>
                </div>
              </div>
              <div class="breakdown-chart">
                <div class="breakdown-row" *ngFor="let item of d.usersByRole">
                  <span class="breakdown-label" [title]="item.label">{{ item.label }}</span>
                  <div class="breakdown-bar-track">
                    <div class="breakdown-bar"
                      [style.width.%]="getMaxBreakdownCount(d.usersByRole) > 0 ? (item.count * 100) / getMaxBreakdownCount(d.usersByRole) : 0"
                      [style.background]="item.color">
                    </div>
                  </div>
                  <span class="breakdown-val">{{ item.count }}</span>
                </div>
              </div>
            </div>

            <!-- Activities by Role (Super Admin) -->
            <div class="chart-card" *ngIf="d.activitiesByRole && d.activitiesByRole.length > 0">
              <div class="chart-card-header">
                <div class="card-title-group">
                  <h3 class="card-title">Activities by Role</h3>
                  <span class="card-subtitle">Activity logs per role group</span>
                </div>
              </div>
              <div class="breakdown-chart">
                <div class="breakdown-row" *ngFor="let item of d.activitiesByRole">
                  <span class="breakdown-label" [title]="item.label">{{ item.label }}</span>
                  <div class="breakdown-bar-track">
                    <div class="breakdown-bar"
                      [style.width.%]="getMaxBreakdownCount(d.activitiesByRole) > 0 ? (item.count * 100) / getMaxBreakdownCount(d.activitiesByRole) : 0"
                      [style.background]="item.color">
                    </div>
                  </div>
                  <span class="breakdown-val">{{ item.count }}</span>
                </div>
              </div>
            </div>
          </div>

          <!-- Records Created by Role (Companies, Contacts, Deals) -->
          <div class="charts-3col" *ngIf="d.companiesCreatedByRole || d.contactsCreatedByRole || d.dealsCreatedByRole">
            <!-- Companies Created by Role -->
            <div class="chart-card" *ngIf="d.companiesCreatedByRole && d.companiesCreatedByRole.length > 0">
              <div class="chart-card-header">
                <div class="card-title-group">
                  <h3 class="card-title">Companies Created by Role</h3>
                  <span class="card-subtitle">Account additions by creator role</span>
                </div>
              </div>
              <div class="breakdown-chart">
                <div class="breakdown-row" *ngFor="let item of d.companiesCreatedByRole">
                  <span class="breakdown-label" [title]="item.label">{{ item.label }}</span>
                  <div class="breakdown-bar-track">
                    <div class="breakdown-bar"
                      [style.width.%]="getMaxBreakdownCount(d.companiesCreatedByRole) > 0 ? (item.count * 100) / getMaxBreakdownCount(d.companiesCreatedByRole) : 0"
                      [style.background]="item.color">
                    </div>
                  </div>
                  <span class="breakdown-val">{{ item.count }}</span>
                </div>
              </div>
            </div>

            <!-- Contacts Created by Role -->
            <div class="chart-card" *ngIf="d.contactsCreatedByRole && d.contactsCreatedByRole.length > 0">
              <div class="chart-card-header">
                <div class="card-title-group">
                  <h3 class="card-title">Contacts Created by Role</h3>
                  <span class="card-subtitle">Contact additions by creator role</span>
                </div>
              </div>
              <div class="breakdown-chart">
                <div class="breakdown-row" *ngFor="let item of d.contactsCreatedByRole">
                  <span class="breakdown-label" [title]="item.label">{{ item.label }}</span>
                  <div class="breakdown-bar-track">
                    <div class="breakdown-bar"
                      [style.width.%]="getMaxBreakdownCount(d.contactsCreatedByRole) > 0 ? (item.count * 100) / getMaxBreakdownCount(d.contactsCreatedByRole) : 0"
                      [style.background]="item.color">
                    </div>
                  </div>
                  <span class="breakdown-val">{{ item.count }}</span>
                </div>
              </div>
            </div>

            <!-- Deals Created by Role -->
            <div class="chart-card" *ngIf="d.dealsCreatedByRole && d.dealsCreatedByRole.length > 0">
              <div class="chart-card-header">
                <div class="card-title-group">
                  <h3 class="card-title">Deals Created by Role</h3>
                  <span class="card-subtitle">Deal additions by creator role</span>
                </div>
              </div>
              <div class="breakdown-chart">
                <div class="breakdown-row" *ngFor="let item of d.dealsCreatedByRole">
                  <span class="breakdown-label" [title]="item.label">{{ item.label }}</span>
                  <div class="breakdown-bar-track">
                    <div class="breakdown-bar"
                      [style.width.%]="getMaxBreakdownCount(d.dealsCreatedByRole) > 0 ? (item.count * 100) / getMaxBreakdownCount(d.dealsCreatedByRole) : 0"
                      [style.background]="item.color">
                    </div>
                  </div>
                  <span class="breakdown-val">{{ item.count }}</span>
                </div>
              </div>
            </div>
          </div>
        </section>

        <!-- ═══════════════════════════════════════════════════════════════ -->
        <!-- 9. ADMIN & SUPER ADMIN: INTERACTIVE TEAM CREATION ANALYTICS    -->
        <!-- ═══════════════════════════════════════════════════════════════ -->
        <section class="section-block" *ngIf="(d.userRole === 'ADMIN' || d.userRole === 'SUPER_ADMIN') && d.teamAnalytics && d.teamAnalytics.length > 0">
          <div class="section-title-wrap team-header-bar">
            <div>
              <h3 class="section-heading">Team Creation Analytics</h3>
              <span class="section-subheading">Records created and assigned per team in the organization</span>
            </div>

            <!-- Team Selector / Carousel [ ← Team A → ] -->
            <div class="team-carousel-controls">
              <button
                class="btn-carousel"
                (click)="prevTeam()"
                [disabled]="selectedTeamIdx() <= 0"
                title="Previous Team">
                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                  <polyline points="15 18 9 12 15 6"></polyline>
                </svg>
              </button>

              <div class="team-badge">
                <span class="team-name">{{ currentTeamAnalytics()?.teamName }}</span>
                <span class="team-counter">({{ selectedTeamIdx() + 1 }} of {{ d.teamAnalytics.length }})</span>
              </div>

              <button
                class="btn-carousel"
                (click)="nextTeam()"
                [disabled]="selectedTeamIdx() >= d.teamAnalytics.length - 1"
                title="Next Team">
                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                  <polyline points="9 18 15 12 9 6"></polyline>
                </svg>
              </button>
            </div>
          </div>

          <div *ngIf="currentTeamAnalytics() as team" class="team-creation-summary-grid">
            <div class="kpi-card mini-team-kpi">
              <span class="kpi-label">Companies Created</span>
              <h3 crmCountUp class="kpi-value text-blue">{{ team.companiesCreated | crmNumber }}</h3>
              <span class="kpi-subtext">Assigned to {{ team.teamName }}</span>
            </div>

            <div class="kpi-card mini-team-kpi">
              <span class="kpi-label">Contacts Created</span>
              <h3 crmCountUp class="kpi-value text-emerald">{{ team.contactsCreated | crmNumber }}</h3>
              <span class="kpi-subtext">Assigned to {{ team.teamName }}</span>
            </div>

            <div class="kpi-card mini-team-kpi">
              <span class="kpi-label">Deals Created</span>
              <h3 crmCountUp class="kpi-value text-amber">{{ team.dealsCreated | crmNumber }}</h3>
              <span class="kpi-subtext">Assigned to {{ team.teamName }}</span>
            </div>
          </div>
        </section>

        <!-- ═══════════════════════════════════════════════════════════════ -->
        <!-- 10. ADMIN & SUPER ADMIN: OWNER & EMAIL ACTIVITY                 -->
        <!-- ═══════════════════════════════════════════════════════════════ -->
        <section class="section-block" *ngIf="d.userRole === 'SUPER_ADMIN' || d.userRole === 'ADMIN'">
          <div class="section-title-wrap">
            <h3 class="section-heading">Organization-Wide Owners & Email Activity</h3>
            <span class="section-subheading">Unrestricted view of deals per rep, email activity, and assigned team pipeline</span>
          </div>

          <div class="charts-2col">
            <!-- Deals by Owner -->
            <div class="chart-card" *ngIf="d.dealsByOwner && d.dealsByOwner.length > 0">
              <div class="chart-card-header">
                <div class="card-title-group">
                  <h3 class="card-title">Deals by Owner</h3>
                  <span class="card-subtitle">Deal count per sales representative</span>
                </div>
              </div>
              <div class="breakdown-chart">
                <div class="breakdown-row" *ngFor="let item of (d.dealsByOwner | slice:0:10)">
                  <span class="breakdown-label" [title]="item.label">{{ item.label }}</span>
                  <div class="breakdown-bar-track">
                    <div class="breakdown-bar"
                      [style.width.%]="getMaxBreakdownCount(d.dealsByOwner) > 0 ? (item.count * 100) / getMaxBreakdownCount(d.dealsByOwner) : 0"
                      [style.background]="item.color">
                    </div>
                  </div>
                  <span class="breakdown-val">{{ item.count }}</span>
                </div>
              </div>
            </div>

            <!-- Email Activity Over Time -->
            <div class="chart-card" *ngIf="d.emailActivityOverTime">
              <div class="chart-card-header">
                <div class="card-title-group">
                  <h3 class="card-title">Email Activity Over Time</h3>
                  <span class="card-subtitle">Volume of sent and received emails</span>
                </div>
                <a [routerLink]="['/reports']" [queryParams]="{ report: 'emails-over-time' }" class="view-report-link">
                  <span>View Report</span>
                  <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                    <line x1="5" y1="12" x2="19" y2="12"></line>
                    <polyline points="12 5 19 12 12 19"></polyline>
                  </svg>
                </a>
              </div>

              <div class="stacked-bars-container" *ngIf="d.emailActivityOverTime.length > 0; else noEmailOverTimeTpl">
                <div class="stacked-bar-columns">
                  <div class="stacked-col" *ngFor="let item of d.emailActivityOverTime">
                    <div class="stacked-col-track" [title]="item.period + ': ' + item.sentCount + ' Sent, ' + item.receivedCount + ' Received'">
                      <div
                        class="bar-slice sent-slice"
                        [style.height.%]="getMaxEmailCount() > 0 ? (item.sentCount * 100) / getMaxEmailCount() : 0"></div>
                      <div
                        class="bar-slice recv-slice"
                        [style.height.%]="getMaxEmailCount() > 0 ? (item.receivedCount * 100) / getMaxEmailCount() : 0"></div>
                    </div>
                  </div>
                </div>

                <div class="chart-x-axis">
                  <span>{{ d.emailActivityOverTime[0]?.period }}</span>
                  <span>{{ d.emailActivityOverTime[getMidIndex(d.emailActivityOverTime)]?.period }}</span>
                  <span>{{ d.emailActivityOverTime[d.emailActivityOverTime.length - 1]?.period }}</span>
                </div>

                <div class="stacked-legend">
                  <div class="stacked-legend-item">
                    <span class="legend-dot bg-blue-dot"></span>
                    <span>Sent</span>
                  </div>
                  <div class="stacked-legend-item">
                    <span class="legend-dot bg-emerald-dot"></span>
                    <span>Received</span>
                  </div>
                </div>
              </div>
              <ng-template #noEmailOverTimeTpl>
                <div class="chart-empty-state">No email activity logged in selected period.</div>
              </ng-template>
            </div>
          </div>

          <!-- Deal Value by Team -->
          <div class="charts-2col" *ngIf="d.dealValueByTeam && d.dealValueByTeam.length > 0" style="margin-top: 20px;">
            <!-- Deals by Team -->
            <div class="chart-card">
              <div class="chart-card-header">
                <div class="card-title-group">
                  <h3 class="card-title">Deals by Team</h3>
                  <span class="card-subtitle">Deal count grouped by assigned team</span>
                </div>
              </div>
              <div class="breakdown-chart">
                <div class="breakdown-row" *ngFor="let item of d.dealValueByTeam">
                  <span class="breakdown-label" [title]="item.label">{{ item.label }}</span>
                  <div class="breakdown-bar-track">
                    <div class="breakdown-bar"
                      [style.width.%]="getMaxBreakdownCount(d.dealValueByTeam) > 0 ? (item.count * 100) / getMaxBreakdownCount(d.dealValueByTeam) : 0"
                      [style.background]="item.color">
                    </div>
                  </div>
                  <span class="breakdown-val">{{ item.count }}</span>
                </div>
              </div>
            </div>

            <!-- Deal Value by Team -->
            <div class="chart-card">
              <div class="chart-card-header">
                <div class="card-title-group">
                  <h3 class="card-title">Deal Value by Team</h3>
                  <span class="card-subtitle">Total deal value grouped by assigned team</span>
                </div>
              </div>
              <div class="breakdown-chart">
                <div class="breakdown-row" *ngFor="let item of d.dealValueByTeam">
                  <span class="breakdown-label" [title]="item.label">{{ item.label }}</span>
                  <div class="breakdown-bar-track">
                    <div class="breakdown-bar"
                      [style.width.%]="getMaxBreakdownRaw(d.dealValueByTeam) > 0 ? (item.totalAmountRaw! * 100) / getMaxBreakdownRaw(d.dealValueByTeam) : 0"
                      [style.background]="item.color">
                    </div>
                  </div>
                  <span class="breakdown-val" [title]="item.totalAmount">{{ item.totalAmount }}</span>
                </div>
              </div>
            </div>
          </div>
        </section>

      </div>
    </div>
  `,
  styles: [`
    :host {
      display: block;
      padding: 2px 2px 20px;
      min-height: calc(100vh - 44px);
      box-sizing: border-box;
      font-family: inherit;
    }

    .dashboard-container {
      max-width: 1600px;
      margin: 0 auto;
      display: flex;
      flex-direction: column;
      gap: 8px;
    }

    /* ─── Header ────────────────────────────────────────────────────────── */
    .dashboard-header {
      display: flex;
      justify-content: space-between;
      align-items: center;
      gap: 8px;
      flex-wrap: wrap;
      margin-bottom: 0px;
    }

    .header-titles {
      display: flex;
      flex-direction: column;
      gap: 1px;
    }

    .page-title {
      font-size: 21px;
      font-weight: 800;
      color: var(--text-primary);
      letter-spacing: -0.025em;
      margin: 0;
      line-height: 1.15;
    }

    .page-subtitle {
      font-size: 10.5px;
      color: var(--text-muted, #64748b);
      margin: 0;
    }

    .header-actions {
      display: flex;
      align-items: center;
      gap: 6px;
      flex-wrap: wrap;
    }

    .preset-select-wrap {
      position: relative;
      display: flex;
      align-items: center;
    }

    .calendar-icon {
      position: absolute;
      left: 6px;
      color: var(--text-secondary);
      pointer-events: none;
    }

    .preset-select {
      height: 24px;
      padding: 0 6px 0 20px;
      font-size: 10px;
      font-weight: 500;
      color: var(--text-primary);
      background: #ffffff;
      border: 1px solid var(--border);
      border-radius: var(--radius-sm, 4px);
      cursor: pointer;
      outline: none;
      transition: all 0.15s ease;
      box-shadow: var(--shadow-xs);
    }

    .preset-select:hover {
      border-color: var(--border-dark);
    }

    .preset-select:focus {
      border-color: var(--primary);
      box-shadow: 0 0 0 2px rgba(16, 75, 127, 0.15);
    }

    .custom-range-inputs {
      display: flex;
      align-items: center;
      gap: 4px;
      background: #ffffff;
      padding: 1px 5px;
      border: 1px solid var(--border);
      border-radius: var(--radius-sm, 4px);
      box-shadow: var(--shadow-xs);
    }

    .date-input {
      height: 21px;
      font-size: 9.5px;
      border: 1px solid var(--border-light);
      border-radius: 5px;
      padding: 0 4px;
      outline: none;
      color: var(--text-primary);
    }

    .range-sep {
      font-size: 9.5px;
      color: var(--text-muted);
      font-weight: 500;
    }

    .btn-apply {
      height: 21px;
      padding: 0 6px;
      font-size: 9.5px;
      font-weight: 600;
      background: var(--primary, #104b7f);
      color: #ffffff;
      border: none;
      border-radius: 5px;
      cursor: pointer;
      transition: background 0.15s ease;
    }

    .btn-apply:hover {
      background: var(--primary-hover, #0b3a6b);
    }

    .btn-refresh {
      height: 24px;
      display: inline-flex;
      align-items: center;
      gap: 4px;
      font-size: 10px;
      font-weight: 600;
      background: #ffffff;
      color: var(--text-primary);
      border: 1px solid var(--border);
      border-radius: var(--radius-sm, 4px);
      padding: 0 8px;
      cursor: pointer;
      transition: all 0.15s ease;
      box-shadow: var(--shadow-xs);
    }

    .btn-refresh:hover:not(:disabled) {
      background: #e4f0fa;
      border-color: var(--border-dark);
    }

    .btn-refresh:disabled {
      opacity: 0.6;
      cursor: not-allowed;
    }

    .refresh-icon.spinning {
      animation: spin 1s linear infinite;
    }

    @keyframes spin {
      100% { transform: rotate(360deg); }
    }

    /* ─── Banner ─────────────────────────────────────────────────────────── */
    .scope-notice-banner {
      display: flex;
      justify-content: space-between;
      align-items: center;
      gap: 6px;
      background: #e1e7ee;
      border: 1px solid #c6d1dd;
      border-radius: var(--radius-sm, 4px);
      padding: 4px 8px;
      font-size: 9.5px;
      color: #062e57;
      flex-wrap: wrap;
    }

    .scope-banner-left {
      display: flex;
      align-items: center;
      gap: 5px;
      flex: 1;
      min-width: 180px;
    }

    .info-icon {
      flex-shrink: 0;
      color: var(--primary, #104b7f);
    }

    .scope-text {
      font-weight: 500;
      line-height: 1.35;
    }

    .date-range-badge {
      font-size: 8.5px;
      font-weight: 600;
      background: #e4f1f9;
      color: #001f3e;
      border: 1px solid #bfddf0;
      padding: 1px 6px;
      border-radius: 999px;
      white-space: nowrap;
    }

    /* ─── Content & Grids ────────────────────────────────────────────────── */
    .dashboard-content {
      display: flex;
      flex-direction: column;
      gap: 8px;
    }

    .cp-table { width: 100%; border-collapse: collapse; font-size: 13px; }
    .cp-table th { text-align: left; font-weight: 600; color: var(--text-secondary, #64748b); padding: 8px 10px; border-bottom: 1px solid var(--border-color, #e2e8f0); }
    .cp-table td { padding: 9px 10px; border-bottom: 1px solid var(--border-color, #f1f5f9); }
    .cp-table th:nth-child(n+3), .cp-table td:nth-child(n+3) { text-align: right; }
    .section-block {
      display: flex;
      flex-direction: column;
      gap: 6px;
    }

    .section-title-wrap {
      display: flex;
      flex-direction: column;
      gap: 1px;
    }

    .section-heading {
      font-size: 11.5px;
      font-weight: 700;
      color: var(--text-primary);
      margin: 0;
      letter-spacing: -0.01em;
    }

    .section-subheading {
      font-size: 9px;
      color: var(--text-muted);
      margin: 0;
    }

    /* ─── 8 Common KPI Grid ──────────────────────────────────────────────── */
    .kpi-grid {
      display: grid;
      grid-template-columns: repeat(4, 1fr);
      gap: 6px;
    }

    @media (max-width: 1200px) {
      .kpi-grid {
        grid-template-columns: repeat(2, 1fr);
      }
    }

    @media (max-width: 640px) {
      .kpi-grid {
        grid-template-columns: 1fr;
      }
    }

    .kpi-card {
      background: #ffffff;
      border: 1px solid var(--border);
      border-radius: var(--radius-lg, 11px);
      padding: 6px 8px;
      display: flex;
      flex-direction: column;
      gap: 3px;
      box-shadow: var(--shadow-sm);
      transition: transform 0.15s ease, box-shadow 0.15s ease;
    }

    .kpi-card:hover {
      transform: translateY(-1px);
      box-shadow: var(--shadow-md);
    }

    .kpi-card-header {
      display: flex;
      justify-content: space-between;
      align-items: center;
    }

    .kpi-label {
      font-size: 8.5px;
      font-weight: 600;
      color: var(--text-secondary);
      text-transform: uppercase;
      letter-spacing: 0.04em;
    }

    .kpi-icon-badge {
      width: 20px;
      height: 20px;
      border-radius: var(--radius-sm, 4px);
      display: flex;
      align-items: center;
      justify-content: center;
      flex-shrink: 0;
    }

    /* Monochromatic green & neutral badges */
    .bg-blue   { background: #e1e7ee; color: #062e57; border: 1px solid #c6d1dd; }
    .bg-indigo { background: #eef6fb; color: #104b7f; border: 1px solid #d1d8df; }
    .bg-emerald{ background: #e1e7ee; color: #062e57; border: 1px solid #c6d1dd; }
    .bg-teal   { background: #eef6fb; color: #104b7f; border: 1px solid #d1d8df; }
    .bg-rose   { background: #e8f3fa; color: #238cc8; border: 1px solid #c4e0f1; }
    .bg-amber  { background: #e9f3fa; color: #114f83; border: 1px solid #c4e0f2; }
    .bg-purple { background: #e1e7ee; color: #0b3a6b; border: 1px solid #c6d1dd; }
    .bg-cyan   { background: #e1e7ee; color: #062e57; border: 1px solid #c6d1dd; }

    .kpi-value-wrap {
      display: flex;
      flex-direction: column;
      gap: 1px;
    }

    .kpi-value {
      font-size: 14px;
      font-weight: 700;
      color: var(--text-primary);
      margin: 0;
      letter-spacing: -0.02em;
    }

    .kpi-subtext {
      font-size: 8.5px;
      color: var(--text-muted);
    }

    .text-blue    { color: var(--primary, #104b7f); }
    .text-emerald { color: #114f83; }
    .text-amber   { color: #114f83; }

    /* ─── Chart Grids & Cards ────────────────────────────────────────────── */
    .charts-3col {
      display: grid;
      grid-template-columns: repeat(3, 1fr);
      gap: 6px;
    }

    .charts-2col {
      display: grid;
      grid-template-columns: repeat(2, 1fr);
      gap: 6px;
    }

    @media (max-width: 1100px) {
      .charts-3col { grid-template-columns: 1fr; }
      .charts-2col { grid-template-columns: 1fr; }
    }

    .chart-card {
      background: #ffffff;
      border: 1px solid var(--border);
      border-radius: var(--radius-lg, 11px);
      padding: 7px 10px;
      display: flex;
      flex-direction: column;
      gap: 6px;
      box-shadow: var(--shadow-sm);
    }

    .fixed-height-card {
      height: 214px;
      min-height: 214px;
    }

    .charts-3col, .charts-2col { align-items: stretch; }
    .team-pipeline-card { margin-top: 6px; }

    .chart-card-header {
      display: flex;
      justify-content: space-between;
      align-items: flex-start;
      gap: 6px;
    }

    .card-title-group {
      display: flex;
      flex-direction: column;
      gap: 1px;
    }

    .card-title {
      font-size: 10.5px;
      font-weight: 700;
      color: var(--text-primary);
      margin: 0;
    }

    .card-subtitle {
      font-size: 9px;
      color: var(--text-muted);
    }

    .view-report-link {
      display: inline-flex;
      align-items: center;
      gap: 3px;
      font-size: 9.5px;
      font-weight: 600;
      color: var(--primary, #104b7f);
      text-decoration: none;
      padding: 2px 6px;
      border-radius: var(--radius-sm);
      transition: background 0.15s ease;
    }

    .view-report-link:hover {
      background: var(--green-50);
      text-decoration: underline;
    }

    /* ─── Stage Bars ─────────────────────────────────────────────────────── */
    .stage-list {
      display: flex;
      flex-direction: column;
      gap: 7px;
      flex: 1 1 0;
      min-height: 0;
      overflow-y: auto;
      padding-right: 4px;
      scrollbar-width: thin;
      scrollbar-color: var(--green-200, #c4e0f2) transparent;
    }

    .stage-item {
      display: flex;
      flex-direction: column;
      gap: 3px;
    }

    .stage-header-row {
      display: flex;
      justify-content: space-between;
      align-items: center;
      font-size: 10px;
    }

    .stage-label-group {
      display: flex;
      align-items: center;
      gap: 5px;
      overflow: hidden;
    }

    .stage-dot {
      width: 6px;
      height: 6px;
      border-radius: 50%;
      flex-shrink: 0;
      background: var(--primary, #104b7f);
    }

    .stage-name {
      color: var(--text-primary);
      font-weight: 500;
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
    }

    .stage-count {
      font-weight: 700;
      color: var(--text-primary);
    }

    .stage-val-amount {
      font-weight: 700;
      color: var(--text-primary);
    }

    .stage-progress-track {
      height: 5px;
      background: var(--green-50, #eef6fb);
      border-radius: 3px;
      overflow: hidden;
    }

    .stage-progress-fill {
      height: 100%;
      border-radius: 2px;
      transition: width 0.4s ease;
      background: var(--primary, #104b7f);
    }

    /* ─── Sparklines (Time-Series) ───────────────────────────────────────── */
    .sparkline-chart-container {
      display: flex;
      flex-direction: column;
      gap: 6px;
      width: 100%;
    }

    .chart-svg-wrap {
      width: 100%;
      overflow: hidden;
    }

    .sparkline-svg {
      width: 100%;
      height: 75px;
      display: block;
    }

    .chart-point {
      transition: r 0.15s ease;
      cursor: pointer;
    }

    .chart-point:hover {
      r: 5;
    }

    .chart-x-axis {
      display: flex;
      justify-content: space-between;
      font-size: 9.5px;
      color: var(--text-muted);
      font-weight: 500;
    }

    /* ─── Donut Visuals ──────────────────────────────────────────────────── */
    .donut-card-body {
      display: flex;
      align-items: center;
      justify-content: center;
      flex: 1 1 0;
      min-height: 0;
      gap: 18px;
      padding: 2px 4px;
    }

    .donut-visual-wrap {
      position: relative;
      width: 104px;
      height: 104px;
      flex-shrink: 0;
    }

    .donut-svg {
      width: 100%;
      height: 100%;
      transform: rotate(-90deg);
    }

    .donut-center-content {
      position: absolute;
      top: 50%;
      left: 50%;
      transform: translate(-50%, -50%);
      display: flex;
      flex-direction: column;
      align-items: center;
      pointer-events: none;
    }

    .center-stat-val {
      font-size: 11.5px;
      font-weight: 700;
      color: var(--text-primary);
      line-height: 1.1;
    }

    .center-stat-label {
      font-size: 7.5px;
      color: var(--text-muted);
      text-transform: uppercase;
      font-weight: 600;
    }

    .donut-legend-list {
      display: flex;
      flex-direction: column;
      gap: 4px;
      flex: 1;
    }

    .legend-row {
      display: flex;
      justify-content: space-between;
      align-items: center;
      gap: 10px;
      font-size: 10px;
      padding: 3px 0;
      border-bottom: 1px dashed var(--green-100, #e4f1f9);
    }
    .legend-row:last-child { border-bottom: 0; }

    .legend-item-left {
      display: flex;
      align-items: center;
      gap: 4px;
    }

    .legend-pill-dot {
      width: 7px;
      height: 7px;
      border-radius: 50%;
    }

    .legend-type-title {
      color: var(--text-primary);
      font-weight: 500;
    }

    .legend-item-right {
      display: flex;
      align-items: center;
      gap: 3px;
    }

    .legend-type-val {
      font-weight: 700;
      color: var(--text-primary);
    }

    .legend-type-pct {
      color: var(--text-muted);
      font-size: 8.5px;
    }

    /* ─── Breakdown (Horizontal Bar) Charts ──────────────────────────────── */
    .breakdown-chart {
      display: flex;
      flex-direction: column;
      gap: 5px;
      padding-top: 2px;
    }

    .breakdown-row {
      display: grid;
      grid-template-columns: 85px 1fr 45px;
      align-items: center;
      gap: 6px;
    }

    .breakdown-label {
      font-size: 9.5px;
      color: var(--text-secondary);
      font-weight: 500;
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }

    .breakdown-bar-track {
      background: #f0f2f4;
      border-radius: 2px;
      height: 4px;
      overflow: hidden;
    }

    .breakdown-bar {
      height: 100%;
      border-radius: 2px;
      transition: width 0.4s ease;
      min-width: 2px;
      background: var(--primary, #104b7f);
    }

    .breakdown-val {
      font-size: 9.5px;
      font-weight: 600;
      color: var(--text-primary);
      text-align: right;
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
    }

    /* ─── Team Carousel & Team Performance ───────────────────────────────── */
    .team-header-bar {
      flex-direction: row;
      justify-content: space-between;
      align-items: center;
      flex-wrap: wrap;
      gap: 6px;
    }

    .team-carousel-controls {
      display: flex;
      align-items: center;
      gap: 5px;
      background: #ffffff;
      border: 1px solid var(--border);
      border-radius: var(--radius-sm, 4px);
      padding: 1px 5px;
      box-shadow: var(--shadow-xs);
    }

    .btn-carousel {
      width: 19px;
      height: 19px;
      display: flex;
      align-items: center;
      justify-content: center;
      background: #ffffff;
      border: 1px solid var(--border);
      border-radius: 5px;
      color: var(--text-secondary);
      cursor: pointer;
      transition: all 0.15s ease;
    }

    .btn-carousel:hover:not(:disabled) {
      background: var(--primary, #104b7f);
      color: #ffffff;
      border-color: var(--primary, #104b7f);
    }

    .btn-carousel:disabled {
      opacity: 0.4;
      cursor: not-allowed;
    }

    .team-badge {
      display: flex;
      align-items: center;
      gap: 5px;
      padding: 0 6px;
    }

    .team-name {
      font-size: 11.5px;
      font-weight: 700;
      color: var(--text-primary);
    }

    .team-counter {
      font-size: 9.5px;
      color: var(--text-muted);
    }

    .team-creation-summary-grid {
      display: grid;
      grid-template-columns: repeat(3, 1fr);
      gap: 10px;
    }

    .mini-team-kpi {
      padding: 8px 10px;
      gap: 3px;
    }

    /* ─── Stacked Bar (Email Activity) ───────────────────────────────────── */
    .stacked-bars-container {
      display: flex;
      flex-direction: column;
      gap: 6px;
      padding-top: 2px;
    }

    .stacked-bar-columns {
      display: flex;
      align-items: flex-end;
      gap: 5px;
      height: 75px;
      padding-top: 6px;
    }

    .stacked-col {
      flex: 1;
      height: 100%;
      display: flex;
      align-items: flex-end;
    }

    .stacked-col-track {
      width: 100%;
      height: 100%;
      display: flex;
      flex-direction: column-reverse;
      justify-content: flex-start;
      gap: 1px;
      background: #f0f2f4;
      border-radius: 2px;
      overflow: hidden;
    }

    .bar-slice {
      width: 100%;
      border-radius: 1px;
      transition: height 0.3s ease;
      min-height: 0px;
    }

    .sent-slice { background: #104b7f; }
    .recv-slice { background: #4da3d4; }

    .stacked-legend {
      display: flex;
      justify-content: center;
      gap: 12px;
      font-size: 9.5px;
      color: var(--text-secondary);
    }

    .stacked-legend-item {
      display: flex;
      align-items: center;
      gap: 4px;
    }

    .legend-dot {
      width: 6px;
      height: 6px;
      border-radius: 50%;
    }

    .bg-blue-dot    { background: #104b7f; }
    .bg-emerald-dot { background: #4da3d4; }

    /* ─── Empty & Error States ───────────────────────────────────────────── */
    .chart-empty-state {
      padding: 18px 10px;
      text-align: center;
      font-size: 10px;
      color: var(--text-muted);
      font-style: italic;
    }

    .empty-panel {
      padding: 14px;
    }

    .dashboard-error-card {
      background: #ffffff;
      border: 1px solid #fee2e2;
      border-radius: var(--radius-lg, 11px);
      padding: 20px 14px;
      display: flex;
      flex-direction: column;
      align-items: center;
      text-align: center;
      gap: 8px;
    }

    .error-icon-box {
      width: 34px;
      height: 34px;
      border-radius: 50%;
      background: #fef2f2;
      color: #ef4444;
      display: flex;
      align-items: center;
      justify-content: center;
    }

    /* ─── Skeleton Loading ───────────────────────────────────────────────── */
    .skeleton-card {
      background: #ffffff;
      border: 1px solid var(--border);
      border-radius: var(--radius-lg, 11px);
      padding: 10px 12px;
    }

    .skeleton-shimmer {
      background: linear-gradient(90deg, #f0f2f4 25%, #e2e5e8 50%, #f0f2f4 75%);
      background-size: 200% 100%;
      animation: shimmer 1.5s infinite;
      border-radius: 6px;
    }

    @keyframes shimmer {
      0% { background-position: 200% 0; }
      100% { background-position: -200% 0; }
    }

    .title-skel { width: 60%; height: 10px; margin-bottom: 6px; }
    .val-skel   { width: 40%; height: 16px; margin-bottom: 4px; }
    .sub-skel   { width: 80%; height: 8px; }
    .chart-header-skel { width: 40%; height: 12px; margin-bottom: 8px; }
    .chart-body-skel   { width: 100%; height: 90px; border-radius: 6px; }
  `]
})
export class DashboardPageComponent implements OnInit {
  private api = inject(DashboardApiService);
  private toast = inject(ToastService);
  public rbac = inject(RbacService);

  data = signal<DashboardResponse | null>(null);
  loading = signal<boolean>(true);
  error = signal<boolean>(false);

  selectedPreset = signal<string>('last30');
  customFrom = '';
  customTo = '';

  // Carousel state for Team Analytics
  selectedTeamIdx = signal<number>(0);

  currentTeamAnalytics = computed<TeamAnalytics | null>(() => {
    const list = this.data()?.teamAnalytics;
    if (!list || list.length === 0) return null;
    const idx = this.selectedTeamIdx();
    return list[idx] || list[0] || null;
  });

  private live = inject(LiveUpdatesService);
  private lastLiveRefresh = 0;

  constructor() {
    // Figures follow the CRM as people work; at most every 20 seconds, so a busy hour does not hammer the server.
    onLiveChanges(this.live.watch(c => ['COMPANY', 'CONTACT', 'DEAL', 'CONTRACT', 'CAMPAIGN'].includes(c.type)), () => {
      const now = Date.now();
      if (this.loading() || now - this.lastLiveRefresh < 20_000) return;
      this.lastLiveRefresh = now;
      this.loadDashboard(this.customFrom, this.customTo, true);
    });
  }

  ngOnInit(): void {
    this.applyPreset('last30');
  }

  onPresetChange(preset: string): void {
    this.selectedPreset.set(preset);
    if (preset !== 'custom') {
      this.applyPreset(preset);
    }
  }

  applyPreset(preset: string): void {
    const today = new Date();
    let fromDate: Date;
    let toDate: Date = today;

    switch (preset) {
      case 'today':
        fromDate = today;
        break;
      case 'last7':
        fromDate = new Date(today);
        fromDate.setDate(today.getDate() - 6);
        break;
      case 'last30':
        fromDate = new Date(today);
        fromDate.setDate(today.getDate() - 29);
        break;
      case 'thisMonth':
        fromDate = new Date(today.getFullYear(), today.getMonth(), 1);
        break;
      case 'lastMonth':
        fromDate = new Date(today.getFullYear(), today.getMonth() - 1, 1);
        toDate = new Date(today.getFullYear(), today.getMonth(), 0);
        break;
      case 'thisYear':
        fromDate = new Date(today.getFullYear(), 0, 1);
        break;
      default:
        fromDate = new Date(today);
        fromDate.setDate(today.getDate() - 29);
    }

    const fromStr = this.formatIso(fromDate);
    const toStr = this.formatIso(toDate);

    this.customFrom = fromStr;
    this.customTo = toStr;
    this.loadDashboard(fromStr, toStr);
  }

  applyCustomRange(): void {
    if (!this.customFrom || !this.customTo) {
      this.toast.error('Please select both From and To dates');
      return;
    }
    this.loadDashboard(this.customFrom, this.customTo);
  }

  refresh(): void {
    this.loadDashboard(this.customFrom, this.customTo);
  }

  /** @param quiet live update: keep the figures on screen while reloading */
  loadDashboard(from?: string, to?: string, quiet = false): void {
    if (!quiet) {
      this.loading.set(true);
      this.error.set(false);
    }

    this.api.getDashboard(from, to).subscribe({
      next: (res) => {
        if (res.data) {
          applyBrandPalette(res.data);
          this.data.set(res.data);
          this.selectedTeamIdx.set(0);
        }
        this.loading.set(false);
      },
      error: (err) => {
        this.error.set(true);
        this.loading.set(false);
        this.toast.error('Failed to load dashboard metrics');
      }
    });
  }

  // ─── Team Carousel Controls ─────────────────────────────────────────────────

  prevTeam(): void {
    if (this.selectedTeamIdx() > 0) {
      this.selectedTeamIdx.update(i => i - 1);
    }
  }

  nextTeam(): void {
    const max = (this.data()?.teamAnalytics?.length || 1) - 1;
    if (this.selectedTeamIdx() < max) {
      this.selectedTeamIdx.update(i => i + 1);
    }
  }

  // ─── Chart Calculations & Geometry ──────────────────────────────────────────

  getMaxStageCount(): number {
    const stages = this.data()?.dealsByStage || [];
    return Math.max(...stages.map(s => s.count), 1);
  }

  getMaxStageAmount(): number {
    const stages = this.data()?.dealValueByStage || [];
    return Math.max(...stages.map(s => s.totalAmount || 0), 1);
  }

  getMaxTeamPipelineCount(pipeline: StageMetric[]): number {
    if (!pipeline || pipeline.length === 0) return 1;
    return Math.max(...pipeline.map(s => s.count), 1);
  }

  getTotalActivitiesCount(): number {
    const acts = this.data()?.activitiesByType || [];
    return acts.reduce((sum, a) => sum + a.count, 0);
  }

  getTotalEmailsCount(): number {
    const emails = this.data()?.sentVsReceivedEmails || [];
    return emails.reduce((sum, e) => sum + e.count, 0);
  }

  getMaxEmailCount(): number {
    const items = this.data()?.emailActivityOverTime || [];
    if (items.length === 0) return 1;
    return Math.max(...items.map(i => (i.sentCount || 0) + (i.receivedCount || 0)), 1);
  }

  getMaxBreakdownCount(items: { count: number }[] | null | undefined): number {
    if (!items || items.length === 0) return 1;
    return Math.max(...items.map(i => i.count), 1);
  }

  getMaxBreakdownRaw(items: { totalAmountRaw?: number }[] | null | undefined): number {
    if (!items || items.length === 0) return 1;
    return Math.max(...items.map(i => i.totalAmountRaw ?? 0), 1);
  }

  getMidIndex(arr: any[] | null | undefined): number {
    return Math.floor((arr ? arr.length : 0) / 2);
  }

  getDonutSegments(items: { count: number; color: string }[] | null | undefined): { color: string; dashArray: string; dashOffset: number }[] {
    if (!items || items.length === 0) return [];
    const total = items.reduce((acc, curr) => acc + curr.count, 0);
    if (total === 0) return [];

    const circumference = 2 * Math.PI * 48; // r=48 -> ~301.59
    let accumulatedOffset = 0;

    return items.map(item => {
      const segLength = (item.count / total) * circumference;
      const dashArray = `${segLength} ${circumference - segLength}`;
      const dashOffset = -accumulatedOffset;
      accumulatedOffset += segLength;
      return {
        color: item.color,
        dashArray,
        dashOffset
      };
    });
  }

  getPoints(points: TimeSeriesPoint[] | null | undefined, width: number, height: number): { x: number; y: number; val: number; label: string }[] {
    if (!points || points.length === 0) return [];
    const maxVal = Math.max(...points.map(p => p.count), 1);
    const stepX = width / Math.max(points.length - 1, 1);

    return points.map((p, idx) => {
      const x = idx * stepX;
      const y = height - (p.count / maxVal) * (height - 24) - 12;
      return {
        x: Math.round(x * 10) / 10,
        y: Math.round(y * 10) / 10,
        val: p.count,
        label: p.period
      };
    });
  }

  getActivePoints(points: TimeSeriesPoint[] | null | undefined, width: number, height: number): { x: number; y: number; val: number; label: string }[] {
    const all = this.getPoints(points, width, height);
    return all.filter(pt => pt.val > 0);
  }

  getSmoothLinePath(points: TimeSeriesPoint[] | null | undefined, width: number, height: number): string {
    const pts = this.getPoints(points, width, height);
    if (pts.length === 0) return '';
    if (pts.length === 1) return `M ${pts[0].x} ${pts[0].y}`;

    let path = `M ${pts[0].x} ${pts[0].y}`;
    for (let i = 0; i < pts.length - 1; i++) {
      const p0 = i > 0 ? pts[i - 1] : pts[i];
      const p1 = pts[i];
      const p2 = pts[i + 1];
      const p3 = i !== pts.length - 2 ? pts[i + 2] : p2;

      const cp1x = p1.x + (p2.x - p0.x) / 6;
      const cp1y = p1.y + (p2.y - p0.y) / 6;
      const cp2x = p2.x - (p3.x - p1.x) / 6;
      const cp2y = p2.y - (p3.y - p1.y) / 6;

      path += ` C ${cp1x.toFixed(1)} ${cp1y.toFixed(1)}, ${cp2x.toFixed(1)} ${cp2y.toFixed(1)}, ${p2.x.toFixed(1)} ${p2.y.toFixed(1)}`;
    }
    return path;
  }

  getSmoothAreaPath(points: TimeSeriesPoint[] | null | undefined, width: number, height: number): string {
    const pts = this.getPoints(points, width, height);
    if (pts.length === 0) return '';
    const linePath = this.getSmoothLinePath(points, width, height);
    const lastX = pts[pts.length - 1].x;
    const firstX = pts[0].x;
    return `${linePath} L ${lastX} ${height + 20} L ${firstX} ${height + 20} Z`;
  }

  formatDateDisplay(isoDate: string): string {
    if (!isoDate) return '';
    return formatCrmDate(isoDate);
  }

  private formatIso(d: Date): string {
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    return `${y}-${m}-${day}`;
  }
}
