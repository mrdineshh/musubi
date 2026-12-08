import { Component, OnInit, computed, inject, signal, viewChild } from '@angular/core';
import { ActivatedRoute, Router } from '@angular/router';
import { takeCreateFlag } from '../../core/utils/create-flag';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { HttpErrorResponse } from '@angular/common/http';
import { CompanyApiService, Company, CompanyCreateRequest } from '../../core/services/api/company-api.service';
import { UserApiService } from '../../core/services/api/user-api.service';
import { TeamApiService } from '../../core/services/api/team-api.service';
import { ToastService } from '../../core/services/toast.service';
import { RbacService } from '../../core/auth/rbac.service';
import { AuthService } from '../../core/auth/auth.service';
import { STANDARD_INDUSTRY_OPTIONS } from '../../shared/constants/industry-options';
import { CustomPropertyApiService, CustomPropertyDef } from '../../core/services/api/custom-property-api.service';
import { ViewTabsComponent } from '../../shared/components/view-tabs/view-tabs.component';

// Shared Components
import { DataTableComponent, TableColumn } from '../../shared/components/data-table/data-table.component';
import { SearchBarComponent } from '../../shared/components/search-bar/search-bar.component';
import { PaginationComponent } from '../../shared/components/pagination/pagination.component';
import { ConfirmationDialogComponent } from '../../shared/components/confirmation-dialog/confirmation-dialog.component';
import { LoadingStateComponent, EmptyStateComponent, ErrorStateComponent } from '../../shared/components/states/states.component';

import { FilterPanelComponent, FilterConfig } from '../../shared/components/filter-panel/filter-panel.component';

import { CompanyFormComponent } from './components/company-form/company-form.component';

import { BoardViewComponent } from '../../shared/components/board-view/board-view.component';
import { ColumnPickerComponent } from '../../shared/components/column-picker/column-picker.component';
import { ViewModeToggleComponent, ViewMode } from '../../shared/components/board-view/view-mode-toggle.component';
import { LIFECYCLE_STAGES } from '../../shared/constants/lifecycle-stage-options';
import { LiveUpdatesService, onLiveChanges } from '../../core/services/live-updates.service';

/** Matches the backend filter for records with no lifecycle stage. */
const NO_STAGE = '__none__';

type ViewState = 'list' | 'create' | 'edit';

function getLifecycleBadgeClass(stage?: string): string {
  if (!stage) return 'badge-gray';
  switch (stage.toLowerCase()) {
    case 'customer':
    case 'sales qualified':
    case 'sales qualified lead':
    case 'marketing qualified':
    case 'marketing qualified lead':
    case 'new':
      return 'badge-green';
    case 'opportunity':
      return 'badge-amber';
    default:
      return 'badge-gray';
  }
}

@Component({
  selector: 'crm-companies-page',
  standalone: true,
  imports: [
    CommonModule,
    FormsModule,
    DataTableComponent, SearchBarComponent, PaginationComponent, ConfirmationDialogComponent,
    LoadingStateComponent, EmptyStateComponent, ErrorStateComponent, FilterPanelComponent,
    CompanyFormComponent, ViewTabsComponent,
    BoardViewComponent, ViewModeToggleComponent, ColumnPickerComponent
  ],
  template: `

    <!-- Saved View tabs -->
    <crm-view-tabs
      objectType="COMPANY"
      [loading]="loading()"
      (viewSelected)="onViewSelected($event)"
      (viewsLoaded)="onViewsLoaded()">
    </crm-view-tabs>

    <div class="page-header">
      <div>
        <h1 class="page-title">Companies</h1>
        <p class="page-subtitle">Manage your accounts and organizations</p>
      </div>
      <div class="page-actions">
        <button class="btn btn-primary" *ngIf="rbac.can('company.create')" (click)="openCreate()">
          <svg class="btn-icon-svg" width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><line x1="12" y1="5" x2="12" y2="19"></line><line x1="5" y1="12" x2="19" y2="12"></line></svg>
          New Company
        </button>
      </div>
    </div>

    <!-- Toolbar -->
    <div class="toolbar-container">
      <div class="crm-toolbar">
        <crm-search-bar [value]="search()" (search)="onSearch($event)"></crm-search-bar>
        
        <button class="btn btn-ghost" (click)="showFilters.set(!showFilters())">
          <svg class="btn-icon-svg" width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polygon points="22 3 2 3 10 12.46 10 19 14 21 14 12.46 22 3"></polygon></svg>
          Filters
          <span class="filter-count-badge" *ngIf="filterCount() > 0">{{ filterCount() }}</span>
        </button>

        <crm-view-mode-toggle [mode]="viewMode()" (modeChange)="onViewMode($event)"></crm-view-mode-toggle>

        <div style="margin-left: auto; display: flex; align-items: center; gap: 6px;">
          <crm-column-picker *ngIf="viewMode() === 'table'" storageKey="companies" [columns]="columns" (hiddenChange)="hiddenCols.set($event)"></crm-column-picker>
          <span style="font-size: 11px; color: var(--text-secondary); font-weight: 500;">Sort by:</span>
          <select class="filter-select" style="min-width: 140px;" [ngModel]="sortColumn() + ',' + sortDirection()" (ngModelChange)="onSortChange($event)">
            <option value="createdAt,desc">Created Date (Newest)</option>
            <option value="createdAt,asc">Created Date (Oldest)</option>
            <option value="updatedAt,desc">Last Modified (Newest)</option>
            <option value="updatedAt,asc">Last Modified (Oldest)</option>
          </select>
        </div>
      </div>
      
      <crm-filter-panel 
        *ngIf="showFilters()"
        [filters]="filterConfigs" 
        [values]="filterValues()"
        (apply)="onApplyFilters($event)">
      </crm-filter-panel>
    </div>


    <!-- Main Content -->
    <div class="page-content" [ngSwitch]="viewState()">
      
      <!-- List View -->
      <ng-container *ngIf="true">
      <ng-container *ngIf="viewMode() === 'table'">
        <crm-loading-state *ngIf="loading()" message="Loading companies..."></crm-loading-state>
        
        <crm-error-state *ngIf="!loading() && error()" [message]="error()!" (retry)="loadData()"></crm-error-state>

        <ng-container *ngIf="!loading() && !error() && companies().length === 0">
          <crm-empty-state 
            title="No companies found" 
            message="Get started by creating a new company or adjusting your search filters."
            [actionLabel]="rbac.can('company.create') ? 'Create Company' : ''"
            (action)="openCreate()">
          </crm-empty-state>
        </ng-container>

        <ng-container *ngIf="!loading() && !error() && companies().length > 0">
          <crm-data-table
            [rows]="companies()"
            [columns]="shownColumns()"
            [sortKey]="sortColumn()"
            [sortDir]="sortDirection()"
            (sortChange)="onTableSort($event.key, $event.dir)"
            (rowClick)="openDetails($any($event))"
            (editClick)="openEdit($any($event))"
            (deleteClick)="confirmDelete($any($event))">
          </crm-data-table>

          <crm-pagination
            [page]="page()"
            [size]="size()"
            [totalElements]="totalElements()"
            [totalPages]="totalPages()"
            (pageChange)="onPageChange($event)">
          </crm-pagination>
        </ng-container>
      </ng-container>

      </ng-container>

      <crm-board-view *ngIf="viewMode() === 'board'"
        [allColumns]="boardColumns"
        [visibleColumns]="boardVisibleColumns()"
        groupKey="lifecycleStage"
        emptyValue="__none__"
        [params]="boardParams()"
        [reloadKey]="boardReload()"
        [fetchPage]="fetchBoardPage"
        [fetchOne]="fetchBoardOne"
        [moveCard]="moveBoardCard"
        [movable]="rbac.can('company.edit')"
        (open)="openDetails($event)"
        (edit)="openEdit($event)"
        (remove)="confirmDelete($event)">
        <ng-template #card let-r>
          <div class="bc-title">{{ r.companyName }}</div>
          <div class="bc-line" *ngIf="r.domain">{{ r.domain }}</div>
          <div class="bc-line bc-muted" *ngIf="r.industry">{{ r.industry }}</div>
          <div class="bc-line bc-muted" *ngIf="r.companyType">{{ r.companyType }}</div>
          <div class="bc-line bc-muted">{{ r.owner?.name || 'Unassigned' }}<ng-container *ngIf="r.assignedTeam"> · {{ r.assignedTeam.name }}</ng-container></div>
        </ng-template>
      </crm-board-view>

      <!-- Create/Edit View (Rendered as inline or pseudo-modal) -->
      <div *ngIf="viewState() === 'create'" class="modal-backdrop">
        <div class="crm-modal-container rf-modal">
          <div class="crm-modal-header">
            <div class="crm-header-left">
              <div class="crm-type-badge-icon" style="background: var(--bg-surface-subtle); color: var(--brand-text);">
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="4" y="2" width="16" height="20" rx="2" ry="2"></rect><line x1="9" y1="22" x2="9" y2="22.01"></line><line x1="15" y1="22" x2="15" y2="22.01"></line><line x1="9" y1="18" x2="9" y2="18.01"></line><line x1="15" y1="18" x2="15" y2="18.01"></line><line x1="9" y1="14" x2="9" y2="14.01"></line><line x1="15" y1="14" x2="15" y2="14.01"></line><line x1="9" y1="10" x2="9" y2="10.01"></line><line x1="15" y1="10" x2="15" y2="10.01"></line><line x1="9" y1="6" x2="9" y2="6.01"></line><line x1="15" y1="6" x2="15" y2="6.01"></line></svg>
              </div>
              <div class="crm-header-text-block">
                <div class="crm-modal-main-title">Create Company</div>
                <div class="crm-modal-main-subtitle">Add company information and ownership details</div>
              </div>
            </div>
            <button type="button" class="crm-modal-close-btn" (click)="closeModals()" title="Close">×</button>
          </div>
          <div class="rf-modal-body">
            <crm-company-form 
              [submitting]="submitting()"
              (save)="createCompany($event)" 
              (cancel)="closeModals()">
            </crm-company-form>
          </div>
        </div>
      </div>

      <div *ngIf="viewState() === 'edit'" class="modal-backdrop">
        <div class="crm-modal-container rf-modal">
          <div class="crm-modal-header">
            <div class="crm-header-left">
              <div class="crm-type-badge-icon" style="background: var(--bg-surface-subtle); color: var(--brand-text);">
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="4" y="2" width="16" height="20" rx="2" ry="2"></rect><line x1="9" y1="22" x2="9" y2="22.01"></line><line x1="15" y1="22" x2="15" y2="22.01"></line><line x1="9" y1="18" x2="9" y2="18.01"></line><line x1="15" y1="18" x2="15" y2="18.01"></line><line x1="9" y1="14" x2="9" y2="14.01"></line><line x1="15" y1="14" x2="15" y2="14.01"></line><line x1="9" y1="10" x2="9" y2="10.01"></line><line x1="15" y1="10" x2="15" y2="10.01"></line><line x1="9" y1="6" x2="9" y2="6.01"></line><line x1="15" y1="6" x2="15" y2="6.01"></line></svg>
              </div>
              <div class="crm-header-text-block">
                <div class="crm-modal-main-title">Edit Company</div>
                <div class="crm-modal-main-subtitle">Update company information and CRM properties</div>
              </div>
            </div>
            <button type="button" class="crm-modal-close-btn" (click)="closeModals()" title="Close">×</button>
          </div>
          <div class="rf-modal-body">
            <crm-company-form 
              [initialData]="selectedCompany()"
              [submitting]="submitting()"
              (save)="updateCompany($event)" 
              (cancel)="closeModals()">
            </crm-company-form>
          </div>
        </div>
      </div>

    </div>

    <!-- Delete Confirmation -->
    <crm-confirmation-dialog
      *ngIf="showDeleteConfirm()"
      title="Delete Company"
      message="Are you sure you want to delete {{ companyToDelete?.companyName }}? This action cannot be undone."
      confirmText="Delete"
      confirmTheme="danger"
      [loading]="submitting()"
      (confirm)="deleteCompany()"
      (cancel)="cancelDelete()">
    </crm-confirmation-dialog>
  `,
  styles: [`
    .btn-icon-svg { margin-right: 4px; }
  `]
})
export class CompaniesPageComponent implements OnInit {
  private api = inject(CompanyApiService);
  private teamApi = inject(TeamApiService);
  private userApi = inject(UserApiService);
  private toast = inject(ToastService);
  private router = inject(Router);
  private route = inject(ActivatedRoute);
  private auth = inject(AuthService);
  readonly rbac = inject(RbacService);
  private propApi = inject(CustomPropertyApiService);

  // State
  companies = signal<Company[]>([]);
  totalElements = signal(0);
  totalPages = signal(0);
  customPropDefs = signal<CustomPropertyDef[]>([]);
  activeViewId = signal<string | null>(null);
  
  // Params
  page = signal(0);
  size = signal(25);
  search = signal('');
  sortColumn = signal('createdAt');
  sortDirection = signal<'asc' | 'desc'>('desc');

  // UI State
  loading = signal(false);
  error = signal<string | null>(null);
  submitting = signal(false);
  viewState = signal<ViewState>('list');
  selectedCompany = signal<Company | undefined>(undefined);
  
  // Delete State
  showDeleteConfirm = signal(false);
  companyToDelete?: Company;

  // Filter State
  showFilters = signal(false);
  filterValues = signal<Record<string, string>>({});
  filterCount = computed(() => Object.keys(this.filterValues()).length);
  
  filterConfigs: FilterConfig[] = [
    { key: 'industry', label: 'Industry', type: 'select', options: STANDARD_INDUSTRY_OPTIONS.map(ind => ({ label: ind, value: ind })) },
    { key: 'companyType', label: 'Type', type: 'select', options: [
      { label: 'Prospect', value: 'Prospect' },
      { label: 'Partner', value: 'Partner' },
      { label: 'Reseller', value: 'Reseller' },
      { label: 'Vendor', value: 'Vendor' },
      { label: 'Other', value: 'Other' }
    ]},
    { key: 'lifecycleStage', label: 'Lifecycle Stage', type: 'select', options: [
      { label: 'New', value: 'New' },
      { label: 'Marketing Qualified', value: 'Marketing Qualified' },
      { label: 'Sales Qualified', value: 'Sales Qualified' },
      { label: 'Opportunity', value: 'Opportunity' },
      { label: 'Customer', value: 'Customer' }
    ]}
  ];

  /** Base columns always shown in the table */
  private baseColumns: TableColumn[] = [
    { key: 'companyName', label: 'Company Name' },
    { key: 'domain', label: 'Domain' },
    {
      key: 'owner',
      label: 'Owner',
      render: (row: any) => {
        if (!row.owner) return '<span style="color: var(--text-muted);">Unassigned</span>';
        return `<span>${row.owner.name}</span>`;
      }
    },
    {
      key: 'assignedTeam',
      label: 'Team',
      render: (row: any) => {
        if (!row.assignedTeam) return '<span style="color: var(--text-muted);">—</span>';
        return `<span class="badge badge-blue" style="font-size: 11px; padding: 2px 6px;">${row.assignedTeam.name}</span>`;
      }
    },
    {
      key: 'website',
      label: 'Website',
      render: (row: any) => {
        if (!row.website) return '—';
        return `<a href="${row.website}" target="_blank">${row.website}</a>`;
      }
    },
    { key: 'industry', label: 'Industry' },
    { key: 'numberOfEmployees', label: 'Employees' },
    { key: 'annualRevenue', label: 'Annual Revenue' },
    { key: 'phone', label: 'Phone' },
    { key: 'address', label: 'Address' },
    { key: 'city', label: 'City' },
    { key: 'stateRegion', label: 'State/Region' },
    { key: 'countryRegion', label: 'Country/Region' },
    { key: 'postalCode', label: 'Postal Code' },
    { key: 'companyType', label: 'Type' },
    {
      key: 'lifecycleStage',
      label: 'Lifecycle Stage',
      render: (row: any) => {
        const val = row.lifecycleStage || '—';
        const badgeCls = getLifecycleBadgeClass(val);
        return `<span class="status-badge ${badgeCls}">${val}</span>`;
      }
    },
    { key: 'description', label: 'Description' },
    { key: 'linkedinCompanyPage', label: 'LinkedIn' },
    { key: 'lastContacted', label: 'Last Contacted', type: 'date' },
    { key: 'createdByName', label: 'Created By', sortable: false },
    { key: 'createdAt', label: 'Created Date', sortable: true, type: 'date' },
    { key: 'updatedByName', label: 'Modified By', sortable: false },
    { key: 'updatedAt', label: 'Last Modified Date', sortable: true, type: 'date' }
  ];

  /** Rendered columns = base + dynamic custom-property columns */
  columns: TableColumn[] = [...this.baseColumns];

  /** Column keys the user switched off with the Columns picker. */
  hiddenCols = signal<ReadonlySet<string>>(new Set());
  private shownCache: { cols: TableColumn[]; hidden: ReadonlySet<string>; out: TableColumn[] } | null = null;
  shownColumns(): TableColumn[] {
    const hidden = this.hiddenCols();
    if (!this.shownCache || this.shownCache.cols !== this.columns || this.shownCache.hidden !== hidden) {
      this.shownCache = { cols: this.columns, hidden, out: this.columns.filter(c => !hidden.has(c.key)) };
    }
    return this.shownCache.out;
  }

  private loadOwnerOptions() {
    this.userApi.listActive().subscribe({
      next: (res) => {
        const owners = (res.data || []).map(u => ({ label: u.name || u.email, value: u.id }))
          .sort((a, b) => a.label.localeCompare(b.label));
        if (owners.length > 0 && !this.filterConfigs.some(f => f.key === 'ownerId')) {
          this.filterConfigs = [
            ...this.filterConfigs,
            { key: 'ownerId', label: 'Owner', type: 'select', options: [{ label: 'Unassigned', value: 'unassigned' }, ...owners] }
          ];
        }
      },
      error: () => {}
    });
  }

  private live = inject(LiveUpdatesService);

  constructor() {
    // Edits, new records and deletions by other users show up without a refresh.
    onLiveChanges(this.live.watch(c => c.type === 'COMPANY' && c.kind === 'RECORD'), batch => {
      const board = this.viewMode() === 'board' ? this.board() : undefined;
      if (board && !batch.overflow) {
        // Only cards already on the board: others' records may be outside this user's view or filters.
        batch.changes.forEach(c => { if (board.hasCard(c.recordId)) board.refreshCard(c.recordId); });
      } else {
        this.loadData(true);
      }
    });
  }

  ngOnInit() {
    // Home quick action: open the new-record form straight away
    if (takeCreateFlag(this.route, this.router) && this.rbac.can('company.create')) this.openCreate();
    this.loadOwnerOptions();
    this.loadCustomPropertyDefs();
    this.loadTeamOptions();
    // The list loads once the saved views have told us which one is the default: loading first and then again
    // for the view made the board empty itself and reload. The timer only covers the views never answering.
    setTimeout(() => this.firstLoad(), 4000);
  }

  private firstLoadDone = false;
  private firstLoad() {
    if (this.firstLoadDone) return;
    this.firstLoadDone = true;
    this.loadData();
  }
  onViewsLoaded() { this.firstLoad(); }


  private loadTeamOptions() {
    this.teamApi.getActiveTeamSummaries().subscribe({
      next: (res) => {
        const teamOpts = (res.data || []).map(t => ({ label: t.name, value: t.id }));
        if (teamOpts.length > 0) {
          this.filterConfigs = [
            ...this.filterConfigs,
            { key: 'teamId', label: 'Assigned Team', type: 'select', options: teamOpts }
          ];
        }
      },
      error: () => {}
    });
  }

  /** Fetch COMPANY custom-property definitions once and append dynamic columns. */
  private loadCustomPropertyDefs() {
    this.propApi.getDefinitions('COMPANY').subscribe({
      next: (res) => {
        const active = (res.data || []).filter(d => d.isActive);
        this.customPropDefs.set(active);
        const dynamicCols: TableColumn[] = active.map(d => ({
          key: `__cp_${d.internalName}`,
          label: d.label,
          sortable: false,
          render: (row: any) => {
            const val = row.__customProps?.[d.internalName];
            if (val === undefined || val === null || val === '') return '—';
            if (typeof val === 'boolean') return val ? 'Yes' : 'No';
            return String(val);
          }
        }));
        this.columns = [...this.baseColumns, ...dynamicCols];
        if (this.companies().length > 0) {
          this.loadCustomPropertyValues(this.companies());
        }
      },
      error: () => { /* silently ignore — table still works without custom columns */ }
    });
  }

  /**
   * After the companies list loads, fetch custom-property values for each company
   * in one batch request and merge them into each row as `__customProps`.
   * A failed request leaves the table as it is.
   */
  private loadCustomPropertyValues(companies: any[]) {
    if (!companies.length || !this.customPropDefs().length) return;
    this.propApi.getValuesBatch('COMPANY', companies.map(r => r.id)).subscribe(byId => {
      const updated = companies.map(r => {
        const map: Record<string, unknown> = {};
        (byId[r.id] ?? []).forEach((v: any) => { map[v.internalName] = v.value; });
        return { ...r, __customProps: map };
      });
      this.companies.set(updated as Company[]);
    });
  }

  // Board view: same list endpoint, filters and saved view as the table, one query per column
  viewMode = signal<ViewMode>(this.savedMode());
  boardReload = signal(0);
  private board = viewChild(BoardViewComponent);
  readonly boardColumns = [...LIFECYCLE_STAGES].map(v => ({ value: v as string, label: v as string }))
    .concat([{ value: NO_STAGE, label: 'No stage' }]);
  boardVisibleColumns = computed(() => {
    const only = this.filterValues()['lifecycleStage'];
    return only ? this.boardColumns.filter(c => c.value === only) : this.boardColumns;
  });
  boardParams = computed(() => {
    const { lifecycleStage: _grouped, ...filters } = this.filterValues();
    return {
      search: this.search(),
      sort: this.sortColumn() + ',' + this.sortDirection(),
      ...(this.activeViewId() ? { viewId: this.activeViewId()! } : {}),
      ...filters
    };
  });
  fetchBoardPage = (p: Record<string, string | number>) => this.api.list(p as any);
  fetchBoardOne = (id: string) => this.api.get(id);
  moveBoardCard = (card: any, to: string) => this.api.update(card.id, { lifecycleStage: to === NO_STAGE ? '' : to });

  private readonly modeKey = 'crm.viewMode.COMPANY';
  private savedMode(): ViewMode {
    try { return localStorage.getItem('crm.viewMode.COMPANY') === 'board' ? 'board' : 'table'; } catch { return 'table'; }
  }

  onViewMode(mode: ViewMode) {
    this.viewMode.set(mode);
    try { localStorage.setItem(this.modeKey, mode); } catch { /* storage unavailable */ }
    if (mode === 'table') this.loadData();
  }

  /** After an edit or delete: patch just that card on the board, otherwise reload the table. */
  private refreshAfter(id: string, deleted = false) {
    const board = this.viewMode() === 'board' ? this.board() : undefined;
    if (!board) { this.loadData(); return; }
    if (deleted) board.removeCard(id); else board.refreshCard(id);
  }

  /** @param quiet live update: keep the current rows on screen while reloading */
  loadData(quiet = false) {
    if (this.viewMode() === 'board') {
      this.boardReload.update(n => n + 1);
      return;
    }
    if (quiet && this.loading()) return;
    if (!quiet) {
      this.loading.set(true);
      this.error.set(null);
    }

    this.api.list({
      page: this.page(),
      size: this.size(),
      search: this.search(),
      sort: this.sortColumn() + ',' + this.sortDirection(),
      ...(this.activeViewId() ? { viewId: this.activeViewId()! } : {}),
      ...this.filterValues()
    }).subscribe({
      next: (res) => {
        const mapped = res.data.content.map(c => ({
          ...c,
          createdByName: c.createdByName || '—',
          updatedByName: c.updatedByName || '—'
        }));
        this.companies.set(mapped as Company[]);
        this.totalElements.set(res.data.totalElements);
        this.totalPages.set(res.data.totalPages);
        this.loading.set(false);
        // Load custom property values in background (non-blocking)
        this.loadCustomPropertyValues(mapped);
      },
      error: (err: HttpErrorResponse) => {
        this.loading.set(false);
        if (quiet) return;
        console.error('Failed to load companies:', err);
        this.error.set('Failed to load companies. Please try again.');
      }
    });
  }

  onSearch(term: string) {
    term = typeof term === 'string' ? term.trim() : '';
    if (term === this.search()) return;
    this.search.set(term);
    this.page.set(0);
    this.loadData();
  }

  onViewSelected(viewId: string | null) {
    this.activeViewId.set(viewId);
    this.page.set(0);
    this.firstLoadDone = true;
    this.loadData();
  }

  onApplyFilters(filters: Record<string, string>) {
    this.filterValues.set(filters);
    this.page.set(0);
    this.loadData();
  }

  onSortChange(value: string) {
    const [col, dir] = value.split(',');
    this.sortColumn.set(col);
    this.sortDirection.set(dir as 'asc' | 'desc');
    this.page.set(0);
    this.loadData();
  }

  onTableSort(column: string, direction: 'asc' | 'desc') {
    this.sortColumn.set(column);
    this.sortDirection.set(direction);
    this.page.set(0);
    this.loadData();
  }

  onPageChange(page: number) {
    this.page.set(page);
    this.loadData();
  }

  onSizeChange(size: number) {
    this.size.set(size);
    this.page.set(0);
    this.loadData();
  }

  // Actions
  openCreate() {
    this.selectedCompany.set(undefined);
    this.viewState.set('create');
  }

  openEdit(company: Company) {
    this.selectedCompany.set(company);
    this.viewState.set('edit');
  }

  openDetails(company: Company) {
    this.router.navigate(['/companies', company.id]);
  }

  closeModals() {
    this.viewState.set('list');
    this.selectedCompany.set(undefined);
  }

  createCompany(data: any) {
    this.submitting.set(true);
    const { customProperties, ...entityPayload } = data;
    this.api.create(entityPayload).subscribe({
      next: (res) => {
        if (customProperties && Object.keys(customProperties).length > 0) {
          this.propApi.setValues('COMPANY', res.data.id, customProperties).subscribe({
            next: () => {
              this.toast.success('Company created successfully');
              this.submitting.set(false);
              this.closeModals();
              this.loadData();
            },
            error: () => {
              this.toast.success('Company created, but custom properties could not be saved');
              this.submitting.set(false);
              this.closeModals();
              this.loadData();
            }
          });
        } else {
          this.toast.success('Company created successfully');
          this.submitting.set(false);
          this.closeModals();
          this.loadData();
        }
      },
      error: (err: HttpErrorResponse) => {
        const errMsg = err.error?.error?.message || err.error?.message || 'Failed to create company';
        this.toast.error(errMsg);
        this.submitting.set(false);
      }
    });
  }

  updateCompany(data: any) {
    const company = this.selectedCompany();
    if (!company) return;

    this.submitting.set(true);
    const { customProperties, ...entityPayload } = data;
    this.api.update(company.id, entityPayload).subscribe({
      next: () => {
        if (customProperties && Object.keys(customProperties).length > 0) {
          this.propApi.setValues('COMPANY', company.id, customProperties).subscribe({
            next: () => {
              this.toast.success('Company updated successfully');
              this.submitting.set(false);
              this.closeModals();
              this.refreshAfter(company.id);
            },
            error: () => {
              this.toast.success('Company updated, but custom properties could not be saved');
              this.submitting.set(false);
              this.closeModals();
              this.refreshAfter(company.id);
            }
          });
        } else {
          this.toast.success('Company updated successfully');
          this.submitting.set(false);
          this.closeModals();
          this.refreshAfter(company.id);
        }
      },
      error: (err: HttpErrorResponse) => {
        const errMsg = err.error?.error?.message || err.error?.message || 'Failed to update company';
        this.toast.error(errMsg);
        this.submitting.set(false);
      }
    });
  }

  confirmDelete(company: Company) {
    this.companyToDelete = company;
    this.showDeleteConfirm.set(true);
  }

  cancelDelete() {
    this.companyToDelete = undefined;
    this.showDeleteConfirm.set(false);
  }

  deleteCompany() {
    if (!this.companyToDelete) return;
    
    this.submitting.set(true);
    const deletedId = this.companyToDelete.id;
    this.api.delete(this.companyToDelete.id).subscribe({
      next: () => {
        this.toast.success('Company deleted successfully');
        this.submitting.set(false);
        this.showDeleteConfirm.set(false);
        this.companyToDelete = undefined;
        // If viewing details of the deleted company, close it
        if (this.viewState() === 'edit') {
          this.closeModals();
        }
        this.refreshAfter(deletedId, true);
      },
      error: (err: HttpErrorResponse) => {
        this.submitting.set(false);
        this.showDeleteConfirm.set(false);
        // The server says exactly why (e.g. the contracts or deals that still use it).
        this.toast.error(err, 'Failed to delete company');
      }
    });
  }
}
