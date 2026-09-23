import { Component, OnInit, inject, signal, computed } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute } from '@angular/router';
import { HttpErrorResponse } from '@angular/common/http';
import {
  ReportApiService,
  ReportResponse,
  ReportRow,
  ReportFilterParams,
  CustomReportRequest,
  DrilldownRequest
} from '../../core/services/api/report-api.service';
import { UserApiService, UserDto } from '../../core/services/api/user-api.service';
import { AuthService } from '../../core/auth/auth.service';
import { RbacService } from '../../core/auth/rbac.service';
import { ToastService } from '../../core/services/toast.service';
import { STANDARD_INDUSTRY_OPTIONS } from '../../shared/constants/industry-options';
import { STANDARD_DEAL_STAGES } from '../../shared/constants/deal-stage-options';

// ─── Predefined Report Definition Interface ───────────────────────────────────

export interface ReportDefinition {
  key: string;
  name: string;
  category: 'COMPANIES' | 'CONTACTS' | 'DEALS' | 'ACTIVITIES';
  description: string;
  supportedFilters: ('dateRange' | 'stage' | 'owner' | 'industry' | 'lifecycleStage' | 'leadStatus' | 'companyType' | 'activityType' | 'status' | 'direction' | 'recordType')[];
}

export const REPORT_CATALOG: ReportDefinition[] = [
  // ─── COMPANIES (3) ──────────────────────────────────────────────────────────
  {
    key: 'companies-by-industry-lifecycle',
    name: 'Companies by Industry & Lifecycle Stage',
    category: 'COMPANIES',
    description: 'Multi-dimensional analysis of companies distributed across industries and lifecycle stages.',
    supportedFilters: ['dateRange', 'industry', 'lifecycleStage', 'owner']
  },
  {
    key: 'companies-created-over-time',
    name: 'Companies Created Over Time',
    category: 'COMPANIES',
    description: 'Monthly company creation volume over time using created date.',
    supportedFilters: ['dateRange', 'industry', 'lifecycleStage', 'owner']
  },
  {
    key: 'companies-by-owner',
    name: 'Companies by Owner',
    category: 'COMPANIES',
    description: 'Company count associated with each CRM owner.',
    supportedFilters: ['dateRange', 'industry', 'lifecycleStage']
  },

  // ─── CONTACTS (5) ───────────────────────────────────────────────────────────
  {
    key: 'contacts-by-lifecycle-stage',
    name: 'Contacts by Lifecycle Stage',
    category: 'CONTACTS',
    description: 'Contacts distributed across lifecycle stages.',
    supportedFilters: ['dateRange', 'lifecycleStage', 'leadStatus', 'owner']
  },
  {
    key: 'contacts-by-lead-status',
    name: 'Contacts by Lead Status',
    category: 'CONTACTS',
    description: 'Contacts distributed across lead statuses (New, In progress, Connected, etc.).',
    supportedFilters: ['dateRange', 'leadStatus', 'lifecycleStage', 'owner']
  },
  {
    key: 'contacts-by-company',
    name: 'Contacts by Company',
    category: 'CONTACTS',
    description: 'Number of contacts associated with each company.',
    supportedFilters: ['dateRange', 'lifecycleStage', 'leadStatus', 'owner']
  },
  {
    key: 'contacts-created-over-time',
    name: 'Contacts Created Over Time',
    category: 'CONTACTS',
    description: 'Monthly contact creation activity over time using contact creation date.',
    supportedFilters: ['dateRange', 'lifecycleStage', 'leadStatus', 'owner']
  },
  {
    key: 'contacts-by-owner',
    name: 'Contacts by Owner',
    category: 'CONTACTS',
    description: 'Contact count associated with each CRM owner.',
    supportedFilters: ['dateRange', 'lifecycleStage', 'leadStatus']
  },

  // ─── DEALS (6) ─────────────────────────────────────────────────────────────
  {
    key: 'deal-pipeline',
    name: 'Deal Pipeline',
    category: 'DEALS',
    description: 'Detailed analysis of deals currently in the pipeline by stage, value, and owner (filtered on creation date).',
    supportedFilters: ['dateRange', 'stage', 'owner']
  },
  {
    key: 'deals-created-over-time',
    name: 'Deals Created Over Time',
    category: 'DEALS',
    description: 'Monthly deal creation volume over time using deal created date.',
    supportedFilters: ['dateRange', 'stage', 'owner']
  },
  {
    key: 'deals-by-stage',
    name: 'Deals by Stage',
    category: 'DEALS',
    description: 'Total monetary value and deal counts across sales stages.',
    supportedFilters: ['dateRange', 'stage', 'owner']
  },
  {
    key: 'deal-value-by-stage',
    name: 'Deal Value by Stage',
    category: 'DEALS',
    description: 'Total monetary value and deal counts across sales stages.',
    supportedFilters: ['dateRange', 'stage', 'owner']
  },
  {
    key: 'deals-by-owner',
    name: 'Deals by Owner',
    category: 'DEALS',
    description: 'Performance summary of deal count and total value managed by each owner.',
    supportedFilters: ['dateRange', 'stage', 'owner']
  },
  {
    key: 'open-vs-closed-deals',
    name: 'Open vs Closed Deals',
    category: 'DEALS',
    description: 'Comparison of active in-progress deals versus closed (Won/Lost) deals.',
    supportedFilters: ['dateRange', 'owner']
  },
  {
    key: 'deal-value-over-time',
    name: 'Deal Value Over Time',
    category: 'DEALS',
    description: 'Monthly total deal value created over time.',
    supportedFilters: ['dateRange', 'stage', 'owner']
  },

  // ─── ACTIVITIES (5) ─────────────────────────────────────────────────────────
  {
    key: 'activities-by-type',
    name: 'Activities by Type',
    category: 'ACTIVITIES',
    description: 'CRM activities breakdown by type (Note, Call, Email, Task).',
    supportedFilters: ['dateRange', 'activityType', 'owner']
  },
  {
    key: 'activities-by-user',
    name: 'Activities by User',
    category: 'ACTIVITIES',
    description: 'Total interactions logged by each team member.',
    supportedFilters: ['dateRange', 'activityType', 'owner']
  },
  {
    key: 'activities-over-time',
    name: 'Activities Over Time',
    category: 'ACTIVITIES',
    description: 'Monthly activity volume over time using the activity date.',
    supportedFilters: ['dateRange', 'activityType', 'owner']
  },
  {
    key: 'calls-over-time',
    name: 'Calls Over Time',
    category: 'ACTIVITIES',
    description: 'Monthly logged phone calls volume over time.',
    supportedFilters: ['dateRange', 'owner']
  },
  {
    key: 'emails-over-time',
    name: 'Emails Over Time',
    category: 'ACTIVITIES',
    description: 'Monthly tracked email volume over time.',
    supportedFilters: ['dateRange', 'direction', 'owner']
  }
];

@Component({
  selector: 'crm-reports-page',
  standalone: true,
  imports: [CommonModule, FormsModule],
  template: `
    <div class="reports-container">
      <!-- ─── TOP HEADER ────────────────────────────────────────────────── -->
      <div class="page-header">
        <div>
          <h1 class="page-title">Reports</h1>
          <p class="page-subtitle">Detailed CRM reports, analytics, and custom data export</p>
        </div>
        <div class="page-actions" style="display: flex; gap: 12px; align-items: center;">
          <!-- Tab Switcher -->
          <div class="tab-switcher">
            <button
              class="tab-btn"
              [class.active]="activeTab() === 'catalog'"
              (click)="setActiveTab('catalog')">
              Predefined Reports
            </button>
            <button
              class="tab-btn"
              [class.active]="activeTab() === 'builder'"
              (click)="setActiveTab('builder')">
              Report Builder
              <span class="tab-disabled-badge">Disabled</span>
            </button>
          </div>

          <!-- Google Sheets Export Button -->
          <button
            *ngIf="activeTab() === 'catalog'"
            class="btn btn-ghost export-btn-top"
            (click)="openExportModal()"
            [disabled]="exporting() || loading() || !reportData() || reportData()?.rows?.length === 0">
            <svg class="btn-icon-svg sheets-icon" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
              <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"></path>
              <polyline points="14 2 14 8 20 8"></polyline>
              <line x1="8" y1="13" x2="16" y2="13"></line>
              <line x1="8" y1="17" x2="16" y2="17"></line>
            </svg>
            <span>Export to Sheets</span>
          </button>
        </div>
      </div>

      <!-- ─── MAIN WORKSPACE ───────────────────────────────────────────── -->
      <div class="reports-layout" [class.builder-mode]="activeTab() === 'builder'">
        
        <!-- ─── LEFT PANEL: REPORT CATALOG (Only on catalog tab) ──────── -->
        <aside class="reports-sidebar" *ngIf="activeTab() === 'catalog'">
          <div class="sidebar-search">
            <input
              type="text"
              class="input sidebar-search-input"
              placeholder="Search reports..."
              [(ngModel)]="searchQuery"
              (ngModelChange)="onSearchChange()" />
          </div>

          <div class="catalog-categories">
            <div class="category-block" *ngFor="let cat of categories">
              <div
                class="category-header"
                (click)="toggleCategory(cat.id)">
                <div class="category-title-wrap">
                  <span class="category-name">{{ cat.label }}</span>
                  <span class="category-count">{{ getCategoryReports(cat.id).length }}</span>
                </div>
                <svg
                  class="chevron-icon"
                  [class.open]="isCategoryOpen(cat.id)"
                  width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                  <polyline points="6 9 12 15 18 9"></polyline>
                </svg>
              </div>

              <div class="category-items" *ngIf="isCategoryOpen(cat.id)">
                <button
                  *ngFor="let rep of getCategoryReports(cat.id)"
                  class="report-nav-item"
                  [class.active]="selectedReport()?.key === rep.key"
                  (click)="selectReport(rep)">
                  <span class="report-nav-name">{{ rep.name }}</span>
                </button>
                <div *ngIf="getCategoryReports(cat.id).length === 0" class="no-match-text">
                  No matching reports
                </div>
              </div>
            </div>
          </div>
        </aside>

        <!-- ─── RIGHT CONTENT AREA: PREDEFINED REPORT ────────────────── -->
        <main class="reports-content" *ngIf="activeTab() === 'catalog'">
          <ng-container *ngIf="selectedReport() as rep">
            <!-- Report Title & Description Card -->
            <div class="report-header-card">
              <div class="report-info">
                <span class="report-category-badge">{{ rep.category }}</span>
                <h2 class="report-main-title">{{ rep.name }}</h2>
                <p class="report-main-desc">{{ rep.description }}</p>
              </div>
            </div>

            <!-- Filter Toolbar (Report-Specific) -->
            <div class="filter-card">
              <div class="filter-row">
                <!-- Date Range From -->
                <div class="filter-field" *ngIf="hasFilter('dateRange')">
                  <label class="filter-label">From</label>
                  <input type="date" class="input filter-input" [(ngModel)]="filters.dateFrom" />
                </div>

                <!-- Date Range To -->
                <div class="filter-field" *ngIf="hasFilter('dateRange')">
                  <label class="filter-label">To</label>
                  <input type="date" class="input filter-input" [(ngModel)]="filters.dateTo" />
                </div>

                <!-- Deal Stage Filter -->
                <div class="filter-field" *ngIf="hasFilter('stage')">
                  <label class="filter-label">Stage</label>
                  <select class="filter-select" [(ngModel)]="filters.stage">
                    <option value="">All Stages</option>
                    <option *ngFor="let st of dealStageOptions" [value]="st">{{ st }}</option>
                  </select>
                </div>

                <!-- Owner Filter -->
                <div class="filter-field" *ngIf="hasFilter('owner')">
                  <label class="filter-label">Owner</label>
                  <select class="filter-select" [(ngModel)]="filters.ownerId">
                    <option value="">All Owners</option>
                    <option *ngFor="let u of users()" [value]="u.id">{{ u.name || u.email }}</option>
                  </select>
                </div>

                <!-- Industry Filter -->
                <div class="filter-field" *ngIf="hasFilter('industry')">
                  <label class="filter-label">Industry</label>
                  <select class="filter-select" [(ngModel)]="filters.industry">
                    <option value="">All Industries</option>
                    <option *ngFor="let opt of industryOptions" [value]="opt">{{ opt }}</option>
                  </select>
                </div>

                <!-- Lifecycle Stage Filter -->
                <div class="filter-field" *ngIf="hasFilter('lifecycleStage')">
                  <label class="filter-label">Lifecycle Stage</label>
                  <select class="filter-select" [(ngModel)]="filters.lifecycleStage">
                    <option value="">All Stages</option>
                    <option value="New">New</option>
                    <option value="Marketing Qualified">Marketing Qualified</option>
                    <option value="Sales Qualified">Sales Qualified</option>
                    <option value="Opportunity">Opportunity</option>
                    <option value="Customer">Customer</option>
                  </select>
                </div>

                <!-- Lead Status Filter -->
                <div class="filter-field" *ngIf="hasFilter('leadStatus')">
                  <label class="filter-label">Lead Status</label>
                  <select class="filter-select" [(ngModel)]="filters.leadStatus">
                    <option value="">All Statuses</option>
                    <option value="New">New</option>
                    <option value="In progress">In progress</option>
                    <option value="Connected">Connected</option>
                    <option value="Low engagement">Low engagement</option>
                    <option value="High engagement">High engagement</option>
                    <option value="Re-Marketing">Re-Marketing</option>
                    <option value="Unqualified drop">Unqualified drop</option>
                  </select>
                </div>

                <!-- Company Type Filter -->
                <div class="filter-field" *ngIf="hasFilter('companyType')">
                  <label class="filter-label">Company Type</label>
                  <select class="filter-select" [(ngModel)]="filters.companyType">
                    <option value="">All Types</option>
                    <option value="Prospect">Prospect</option>
                    <option value="Partner">Partner</option>
                    <option value="Reseller">Reseller</option>
                    <option value="Vendor">Vendor</option>
                    <option value="Other">Other</option>
                  </select>
                </div>

                <!-- Activity Type Filter -->
                <div class="filter-field" *ngIf="hasFilter('activityType')">
                  <label class="filter-label">Activity Type</label>
                  <select class="filter-select" [(ngModel)]="filters.activityType">
                    <option value="">All Types</option>
                    <option value="NOTE">Note</option>
                    <option value="CALL">Call</option>
                    <option value="EMAIL">Email</option>
                    <option value="TASK">Task</option>
                  </select>
                </div>

                <!-- Task Status Filter -->
                <div class="filter-field" *ngIf="hasFilter('status')">
                  <label class="filter-label">Status</label>
                  <select class="filter-select" [(ngModel)]="filters.status">
                    <option value="">All Statuses</option>
                    <option value="OPEN">Open</option>
                    <option value="IN_PROGRESS">In Progress</option>
                    <option value="COMPLETED">Completed</option>
                    <option value="DEFERRED">Deferred</option>
                  </select>
                </div>

                <!-- Email Direction Filter -->
                <div class="filter-field" *ngIf="hasFilter('direction')">
                  <label class="filter-label">Direction</label>
                  <select class="filter-select" [(ngModel)]="filters.direction">
                    <option value="">All Directions</option>
                    <option value="SENT">Sent</option>
                    <option value="RECEIVED">Received</option>
                  </select>
                </div>

                <!-- Record Type Filter -->
                <div class="filter-field" *ngIf="hasFilter('recordType')">
                  <label class="filter-label">Record Type</label>
                  <select class="filter-select" [(ngModel)]="filters.recordType">
                    <option value="">All Records</option>
                    <option value="COMPANY">Company</option>
                    <option value="CONTACT">Contact</option>
                    <option value="DEAL">Deal</option>
                  </select>
                </div>

                <!-- Filter Actions -->
                <div class="filter-actions-group">
                  <button class="btn btn-primary" (click)="applyFilters()">Apply Filters</button>
                  <button class="btn btn-ghost" (click)="clearFilters()">Clear</button>
                </div>
              </div>
            </div>

            <!-- Aggregates Strip (Full Filtered Dataset Totals) -->
            <div class="aggregates-strip" *ngIf="reportData()?.aggregates && getAggregateKeys().length > 0">
              <div class="aggregate-pill" *ngFor="let key of getAggregateKeys()">
                <span class="aggregate-label">{{ key }}</span>
                <span class="aggregate-value">{{ reportData()?.aggregates?.[key] }}</span>
              </div>
            </div>

            <!-- Main Results Area -->
            <div class="results-card">
              <!-- Loading State -->
              <div class="table-loading-state" *ngIf="loading()">
                <div class="loading-spinner"></div>
                <p>Generating report...</p>
              </div>

              <!-- Error State -->
              <div class="table-error-state" *ngIf="!loading() && error()">
                <div class="error-icon-box">
                  <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                    <circle cx="12" cy="12" r="10"></circle>
                    <line x1="12" y1="8" x2="12" y2="12"></line>
                    <line x1="12" y1="16" x2="12.01" y2="16"></line>
                  </svg>
                </div>
                <p class="error-msg">Unable to load this report. Please try again.</p>
                <button class="btn btn-primary" (click)="loadReport()">Retry</button>
              </div>

              <!-- Empty State -->
              <div class="table-empty-state" *ngIf="!loading() && !error() && (!reportData() || reportData()?.rows?.length === 0)">
                <div class="empty-icon-box">
                  <svg width="32" height="32" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5">
                    <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"></path>
                    <polyline points="14 2 14 8 20 8"></polyline>
                  </svg>
                </div>
                <h3 class="empty-title">No data found</h3>
                <p class="empty-desc">Try changing or clearing your filters to see results.</p>
              </div>

              <!-- Results Table -->
              <div class="table-responsive" *ngIf="!loading() && !error() && reportData() && reportData()!.rows.length > 0">
                <table class="crm-table">
                  <thead>
                    <tr>
                      <th *ngFor="let header of reportData()!.headers">{{ header }}</th>
                    </tr>
                  </thead>
                  <tbody>
                    <tr
                      *ngFor="let row of reportData()!.rows"
                      class="drillable-row"
                      (click)="onRowClick(row)"
                      title="Click to drill down into these records">
                      <td *ngFor="let header of reportData()!.headers">
                        <span [ngSwitch]="header">
                          <!-- Stage Badge -->
                          <span *ngSwitchCase="'Stage'" class="badge badge-blue">
                            {{ row.columns[header] }}
                          </span>
                          <!-- Direction Badge -->
                          <span *ngSwitchCase="'Direction'" [class]="getDirectionBadgeClass(row.columns[header])">
                            {{ row.columns[header] }}
                          </span>
                          <!-- Status Badge -->
                          <span *ngSwitchCase="'Status'" class="badge badge-gray">
                            {{ row.columns[header] }}
                          </span>
                          <!-- Default Value -->
                          <span *ngSwitchDefault>
                            {{ row.columns[header] !== null ? row.columns[header] : '&mdash;' }}
                          </span>
                        </span>
                      </td>
                    </tr>
                  </tbody>
                </table>
              </div>

              <!-- Pagination Toolbar -->
              <div class="pagination-toolbar" *ngIf="!loading() && !error() && reportData() && reportData()!.totalElements > 0">
                <div class="pagination-info">
                  Showing {{ getPageStartIndex() }} to {{ getPageEndIndex() }} of {{ reportData()!.totalElements }} records
                </div>

                <div class="pagination-controls">
                  <div class="page-size-picker">
                    <span class="size-label">Rows per page:</span>
                    <select class="filter-select size-select" [ngModel]="pageSize()" (ngModelChange)="onPageSizeChange($event)">
                      <option [value]="25">25</option>
                      <option [value]="50">50</option>
                      <option [value]="100">100</option>
                    </select>
                  </div>

                  <div class="page-nav-btns">
                    <button class="btn btn-ghost btn-sm" (click)="setPage(0)" [disabled]="pageIndex() === 0">
                      &laquo;
                    </button>
                    <button class="btn btn-ghost btn-sm" (click)="setPage(pageIndex() - 1)" [disabled]="pageIndex() === 0">
                      &lsaquo; Prev
                    </button>
                    <span class="page-current">Page {{ pageIndex() + 1 }} of {{ reportData()!.totalPages || 1 }}</span>
                    <button class="btn btn-ghost btn-sm" (click)="setPage(pageIndex() + 1)" [disabled]="pageIndex() + 1 >= reportData()!.totalPages">
                      Next &rsaquo;
                    </button>
                    <button class="btn btn-ghost btn-sm" (click)="setPage(reportData()!.totalPages - 1)" [disabled]="pageIndex() + 1 >= reportData()!.totalPages">
                      &raquo;
                    </button>
                  </div>
                </div>
              </div>
            </div>
          </ng-container>
        </main>

        <!-- ─── FULL-WIDTH TAB: CONTROLLED REPORT BUILDER (DISABLED) ──────── -->
        <main class="reports-content builder-content" *ngIf="activeTab() === 'builder'">
          <div class="builder-disabled-card">
            <div class="disabled-icon-box">
              <svg width="40" height="40" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round">
                <circle cx="12" cy="12" r="10"></circle>
                <line x1="4.93" y1="4.93" x2="19.07" y2="19.07"></line>
              </svg>
            </div>
            <span class="disabled-status-badge">Temporarily Disabled</span>
            <h2 class="disabled-title">Report Builder is Disabled</h2>
            <p class="disabled-desc">
              The custom report builder is currently disabled for maintenance and upcoming enhancements.
              Please use the <strong>Predefined Reports</strong> catalog to view, filter, and export all CRM datasets.
            </p>
            <div class="disabled-actions">
              <button class="btn btn-primary" (click)="setActiveTab('catalog')">
                <svg class="btn-icon-svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                  <polyline points="15 18 9 12 15 6"></polyline>
                </svg>
                <span>Back to Predefined Reports</span>
              </button>
            </div>
          </div>
        </main>
      </div>

      <!-- ─── GOOGLE SHEETS EXPORT MODAL POPUP ────────────────────────── -->
      <div class="modal-backdrop" *ngIf="showExportModal()">
        <div class="modal-box export-modal">
          <div class="modal-header">
            <div class="modal-title-wrap">
              <div class="modal-icon-badge">
                <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="#16a34a" stroke-width="2">
                  <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"></path>
                  <polyline points="14 2 14 8 20 8"></polyline>
                  <line x1="8" y1="13" x2="16" y2="13"></line>
                  <line x1="8" y1="17" x2="16" y2="17"></line>
                  <line x1="10" y1="9" x2="8" y2="9"></line>
                </svg>
              </div>
              <div>
                <h3 class="modal-title">Export to Google Sheets</h3>
                <p class="modal-subtitle">Create a live Google Spreadsheet with complete filtered report data</p>
              </div>
            </div>
            <button class="modal-close-btn" (click)="closeExportModal()" [disabled]="exporting()">✕</button>
          </div>

          <div class="modal-body">
            <!-- Spreadsheet Name Input -->
            <div class="form-group">
              <label class="form-label" for="exportTitle">Spreadsheet Name *</label>
              <input
                id="exportTitle"
                type="text"
                class="input"
                [(ngModel)]="exportModalData.title"
                placeholder="e.g. Deal Pipeline Report" />
            </div>

            <!-- Export Summary Info Box -->
            <div class="export-summary-box">
              <div class="summary-row">
                <span class="summary-key">Report:</span>
                <span class="summary-val">{{ exportModalData.reportName }}</span>
              </div>
              <div class="summary-row">
                <span class="summary-key">Total Dataset Rows:</span>
                <span class="summary-val font-bold">{{ reportData()?.totalElements || 0 }} records (Complete Filtered Dataset)</span>
              </div>
              <div class="summary-row" *ngIf="exportModalData.filterSummary">
                <span class="summary-key">Applied Filters:</span>
                <span class="summary-val">{{ exportModalData.filterSummary }}</span>
              </div>
            </div>

            <p class="export-hint">
              Export creates a brand new Google Spreadsheet in your Google Drive and opens it in a new tab.
            </p>
          </div>

          <div class="modal-footer">
            <button class="btn btn-ghost" (click)="closeExportModal()" [disabled]="exporting()">Cancel</button>
            <button class="btn btn-primary" (click)="confirmAndExport()" [disabled]="exporting() || !exportModalData.title.trim()">
              <span *ngIf="!exporting()">Export to Google Sheets</span>
              <span *ngIf="exporting()">Creating Spreadsheet...</span>
            </button>
          </div>
        </div>
      </div>

      <!-- ─── DRILL-DOWN MODAL ──────────────────────────────────────────── -->
      <div class="modal-backdrop" *ngIf="showDrilldownModal()" (click)="closeDrilldownModal($event)">
        <div class="modal-box drilldown-modal" (click)="$event.stopPropagation()">
          <!-- Header -->
          <div class="modal-header">
            <div class="modal-title-wrap">
              <div class="modal-icon-badge" style="background: rgba(37,99,235,0.08);">
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="#2563eb" stroke-width="2">
                  <polyline points="22 12 18 12 15 21 9 3 6 12 2 12"></polyline>
                </svg>
              </div>
              <div>
                <h3 class="modal-title">Drill-Down Details</h3>
                <p class="modal-subtitle" *ngIf="drilldownContext">{{ drilldownContext }}</p>
              </div>
            </div>
            <button class="modal-close-btn" (click)="closeDrilldownModal(null)">&#x2715;</button>
          </div>

          <!-- Aggregates Strip inside modal -->
          <div class="dd-aggregates" *ngIf="drilldownData()?.aggregates">
            <div class="aggregate-pill" *ngFor="let key of getDrilldownAggregateKeys()">
              <span class="aggregate-label">{{ key }}</span>
              <span class="aggregate-value">{{ drilldownData()?.aggregates?.[key] }}</span>
            </div>
          </div>

          <!-- Body -->
          <div class="modal-body dd-body">
            <!-- Loading -->
            <div class="table-loading-state" *ngIf="drilldownLoading()">
              <div class="loading-spinner"></div>
              <p>Loading records...</p>
            </div>

            <!-- Error -->
            <div class="table-error-state" *ngIf="!drilldownLoading() && drilldownError()">
              <p class="error-msg">{{ drilldownError() }}</p>
            </div>

            <!-- Empty -->
            <div class="table-empty-state" *ngIf="!drilldownLoading() && !drilldownError() && drilldownData()?.rows?.length === 0">
              <p>No underlying records found for this slice.</p>
            </div>

            <!-- Table -->
            <div class="table-responsive" *ngIf="!drilldownLoading() && !drilldownError() && drilldownData() && drilldownData()!.rows.length > 0">
              <table class="crm-table">
                <thead>
                  <tr>
                    <th *ngFor="let h of drilldownData()!.headers">{{ h }}</th>
                    <th class="dd-action-col" *ngIf="drilldownHasEntityRows()">Navigate</th>
                  </tr>
                </thead>
                <tbody>
                  <tr *ngFor="let row of drilldownData()!.rows">
                    <td *ngFor="let h of drilldownData()!.headers">
                      <span [ngSwitch]="h">
                        <span *ngSwitchCase="'Stage'" class="badge badge-blue">{{ row.columns[h] }}</span>
                        <span *ngSwitchCase="'Direction'" [class]="getDirectionBadgeClass(row.columns[h])">{{ row.columns[h] }}</span>
                        <span *ngSwitchCase="'Status'" class="badge badge-gray">{{ row.columns[h] }}</span>
                        <span *ngSwitchDefault>{{ row.columns[h] !== null ? row.columns[h] : '&mdash;' }}</span>
                      </span>
                    </td>
                    <td *ngIf="drilldownHasEntityRows()">
                      <a *ngIf="row.entityId"
                         class="dd-nav-link"
                         [href]="getEntityUrl(row)"
                         target="_blank"
                         title="Open record in new tab">View &rarr;</a>
                    </td>
                  </tr>
                </tbody>
              </table>
            </div>
          </div>

          <!-- Footer: pagination + export -->
          <div class="modal-footer dd-footer">
            <!-- Pagination -->
            <div class="dd-pagination" *ngIf="drilldownData() && drilldownData()!.totalElements > 0">
              <span class="pagination-info" style="font-size:11.5px;">
                {{ getDrilldownPageStart() }}&ndash;{{ getDrilldownPageEnd() }} of {{ drilldownData()!.totalElements }}
              </span>
              <div class="page-nav-btns">
                <button class="btn btn-ghost btn-sm" (click)="drilldownPage(0)" [disabled]="drilldownPageIndex() === 0">&laquo;</button>
                <button class="btn btn-ghost btn-sm" (click)="drilldownPage(drilldownPageIndex() - 1)" [disabled]="drilldownPageIndex() === 0">&lsaquo;</button>
                <span class="page-current">{{ drilldownPageIndex() + 1 }} / {{ drilldownData()!.totalPages || 1 }}</span>
                <button class="btn btn-ghost btn-sm" (click)="drilldownPage(drilldownPageIndex() + 1)" [disabled]="drilldownPageIndex() + 1 >= drilldownData()!.totalPages">&rsaquo;</button>
                <button class="btn btn-ghost btn-sm" (click)="drilldownPage(drilldownData()!.totalPages - 1)" [disabled]="drilldownPageIndex() + 1 >= drilldownData()!.totalPages">&raquo;</button>
              </div>
            </div>

            <div style="display: flex; gap: 8px;">
              <button class="btn btn-ghost" (click)="exportDrilldownToSheets()" [disabled]="drilldownExporting() || drilldownLoading()">
                <span *ngIf="!drilldownExporting()">Export to Sheets</span>
                <span *ngIf="drilldownExporting()">Exporting...</span>
              </button>
              <button class="btn btn-ghost" (click)="closeDrilldownModal(null)">Close</button>
            </div>
          </div>
        </div>
      </div>
    </div>
  `,
  styles: [`
    .reports-container {
      display: flex;
      flex-direction: column;
      gap: 14px;
      height: 100%;
      min-height: 0;
      flex: 1;
    }

    .page-header {
      flex-shrink: 0;
    }

    .tab-switcher {
      display: flex;
      background: var(--bg-surface-hover, #f1f5f9);
      border: 1px solid var(--border, #e2e8f0);
      border-radius: var(--radius-sm, 6px);
      padding: 3px;
      gap: 3px;
    }

    .tab-btn {
      padding: 5px 12px;
      font-size: 12.5px;
      font-weight: 500;
      color: var(--text-secondary, #475569);
      background: transparent;
      border: none;
      border-radius: 4px;
      cursor: pointer;
      transition: all 0.15s ease;
    }

    .tab-btn.active {
      background: #ffffff;
      color: var(--primary, #2563eb);
      box-shadow: 0 1px 3px rgba(0,0,0,0.06);
      font-weight: 600;
    }

    .tab-disabled-badge {
      font-size: 9.5px;
      font-weight: 700;
      text-transform: uppercase;
      letter-spacing: 0.04em;
      padding: 1px 5px;
      border-radius: 4px;
      background: #e2e8f0;
      color: #64748b;
      margin-left: 5px;
    }

    .tab-btn.active .tab-disabled-badge {
      background: rgba(37, 99, 235, 0.12);
      color: var(--primary, #2563eb);
    }

    .reports-layout {
      display: grid;
      grid-template-columns: 260px 1fr;
      gap: 16px;
      align-items: stretch;
      flex: 1;
      min-height: 0;
      height: 100%;
      overflow: hidden;
    }

    .reports-layout.builder-mode {
      display: flex;
      flex-direction: column;
      width: 100%;
      overflow-y: auto;
    }

    @media (max-width: 900px) {
      .reports-layout {
        grid-template-columns: 1fr;
        overflow-y: auto;
      }
    }

    /* ─── Sidebar ──────────────────────────────────────────────────────── */
    .reports-sidebar {
      background: #ffffff;
      border: 1px solid var(--border, #e2e8f0);
      border-radius: var(--radius-md, 7px);
      box-shadow: var(--shadow-sm, 0 1px 2px rgba(0,0,0,0.04));
      padding: 12px;
      display: flex;
      flex-direction: column;
      gap: 10px;
      height: 100%;
      min-height: 0;
      overflow-y: auto;
      overflow-x: hidden;
    }

    .reports-sidebar::-webkit-scrollbar,
    .reports-content::-webkit-scrollbar {
      width: 6px;
      height: 6px;
    }

    .reports-sidebar::-webkit-scrollbar-track,
    .reports-content::-webkit-scrollbar-track {
      background: transparent;
    }

    .reports-sidebar::-webkit-scrollbar-thumb,
    .reports-content::-webkit-scrollbar-thumb {
      background: #cbd5e1;
      border-radius: 3px;
    }

    .reports-sidebar::-webkit-scrollbar-thumb:hover,
    .reports-content::-webkit-scrollbar-thumb:hover {
      background: #94a3b8;
    }

    .sidebar-search-input {
      width: 100%;
      height: 32px;
      font-size: 12.5px;
    }

    .catalog-categories {
      display: flex;
      flex-direction: column;
      gap: 6px;
    }

    .category-header {
      display: flex;
      justify-content: space-between;
      align-items: center;
      padding: 6px 8px;
      background: #f8fafc;
      border-radius: var(--radius-sm, 5px);
      cursor: pointer;
      user-select: none;
      border: 1px solid var(--border-light, #f1f5f9);
    }

    .category-header:hover {
      background: #f1f5f9;
    }

    .category-title-wrap {
      display: flex;
      align-items: center;
      gap: 6px;
    }

    .category-name {
      font-size: 11.5px;
      font-weight: 700;
      color: var(--text-secondary, #475569);
      letter-spacing: 0.03em;
    }

    .category-count {
      font-size: 10px;
      font-weight: 600;
      background: #e2e8f0;
      color: #334155;
      padding: 1px 5px;
      border-radius: 8px;
    }

    .chevron-icon {
      color: var(--text-muted, #94a3b8);
      transition: transform 0.2s ease;
    }

    .chevron-icon.open {
      transform: rotate(180deg);
    }

    .category-items {
      display: flex;
      flex-direction: column;
      gap: 2px;
      padding-left: 2px;
      margin-top: 3px;
    }

    .report-nav-item {
      display: block;
      width: 100%;
      text-align: left;
      padding: 6px 8px;
      background: transparent;
      border: none;
      border-radius: 4px;
      font-size: 12.5px;
      color: var(--text-secondary, #475569);
      cursor: pointer;
      transition: all 0.12s ease;
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
    }

    .report-nav-item:hover {
      background: #f1f5f9;
      color: var(--text-primary, #0f172a);
    }

    .report-nav-item.active {
      background: var(--primary-light, rgba(37, 99, 235, 0.08));
      color: var(--primary, #2563eb);
      font-weight: 600;
      border-left: 3px solid var(--primary, #2563eb);
    }

    .no-match-text {
      padding: 5px 8px;
      font-size: 11.5px;
      color: var(--text-muted, #94a3b8);
      font-style: italic;
    }

    /* ─── Content Panels ───────────────────────────────────────────────── */
    .reports-content {
      display: flex;
      flex-direction: column;
      gap: 14px;
      min-width: 0;
      width: 100%;
      height: 100%;
      min-height: 0;
      overflow-y: auto;
      overflow-x: hidden;
      padding-right: 4px;
    }

    .builder-content {
      width: 100%;
    }

    /* ─── Builder Disabled State ───────────────────────────────────────── */
    .builder-disabled-card {
      background: #ffffff;
      border: 1px solid var(--border, #e2e8f0);
      border-radius: var(--radius-lg, 10px);
      box-shadow: var(--shadow-sm, 0 1px 3px rgba(0,0,0,0.05));
      padding: 44px 28px;
      display: flex;
      flex-direction: column;
      align-items: center;
      text-align: center;
      margin: 20px auto;
      max-width: 560px;
      width: 100%;
    }

    .disabled-icon-box {
      width: 60px;
      height: 60px;
      border-radius: 50%;
      background: #f8fafc;
      border: 1px solid #e2e8f0;
      display: flex;
      align-items: center;
      justify-content: center;
      color: #64748b;
      margin-bottom: 16px;
    }

    .disabled-status-badge {
      display: inline-block;
      font-size: 10.5px;
      font-weight: 700;
      text-transform: uppercase;
      letter-spacing: 0.05em;
      color: #b45309;
      background: #fef3c7;
      border: 1px solid #fde68a;
      padding: 2px 8px;
      border-radius: 16px;
      margin-bottom: 10px;
    }

    .disabled-title {
      font-size: 18px;
      font-weight: 700;
      color: var(--text-primary, #0f172a);
      margin-bottom: 8px;
    }

    .disabled-desc {
      font-size: 13px;
      line-height: 1.55;
      color: var(--text-secondary, #475569);
      max-width: 440px;
      margin-bottom: 20px;
    }

    .disabled-desc strong {
      color: var(--text-primary, #0f172a);
    }

    .disabled-actions {
      display: flex;
      gap: 10px;
    }

    .report-header-card {
      background: #ffffff;
      border: 1px solid var(--border, #e2e8f0);
      border-radius: var(--radius-md, 7px);
      box-shadow: var(--shadow-sm);
      padding: 14px 18px;
    }

    .report-header-content {
      display: flex;
      justify-content: space-between;
      align-items: center;
      gap: 14px;
      flex-wrap: wrap;
    }

    .report-category-badge {
      display: inline-block;
      font-size: 10px;
      font-weight: 700;
      letter-spacing: 0.04em;
      color: var(--primary, #2563eb);
      background: var(--primary-light, rgba(37,99,235,0.08));
      padding: 2px 6px;
      border-radius: 4px;
      margin-bottom: 4px;
    }

    .report-main-title {
      font-size: 16.5px;
      font-weight: 700;
      color: var(--text-primary, #0f172a);
      margin-bottom: 3px;
    }

    .report-main-desc {
      font-size: 12.5px;
      color: var(--text-secondary, #475569);
    }

    /* ─── Filter Bar ───────────────────────────────────────────────────── */
    .filter-card {
      background: #ffffff;
      border: 1px solid var(--border, #e2e8f0);
      border-radius: var(--radius-md, 7px);
      box-shadow: var(--shadow-sm);
      padding: 12px 16px;
    }

    .filter-row {
      display: flex;
      flex-wrap: wrap;
      gap: 10px;
      align-items: flex-end;
    }

    .filter-field {
      display: flex;
      flex-direction: column;
      gap: 3px;
      min-width: 130px;
      flex: 1;
    }

    .filter-label {
      font-size: 11px;
      font-weight: 600;
      color: var(--text-secondary, #475569);
      text-transform: uppercase;
      letter-spacing: 0.03em;
    }

    .filter-input, .filter-select {
      height: 32px;
      font-size: 12.5px;
    }

    .filter-actions-group {
      display: flex;
      gap: 6px;
      align-items: center;
      padding-bottom: 1px;
    }

    /* ─── Aggregates Strip ─────────────────────────────────────────────── */
    .aggregates-strip {
      display: flex;
      flex-wrap: wrap;
      gap: 10px;
    }

    .aggregate-pill {
      background: #ffffff;
      border: 1px solid var(--border, #e2e8f0);
      border-radius: var(--radius-md, 7px);
      box-shadow: var(--shadow-sm);
      padding: 8px 14px;
      display: flex;
      flex-direction: column;
      gap: 2px;
      min-width: 130px;
    }

    .aggregate-label {
      font-size: 11px;
      font-weight: 500;
      color: var(--text-secondary, #475569);
    }

    .aggregate-value {
      font-size: 16px;
      font-weight: 700;
      color: var(--text-primary, #0f172a);
    }

    /* ─── Results Card ─────────────────────────────────────────────────── */
    .results-card {
      background: #ffffff;
      border: 1px solid var(--border, #e2e8f0);
      border-radius: var(--radius-md, 7px);
      box-shadow: var(--shadow-sm);
      overflow: hidden;
      width: 100%;
    }

    .table-responsive {
      overflow-x: auto;
      max-height: 520px;
    }

    .crm-table {
      width: 100%;
      border-collapse: collapse;
      text-align: left;
      font-size: 12.5px;
    }

    .crm-table thead {
      background: #f8fafc;
      position: sticky;
      top: 0;
      z-index: 2;
    }

    .crm-table th {
      padding: 7px 12px;
      font-size: 10.5px;
      font-weight: 600;
      color: var(--text-secondary, #475569);
      border-bottom: 1px solid var(--border, #e2e8f0);
      white-space: nowrap;
    }

    .crm-table td {
      padding: 8px 12px;
      color: var(--text-primary, #0f172a);
      border-bottom: 1px solid #f1f5f9;
      white-space: nowrap;
    }

    .crm-table tr:hover td {
      background: #f8fafc;
    }

    /* ─── Badges ───────────────────────────────────────────────────────── */
    .badge {
      display: inline-block;
      padding: 2px 7px;
      border-radius: 12px;
      font-size: 11px;
      font-weight: 500;
    }

    .badge-blue {
      background: #eff6ff;
      color: #1d4ed8;
      border: 1px solid #bfdbfe;
    }

    .badge-green {
      background: #ecfdf5;
      color: #047857;
      border: 1px solid #a7f3d0;
    }

    .badge-gray {
      background: #f1f5f9;
      color: #475569;
      border: 1px solid #e2e8f0;
    }

    /* ─── Pagination Toolbar ───────────────────────────────────────────── */
    .pagination-toolbar {
      display: flex;
      justify-content: space-between;
      align-items: center;
      padding: 8px 14px;
      background: #f8fafc;
      border-top: 1px solid var(--border, #e2e8f0);
      font-size: 12px;
      flex-wrap: wrap;
      gap: 8px;
    }

    .pagination-info {
      color: var(--text-secondary, #475569);
      font-weight: 500;
    }

    .pagination-controls {
      display: flex;
      align-items: center;
      gap: 12px;
    }

    .page-size-picker {
      display: flex;
      align-items: center;
      gap: 5px;
    }

    .size-label {
      color: var(--text-secondary, #475569);
      font-size: 11.5px;
    }

    .size-select {
      height: 28px;
      padding: 2px 6px;
      font-size: 12px;
    }

    .page-nav-btns {
      display: flex;
      align-items: center;
      gap: 4px;
    }

    .btn-sm {
      padding: 3px 8px;
      font-size: 11.5px;
      height: 28px;
    }

    .page-current {
      font-size: 12px;
      color: var(--text-secondary, #475569);
      font-weight: 500;
      padding: 0 3px;
    }

    /* ─── States (Loading, Error, Empty) ────────────────────────────────── */
    .table-loading-state, .table-error-state, .table-empty-state {
      padding: 48px 24px;
      text-align: center;
      display: flex;
      flex-direction: column;
      align-items: center;
      justify-content: center;
      gap: 12px;
    }

    .loading-spinner {
      width: 32px;
      height: 32px;
      border: 3px solid #e2e8f0;
      border-top-color: var(--primary, #2563eb);
      border-radius: 50%;
      animation: spin 0.8s linear infinite;
    }

    @keyframes spin {
      to { transform: rotate(360deg); }
    }

    .error-icon-box {
      color: var(--danger, #ef4444);
      background: #fef2f2;
      padding: 10px;
      border-radius: 50%;
    }

    .error-msg {
      color: var(--text-primary, #0f172a);
      font-weight: 500;
    }

    .empty-icon-box {
      color: var(--text-muted, #94a3b8);
      background: #f8fafc;
      padding: 12px;
      border-radius: 50%;
    }

    .empty-title {
      font-size: 16px;
      font-weight: 600;
      color: var(--text-primary, #0f172a);
    }

    .empty-desc {
      font-size: 13.5px;
      color: var(--text-secondary, #475569);
    }

    /* ─── Builder Card (Full-Width Responsive) ─────────────────────────── */
    .builder-card {
      background: #ffffff;
      border: 1px solid var(--border, #e2e8f0);
      border-radius: var(--radius-md, 8px);
      box-shadow: var(--shadow-sm);
      padding: 24px;
      width: 100%;
    }

    .builder-grid {
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(220px, 1fr));
      gap: 18px;
    }

    .builder-field {
      display: flex;
      flex-direction: column;
      gap: 6px;
    }

    /* ─── Modal Popup Styles ───────────────────────────────────────────── */
    .modal-backdrop {
      position: fixed;
      top: 0;
      left: 0;
      right: 0;
      bottom: 0;
      background: rgba(15, 23, 42, 0.45);
      backdrop-filter: blur(2px);
      display: flex;
      align-items: center;
      justify-content: center;
      z-index: 1000;
      padding: 16px;
    }

    .export-modal {
      background: #ffffff;
      border: 1px solid var(--border, #e2e8f0);
      border-radius: var(--radius-lg, 12px);
      box-shadow: 0 20px 25px -5px rgba(0, 0, 0, 0.1), 0 8px 10px -6px rgba(0, 0, 0, 0.05);
      width: 100%;
      max-width: 520px;
      overflow: hidden;
      animation: modalPop 0.18s ease-out;
    }

    @keyframes modalPop {
      from { opacity: 0; transform: scale(0.96); }
      to { opacity: 1; transform: scale(1); }
    }

    .modal-header {
      display: flex;
      justify-content: space-between;
      align-items: flex-start;
      padding: 20px 24px 16px;
      border-bottom: 1px solid var(--border, #e2e8f0);
    }

    .modal-title-wrap {
      display: flex;
      gap: 12px;
      align-items: center;
    }

    .modal-icon-badge {
      background: #ecfdf5;
      padding: 8px;
      border-radius: 8px;
      border: 1px solid #d1fae5;
      display: flex;
      align-items: center;
      justify-content: center;
    }

    .modal-title {
      font-size: 17px;
      font-weight: 700;
      color: var(--text-primary, #0f172a);
    }

    .modal-subtitle {
      font-size: 13px;
      color: var(--text-secondary, #475569);
      margin-top: 2px;
    }

    .modal-close-btn {
      background: transparent;
      border: none;
      font-size: 16px;
      color: var(--text-muted, #94a3b8);
      cursor: pointer;
      padding: 4px;
      border-radius: 4px;
      line-height: 1;
    }

    .modal-close-btn:hover {
      background: #f1f5f9;
      color: var(--text-primary, #0f172a);
    }

    .modal-body {
      padding: 20px 24px;
      display: flex;
      flex-direction: column;
      gap: 16px;
    }

    .export-summary-box {
      background: #f8fafc;
      border: 1px solid var(--border, #e2e8f0);
      border-radius: var(--radius-sm, 6px);
      padding: 12px 16px;
      display: flex;
      flex-direction: column;
      gap: 6px;
    }

    .summary-row {
      display: flex;
      justify-content: space-between;
      font-size: 13px;
      gap: 12px;
    }

    .summary-key {
      color: var(--text-secondary, #475569);
      font-weight: 500;
    }

    .summary-val {
      color: var(--text-primary, #0f172a);
      font-weight: 600;
      text-align: right;
    }

    .font-bold {
      font-weight: 700;
    }

    .export-hint {
      font-size: 12px;
      color: var(--text-muted, #94a3b8);
      line-height: 1.4;
    }

    .modal-footer {
      display: flex;
      justify-content: flex-end;
      gap: 10px;
      padding: 16px 24px;
      background: #f8fafc;
      border-top: 1px solid var(--border, #e2e8f0);
    }

    /* ─── Drillable Table Rows ──────────────────────────────────────────────── */
    .drillable-row {
      cursor: pointer;
      transition: background 0.12s ease;
    }
    .drillable-row:hover {
      background: #eff6ff !important;
    }
    .drillable-row:hover td {
      color: #1d4ed8;
    }

    /* ─── Drill-Down Modal ──────────────────────────────────────────────────── */
    .drilldown-modal {
      width: min(90vw, 1000px);
      max-height: 85vh;
      display: flex;
      flex-direction: column;
    }

    .dd-aggregates {
      display: flex;
      flex-wrap: wrap;
      gap: 8px;
      padding: 10px 24px;
      background: #f0f9ff;
      border-bottom: 1px solid #bae6fd;
    }

    .dd-body {
      flex: 1;
      overflow-y: auto;
      padding: 16px 24px !important;
    }

    .dd-footer {
      justify-content: space-between !important;
      align-items: center;
      flex-wrap: wrap;
      gap: 8px;
    }

    .dd-pagination {
      display: flex;
      align-items: center;
      gap: 8px;
    }

    .dd-action-col {
      width: 72px;
      text-align: center;
    }

    .dd-nav-link {
      display: inline-block;
      font-size: 12px;
      font-weight: 600;
      color: var(--primary, #2563eb);
      text-decoration: none;
      padding: 2px 8px;
      border: 1px solid #bfdbfe;
      border-radius: 4px;
      background: #eff6ff;
      transition: all 0.12s ease;
    }
    .dd-nav-link:hover {
      background: #dbeafe;
      border-color: #93c5fd;
    }
  `]
})
export class ReportsPageComponent implements OnInit {
  private reportApi = inject(ReportApiService);
  private userApi = inject(UserApiService);
  private auth = inject(AuthService);
  public rbac = inject(RbacService);
  private toast = inject(ToastService);

  readonly industryOptions = STANDARD_INDUSTRY_OPTIONS;
  readonly dealStageOptions = STANDARD_DEAL_STAGES;

  // Categories definition
  readonly categories = [
    { id: 'COMPANIES', label: 'COMPANIES' },
    { id: 'CONTACTS', label: 'CONTACTS' },
    { id: 'DEALS', label: 'DEALS' },
    { id: 'ACTIVITIES', label: 'ACTIVITIES' }
  ];

  // State signals
  activeTab = signal<'catalog' | 'builder'>('catalog');
  selectedReport = signal<ReportDefinition | null>(REPORT_CATALOG.find(r => r.key === 'deal-pipeline') || REPORT_CATALOG[0]);
  reportData = signal<ReportResponse | null>(null);
  loading = signal<boolean>(false);
  error = signal<string | null>(null);
  exporting = signal<boolean>(false);

  // Export Modal state
  showExportModal = signal<boolean>(false);
  exportModalData = {
    title: '',
    reportName: '',
    filterSummary: ''
  };

  // ─── Drill-Down state ────────────────────────────────────────────────────────
  showDrilldownModal = signal<boolean>(false);
  drilldownData = signal<ReportResponse | null>(null);
  drilldownLoading = signal<boolean>(false);
  drilldownError = signal<string | null>(null);
  drilldownExporting = signal<boolean>(false);
  drilldownPageIndex = signal<number>(0);
  drilldownPageSize = 25;
  /** Human-readable description of what the user clicked, shown in the modal subtitle. */
  drilldownContext = '';
  /** Holds the last DrilldownRequest so pagination and export can re-use it. */
  private _lastDrilldownReq: DrilldownRequest | null = null;

  // Users for dropdown filters
  users = signal<UserDto[]>([]);

  // Pagination signals
  pageIndex = signal<number>(0);
  pageSize = signal<number>(25);

  // Search filter for report catalog
  searchQuery = '';
  openCategories = signal<Set<string>>(new Set(['COMPANIES', 'CONTACTS', 'DEALS', 'ACTIVITIES']));

  // Predefined report filters
  filters: ReportFilterParams = {
    dateFrom: '',
    dateTo: '',
    stage: '',
    ownerId: '',
    industry: '',
    lifecycleStage: '',
    leadStatus: '',
    companyType: '',
    activityType: '',
    status: '',
    direction: '',
    recordType: ''
  };

  // Custom report builder state
  builder: CustomReportRequest = {
    objectType: 'DEALS',
    groupBy: '',
    calculation: 'COUNT',
    calculationField: '',
    stage: '',
    ownerId: '',
    dateFrom: '',
    dateTo: '',
    page: 0,
    size: 25
  };

  private route = inject(ActivatedRoute);

  ngOnInit(): void {
    this.loadUsers();
    const reportKey = this.route.snapshot.queryParams['report'];
    if (reportKey) {
      const match = REPORT_CATALOG.find(r => r.key === reportKey);
      if (match) {
        this.selectedReport.set(match);
        this.openCategories.update(set => {
          const next = new Set(set);
          next.add(match.category);
          return next;
        });
      }
    }
    this.loadReport();
  }

  loadUsers(): void {
    this.userApi.list().subscribe({
      next: res => {
        if (res.data) this.users.set(res.data);
      },
      error: () => {}
    });
  }

  setActiveTab(tab: 'catalog' | 'builder'): void {
    this.activeTab.set(tab);
    this.pageIndex.set(0);
    if (tab === 'catalog') {
      this.loadReport();
    }
  }

  // ─── Catalog Search & Toggle ────────────────────────────────────────────────

  onSearchChange(): void {
    if (this.searchQuery.trim()) {
      this.openCategories.set(new Set(['COMPANIES', 'CONTACTS', 'DEALS', 'ACTIVITIES']));
    }
  }

  isCategoryOpen(catId: string): boolean {
    return this.openCategories().has(catId);
  }

  toggleCategory(catId: string): void {
    const current = new Set(this.openCategories());
    if (current.has(catId)) {
      current.delete(catId);
    } else {
      current.add(catId);
    }
    this.openCategories.set(current);
  }

  getCategoryReports(catId: string): ReportDefinition[] {
    return REPORT_CATALOG.filter(r => {
      if (r.category !== catId) return false;
      if (!this.searchQuery.trim()) return true;
      const q = this.searchQuery.toLowerCase();
      return r.name.toLowerCase().includes(q) || r.description.toLowerCase().includes(q);
    });
  }

  selectReport(rep: ReportDefinition): void {
    this.selectedReport.set(rep);
    this.clearFilters(false);
    this.pageIndex.set(0);
    this.loadReport();
  }

  hasFilter(filterName: string): boolean {
    const rep = this.selectedReport();
    return rep ? rep.supportedFilters.includes(filterName as any) : false;
  }

  // ─── Filter & Data Loading ──────────────────────────────────────────────────

  applyFilters(): void {
    this.pageIndex.set(0);
    this.loadReport();
  }

  clearFilters(reload = true): void {
    this.filters = {
      dateFrom: '',
      dateTo: '',
      stage: '',
      ownerId: '',
      industry: '',
      lifecycleStage: '',
      leadStatus: '',
      companyType: '',
      activityType: '',
      status: '',
      direction: '',
      recordType: ''
    };
    if (reload) {
      this.pageIndex.set(0);
      this.loadReport();
    }
  }

  loadReport(): void {
    const rep = this.selectedReport();
    if (!rep) return;

    this.loading.set(true);
    this.error.set(null);

    const params: ReportFilterParams = {
      reportKey: rep.key,
      page: this.pageIndex(),
      size: this.pageSize(),
      dateFrom: this.filters.dateFrom || undefined,
      dateTo: this.filters.dateTo || undefined,
      stage: this.filters.stage || undefined,
      dealStage: this.filters.stage || undefined,
      ownerId: this.filters.ownerId || undefined,
      industry: this.filters.industry || undefined,
      lifecycleStage: this.filters.lifecycleStage || undefined,
      leadStatus: this.filters.leadStatus || undefined,
      companyType: this.filters.companyType || undefined,
      activityType: this.filters.activityType || undefined,
      status: this.filters.status || undefined,
      direction: this.filters.direction || undefined,
      recordType: this.filters.recordType || undefined
    };

    this.reportApi.executeReport(params).subscribe({
      next: res => {
        this.loading.set(false);
        if (res.data) {
          this.reportData.set(res.data);
        }
      },
      error: (err: HttpErrorResponse) => {
        this.loading.set(false);
        this.reportData.set(null);
        this.error.set('Unable to load this report. Please try again.');
      }
    });
  }

  // ─── Custom Report Builder ──────────────────────────────────────────────────

  onBuilderObjectChange(): void {
    this.builder.groupBy = '';
    this.builder.calculation = 'COUNT';
    this.builder.stage = '';
    this.builder.ownerId = '';
  }

  getBuilderGroupByOptions(): { label: string; value: string }[] {
    switch (this.builder.objectType) {
      case 'DEALS':
        return [
          { label: 'Deal Stage', value: 'Stage' },
          { label: 'Deal Owner', value: 'Owner' },
          { label: 'Created By', value: 'Created By' },
          { label: 'Company', value: 'Company' }
        ];
      case 'COMPANIES':
        return [
          { label: 'Owner', value: 'Owner' },
          { label: 'Created By', value: 'Created By' },
          { label: 'Industry', value: 'Industry' },
          { label: 'Lifecycle Stage', value: 'Lifecycle Stage' },
          { label: 'Company Type', value: 'Company Type' }
        ];
      case 'CONTACTS':
        return [
          { label: 'Owner', value: 'Owner' },
          { label: 'Created By', value: 'Created By' },
          { label: 'Lifecycle Stage', value: 'Lifecycle Stage' },
          { label: 'Lead Status', value: 'Lead Status' },
          { label: 'Company', value: 'Company' }
        ];
      case 'ACTIVITIES':
        return [
          { label: 'Activity Type', value: 'Type' },
          { label: 'Status', value: 'Status' }
        ];
      default:
        return [];
    }
  }

  generateCustomReport(): void {
    this.loading.set(true);
    this.error.set(null);

    const payload: CustomReportRequest = {
      ...this.builder,
      page: this.pageIndex(),
      size: this.pageSize(),
      dateFrom: this.builder.dateFrom || undefined,
      dateTo: this.builder.dateTo || undefined,
      stage: this.builder.stage || undefined,
      ownerId: this.builder.ownerId || undefined
    };

    this.reportApi.executeCustomReport(payload).subscribe({
      next: res => {
        this.loading.set(false);
        if (res.data) {
          this.reportData.set(res.data);
        }
      },
      error: (err: HttpErrorResponse) => {
        this.loading.set(false);
        this.reportData.set(null);
        this.error.set('Unable to generate custom report. Please try again.');
      }
    });
  }

  // ─── Pagination Helpers ─────────────────────────────────────────────────────

  onPageSizeChange(newSize: number): void {
    this.pageSize.set(Number(newSize));
    this.pageIndex.set(0);
    if (this.activeTab() === 'catalog') {
      this.loadReport();
    } else {
      this.generateCustomReport();
    }
  }

  setPage(idx: number): void {
    this.pageIndex.set(idx);
    if (this.activeTab() === 'catalog') {
      this.loadReport();
    } else {
      this.generateCustomReport();
    }
  }

  getPageStartIndex(): number {
    const data = this.reportData();
    if (!data || data.totalElements === 0) return 0;
    return this.pageIndex() * this.pageSize() + 1;
  }

  getPageEndIndex(): number {
    const data = this.reportData();
    if (!data || data.totalElements === 0) return 0;
    return Math.min((this.pageIndex() + 1) * this.pageSize(), data.totalElements);
  }

  getAggregateKeys(): string[] {
    const data = this.reportData();
    if (!data?.aggregates) return [];
    return Object.keys(data.aggregates);
  }

  getDirectionBadgeClass(dir: any): string {
    const d = String(dir || '').toUpperCase();
    if (d === 'SENT' || d === 'OUTBOUND') return 'badge badge-blue';
    if (d === 'RECEIVED' || d === 'INBOUND') return 'badge badge-green';
    return 'badge badge-gray';
  }

  // ─── Google Sheets Export Modal & Execution ─────────────────────────────────

  openExportModal(): void {
    const dateStr = new Date().toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' });
    let defaultTitle = '';
    let repName = '';
    let filterItems: string[] = [];

    if (this.activeTab() === 'catalog') {
      const rep = this.selectedReport();
      repName = rep ? rep.name : 'CRM Report';
      defaultTitle = `${repName} - ${dateStr}`;

      if (this.filters.dateFrom || this.filters.dateTo) {
        filterItems.push(`Date: ${this.filters.dateFrom || 'Any'} to ${this.filters.dateTo || 'Now'}`);
      }
      if (this.filters.stage) filterItems.push(`Stage: ${this.filters.stage}`);
      if (this.filters.industry) filterItems.push(`Industry: ${this.filters.industry}`);
      if (this.filters.lifecycleStage) filterItems.push(`Lifecycle: ${this.filters.lifecycleStage}`);
      if (this.filters.leadStatus) filterItems.push(`Lead Status: ${this.filters.leadStatus}`);
      if (this.filters.activityType) filterItems.push(`Type: ${this.filters.activityType}`);
      if (this.filters.status) filterItems.push(`Status: ${this.filters.status}`);
      if (this.filters.direction) filterItems.push(`Direction: ${this.filters.direction}`);
      if (this.filters.ownerId) {
        const u = this.users().find(x => x.id === this.filters.ownerId);
        if (u) filterItems.push(`Owner: ${u.name || u.email}`);
      }
    } else {
      repName = `Custom ${this.builder.objectType || 'CRM'} Report`;
      defaultTitle = `${repName} - ${dateStr}`;
      if (this.builder.groupBy) filterItems.push(`Group By: ${this.builder.groupBy}`);
      if (this.builder.dateFrom || this.builder.dateTo) {
        filterItems.push(`Date: ${this.builder.dateFrom || 'Any'} to ${this.builder.dateTo || 'Now'}`);
      }
      if (this.builder.stage) filterItems.push(`Stage: ${this.builder.stage}`);
      if (this.builder.ownerId) {
        const u = this.users().find(x => x.id === this.builder.ownerId);
        if (u) filterItems.push(`Owner: ${u.name || u.email}`);
      }
    }

    this.exportModalData = {
      title: defaultTitle,
      reportName: repName,
      filterSummary: filterItems.length > 0 ? filterItems.join(' • ') : 'None (All Records)'
    };

    this.showExportModal.set(true);
  }

  closeExportModal(): void {
    if (!this.exporting()) {
      this.showExportModal.set(false);
    }
  }

  async confirmAndExport(): Promise<void> {
    this.exporting.set(true);
    try {
      const token = await this.auth.getGoogleDriveAccessToken();
      if (!token) {
        this.toast.show('Google authentication required to export.', 'error');
        this.exporting.set(false);
        return;
      }

      const customTitle = this.exportModalData.title.trim() || undefined;

      if (this.activeTab() === 'catalog') {
        const rep = this.selectedReport();
        if (!rep) return;

        const params: ReportFilterParams = {
          reportKey: rep.key,
          title: customTitle,
          dateFrom: this.filters.dateFrom || undefined,
          dateTo: this.filters.dateTo || undefined,
          stage: this.filters.stage || undefined,
          dealStage: this.filters.stage || undefined,
          ownerId: this.filters.ownerId || undefined,
          industry: this.filters.industry || undefined,
          lifecycleStage: this.filters.lifecycleStage || undefined,
          leadStatus: this.filters.leadStatus || undefined,
          companyType: this.filters.companyType || undefined,
          activityType: this.filters.activityType || undefined,
          status: this.filters.status || undefined,
          direction: this.filters.direction || undefined,
          recordType: this.filters.recordType || undefined
        };

        this.reportApi.exportPredefinedToSheets(token, params).subscribe({
          next: res => {
            this.exporting.set(false);
            this.showExportModal.set(false);
            if (res.data) {
              window.open(res.data, '_blank');
              this.toast.show('Report exported to Google Sheets successfully!', 'success');
            }
          },
          error: (err: HttpErrorResponse) => {
            this.exporting.set(false);
            const msg = err.status === 403 ? 'Export permission denied.' : 'Export failed. Please try again.';
            this.toast.show(msg, 'error');
          }
        });
      } else {
        const payload: CustomReportRequest = {
          ...this.builder,
          title: customTitle,
          dateFrom: this.builder.dateFrom || undefined,
          dateTo: this.builder.dateTo || undefined,
          stage: this.builder.stage || undefined,
          ownerId: this.builder.ownerId || undefined
        };

        this.reportApi.exportCustomToSheets(token, payload).subscribe({
          next: res => {
            this.exporting.set(false);
            this.showExportModal.set(false);
            if (res.data) {
              window.open(res.data, '_blank');
              this.toast.show('Custom report exported to Google Sheets successfully!', 'success');
            }
          },
          error: (err: HttpErrorResponse) => {
            this.exporting.set(false);
            const msg = err.status === 403 ? 'Export permission denied.' : 'Export failed. Please try again.';
            this.toast.show(msg, 'error');
          }
        });
      }
    } catch (e) {
      this.exporting.set(false);
      this.toast.show('Failed to obtain Google authentication token.', 'error');
    }
  }

  // ─── Drill-Down Logic ────────────────────────────────────────────────────────

  /**
   * Called when a user clicks any row in the main report table.
   * - For rows that carry a single entityId (detail-level reports), opens
   *   the entity detail page in a new tab directly.
   * - For aggregate rows (counts, totals by dimension), fires POST /reports/drilldown
   *   and shows the result set in the drill-down modal.
   */
  onRowClick(row: ReportRow): void {
    const rep = this.selectedReport();
    if (!rep) return;

    // Build context label from non-numeric dimension columns
    const contextParts = Object.entries(row.columns)
      .filter(([, v]) => v !== null && isNaN(Number(v)))
      .map(([k, v]) => `${k}: ${v}`);
    this.drilldownContext = contextParts.length > 0
      ? contextParts.join('  •  ')
      : rep.name;

    // Build the rowContext map (string values only, skip pure numbers)
    const rowContext: Record<string, string> = {};
    for (const [k, v] of Object.entries(row.columns)) {
      if (v !== null && v !== undefined) {
        rowContext[k] = String(v);
      }
    }

    const req: DrilldownRequest = {
      reportKey: rep.key,
      rowContext,
      dateFrom:       this.filters.dateFrom       || undefined,
      dateTo:         this.filters.dateTo         || undefined,
      stage:          this.filters.stage          || undefined,
      dealStage:      this.filters.stage          || undefined,
      ownerId:        this.filters.ownerId        || undefined,
      industry:       this.filters.industry       || undefined,
      lifecycleStage: this.filters.lifecycleStage || undefined,
      leadStatus:     this.filters.leadStatus     || undefined,
      companyType:    this.filters.companyType    || undefined,
      activityType:   this.filters.activityType   || undefined,
      status:         this.filters.status         || undefined,
      direction:      this.filters.direction      || undefined,
      recordType:     this.filters.recordType     || undefined,
      page: 0,
      size: this.drilldownPageSize
    };

    this._lastDrilldownReq = req;
    this.drilldownPageIndex.set(0);
    this.drilldownData.set(null);
    this.drilldownError.set(null);
    this.drilldownLoading.set(true);
    this.showDrilldownModal.set(true);

    this.reportApi.executeDrilldown(req).subscribe({
      next: res => {
        this.drilldownLoading.set(false);
        if (res.data) this.drilldownData.set(res.data);
      },
      error: () => {
        this.drilldownLoading.set(false);
        this.drilldownError.set('Failed to load drill-down records. Please try again.');
      }
    });
  }

  closeDrilldownModal(event: MouseEvent | null): void {
    if (event) {
      // Only close if clicking the backdrop itself
      const target = event.target as HTMLElement;
      if (!target.classList.contains('modal-backdrop')) return;
    }
    this.showDrilldownModal.set(false);
    this.drilldownData.set(null);
    this.drilldownError.set(null);
    this._lastDrilldownReq = null;
  }

  drilldownPage(idx: number): void {
    if (!this._lastDrilldownReq) return;
    const req: DrilldownRequest = {
      ...this._lastDrilldownReq,
      page: idx,
      size: this.drilldownPageSize
    };
    this._lastDrilldownReq = req;
    this.drilldownPageIndex.set(idx);
    this.drilldownLoading.set(true);
    this.drilldownError.set(null);

    this.reportApi.executeDrilldown(req).subscribe({
      next: res => {
        this.drilldownLoading.set(false);
        if (res.data) this.drilldownData.set(res.data);
      },
      error: () => {
        this.drilldownLoading.set(false);
        this.drilldownError.set('Failed to load page. Please try again.');
      }
    });
  }

  async exportDrilldownToSheets(): Promise<void> {
    if (!this._lastDrilldownReq) return;
    this.drilldownExporting.set(true);
    try {
      const token = await this.auth.getGoogleDriveAccessToken();
      if (!token) {
        this.toast.show('Google authentication required to export.', 'error');
        this.drilldownExporting.set(false);
        return;
      }
      const payload: DrilldownRequest = { ...this._lastDrilldownReq, page: 0, size: 10000 };
      this.reportApi.exportDrilldownToSheets(token, payload).subscribe({
        next: res => {
          this.drilldownExporting.set(false);
          if (res.data) {
            window.open(res.data, '_blank');
            this.toast.show('Drill-down data exported to Google Sheets!', 'success');
          }
        },
        error: (err: HttpErrorResponse) => {
          this.drilldownExporting.set(false);
          const msg = err.status === 403 ? 'Export permission denied.' : 'Export failed. Please try again.';
          this.toast.show(msg, 'error');
        }
      });
    } catch (e) {
      this.drilldownExporting.set(false);
      this.toast.show('Failed to obtain Google authentication token.', 'error');
    }
  }

  getDrilldownAggregateKeys(): string[] {
    const d = this.drilldownData();
    if (!d?.aggregates) return [];
    return Object.keys(d.aggregates);
  }

  drilldownHasEntityRows(): boolean {
    return this.drilldownData()?.rows?.some(r => !!r.entityId) ?? false;
  }

  getEntityUrl(row: ReportRow): string {
    const type = (row.entityType || '').toUpperCase();
    const id = row.entityId;
    if (!id) return '#';
    switch (type) {
      case 'DEAL':    return `/deals/${id}`;
      case 'CONTACT': return `/contacts/${id}`;
      case 'COMPANY': return `/companies/${id}`;
      case 'ACTIVITY': return `/activities/${id}`;
      default: return '#';
    }
  }

  getDrilldownPageStart(): number {
    const d = this.drilldownData();
    if (!d || d.totalElements === 0) return 0;
    return this.drilldownPageIndex() * this.drilldownPageSize + 1;
  }

  getDrilldownPageEnd(): number {
    const d = this.drilldownData();
    if (!d || d.totalElements === 0) return 0;
    return Math.min((this.drilldownPageIndex() + 1) * this.drilldownPageSize, d.totalElements);
  }
}
