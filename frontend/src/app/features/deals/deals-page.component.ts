import { Component, OnInit, computed, inject, signal, viewChild } from '@angular/core';
import { ActivatedRoute, Router } from '@angular/router';
import { takeCreateFlag } from '../../core/utils/create-flag';
import { CommonModule, CurrencyPipe } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { HttpErrorResponse } from '@angular/common/http';
import { firstValueFrom } from 'rxjs';
import { DealApiService, Deal, DealCreateRequest } from '../../core/services/api/deal-api.service';
import { UserApiService } from '../../core/services/api/user-api.service';
import { TeamApiService } from '../../core/services/api/team-api.service';
import { ToastService } from '../../core/services/toast.service';
import { RbacService } from '../../core/auth/rbac.service';
import { CompanyApiService } from '../../core/services/api/company-api.service';
import { AuthService } from '../../core/auth/auth.service';
import { CustomPropertyApiService, CustomPropertyDef } from '../../core/services/api/custom-property-api.service';
import { ViewTabsComponent } from '../../shared/components/view-tabs/view-tabs.component';
import { formatCrmCurrency } from '../../shared/utils/currency.utils';

// Shared Components
import { DataTableComponent, TableColumn } from '../../shared/components/data-table/data-table.component';
import { SearchBarComponent } from '../../shared/components/search-bar/search-bar.component';
import { PaginationComponent } from '../../shared/components/pagination/pagination.component';
import { ConfirmationDialogComponent } from '../../shared/components/confirmation-dialog/confirmation-dialog.component';
import { LoadingStateComponent, EmptyStateComponent, ErrorStateComponent } from '../../shared/components/states/states.component';

import { FilterPanelComponent, FilterConfig } from '../../shared/components/filter-panel/filter-panel.component';

import { DealFormComponent } from './components/deal-form/deal-form.component';
import { STANDARD_DEAL_STAGES, getDealStageBadgeClass } from '../../shared/constants/deal-stage-options';

import { BoardViewComponent } from '../../shared/components/board-view/board-view.component';
import { ColumnPickerComponent } from '../../shared/components/column-picker/column-picker.component';
import { ViewModeToggleComponent, ViewMode } from '../../shared/components/board-view/view-mode-toggle.component';
import { CrmDatePipe } from '../../shared/pipes/crm-date.pipe';
import { LiveUpdatesService, onLiveChanges } from '../../core/services/live-updates.service';

type ViewState = 'list' | 'create' | 'edit';

@Component({
  selector: 'crm-deals-page',
  standalone: true,
  imports: [
    CommonModule,
    FormsModule,
    DataTableComponent, SearchBarComponent, PaginationComponent, ConfirmationDialogComponent,
    LoadingStateComponent, EmptyStateComponent, ErrorStateComponent, FilterPanelComponent,
    DealFormComponent, ViewTabsComponent,
    BoardViewComponent, ViewModeToggleComponent, CrmDatePipe, ColumnPickerComponent
  ],
  providers: [CurrencyPipe],
  template: `

    <!-- Saved View tabs -->
    <crm-view-tabs
      objectType="DEAL"
      [loading]="loading()"
      (viewSelected)="onViewSelected($event)"
      (viewsLoaded)="onViewsLoaded()">
    </crm-view-tabs>

    <div class="page-header">
      <div>
        <h1 class="page-title">Deals</h1>
        <p class="page-subtitle">Track opportunities and revenue</p>
      </div>
      <div class="page-actions">
        <button class="btn btn-primary" *ngIf="rbac.can('deal.create')" (click)="openCreate()">
          <svg class="btn-icon-svg" width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><line x1="12" y1="5" x2="12" y2="19"></line><line x1="5" y1="12" x2="19" y2="12"></line></svg>
          New Deal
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
          <crm-column-picker *ngIf="viewMode() === 'table'" storageKey="deals" [columns]="columns" (hiddenChange)="hiddenCols.set($event)"></crm-column-picker>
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
        <crm-loading-state *ngIf="loading()" message="Loading deals..."></crm-loading-state>
        
        <crm-error-state *ngIf="!loading() && error()" [message]="error()!" (retry)="loadData()"></crm-error-state>

        <ng-container *ngIf="!loading() && !error() && deals().length === 0">
          <crm-empty-state 
            title="No deals found" 
            message="Create a new deal to start tracking revenue."
            [actionLabel]="rbac.can('deal.create') ? 'Add Deal' : ''"
            (action)="openCreate()">
          </crm-empty-state>
        </ng-container>

        <ng-container *ngIf="!loading() && !error() && deals().length > 0">
          <crm-data-table
            [rows]="tableData()"
            [columns]="shownColumns()"
            [sortKey]="sortColumn()"
            [sortDir]="sortDirection()"
            (sortChange)="onTableSort($event.key, $event.dir)"
            (rowClick)="openDetailsById($any($event).id)"
            (editClick)="openEditById($any($event).id)"
            (deleteClick)="confirmDeleteById($any($event).id)">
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
        groupKey="dealStage"
        [params]="boardParams()"
        [reloadKey]="boardReload()"
        [fetchPage]="fetchBoardPage"
        [fetchOne]="fetchBoardOne"
        [moveCard]="moveBoardCard"
        [movable]="rbac.can('deal.edit')"
        (open)="openDetails($event)"
        (edit)="openEdit($event)"
        (remove)="confirmDelete($event)">
        <ng-template #card let-r>
          <div class="bc-title">{{ r.dealName }}</div>
          <div class="bc-amount" *ngIf="r.amount != null">{{ money(r.amount, r.currency) }}</div>
          <div class="bc-line" *ngIf="r.companyName || r.company?.companyName">{{ r.companyName || r.company?.companyName }}</div>
          <div class="bc-line bc-muted" *ngIf="r.closeDate">Close {{ r.closeDate | crmDate }}</div>
          <div class="bc-line bc-muted" *ngIf="r.contacts?.length">{{ contactLabel(r) }}</div>
          <div class="bc-line bc-muted">{{ r.owner?.name || r.dealOwnerName || 'Unassigned' }}<ng-container *ngIf="r.assignedTeam"> · {{ r.assignedTeam.name }}</ng-container></div>
        </ng-template>
      </crm-board-view>

      <!-- Create/Edit View -->
      <div *ngIf="viewState() === 'create'" class="modal-backdrop">
        <div class="crm-modal-container rf-modal">
          <div class="crm-modal-header">
            <div class="crm-header-left">
              <div class="crm-type-badge-icon" style="background: var(--bg-surface-subtle); color: var(--brand-text);">
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><line x1="12" y1="1" x2="12" y2="23"></line><path d="M17 5H9.5a3.5 3.5 0 0 0 0 7h5a3.5 3.5 0 0 1 0 7H6"></path></svg>
              </div>
              <div class="crm-header-text-block">
                <div class="crm-modal-main-title">Create Deal</div>
                <div class="crm-modal-main-subtitle">Add deal information and pipeline details</div>
              </div>
            </div>
            <button type="button" class="crm-modal-close-btn" (click)="closeModals()" title="Close">×</button>
          </div>
          <div class="rf-modal-body">
            <crm-deal-form 
              [submitting]="submitting()"
              (save)="createDeal($event)" 
              (cancel)="closeModals()">
            </crm-deal-form>
          </div>
        </div>
      </div>

      <div *ngIf="viewState() === 'edit'" class="modal-backdrop">
        <div class="crm-modal-container rf-modal">
          <div class="crm-modal-header">
            <div class="crm-header-left">
              <div class="crm-type-badge-icon" style="background: var(--bg-surface-subtle); color: var(--brand-text);">
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><line x1="12" y1="1" x2="12" y2="23"></line><path d="M17 5H9.5a3.5 3.5 0 0 0 0 7h5a3.5 3.5 0 0 1 0 7H6"></path></svg>
              </div>
              <div class="crm-header-text-block">
                <div class="crm-modal-main-title">Edit Deal</div>
                <div class="crm-modal-main-subtitle">Update deal information and pipeline details</div>
              </div>
            </div>
            <button type="button" class="crm-modal-close-btn" (click)="closeModals()" title="Close">×</button>
          </div>
          <div class="rf-modal-body">
            <crm-deal-form 
              [initialData]="selectedDeal()"
              [submitting]="submitting()"
              (save)="updateDeal($event)" 
              (cancel)="closeModals()">
            </crm-deal-form>
          </div>
        </div>
      </div>

    </div>

    <!-- Delete Confirmation -->
    <crm-confirmation-dialog
      *ngIf="showDeleteConfirm()"
      title="Delete Deal"
      message="Are you sure you want to delete '{{ dealToDelete?.dealName }}'? This will permanently delete the deal and its contact associations. Contacts themselves will not be deleted."
      confirmText="Delete"
      confirmTheme="danger"
      [loading]="submitting()"
      (confirm)="deleteDeal()"
      (cancel)="cancelDelete()">
    </crm-confirmation-dialog>
  `,
  styles: [`
    .btn-icon-svg { margin-right: 4px; }
  `]
})
export class DealsPageComponent implements OnInit {
  private api = inject(DealApiService);
  private companyApi = inject(CompanyApiService);
  private teamApi = inject(TeamApiService);
  private userApi = inject(UserApiService);
  private toast = inject(ToastService);
  private router = inject(Router);
  private route = inject(ActivatedRoute);
  private currencyPipe = inject(CurrencyPipe);
  private auth = inject(AuthService);
  readonly rbac = inject(RbacService);

  // State
  deals = signal<Deal[]>([]);
  tableData = signal<any[]>([]);
  totalElements = signal(0);
  totalPages = signal(0);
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
  selectedDeal = signal<Deal | undefined>(undefined);
  
  // Delete State
  showDeleteConfirm = signal(false);
  dealToDelete?: Deal;

  // Filter State
  showFilters = signal(false);
  filterValues = signal<Record<string, string>>({});
  filterCount = computed(() => Object.keys(this.filterValues()).length);
  
  filterConfigs: FilterConfig[] = [
    { key: 'companyId', label: 'Company', type: 'select', options: [] },
    { key: 'pipeline', label: 'Pipeline', type: 'select', options: [
      { label: 'Sales Pipeline', value: 'Sales Pipeline' }
    ]},
    { key: 'dealStage', label: 'Deal Stage', type: 'select', options: STANDARD_DEAL_STAGES.map(s => ({ label: s, value: s })) },
    { key: 'dealType', label: 'Deal Type', type: 'select', options: [
      { label: 'New Business', value: 'New Business' },
      { label: 'Existing Business', value: 'Existing Business' }
    ]}
  ];

  private baseColumns: TableColumn[] = [
    { key: 'dealName', label: 'Deal Name' },
    { key: 'formattedAmount', label: 'Amount' },
    { key: 'pipeline', label: 'Pipeline' },
    {
      key: 'dealStage',
      label: 'Deal Stage',
      render: (row: any) => {
        const val = row.dealStage || '—';
        const badgeCls = getDealStageBadgeClass(val);
        return `<span class="status-badge ${badgeCls}">${val}</span>`;
      }
    },
    { key: 'closeDate', label: 'Close Date', type: 'date' },
    {
      key: 'owner',
      label: 'Deal Owner',
      render: (row: any) => {
        const name = row.owner?.name || row.dealOwnerName;
        if (!name) return '<span style="color: var(--text-muted);">Unassigned</span>';
        return `<span>${name}</span>`;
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
    { key: 'dealType', label: 'Deal Type' },
    { key: 'formattedTopLine', label: 'Top Line' },
    { key: 'formattedBottomLine', label: 'Bottom Line' },
    { key: 'currency', label: 'Currency' },
    { key: 'description', label: 'Description' },
    { key: 'companyName', label: 'Company' },
    { key: 'contactNames', label: 'Contacts' },
    { key: 'createdByName', label: 'Created By', sortable: false },
    { key: 'createdAt', label: 'Created Date', sortable: true, type: 'date' },
    { key: 'updatedByName', label: 'Modified By', sortable: false },
    { key: 'updatedAt', label: 'Last Modified Date', sortable: true, type: 'date' }
  ];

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
            { key: 'ownerId', label: 'Owner', type: 'select', options: [...owners] }
          ];
        }
      },
      error: () => {}
    });
  }

  private live = inject(LiveUpdatesService);

  constructor() {
    // Edits, new records and deletions by other users show up without a refresh.
    onLiveChanges(this.live.watch(c => c.type === 'DEAL' && c.kind === 'RECORD'), batch => {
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
    if (takeCreateFlag(this.route, this.router) && this.rbac.can('deal.create')) this.openCreate();
    this.loadOwnerOptions();
    this.loadCustomPropertyDefs();
    // The list loads once the saved views have told us which one is the default: loading first and then again
    // for the view made the board empty itself and reload. The timer only covers the views never answering.
    setTimeout(() => this.firstLoad(), 4000);
  }

  private firstLoadDone = false;
  private firstLoad() {
    if (this.firstLoadDone) return;
    this.firstLoadDone = true;
    this.loadData();
    // The company list for the filters walks every page of companies: do it after the records are on screen,
    // not alongside the first requests.
    setTimeout(() => this.loadFiltersData(), 1500);
  }
  onViewsLoaded() { this.firstLoad(); }


  private propApi = inject(CustomPropertyApiService);
  customPropDefs = signal<CustomPropertyDef[]>([]);

  private loadCustomPropertyDefs() {
    this.propApi.getDefinitions('DEAL').subscribe({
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
        if (this.tableData().length > 0) {
          this.loadCustomPropertyValues(this.tableData());
        }
      },
      error: () => {}
    });
  }

  private loadCustomPropertyValues(rows: any[]) {
    if (!rows.length || !this.customPropDefs().length) return;
    this.propApi.getValuesBatch('DEAL', rows.map(r => r.id)).subscribe(byId => {
      const updated = rows.map(r => {
        const map: Record<string, unknown> = {};
        (byId[r.id] ?? []).forEach((v: any) => { map[v.internalName] = v.value; });
        return { ...r, __customProps: map };
      });
      this.tableData.set(updated);
    });
  }

  async loadFiltersData() {
    try {
      let allCompanies: any[] = [];
      let page = 0;
      let totalPages = 1;

      while (page < totalPages) {
        const res = await firstValueFrom(this.companyApi.list({ size: 100, page }));
        allCompanies = allCompanies.concat(res.data.content);
        totalPages = res.data.totalPages;
        page++;
      }

      const companyOptions = allCompanies
        .map(c => ({ label: c.companyName, value: c.id }))
        .sort((a, b) => a.label.localeCompare(b.label));

      this.filterConfigs = this.filterConfigs.map(f => {
        if (f.key === 'companyId') {
          return { ...f, options: companyOptions };
        }
        return f;
      });

      // Load teams for filter
      const teamRes = await firstValueFrom(this.teamApi.getActiveTeamSummaries());
      const teamOptions = (teamRes.data || []).map(t => ({ label: t.name, value: t.id }));
      if (teamOptions.length > 0 && !this.filterConfigs.some(f => f.key === 'teamId')) {
        this.filterConfigs = [
          ...this.filterConfigs,
          { key: 'teamId', label: 'Assigned Team', type: 'select', options: teamOptions }
        ];
      }
    } catch (err) {
      console.error('Failed to load filter options', err);
    }
  }

  // Board view: same list endpoint, filters and saved view as the table, one query per column
  viewMode = signal<ViewMode>(this.savedMode());
  boardReload = signal(0);
  private board = viewChild(BoardViewComponent);
  readonly boardColumns = [...STANDARD_DEAL_STAGES].map(v => ({ value: v as string, label: v as string }));
  boardVisibleColumns = computed(() => {
    const only = this.filterValues()['dealStage'];
    return only ? this.boardColumns.filter(c => c.value === only) : this.boardColumns;
  });
  boardParams = computed(() => {
    const { dealStage: _grouped, ...filters } = this.filterValues();
    return {
      search: this.search(),
      sort: this.sortColumn() + ',' + this.sortDirection(),
      ...(this.activeViewId() ? { viewId: this.activeViewId()! } : {}),
      ...filters
    };
  });
  fetchBoardPage = (p: Record<string, string | number>) => this.api.list(p as any);
  fetchBoardOne = (id: string) => this.api.get(id);
  moveBoardCard = (card: any, to: string) => this.api.update(card.id, { dealStage: to });

  money(amount: number, currency?: string) { return formatCrmCurrency(amount, currency || 'INR'); }
  contactLabel(r: any) {
    const names = (r.contacts || []).map((c: any) => `${c.firstName} ${c.lastName}`);
    return names.length > 2 ? `${names[0]}, ${names[1]} +${names.length - 2}` : names.join(', ');
  }

  private readonly modeKey = 'crm.viewMode.DEAL';
  private savedMode(): ViewMode {
    try { return localStorage.getItem('crm.viewMode.DEAL') === 'board' ? 'board' : 'table'; } catch { return 'table'; }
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
        this.deals.set(res.data.content);

        const flatData = res.data.content.map(d => ({
          ...d,
          companyName: d.companyName || (d as any).company?.companyName || '—',
          formattedAmount: formatCrmCurrency(d.amount, d.currency || 'INR'),
          formattedTopLine: d.topLine != null ? formatCrmCurrency(d.topLine, d.currency || 'INR') : '—',
          formattedBottomLine: d.bottomLine != null ? formatCrmCurrency(d.bottomLine, d.currency || 'INR') : '—',
          contactNames: (d.contacts || []).map(c => `${c.firstName} ${c.lastName}`).join(', ') || '—',
          createdByName: d.createdByName || '—',
          updatedByName: d.updatedByName || '—'
        }));
        this.tableData.set(flatData);

        this.totalElements.set(res.data.totalElements);
        this.totalPages.set(res.data.totalPages);
        this.loading.set(false);
        this.loadCustomPropertyValues(flatData);
      },
      error: (err: HttpErrorResponse) => {
        this.loading.set(false);
        if (quiet) return;
        console.error('Failed to load deals:', err);
        this.error.set('Failed to load deals. Please try again.');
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
    if (!this.firstLoadDone) {
      this.firstLoadDone = true;
      setTimeout(() => this.loadFiltersData(), 1500);
    }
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
    this.selectedDeal.set(undefined);
    this.viewState.set('create');
  }

  openEditById(id: string) {
    const deal = this.deals().find(c => c.id === id);
    if (deal) this.openEdit(deal);
  }

  openDetailsById(id: string) {
    const deal = this.deals().find(c => c.id === id);
    if (deal) this.openDetails(deal);
  }

  openEdit(deal: Deal) {
    // the full deal carries its order, which decides the fields the form locks
    this.api.get(deal.id).subscribe({
      next: r => { this.selectedDeal.set(r.data); this.viewState.set('edit'); },
      error: () => { this.selectedDeal.set(deal); this.viewState.set('edit'); }
    });
  }

  openDetails(deal: Deal) {
    this.router.navigate(['/deals', deal.id]);
  }

  closeModals() {
    this.viewState.set('list');
    this.selectedDeal.set(undefined);
  }

  createDeal(data: any) {
    this.submitting.set(true);
    const { customProperties, ...entityPayload } = data;
    this.api.create(entityPayload).subscribe({
      next: (res) => {
        if (customProperties && Object.keys(customProperties).length > 0) {
          this.propApi.setValues('DEAL', res.data.id, customProperties).subscribe({
            next: () => {
              this.toast.success('Deal created. A draft contract is being made for it.');
              this.submitting.set(false);
              this.closeModals();
              this.loadData();
            },
            error: () => {
              this.toast.success('Deal created, but custom properties could not be saved');
              this.submitting.set(false);
              this.closeModals();
              this.loadData();
            }
          });
        } else {
          this.toast.success('Deal created successfully');
          this.submitting.set(false);
          this.closeModals();
          this.loadData();
        }
      },
      error: (err: HttpErrorResponse) => {
        const errMsg = err.error?.error?.message || err.error?.message || 'Failed to create deal';
        this.toast.error(errMsg);
        this.submitting.set(false);
      }
    });
  }

  updateDeal(data: any) {
    const deal = this.selectedDeal();
    if (!deal) return;

    this.submitting.set(true);
    const { customProperties, ...entityPayload } = data;
    this.api.update(deal.id, entityPayload).subscribe({
      next: () => {
        if (customProperties && Object.keys(customProperties).length > 0) {
          this.propApi.setValues('DEAL', deal.id, customProperties).subscribe({
            next: () => {
              this.toast.success('Deal updated successfully');
              this.submitting.set(false);
              this.closeModals();
              this.refreshAfter(deal.id);
            },
            error: () => {
              this.toast.success('Deal updated, but custom properties could not be saved');
              this.submitting.set(false);
              this.closeModals();
              this.refreshAfter(deal.id);
            }
          });
        } else {
          this.toast.success('Deal updated successfully');
          this.submitting.set(false);
          this.closeModals();
          this.refreshAfter(deal.id);
        }
      },
      error: (err: HttpErrorResponse) => {
        const errMsg = err.error?.error?.message || err.error?.message || 'Failed to update deal';
        this.toast.error(errMsg);
        this.submitting.set(false);
      }
    });
  }

  confirmDeleteById(id: string) {
    const deal = this.deals().find(c => c.id === id);
    if (deal) this.confirmDelete(deal);
  }

  confirmDelete(deal: Deal) {
    this.dealToDelete = deal;
    this.showDeleteConfirm.set(true);
  }

  cancelDelete() {
    this.dealToDelete = undefined;
    this.showDeleteConfirm.set(false);
  }

  deleteDeal() {
    if (!this.dealToDelete) return;
    
    this.submitting.set(true);
    const deletedId = this.dealToDelete.id;
    this.api.delete(this.dealToDelete.id).subscribe({
      next: () => {
        this.toast.success('Deal deleted successfully');
        this.submitting.set(false);
        this.showDeleteConfirm.set(false);
        this.dealToDelete = undefined;
        // If viewing details of the deleted deal, close it
        if (this.viewState() === 'edit') {
          this.closeModals();
        }
        this.refreshAfter(deletedId, true);
      },
      error: (err: HttpErrorResponse) => {
        this.submitting.set(false);
        this.showDeleteConfirm.set(false);
        const errMsg = err.error?.error?.message || err.error?.message || 'Failed to delete deal';
        this.toast.error(errMsg);
      }
    });
  }
}
