import { Component, OnInit, computed, inject, signal, viewChild } from '@angular/core';
import { ActivatedRoute, Router } from '@angular/router';
import { takeCreateFlag } from '../../core/utils/create-flag';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { HttpErrorResponse } from '@angular/common/http';
import { firstValueFrom } from 'rxjs';
import { ContactApiService, Contact, ContactCampaignImpact, ContactCreateRequest } from '../../core/services/api/contact-api.service';
import { deleteContactMessage } from '../../shared/utils/contact-delete.utils';
import { UserApiService } from '../../core/services/api/user-api.service';
import { TeamApiService } from '../../core/services/api/team-api.service';
import { ToastService } from '../../core/services/toast.service';
import { RbacService } from '../../core/auth/rbac.service';
import { CompanyApiService } from '../../core/services/api/company-api.service';
import { AuthService } from '../../core/auth/auth.service';
import { CustomPropertyApiService, CustomPropertyDef } from '../../core/services/api/custom-property-api.service';
import { ViewTabsComponent } from '../../shared/components/view-tabs/view-tabs.component';

// Shared Components
import { DataTableComponent, TableColumn } from '../../shared/components/data-table/data-table.component';
import { SearchBarComponent } from '../../shared/components/search-bar/search-bar.component';
import { PaginationComponent } from '../../shared/components/pagination/pagination.component';
import { ConfirmationDialogComponent } from '../../shared/components/confirmation-dialog/confirmation-dialog.component';
import { LoadingStateComponent, EmptyStateComponent, ErrorStateComponent } from '../../shared/components/states/states.component';

import { FilterPanelComponent, FilterConfig } from '../../shared/components/filter-panel/filter-panel.component';

import { ContactFormComponent } from './components/contact-form/contact-form.component';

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

function getLeadStatusBadgeClass(status?: string): string {
  if (!status) return 'badge-gray';
  switch (status.toLowerCase()) {
    case 'in progress':
    case 'connected':
    case 'high engagement':
      return 'badge-green';
    case 'low engagement':
    case 're-marketing':
    case 'remarketing':
      return 'badge-amber';
    case 'unqualified drop':
    case 'unqualified':
      return 'badge-gray';
    case 'new':
      return 'badge-green';
    default:
      return 'badge-gray';
  }
}

@Component({
  selector: 'crm-contacts-page',
  standalone: true,
  imports: [
    CommonModule,
    FormsModule,
    DataTableComponent, SearchBarComponent, PaginationComponent, ConfirmationDialogComponent,
    LoadingStateComponent, EmptyStateComponent, ErrorStateComponent, FilterPanelComponent,
    ContactFormComponent, ViewTabsComponent,
    BoardViewComponent, ViewModeToggleComponent, ColumnPickerComponent
  ],
  template: `

    <!-- Saved View tabs -->
    <crm-view-tabs
      objectType="CONTACT"
      [loading]="loading()"
      (viewSelected)="onViewSelected($event)"
      (viewsLoaded)="onViewsLoaded()">
    </crm-view-tabs>

    <div class="page-header">
      <div>
        <h1 class="page-title">Contacts</h1>
        <p class="page-subtitle">Manage the people you do business with</p>
      </div>
      <div class="page-actions">
        <button class="btn btn-primary" *ngIf="rbac.can('contact.create')" (click)="openCreate()">
          <svg class="btn-icon-svg" width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><line x1="12" y1="5" x2="12" y2="19"></line><line x1="5" y1="12" x2="19" y2="12"></line></svg>
          New Contact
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
          <crm-column-picker *ngIf="viewMode() === 'table'" storageKey="contacts" [columns]="columns" (hiddenChange)="hiddenCols.set($event)"></crm-column-picker>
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
        <crm-loading-state *ngIf="loading()" message="Loading contacts..."></crm-loading-state>
        
        <crm-error-state *ngIf="!loading() && error()" [message]="error()!" (retry)="loadData()"></crm-error-state>

        <ng-container *ngIf="!loading() && !error() && contacts().length === 0">
          <crm-empty-state 
            title="No contacts found" 
            message="Get started by adding a new contact or adjusting your search filters."
            [actionLabel]="rbac.can('contact.create') ? 'Add Contact' : ''"
            (action)="openCreate()">
          </crm-empty-state>
        </ng-container>

        <ng-container *ngIf="!loading() && !error() && contacts().length > 0">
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
        groupKey="lifecycleStage"
        emptyValue="__none__"
        [params]="boardParams()"
        [reloadKey]="boardReload()"
        [fetchPage]="fetchBoardPage"
        [fetchOne]="fetchBoardOne"
        [moveCard]="moveBoardCard"
        [movable]="rbac.can('contact.edit')"
        (open)="openDetails($event)"
        (edit)="openEdit($event)"
        (remove)="confirmDelete($event)">
        <ng-template #card let-r>
          <div class="bc-title">{{ r.firstName }} {{ r.lastName }}</div>
          <div class="bc-line" *ngIf="r.jobTitle">{{ r.jobTitle }}</div>
          <div class="bc-line" *ngIf="r.companyName || r.company?.companyName">{{ r.companyName || r.company?.companyName }}</div>
          <div class="bc-line bc-muted" *ngIf="r.email">{{ r.email }}</div>
          <div class="bc-line bc-muted" *ngIf="r.leadStatus">Lead: {{ r.leadStatus }}</div>
          <div class="bc-line bc-muted">{{ r.owner?.name || 'Unassigned' }}<ng-container *ngIf="r.assignedTeam"> · {{ r.assignedTeam.name }}</ng-container></div>
        </ng-template>
      </crm-board-view>

      <!-- Create/Edit View -->
      <div *ngIf="viewState() === 'create'" class="modal-backdrop">
        <div class="crm-modal-container rf-modal">
          <div class="crm-modal-header">
            <div class="crm-header-left">
              <div class="crm-type-badge-icon" style="background: var(--bg-surface-subtle); color: var(--brand-text);">
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2"></path><circle cx="12" cy="7" r="4"></circle></svg>
              </div>
              <div class="crm-header-text-block">
                <div class="crm-modal-main-title">Create Contact</div>
                <div class="crm-modal-main-subtitle">Add contact information and CRM properties</div>
              </div>
            </div>
            <button type="button" class="crm-modal-close-btn" (click)="closeModals()" title="Close">×</button>
          </div>
          <div class="rf-modal-body">
            <crm-contact-form 
              [submitting]="submitting()"
              (save)="createContact($event)" 
              (cancel)="closeModals()">
            </crm-contact-form>
          </div>
        </div>
      </div>

      <div *ngIf="viewState() === 'edit'" class="modal-backdrop">
        <div class="crm-modal-container rf-modal">
          <div class="crm-modal-header">
            <div class="crm-header-left">
              <div class="crm-type-badge-icon" style="background: var(--bg-surface-subtle); color: var(--brand-text);">
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2"></path><circle cx="12" cy="7" r="4"></circle></svg>
              </div>
              <div class="crm-header-text-block">
                <div class="crm-modal-main-title">Edit Contact</div>
                <div class="crm-modal-main-subtitle">Update contact information and CRM properties</div>
              </div>
            </div>
            <button type="button" class="crm-modal-close-btn" (click)="closeModals()" title="Close">×</button>
          </div>
          <div class="rf-modal-body">
            <crm-contact-form 
              [initialData]="selectedContact()"
              [submitting]="submitting()"
              (save)="updateContact($event)" 
              (cancel)="closeModals()">
            </crm-contact-form>
          </div>
        </div>
      </div>

    </div>

    <!-- Delete Confirmation -->
    <crm-confirmation-dialog
      *ngIf="showDeleteConfirm()"
      title="Delete Contact"
      [message]="deleteConfirmMessage"
      confirmText="Delete"
      confirmTheme="danger"
      [loading]="submitting()"
      (confirm)="deleteContact()"
      (cancel)="cancelDelete()">
    </crm-confirmation-dialog>
  `})
export class ContactsPageComponent implements OnInit {
  private api = inject(ContactApiService);
  private companyApi = inject(CompanyApiService);
  private teamApi = inject(TeamApiService);
  private userApi = inject(UserApiService);
  private toast = inject(ToastService);
  private router = inject(Router);
  private route = inject(ActivatedRoute);
  private auth = inject(AuthService);
  readonly rbac = inject(RbacService);
  private propApi = inject(CustomPropertyApiService);

  // State
  contacts = signal<Contact[]>([]);
  tableData = signal<any[]>([]); // flattened data for table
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
  selectedContact = signal<Contact | undefined>(undefined);
  
  showCreateModal = signal(false);
  showEditModal = signal(false);
  contactToEdit?: Contact;
  
  // Delete State
  showDeleteConfirm = signal(false);
  contactToDelete?: Contact;

  // Filter State
  showFilters = signal(false);
  filterValues = signal<Record<string, string>>({});
  filterCount = computed(() => Object.keys(this.filterValues()).length);
  
  get activeFilterCount(): number {
    return Object.keys(this.filterValues()).length;
  }

  deleteImpact: ContactCampaignImpact | null = null;

  get deleteConfirmMessage(): string {
    return deleteContactMessage(
      `${this.contactToDelete?.firstName || ''} ${this.contactToDelete?.lastName || ''}`, this.deleteImpact);
  }
  
  filterConfigs: FilterConfig[] = [
    { key: 'companyId', label: 'Company', type: 'select', options: [] },
    { key: 'lifecycleStage', label: 'Lifecycle Stage', type: 'select', options: [
      { label: 'New', value: 'New' },
      { label: 'Marketing Qualified', value: 'Marketing Qualified' },
      { label: 'Sales Qualified', value: 'Sales Qualified' },
      { label: 'Opportunity', value: 'Opportunity' },
      { label: 'Customer', value: 'Customer' }
    ]},
    { key: 'leadStatus', label: 'Lead Status', type: 'select', options: [
      { label: 'New', value: 'New' },
      { label: 'In progress', value: 'In progress' },
      { label: 'Connected', value: 'Connected' },
      { label: 'Low engagement', value: 'Low engagement' },
      { label: 'High engagement', value: 'High engagement' },
      { label: 'Re-Marketing', value: 'Re-Marketing' },
      { label: 'Unqualified drop', value: 'Unqualified drop' }
    ]}
  ];

  private baseColumns: TableColumn[] = [
    { key: 'firstName', label: 'First Name' },
    { key: 'lastName', label: 'Last Name' },
    {
      key: 'email',
      label: 'Email',
      render: (row: any) => {
        if (!row.email) return '—';
        return `<span>${row.email}</span>`;
      }
    },
    { key: 'phone', label: 'Phone' },
    { key: 'mobilePhone', label: 'Mobile Phone' },
    { key: 'jobTitle', label: 'Job Title' },
    { key: 'companyName', label: 'Company' },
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
      key: 'lifecycleStage',
      label: 'Lifecycle Stage',
      render: (row: any) => {
        const val = row.lifecycleStage || '—';
        const badgeCls = getLifecycleBadgeClass(val);
        return `<span class="status-badge ${badgeCls}">${val}</span>`;
      }
    },
    {
      key: 'leadStatus',
      label: 'Lead Status',
      render: (row: any) => {
        const val = row.leadStatus || '—';
        const badgeCls = getLeadStatusBadgeClass(val);
        return `<span class="status-badge ${badgeCls}">${val}</span>`;
      }
    },
    { key: 'address', label: 'Address' },
    { key: 'city', label: 'City' },
    { key: 'stateRegion', label: 'State/Region' },
    { key: 'countryRegion', label: 'Country/Region' },
    { key: 'postalCode', label: 'Postal Code' },
    { key: 'timeZone', label: 'Time Zone' },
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
    onLiveChanges(this.live.watch(c => c.type === 'CONTACT' && c.kind === 'RECORD'), batch => {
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
    if (takeCreateFlag(this.route, this.router) && this.rbac.can('contact.create')) this.openCreate();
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


  customPropDefs = signal<CustomPropertyDef[]>([]);

  private loadCustomPropertyDefs() {
    this.propApi.getDefinitions('CONTACT').subscribe({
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
    this.propApi.getValuesBatch('CONTACT', rows.map(r => r.id)).subscribe(byId => {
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

  private readonly modeKey = 'crm.viewMode.CONTACT';
  private savedMode(): ViewMode {
    try { return localStorage.getItem('crm.viewMode.CONTACT') === 'board' ? 'board' : 'table'; } catch { return 'table'; }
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
        this.contacts.set(res.data.content);

        const flatData = res.data.content.map(c => ({
          ...c,
          name: c.firstName + ' ' + c.lastName,
          companyName: (c as any).company?.companyName || (c as any).companyName || '—',
          createdByName: c.createdByName || '—',
          updatedByName: c.updatedByName || '—'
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
        console.error('Failed to load contacts:', err);
        this.error.set('Failed to load contacts. Please try again.');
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
    this.selectedContact.set(undefined);
    this.viewState.set('create');
  }

  openEditById(id: string) {
    const contact = this.contacts().find(c => c.id === id);
    if (contact) this.openEdit(contact);
  }

  openDetailsById(id: string) {
    this.router.navigate(['/contacts', id]);
  }

  openDetails(contact: Contact) {
    this.router.navigate(['/contacts', contact.id]);
  }

  openEdit(contact: Contact) {
    this.selectedContact.set(contact);
    this.viewState.set('edit');
  }

  closeModals() {
    this.viewState.set('list');
    this.selectedContact.set(undefined);
  }

  createContact(data: any) {
    this.submitting.set(true);
    const { customProperties, ...entityPayload } = data;
    this.api.create(entityPayload).subscribe({
      next: (res) => {
        if (customProperties && Object.keys(customProperties).length > 0) {
          this.propApi.setValues('CONTACT', res.data.id, customProperties).subscribe({
            next: () => {
              this.toast.success('Contact created successfully');
              this.submitting.set(false);
              this.closeModals();
              this.loadData();
            },
            error: () => {
              this.toast.success('Contact created, but custom properties could not be saved');
              this.submitting.set(false);
              this.closeModals();
              this.loadData();
            }
          });
        } else {
          this.toast.success('Contact created successfully');
          this.submitting.set(false);
          this.closeModals();
          this.loadData();
        }
      },
      error: (err: HttpErrorResponse) => {
        const errMsg = err.error?.error?.message || err.error?.message || 'Failed to create contact';
        this.toast.error(errMsg);
        this.submitting.set(false);
      }
    });
  }

  updateContact(data: any) {
    const contact = this.selectedContact();
    if (!contact) return;

    this.submitting.set(true);
    const { customProperties, ...entityPayload } = data;
    this.api.update(contact.id, entityPayload).subscribe({
      next: () => {
        if (customProperties && Object.keys(customProperties).length > 0) {
          this.propApi.setValues('CONTACT', contact.id, customProperties).subscribe({
            next: () => {
              this.toast.success('Contact updated successfully');
              this.submitting.set(false);
              this.closeModals();
              this.refreshAfter(contact.id);
            },
            error: () => {
              this.toast.success('Contact updated, but custom properties could not be saved');
              this.submitting.set(false);
              this.closeModals();
              this.refreshAfter(contact.id);
            }
          });
        } else {
          this.toast.success('Contact updated successfully');
          this.submitting.set(false);
          this.closeModals();
          this.refreshAfter(contact.id);
        }
      },
      error: (err: HttpErrorResponse) => {
        const errMsg = err.error?.error?.message || err.error?.message || 'Failed to update contact';
        this.toast.error(errMsg);
        this.submitting.set(false);
      }
    });
  }

  confirmDeleteById(id: string) {
    const contact = this.contacts().find(c => c.id === id);
    if (contact) this.confirmDelete(contact);
  }

  confirmDelete(contact: Contact) {
    this.contactToDelete = contact;
    this.deleteImpact = null;
    // Ask which campaigns the contact is in first, so the warning is on screen before they can confirm.
    this.api.campaignImpact(contact.id).subscribe({
      next: r => { this.deleteImpact = r.data; this.showDeleteConfirm.set(true); },
      error: () => this.showDeleteConfirm.set(true)
    });
  }

  cancelDelete() {
    this.contactToDelete = undefined;
    this.deleteImpact = null;
    this.showDeleteConfirm.set(false);
  }

  deleteContact() {
    if (!this.contactToDelete) return;
    
    this.submitting.set(true);
    const deletedId = this.contactToDelete.id;
    this.api.delete(this.contactToDelete.id).subscribe({
      next: () => {
        this.toast.success('Contact deleted successfully');
        this.submitting.set(false);
        this.showDeleteConfirm.set(false);
        this.contactToDelete = undefined;
        // If viewing details of the deleted contact, close it
        if (this.viewState() === 'edit') {
          this.closeModals();
        }
        this.refreshAfter(deletedId, true);
      },
      error: (err: HttpErrorResponse) => {
        this.submitting.set(false);
        this.showDeleteConfirm.set(false);
        // The server says exactly why (e.g. the contracts or deals that still use it).
        this.toast.error(err, 'Failed to delete contact');
      }
    });
  }
}
