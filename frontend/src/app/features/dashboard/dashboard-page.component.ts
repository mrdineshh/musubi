import { Component, OnInit, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import {
  DashboardApiService,
  DashboardResponse,
  StageMetric,
  TypeCount,
  DirectionCount,
  TimeSeriesPoint,
  EmailTimeSeriesPoint
} from '../../core/services/api/dashboard-api.service';
import { RbacService } from '../../core/auth/rbac.service';
import { ToastService } from '../../core/services/toast.service';

@Component({
  selector: 'crm-dashboard-page',
  standalone: true,
  imports: [CommonModule, FormsModule, RouterLink],
  template: `
    <div class="dashboard-container">
      
      <!-- ─── HEADER & CONTROLS ────────────────────────────────────── -->
      <header class="dashboard-header">
        <div class="header-titles">
          <h1 class="page-title">CRM Dashboard</h1>
          <p class="page-subtitle">Overview of your CRM data, pipeline performance and team activities.</p>
        </div>

        <div class="header-actions">
          <!-- Date Range Preset Dropdown -->
          <div class="preset-select-wrap">
            <svg class="calendar-icon" width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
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
            <input type="date" class="date-input" [(ngModel)]="customFrom" />
            <span class="range-sep">to</span>
            <input type="date" class="date-input" [(ngModel)]="customTo" />
            <button class="btn-apply" (click)="applyCustomRange()">Apply</button>
          </div>

          <!-- Refresh Button -->
          <button class="btn-refresh" (click)="refresh()" [disabled]="loading()">
            <svg
              class="refresh-icon"
              [class.spinning]="loading()"
              width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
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
          <svg class="info-icon" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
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
          <svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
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
          <div class="kpi-card skeleton-card" *ngFor="let i of [1,2,3,4,5,6]">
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

        <!-- 1. HIGH-LEVEL KPI SECTION (8 Responsive Metric Cards) -->
        <section class="kpi-grid">
          <!-- Total Companies -->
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
              <h2 class="kpi-value">{{ d.kpis.totalCompanies | number }}</h2>
              <span class="kpi-subtext">Active accessible companies</span>
            </div>
          </div>

          <!-- Total Contacts -->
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
              <h2 class="kpi-value">{{ d.kpis.totalContacts | number }}</h2>
              <span class="kpi-subtext">Accessible CRM contacts</span>
            </div>
          </div>

          <!-- Total Deals -->
          <div class="kpi-card">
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
              <h2 class="kpi-value">{{ d.kpis.totalDeals | number }}</h2>
              <span class="kpi-subtext">Pipeline opportunities</span>
            </div>
          </div>

          <!-- Total Deal Value -->
          <div class="kpi-card">
            <div class="kpi-card-header">
              <span class="kpi-label">Total Deal Value</span>
              <div class="kpi-icon-badge bg-amber">
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                  <rect x="2" y="7" width="20" height="14" rx="2" ry="2"></rect>
                  <path d="M16 21V5a2 2 0 0 0-2-2h-4a2 2 0 0 0-2 2v16"></path>
                </svg>
              </div>
            </div>
            <div class="kpi-value-wrap">
              <h2 class="kpi-value font-currency" [title]="d.kpis.totalDealValueFormatted">{{ d.kpis.totalDealValueFormatted || '₹0' }}</h2>
              <span class="kpi-subtext">Quoted pipeline value</span>
            </div>
          </div>

          <!-- Total Top Line (Revenue) -->
          <div class="kpi-card">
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
              <h2 class="kpi-value font-currency" [title]="d.kpis.totalTopLineFormatted">{{ d.kpis.totalTopLineFormatted || '₹0' }}</h2>
              <span class="kpi-subtext">Pipeline gross revenue</span>
            </div>
          </div>

          <!-- Total Bottom Line (Profit) -->
          <div class="kpi-card">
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
              <h2 class="kpi-value font-currency" [title]="d.kpis.totalBottomLineFormatted">{{ d.kpis.totalBottomLineFormatted || '₹0' }}</h2>
              <span class="kpi-subtext">Pipeline net profit</span>
            </div>
          </div>

          <!-- Total Activities -->
          <div class="kpi-card">
            <div class="kpi-card-header">
              <span class="kpi-label">Total Activities</span>
              <div class="kpi-icon-badge bg-purple">
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                  <path d="M16 4h2a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h2"></path>
                  <rect x="8" y="2" width="8" height="4" rx="1" ry="1"></rect>
                  <line x1="9" y1="12" x2="15" y2="12"></line>
                  <line x1="9" y1="16" x2="13" y2="16"></line>
                </svg>
              </div>
            </div>
            <div class="kpi-value-wrap">
              <h2 class="kpi-value">{{ d.kpis.totalActivities | number }}</h2>
              <span class="kpi-subtext">Notes, calls, tasks & emails</span>
            </div>
          </div>

          <!-- Tracked Emails -->
          <div class="kpi-card">
            <div class="kpi-card-header">
              <span class="kpi-label">Tracked Emails</span>
              <div class="kpi-icon-badge bg-cyan">
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                  <path d="M4 4h16c1.1 0 2 .9 2 2v12c0 1.1-.9 2-2 2H4c-1.1 0-2-.9-2-2V6c0-1.1.9-2 2-2z"></path>
                  <polyline points="22,6 12,13 2,6"></polyline>
                </svg>
              </div>
            </div>
            <div class="kpi-value-wrap">
              <h2 class="kpi-value">{{ d.kpis.trackedEmails | number }}</h2>
              <span class="kpi-subtext">CRM-associated messages</span>
            </div>
          </div>
        </section>

        <!-- 2. ROW 1: DEALS BY STAGE, DEAL VALUE BY STAGE, ACTIVITIES BY TYPE (3 Equal Columns) -->
        <section class="charts-3col">
          <!-- Deals by Stage -->
          <div class="chart-card fixed-height-card">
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

            <div class="stage-list" *ngIf="d.dealsByStage.length > 0; else noDealsTpl">
              <div class="stage-item" *ngFor="let s of d.dealsByStage">
                <div class="stage-header-row">
                  <div class="stage-label-group">
                    <span class="stage-dot" [style.background-color]="s.color"></span>
                    <span class="stage-name" [title]="s.stage">{{ s.stage }}</span>
                  </div>
                  <span class="stage-count">{{ s.count }}</span>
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
              <div class="chart-empty-state">No deal records in selected period.</div>
            </ng-template>
          </div>

          <!-- Deal Value by Stage -->
          <div class="chart-card fixed-height-card">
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

            <div class="stage-list" *ngIf="d.dealValueByStage.length > 0; else noDealValTpl">
              <div class="stage-item" *ngFor="let s of d.dealValueByStage">
                <div class="stage-header-row">
                  <div class="stage-label-group">
                    <span class="stage-dot" [style.background-color]="s.color"></span>
                    <span class="stage-name" [title]="s.stage">{{ s.stage }}</span>
                  </div>
                  <span class="stage-val-amount">{{ s.totalAmountFormatted }}</span>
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
              <div class="chart-empty-state">No deal values in selected period.</div>
            </ng-template>
          </div>

          <!-- Activities by Type (Donut) -->
          <div class="chart-card fixed-height-card">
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
              <!-- SVG Donut -->
              <div class="donut-visual-wrap">
                <svg viewBox="0 0 140 140" class="donut-svg">
                  <circle cx="70" cy="70" r="48" fill="none" stroke="#f1f5f9" stroke-width="16" />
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
                  <span class="center-stat-val">{{ getTotalActivitiesCount() | number }}</span>
                  <span class="center-stat-label">Activities</span>
                </div>
              </div>

              <!-- Legend -->
              <div class="donut-legend-list">
                <div class="legend-row" *ngFor="let t of d.activitiesByType">
                  <div class="legend-item-left">
                    <span class="legend-pill-dot" [style.background-color]="t.color"></span>
                    <span class="legend-type-title">{{ t.label }}</span>
                  </div>
                  <div class="legend-item-right">
                    <span class="legend-type-val">{{ t.count }}</span>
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

        <!-- 3. ROW 2: CRM GROWTH OVER TIME (3 Columns: Companies, Contacts, Deals) -->
        <section class="charts-3col">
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
                      <stop offset="0%" stop-color="#3b82f6" stop-opacity="0.22" />
                      <stop offset="100%" stop-color="#3b82f6" stop-opacity="0.0" />
                    </linearGradient>
                  </defs>
                  <!-- Subtle grid -->
                  <line x1="0" y1="30" x2="340" y2="30" stroke="#f1f5f9" stroke-dasharray="3,3" />
                  <line x1="0" y1="60" x2="340" y2="60" stroke="#f1f5f9" stroke-dasharray="3,3" />
                  <line x1="0" y1="90" x2="340" y2="90" stroke="#f1f5f9" stroke-dasharray="3,3" />
                  <!-- Area & Smooth Line -->
                  <path [attr.d]="getSmoothAreaPath(d.companiesCreatedOverTime, 340, 110)" fill="url(#compGrad)" />
                  <path [attr.d]="getSmoothLinePath(d.companiesCreatedOverTime, 340, 110)" fill="none" stroke="#2563eb" stroke-width="2.5" />
                  <!-- Data points ONLY for non-zero points -->
                  <circle
                    *ngFor="let pt of getActivePoints(d.companiesCreatedOverTime, 340, 110)"
                    [attr.cx]="pt.x"
                    [attr.cy]="pt.y"
                    r="4"
                    fill="#ffffff"
                    stroke="#2563eb"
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

            <div class="sparkline-chart-container" *ngIf="d.contactsCreatedOverTime.length > 0; else noContOverTimeTpl">
              <div class="chart-svg-wrap">
                <svg viewBox="0 0 340 120" class="sparkline-svg" preserveAspectRatio="none">
                  <defs>
                    <linearGradient id="contGrad" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="0%" stop-color="#10b981" stop-opacity="0.22" />
                      <stop offset="100%" stop-color="#10b981" stop-opacity="0.0" />
                    </linearGradient>
                  </defs>
                  <line x1="0" y1="30" x2="340" y2="30" stroke="#f1f5f9" stroke-dasharray="3,3" />
                  <line x1="0" y1="60" x2="340" y2="60" stroke="#f1f5f9" stroke-dasharray="3,3" />
                  <line x1="0" y1="90" x2="340" y2="90" stroke="#f1f5f9" stroke-dasharray="3,3" />
                  <path [attr.d]="getSmoothAreaPath(d.contactsCreatedOverTime, 340, 110)" fill="url(#contGrad)" />
                  <path [attr.d]="getSmoothLinePath(d.contactsCreatedOverTime, 340, 110)" fill="none" stroke="#059669" stroke-width="2.5" />
                  <circle
                    *ngFor="let pt of getActivePoints(d.contactsCreatedOverTime, 340, 110)"
                    [attr.cx]="pt.x"
                    [attr.cy]="pt.y"
                    r="4"
                    fill="#ffffff"
                    stroke="#059669"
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

            <div class="sparkline-chart-container" *ngIf="d.dealsCreatedOverTime.length > 0; else noDealsOverTimeTpl">
              <div class="chart-svg-wrap">
                <svg viewBox="0 0 340 120" class="sparkline-svg" preserveAspectRatio="none">
                  <defs>
                    <linearGradient id="dealGrad" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="0%" stop-color="#f59e0b" stop-opacity="0.22" />
                      <stop offset="100%" stop-color="#f59e0b" stop-opacity="0.0" />
                    </linearGradient>
                  </defs>
                  <line x1="0" y1="30" x2="340" y2="30" stroke="#f1f5f9" stroke-dasharray="3,3" />
                  <line x1="0" y1="60" x2="340" y2="60" stroke="#f1f5f9" stroke-dasharray="3,3" />
                  <line x1="0" y1="90" x2="340" y2="90" stroke="#f1f5f9" stroke-dasharray="3,3" />
                  <path [attr.d]="getSmoothAreaPath(d.dealsCreatedOverTime, 340, 110)" fill="url(#dealGrad)" />
                  <path [attr.d]="getSmoothLinePath(d.dealsCreatedOverTime, 340, 110)" fill="none" stroke="#d97706" stroke-width="2.5" />
                  <circle
                    *ngFor="let pt of getActivePoints(d.dealsCreatedOverTime, 340, 110)"
                    [attr.cx]="pt.x"
                    [attr.cy]="pt.y"
                    r="4"
                    fill="#ffffff"
                    stroke="#d97706"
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
        </section>

        <!-- 4. ROW 3: ACTIVITIES OVER TIME, SENT VS RECEIVED EMAILS & EMAIL ACTIVITY (3 Columns) -->
        <section class="charts-3col">
          <!-- Activities Over Time -->
          <div class="chart-card">
            <div class="chart-card-header">
              <div class="card-title-group">
                <h3 class="card-title">Activities Over Time</h3>
                <span class="card-subtitle">Engagement & logged tasks over time</span>
              </div>
              <a [routerLink]="['/reports']" [queryParams]="{ report: 'activities-over-time' }" class="view-report-link">
                <span>View Report</span>
                <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                  <line x1="5" y1="12" x2="19" y2="12"></line>
                  <polyline points="12 5 19 12 12 19"></polyline>
                </svg>
              </a>
            </div>

            <div class="sparkline-chart-container" *ngIf="d.activitiesOverTime.length > 0; else noActOverTimeTpl">
              <div class="chart-svg-wrap">
                <svg viewBox="0 0 340 120" class="sparkline-svg" preserveAspectRatio="none">
                  <defs>
                    <linearGradient id="actGrad" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="0%" stop-color="#8b5cf6" stop-opacity="0.22" />
                      <stop offset="100%" stop-color="#8b5cf6" stop-opacity="0.0" />
                    </linearGradient>
                  </defs>
                  <line x1="0" y1="30" x2="340" y2="30" stroke="#f1f5f9" stroke-dasharray="3,3" />
                  <line x1="0" y1="60" x2="340" y2="60" stroke="#f1f5f9" stroke-dasharray="3,3" />
                  <line x1="0" y1="90" x2="340" y2="90" stroke="#f1f5f9" stroke-dasharray="3,3" />
                  <path [attr.d]="getSmoothAreaPath(d.activitiesOverTime, 340, 110)" fill="url(#actGrad)" />
                  <path [attr.d]="getSmoothLinePath(d.activitiesOverTime, 340, 110)" fill="none" stroke="#7c3aed" stroke-width="2.5" />
                  <circle
                    *ngFor="let pt of getActivePoints(d.activitiesOverTime, 340, 110)"
                    [attr.cx]="pt.x"
                    [attr.cy]="pt.y"
                    r="4"
                    fill="#ffffff"
                    stroke="#7c3aed"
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
              <div class="chart-empty-state">No activity records in selected period.</div>
            </ng-template>
          </div>

          <!-- Sent vs Received Emails (Donut) -->
          <div class="chart-card">
            <div class="chart-card-header">
              <div class="card-title-group">
                <h3 class="card-title">Sent vs Received Emails</h3>
                <span class="card-subtitle">Outbound vs inbound messages</span>
              </div>
              <a [routerLink]="['/reports']" [queryParams]="{ report: 'emails-over-time' }" class="view-report-link">
                <span>View Report</span>
                <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                  <line x1="5" y1="12" x2="19" y2="12"></line>
                  <polyline points="12 5 19 12 12 19"></polyline>
                </svg>
              </a>
            </div>

            <div class="donut-card-body" *ngIf="getTotalEmailsCount() > 0; else noEmailsTpl">
              <div class="donut-visual-wrap">
                <svg viewBox="0 0 140 140" class="donut-svg">
                  <circle cx="70" cy="70" r="48" fill="none" stroke="#f1f5f9" stroke-width="16" />
                  <circle
                    *ngFor="let seg of getDonutSegments(d.sentVsReceivedEmails)"
                    cx="70" cy="70" r="48"
                    fill="none"
                    [attr.stroke]="seg.color"
                    stroke-width="16"
                    [attr.stroke-dasharray]="seg.dashArray"
                    [attr.stroke-dashoffset]="seg.dashOffset"
                    class="donut-segment" />
                </svg>
                <div class="donut-center-content">
                  <span class="center-stat-val">{{ getTotalEmailsCount() | number }}</span>
                  <span class="center-stat-label">Emails</span>
                </div>
              </div>

              <div class="donut-legend-list">
                <div class="legend-row" *ngFor="let dir of d.sentVsReceivedEmails">
                  <div class="legend-item-left">
                    <span class="legend-pill-dot" [style.background-color]="dir.color"></span>
                    <span class="legend-type-title">{{ dir.label }}</span>
                  </div>
                  <div class="legend-item-right">
                    <span class="legend-type-val">{{ dir.count }}</span>
                    <span class="legend-type-pct">({{ dir.percentage }}%)</span>
                  </div>
                </div>
              </div>
            </div>
            <ng-template #noEmailsTpl>
              <div class="chart-empty-state">No tracked emails in selected period.</div>
            </ng-template>
          </div>

          <!-- Email Activity Over Time (Stacked Bars) -->
          <div class="chart-card">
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

              <!-- X-Axis Labels (Start, Mid, End) -->
              <div class="chart-x-axis">
                <span>{{ d.emailActivityOverTime[0]?.period }}</span>
                <span>{{ d.emailActivityOverTime[getMidIndex(d.emailActivityOverTime)]?.period }}</span>
                <span>{{ d.emailActivityOverTime[d.emailActivityOverTime.length - 1]?.period }}</span>
              </div>

              <!-- Bar Legend -->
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
        </section>

        <!-- ─── ROW 4: ROLE-SPECIFIC BREAKDOWNS ─────────────────────────── -->
        <!-- Visible to: SALES_MANAGER, ADMIN, SUPER_ADMIN -->
        <section class="charts-2col"
          *ngIf="d.userRole === 'SALES_MANAGER' || d.userRole === 'ADMIN' || d.userRole === 'SUPER_ADMIN'">

          <!-- Deals by Owner / Sales Rep -->
          <div class="chart-card" *ngIf="d.dealsByOwner && d.dealsByOwner.length > 0">
            <div class="chart-card-header">
              <div class="card-title-group">
                <h3 class="card-title">Deals by Owner</h3>
                <span class="card-subtitle">Deal count per sales representative (period-scoped)</span>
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

          <!-- Activities by Owner / Sales Rep -->
          <div class="chart-card" *ngIf="d.activitiesByOwner && d.activitiesByOwner.length > 0">
            <div class="chart-card-header">
              <div class="card-title-group">
                <h3 class="card-title">Activities by Rep</h3>
                <span class="card-subtitle">Activity log count per team member (period-scoped)</span>
              </div>
            </div>
            <div class="breakdown-chart">
              <div class="breakdown-row" *ngFor="let item of (d.activitiesByOwner | slice:0:10)">
                <span class="breakdown-label" [title]="item.label">{{ item.label }}</span>
                <div class="breakdown-bar-track">
                  <div class="breakdown-bar"
                    [style.width.%]="getMaxBreakdownCount(d.activitiesByOwner) > 0 ? (item.count * 100) / getMaxBreakdownCount(d.activitiesByOwner) : 0"
                    [style.background]="item.color">
                  </div>
                </div>
                <span class="breakdown-val">{{ item.count }}</span>
              </div>
            </div>
          </div>
        </section>

        <!-- Team breakdown (ADMIN, SUPER_ADMIN) -->
        <section class="charts-2col"
          *ngIf="(d.userRole === 'ADMIN' || d.userRole === 'SUPER_ADMIN') && d.dealValueByTeam && d.dealValueByTeam.length > 0">

          <!-- Deal Count by Team -->
          <div class="chart-card">
            <div class="chart-card-header">
              <div class="card-title-group">
                <h3 class="card-title">Deals by Team</h3>
                <span class="card-subtitle">Deal count grouped by assigned team</span>
              </div>
            </div>
            <div class="breakdown-chart">
              <div class="breakdown-row" *ngFor="let item of (d.dealValueByTeam | slice:0:10)">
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
              <div class="breakdown-row" *ngFor="let item of (d.dealValueByTeam | slice:0:10)">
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
        </section>

        <!-- Super Admin: Users/Activities/Records by Role -->
        <section class="charts-3col" *ngIf="d.userRole === 'SUPER_ADMIN' && d.usersByRole && d.usersByRole.length > 0">

          <!-- Users by Role -->
          <div class="chart-card">
            <div class="chart-card-header">
              <div class="card-title-group">
                <h3 class="card-title">Users by Role</h3>
                <span class="card-subtitle">Active users per role</span>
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

          <!-- Activities by Role -->
          <div class="chart-card" *ngIf="d.activitiesByRole && d.activitiesByRole.length > 0">
            <div class="chart-card-header">
              <div class="card-title-group">
                <h3 class="card-title">Activities by Role</h3>
                <span class="card-subtitle">Activity log count per role group</span>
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

          <!-- Records Created by Role -->
          <div class="chart-card" *ngIf="d.recordsCreatedByRole && d.recordsCreatedByRole.length > 0">
            <div class="chart-card-header">
              <div class="card-title-group">
                <h3 class="card-title">Records Created by Role</h3>
                <span class="card-subtitle">Total records (companies + contacts + deals) created per role</span>
              </div>
            </div>
            <div class="breakdown-chart">
              <div class="breakdown-row" *ngFor="let item of d.recordsCreatedByRole">
                <span class="breakdown-label" [title]="item.label">{{ item.label }}</span>
                <div class="breakdown-bar-track">
                  <div class="breakdown-bar"
                    [style.width.%]="getMaxBreakdownCount(d.recordsCreatedByRole) > 0 ? (item.count * 100) / getMaxBreakdownCount(d.recordsCreatedByRole) : 0"
                    [style.background]="item.color">
                  </div>
                </div>
                <span class="breakdown-val">{{ item.count | number }}</span>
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
      padding: 24px 28px 48px;
      background: #f8fafc;
      min-height: calc(100vh - 64px);
      box-sizing: border-box;
      font-family: inherit;
    }

    .dashboard-container {
      max-width: 1560px;
      margin: 0 auto;
      display: flex;
      flex-direction: column;
      gap: 18px;
    }

    /* ─── Header ────────────────────────────────────────────────────────── */
    .dashboard-header {
      display: flex;
      justify-content: space-between;
      align-items: center;
      gap: 16px;
      flex-wrap: wrap;
    }

    .header-titles {
      display: flex;
      flex-direction: column;
      gap: 2px;
    }

    .page-title {
      font-size: 22px;
      font-weight: 700;
      color: #0f172a;
      letter-spacing: -0.02em;
      margin: 0;
    }

    .page-subtitle {
      font-size: 13px;
      color: #64748b;
      margin: 0;
    }

    .header-actions {
      display: flex;
      align-items: center;
      gap: 10px;
      flex-wrap: wrap;
    }

    .preset-select-wrap {
      position: relative;
      display: flex;
      align-items: center;
    }

    .calendar-icon {
      position: absolute;
      left: 11px;
      color: #64748b;
      pointer-events: none;
    }

    .preset-select {
      height: 36px;
      padding: 0 12px 0 32px;
      font-size: 13px;
      font-weight: 500;
      color: #1e293b;
      background: #ffffff;
      border: 1px solid #cbd5e1;
      border-radius: 6px;
      cursor: pointer;
      outline: none;
      transition: all 0.15s ease;
      box-shadow: 0 1px 2px rgba(0,0,0,0.04);
    }

    .preset-select:hover {
      border-color: #94a3b8;
    }

    .preset-select:focus {
      border-color: #2563eb;
      box-shadow: 0 0 0 2px rgba(37,99,235,0.15);
    }

    .custom-range-inputs {
      display: flex;
      align-items: center;
      gap: 6px;
      background: #ffffff;
      padding: 3px 8px;
      border: 1px solid #cbd5e1;
      border-radius: 6px;
      box-shadow: 0 1px 2px rgba(0,0,0,0.04);
    }

    .date-input {
      height: 28px;
      font-size: 12px;
      border: 1px solid #e2e8f0;
      border-radius: 4px;
      padding: 0 6px;
      outline: none;
      color: #1e293b;
    }

    .range-sep {
      font-size: 12px;
      color: #64748b;
      font-weight: 500;
    }

    .btn-apply {
      height: 28px;
      padding: 0 10px;
      font-size: 12px;
      font-weight: 600;
      background: #2563eb;
      color: #ffffff;
      border: none;
      border-radius: 4px;
      cursor: pointer;
      transition: background 0.15s ease;
    }

    .btn-apply:hover {
      background: #1d4ed8;
    }

    .btn-refresh {
      height: 36px;
      display: inline-flex;
      align-items: center;
      gap: 7px;
      font-size: 13px;
      font-weight: 600;
      padding: 0 14px;
      border-radius: 6px;
      background: #2563eb;
      color: #ffffff;
      border: none;
      cursor: pointer;
      box-shadow: 0 1px 2px rgba(37,99,235,0.2);
      transition: background 0.15s ease;
    }

    .btn-refresh:hover {
      background: #1d4ed8;
    }

    .btn-refresh:disabled {
      opacity: 0.65;
      cursor: not-allowed;
    }

    .refresh-icon.spinning {
      animation: spin 0.8s linear infinite;
    }

    @keyframes spin {
      100% { transform: rotate(360deg); }
    }

    /* ─── Scope Notice Banner ───────────────────────────────────────────── */
    .scope-notice-banner {
      background: #eff6ff;
      border: 1px solid #bfdbfe;
      border-radius: 8px;
      padding: 9px 14px;
      display: flex;
      justify-content: space-between;
      align-items: center;
      gap: 12px;
      flex-wrap: wrap;
    }

    .scope-banner-left {
      display: flex;
      align-items: center;
      gap: 8px;
      font-size: 12.5px;
      color: #1e40af;
    }

    .info-icon {
      color: #3b82f6;
      flex-shrink: 0;
    }

    .scope-text {
      font-weight: 500;
    }

    .date-range-badge {
      font-size: 11.5px;
      font-weight: 600;
      background: #dbeafe;
      color: #1e40af;
      padding: 3px 9px;
      border-radius: 5px;
      white-space: nowrap;
    }

    /* ─── KPI Section (8 Cards, 4-Col Grid) ─────────────────────────────── */
    .kpi-grid {
      display: grid;
      grid-template-columns: repeat(4, minmax(0, 1fr));
      gap: 14px;
      width: 100%;
    }

    @media (max-width: 1280px) {
      .kpi-grid {
        grid-template-columns: repeat(2, minmax(0, 1fr));
      }
    }

    @media (max-width: 600px) {
      .kpi-grid {
        grid-template-columns: 1fr;
      }
    }

    .kpi-card {
      background: #ffffff;
      border: 1px solid #e2e8f0;
      border-radius: 10px;
      box-shadow: 0 1px 3px rgba(0,0,0,0.03), 0 1px 2px rgba(0,0,0,0.02);
      padding: 16px 18px;
      display: flex;
      flex-direction: column;
      justify-content: space-between;
      min-height: 108px;
      min-width: 0;
      transition: all 0.15s ease;
    }

    .kpi-card:hover {
      box-shadow: 0 4px 10px rgba(0,0,0,0.05);
      border-color: #cbd5e1;
    }

    .kpi-card-header {
      display: flex;
      justify-content: space-between;
      align-items: center;
      gap: 8px;
      margin-bottom: 8px;
    }

    .kpi-label {
      font-size: 12px;
      font-weight: 600;
      color: #64748b;
      letter-spacing: 0.02em;
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
    }

    .kpi-icon-badge {
      width: 32px;
      height: 32px;
      border-radius: 8px;
      display: flex;
      align-items: center;
      justify-content: center;
      flex-shrink: 0;
    }

    .bg-blue { background: #eff6ff; color: #2563eb; }
    .bg-indigo { background: #eef2ff; color: #4f46e5; }
    .bg-emerald { background: #ecfdf5; color: #059669; }
    .bg-amber { background: #fffbeb; color: #d97706; }
    .bg-teal { background: #f0fdfa; color: #0d9488; }
    .bg-rose { background: #fff1f2; color: #e11d48; }
    .bg-purple { background: #f5f3ff; color: #7c3aed; }
    .bg-cyan { background: #f0f9ff; color: #0284c7; }

    .kpi-value-wrap {
      display: flex;
      flex-direction: column;
      gap: 2px;
      min-width: 0;
    }

    .kpi-value {
      font-size: 22px;
      font-weight: 700;
      color: #0f172a;
      margin: 0;
      line-height: 1.15;
      letter-spacing: -0.02em;
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
    }

    .font-currency {
      font-size: 18px;
      font-weight: 700;
    }

    .kpi-subtext {
      font-size: 11px;
      color: #94a3b8;
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
    }

    /* ─── Chart Grids ───────────────────────────────────────────────────── */
    .dashboard-content {
      display: flex;
      flex-direction: column;
      gap: 16px;
      width: 100%;
    }

    .charts-3col {
      display: grid;
      grid-template-columns: repeat(3, minmax(0, 1fr));
      gap: 16px;
      width: 100%;
    }

    @media (max-width: 1100px) {
      .charts-3col {
        grid-template-columns: 1fr;
      }
    }

    .charts-2col {
      display: grid;
      grid-template-columns: repeat(2, minmax(0, 1fr));
      gap: 16px;
      width: 100%;
    }

    @media (max-width: 900px) {
      .charts-2col {
        grid-template-columns: 1fr;
      }
    }

    .chart-card {
      background: #ffffff;
      border: 1px solid #e2e8f0;
      border-radius: 10px;
      box-shadow: 0 1px 3px rgba(0,0,0,0.03), 0 1px 2px rgba(0,0,0,0.02);
      padding: 16px 18px;
      display: flex;
      flex-direction: column;
      min-width: 0;
      overflow: hidden;
      transition: all 0.15s ease;
    }

    .chart-card:hover {
      box-shadow: 0 4px 10px rgba(0,0,0,0.05);
      border-color: #cbd5e1;
    }

    .fixed-height-card {
      min-height: 310px;
    }

    .chart-card-header {
      display: flex;
      justify-content: space-between;
      align-items: center;
      margin-bottom: 14px;
      gap: 8px;
      width: 100%;
    }

    .card-title-group {
      display: flex;
      flex-direction: column;
      min-width: 0;
      flex: 1;
    }

    .card-title {
      font-size: 14px;
      font-weight: 700;
      color: #0f172a;
      margin: 0;
      letter-spacing: -0.01em;
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
    }

    .card-subtitle {
      font-size: 11.5px;
      color: #64748b;
      margin-top: 2px;
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
    }

    .view-report-link {
      font-size: 11.5px;
      font-weight: 600;
      color: #2563eb;
      background: #eff6ff;
      border-radius: 6px;
      text-decoration: none;
      display: inline-flex;
      align-items: center;
      gap: 4px;
      padding: 4px 8px;
      transition: all 0.15s ease;
      flex-shrink: 0;
      white-space: nowrap;
    }

    .view-report-link:hover {
      background: #dbeafe;
      color: #1d4ed8;
    }

    /* ─── Stage Items (Deals by Stage & Deal Value by Stage) ────────────── */
    .stage-list {
      display: flex;
      flex-direction: column;
      gap: 11px;
      flex: 1;
      justify-content: center;
      padding: 4px 0;
    }

    .stage-item {
      display: flex;
      flex-direction: column;
      gap: 5px;
      width: 100%;
    }

    .stage-header-row {
      display: flex;
      justify-content: space-between;
      align-items: center;
      font-size: 12px;
    }

    .stage-label-group {
      display: flex;
      align-items: center;
      gap: 7px;
      min-width: 0;
      flex: 1;
    }

    .stage-dot {
      width: 7px;
      height: 7px;
      border-radius: 50%;
      flex-shrink: 0;
    }

    .stage-name {
      font-weight: 500;
      color: #334155;
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
    }

    .stage-count {
      font-weight: 700;
      color: #0f172a;
      flex-shrink: 0;
      margin-left: 8px;
    }

    .stage-val-amount {
      font-weight: 700;
      color: #0f172a;
      flex-shrink: 0;
      margin-left: 8px;
    }

    .stage-progress-track {
      width: 100%;
      height: 6px;
      background: #f1f5f9;
      border-radius: 3px;
      overflow: hidden;
    }

    .stage-progress-fill {
      height: 100%;
      border-radius: 3px;
      min-width: 3px;
      transition: width 0.4s ease;
    }

    /* ─── Donut Charts (Activities & Sent/Recv) ─────────────────────────── */
    .donut-card-body {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 16px;
      flex: 1;
      padding: 6px 0;
    }

    .donut-visual-wrap {
      position: relative;
      width: 124px;
      height: 124px;
      flex-shrink: 0;
    }

    .donut-svg {
      width: 100%;
      height: 100%;
      transform: rotate(-90deg);
    }

    .donut-segment {
      transition: stroke-dashoffset 0.5s ease;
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
      text-align: center;
    }

    .center-stat-val {
      font-size: 16px;
      font-weight: 700;
      color: #0f172a;
      line-height: 1.1;
    }

    .center-stat-label {
      font-size: 10px;
      color: #64748b;
      font-weight: 500;
      margin-top: 1px;
    }

    .donut-legend-list {
      display: flex;
      flex-direction: column;
      gap: 8px;
      flex: 1;
      min-width: 0;
    }

    .legend-row {
      display: flex;
      justify-content: space-between;
      align-items: center;
      gap: 8px;
      font-size: 12px;
    }

    .legend-item-left {
      display: flex;
      align-items: center;
      gap: 7px;
      min-width: 0;
      flex: 1;
    }

    .legend-pill-dot {
      width: 7px;
      height: 7px;
      border-radius: 50%;
      flex-shrink: 0;
    }

    .legend-type-title {
      color: #334155;
      font-weight: 500;
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
    }

    .legend-item-right {
      display: flex;
      align-items: baseline;
      gap: 4px;
      flex-shrink: 0;
    }

    .legend-type-val {
      font-weight: 700;
      color: #0f172a;
    }

    .legend-type-pct {
      color: #64748b;
      font-size: 11px;
    }

    /* ─── Line / Area Charts (Growth Over Time) ─────────────────────────── */
    .sparkline-chart-container {
      display: flex;
      flex-direction: column;
      height: 140px;
      justify-content: space-between;
      padding-top: 6px;
    }

    .chart-svg-wrap {
      flex: 1;
      width: 100%;
      position: relative;
    }

    .sparkline-svg {
      width: 100%;
      height: 100%;
      overflow: visible;
    }

    .chart-point {
      cursor: pointer;
      transition: r 0.15s ease;
    }

    .chart-point:hover {
      r: 6;
    }

    .chart-x-axis {
      display: flex;
      justify-content: space-between;
      font-size: 10.5px;
      font-weight: 500;
      color: #94a3b8;
      padding-top: 6px;
      border-top: 1px solid #f1f5f9;
    }

    /* ─── Stacked Bar Chart (Email Activity) ────────────────────────────── */
    .stacked-bars-container {
      display: flex;
      flex-direction: column;
      height: 140px;
      justify-content: space-between;
      padding-top: 6px;
    }

    .stacked-bar-columns {
      display: flex;
      align-items: flex-end;
      gap: 3px;
      height: 90px;
      padding: 0 4px;
    }

    .stacked-col {
      flex: 1;
      display: flex;
      flex-direction: column;
      align-items: center;
      height: 100%;
      justify-content: flex-end;
      min-width: 0;
    }

    .stacked-col-track {
      width: 100%;
      max-width: 8px;
      height: 100%;
      display: flex;
      flex-direction: column-reverse;
      background: #f1f5f9;
      border-radius: 2px 2px 0 0;
      overflow: hidden;
      cursor: pointer;
    }

    .bar-slice {
      width: 100%;
      transition: height 0.3s ease;
    }

    .sent-slice { background: #3b82f6; }
    .recv-slice { background: #10b981; }

    .stacked-legend {
      display: flex;
      justify-content: center;
      gap: 16px;
      font-size: 11.5px;
      color: #475569;
      font-weight: 500;
      padding-top: 4px;
    }

    .stacked-legend-item {
      display: flex;
      align-items: center;
      gap: 5px;
    }

    .legend-dot {
      width: 7px;
      height: 7px;
      border-radius: 50%;
    }

    .bg-blue-dot { background: #3b82f6; }
    .bg-emerald-dot { background: #10b981; }

    /* ─── Empty & Error States ─────────────────────────────────────────── */
    .chart-empty-state {
      height: 130px;
      display: flex;
      align-items: center;
      justify-content: center;
      font-size: 12.5px;
      color: #94a3b8;
      font-style: italic;
    }

    .dashboard-error-card {
      background: #ffffff;
      border: 1px solid #e2e8f0;
      border-radius: 10px;
      box-shadow: 0 1px 3px rgba(0,0,0,0.03);
      padding: 40px 24px;
      text-align: center;
      display: flex;
      flex-direction: column;
      align-items: center;
      max-width: 440px;
      margin: 40px auto;
    }

    .error-icon-box {
      width: 48px;
      height: 48px;
      border-radius: 50%;
      background: #fef2f2;
      color: #dc2626;
      display: flex;
      align-items: center;
      justify-content: center;
      margin-bottom: 12px;
    }

    .dashboard-error-card h3 {
      font-size: 16px;
      font-weight: 700;
      color: #0f172a;
      margin: 0 0 4px;
    }

    .dashboard-error-card p {
      font-size: 13px;
      color: #64748b;
      margin: 0 0 16px;
    }

    /* ─── Skeletons ─────────────────────────────────────────────────────── */
    .skeleton-card {
      pointer-events: none;
    }

    .skeleton-shimmer {
      background: linear-gradient(90deg, #f1f5f9 25%, #e2e8f0 50%, #f1f5f9 75%);
      background-size: 200% 100%;
      animation: shimmer 1.5s infinite;
      border-radius: 4px;
    }

    @keyframes shimmer {
      0% { background-position: 200% 0; }
      100% { background-position: -200% 0; }
    }

    .title-skel { width: 60%; height: 12px; margin-bottom: 8px; }
    .val-skel { width: 40%; height: 22px; margin-bottom: 6px; }
    .sub-skel { width: 80%; height: 10px; }

    .chart-header-skel {
      width: 40%;
      height: 16px;
      margin-bottom: 14px;
    }

    /* ─── Breakdown (horizontal bar) Charts ──────────────────────────────── */
    .breakdown-chart {
      display: flex;
      flex-direction: column;
      gap: 10px;
      padding-top: 4px;
    }

    .breakdown-row {
      display: grid;
      grid-template-columns: 140px 1fr 80px;
      align-items: center;
      gap: 10px;
    }

    .breakdown-label {
      font-size: 12px;
      color: #374151;
      font-weight: 500;
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }

    .breakdown-bar-track {
      background: #f1f5f9;
      border-radius: 4px;
      height: 10px;
      overflow: hidden;
    }

    .breakdown-bar {
      height: 100%;
      border-radius: 4px;
      transition: width 0.5s cubic-bezier(0.4, 0, 0.2, 1);
      min-width: 2px;
    }

    .breakdown-val {
      font-size: 12px;
      font-weight: 600;
      color: #1e293b;
      text-align: right;
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
    }

    .chart-body-skel {
      width: 100%;
      height: 140px;
      border-radius: 6px;
    }
  `]
})
export class DashboardPageComponent implements OnInit {
  private api = inject(DashboardApiService);
  private toast = inject(ToastService);
  public rbac = inject(RbacService);

  /** Returns the max count across a breakdown list (for bar width scaling). */
  getMaxBreakdownCount(items: { count: number }[] | null | undefined): number {
    if (!items || items.length === 0) return 1;
    return Math.max(...items.map(i => i.count), 1);
  }

  /** Returns the max totalAmountRaw across a breakdown list (for value bar scaling). */
  getMaxBreakdownRaw(items: { totalAmountRaw?: number }[] | null | undefined): number {
    if (!items || items.length === 0) return 1;
    return Math.max(...items.map(i => i.totalAmountRaw ?? 0), 1);
  }

  data = signal<DashboardResponse | null>(null);
  loading = signal<boolean>(true);
  error = signal<boolean>(false);

  selectedPreset = signal<string>('last30');
  customFrom = '';
  customTo = '';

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

  loadDashboard(from?: string, to?: string): void {
    this.loading.set(true);
    this.error.set(false);

    this.api.getDashboard(from, to).subscribe({
      next: (res) => {
        if (res.data) {
          this.data.set(res.data);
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

  // ─── Chart Calculations & Geometry ──────────────────────────────────────────

  getMaxStageCount(): number {
    const stages = this.data()?.dealsByStage || [];
    return Math.max(...stages.map(s => s.count), 1);
  }

  getMaxStageAmount(): number {
    const stages = this.data()?.dealValueByStage || [];
    return Math.max(...stages.map(s => s.totalAmount || 0), 1);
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
    return Math.max(...items.map(i => Math.max(i.sentCount, i.receivedCount)), 1);
  }

  getMidIndex(arr: any[]): number {
    return Math.floor((arr ? arr.length : 0) / 2);
  }

  getDonutSegments(items: { count: number; color: string }[]): { color: string; dashArray: string; dashOffset: number }[] {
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

  getPoints(points: TimeSeriesPoint[], width: number, height: number): { x: number; y: number; val: number; label: string }[] {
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

  /**
   * Only returns non-zero points so line charts aren't cluttered with 30 zero circles.
   */
  getActivePoints(points: TimeSeriesPoint[], width: number, height: number): { x: number; y: number; val: number; label: string }[] {
    const all = this.getPoints(points, width, height);
    return all.filter(pt => pt.val > 0);
  }

  getSmoothLinePath(points: TimeSeriesPoint[], width: number, height: number): string {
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

  getSmoothAreaPath(points: TimeSeriesPoint[], width: number, height: number): string {
    const pts = this.getPoints(points, width, height);
    if (pts.length === 0) return '';
    const linePath = this.getSmoothLinePath(points, width, height);
    const lastX = pts[pts.length - 1].x;
    const firstX = pts[0].x;
    return `${linePath} L ${lastX} ${height + 20} L ${firstX} ${height + 20} Z`;
  }

  formatDateDisplay(isoDate: string): string {
    if (!isoDate) return '';
    const parts = isoDate.split('-');
    if (parts.length !== 3) return isoDate;
    const d = new Date(parseInt(parts[0]), parseInt(parts[1]) - 1, parseInt(parts[2]));
    return d.toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' });
  }

  private formatIso(d: Date): string {
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    return `${y}-${m}-${day}`;
  }
}

