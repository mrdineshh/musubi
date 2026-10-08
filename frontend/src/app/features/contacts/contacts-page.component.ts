import { Component, OnInit, inject, signal } from '@angular/core';
import { Router } from '@angular/router';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { HttpErrorResponse } from '@angular/common/http';
import { firstValueFrom, forkJoin, of } from 'rxjs';
import { catchError } from 'rxjs/operators';
import { ContactApiService, Contact, ContactCreateRequest } from '../../core/services/api/contact-api.service';
import { TeamApiService } from '../../core/services/api/team-api.service';
import { ToastService } from '../../core/services/toast.service';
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
    ContactFormComponent, ViewTabsComponent
  ],
  template: `

    <!-- Saved View tabs -->
    <crm-view-tabs
      objectType="CONTACT"
      [loading]="loading()"
      (viewSelected)="onViewSelected($event)">
    </crm-view-tabs>

    <div class="page-header">
      <div>
        <h1 class="page-title">Contacts</h1>
        <p class="page-subtitle">Manage the people you do business with</p>
      </div>
      <div class="page-actions">
        <div class="export-dropdown" style="display: flex; gap: 6px;">

          <button class="btn btn-ghost" (click)="exportToGoogleSheets()" [disabled]="exportingSheets()">
            <svg class="btn-icon-svg" width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"></path><polyline points="14 2 14 8 20 8"></polyline><line x1="8" y1="13" x2="16" y2="13"></line><line x1="8" y1="17" x2="16" y2="17"></line><polyline points="10 9 9 9 8 9"></polyline></svg>
            <span *ngIf="!exportingSheets()">Export to Sheets</span>
            <span *ngIf="exportingSheets()">Exporting...</span>
          </button>
        </div>
        <button class="btn btn-primary" (click)="openCreate()">
          <svg class="btn-icon-svg" width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><line x1="12" y1="5" x2="12" y2="19"></line><line x1="5" y1="12" x2="19" y2="12"></line></svg>
          New Contact
        </button>
      </div>
    </div>

    <!-- Toolbar -->
    <div class="toolbar-container" *ngIf="viewState() === 'list'">
      <div class="crm-toolbar">
        <crm-search-bar [value]="search()" (search)="onSearch($event)"></crm-search-bar>
        
        <button class="btn btn-ghost" (click)="showFilters.set(!showFilters())">
          <svg class="btn-icon-svg" width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polygon points="22 3 2 3 10 12.46 10 19 14 21 14 12.46 22 3"></polygon></svg>
          Filters
        </button>

        <div style="margin-left: auto; display: flex; align-items: center; gap: 6px;">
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
      <ng-container *ngSwitchCase="'list'">
        <crm-loading-state *ngIf="loading()" message="Loading contacts..."></crm-loading-state>
        
        <crm-error-state *ngIf="!loading() && error()" [message]="error()!" (retry)="loadData()"></crm-error-state>

        <ng-container *ngIf="!loading() && !error() && contacts().length === 0">
          <crm-empty-state 
            title="No contacts found" 
            message="Get started by adding a new contact or adjusting your search filters."
            actionLabel="Add Contact"
            (action)="openCreate()">
          </crm-empty-state>
        </ng-container>

        <ng-container *ngIf="!loading() && !error() && contacts().length > 0">
          <crm-data-table
            [rows]="tableData()"
            [columns]="columns"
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

      <!-- Create/Edit View -->
      <div *ngSwitchCase="'create'" class="modal-backdrop">
        <div class="crm-modal-container" style="max-width: 580px; max-height: 90vh; display: flex; flex-direction: column;">
          <div class="crm-modal-header">
            <div class="crm-header-left">
              <div class="crm-type-badge-icon" style="background: #f0fdf4; color: #15803d;">
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2"></path><circle cx="12" cy="7" r="4"></circle></svg>
              </div>
              <div class="crm-header-text-block">
                <div class="crm-modal-main-title">Create Contact</div>
                <div class="crm-modal-main-subtitle">Add contact information and CRM properties</div>
              </div>
            </div>
            <button type="button" class="crm-modal-close-btn" (click)="closeModals()" title="Close">×</button>
          </div>
          <div style="padding: 14px 18px; overflow-y: auto;">
            <crm-contact-form 
              [submitting]="submitting()"
              (save)="createContact($event)" 
              (cancel)="closeModals()">
            </crm-contact-form>
          </div>
        </div>
      </div>

      <div *ngSwitchCase="'edit'" class="modal-backdrop">
        <div class="crm-modal-container" style="max-width: 580px; max-height: 90vh; display: flex; flex-direction: column;">
          <div class="crm-modal-header">
            <div class="crm-header-left">
              <div class="crm-type-badge-icon" style="background: #f0fdf4; color: #15803d;">
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2"></path><circle cx="12" cy="7" r="4"></circle></svg>
              </div>
              <div class="crm-header-text-block">
                <div class="crm-modal-main-title">Edit Contact</div>
                <div class="crm-modal-main-subtitle">Update contact information and CRM properties</div>
              </div>
            </div>
            <button type="button" class="crm-modal-close-btn" (click)="closeModals()" title="Close">×</button>
          </div>
          <div style="padding: 14px 18px; overflow-y: auto;">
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
  `,
  styles: [`
    .table-controls {
      display: flex;
      justify-content: space-between;
      align-items: center;
      gap: 12px;
      margin-bottom: 16px;
      flex-wrap: wrap;
    }

    .search-wrap {
      flex: 1;
      min-width: 240px;
      max-width: 400px;
    }

    .controls-right {
      display: flex;
      align-items: center;
      gap: 8px;
    }

    .filter-toggle-btn {
      position: relative;
    }

    .filter-toggle-btn.active {
      border-color: var(--primary);
      color: var(--primary);
      background: var(--bg-surface-hover);
    }

    .filter-count-badge {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      width: 18px;
      height: 18px;
      background: var(--primary);
      color: #ffffff;
      border-radius: 50%;
      font-size: 10px;
      font-weight: 700;
      margin-left: 4px;
    }

    .modal-backdrop {
      position: fixed;
      top: 0; left: 0; right: 0; bottom: 0;
      background: rgba(15, 23, 42, 0.4);
      display: flex;
      align-items: center;
      justify-content: center;
      z-index: var(--z-modal);
      padding: 10px;
    }

    .modal-card {
      background: var(--bg-surface);
      border-radius: var(--radius-md);
      border: 1px solid var(--border);
      box-shadow: var(--shadow-modal);
      width: 100%;
      max-height: 90vh;
      display: flex;
      flex-direction: column;
      overflow: hidden;
    }

    .modal-card--lg {
      max-width: 520px;
    }

    .modal-header {
      padding: 8px 12px;
      border-bottom: 1px solid var(--border);
      display: flex;
      align-items: center;
      justify-content: space-between;
    }

    .modal-title {
      font-size: 11.5px;
      font-weight: 600;
      margin: 0;
    }

    .modal-body {
      padding: 10px 12px;
      overflow-y: auto;
    }
  `]
})
export class ContactsPageComponent implements OnInit {
  private api = inject(ContactApiService);
  private companyApi = inject(CompanyApiService);
  private teamApi = inject(TeamApiService);
  private toast = inject(ToastService);
  private router = inject(Router);
  private auth = inject(AuthService);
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
  exportingSheets = signal(false);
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
  
  get activeFilterCount(): number {
    return Object.keys(this.filterValues()).length;
  }

  get deleteConfirmMessage(): string {
    return `Are you sure you want to delete ${this.contactToDelete?.firstName || ''} ${this.contactToDelete?.lastName || ''}? This action cannot be undone.`;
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
        return `<a href="mailto:${row.email}">${row.email}</a>`;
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
    { key: 'updatedAt', label: 'Last Modified Date', sortable: true, type: 'date' },
    { key: 'id', label: 'Contact ID' }
  ];

  columns: TableColumn[] = [...this.baseColumns];

  ngOnInit() {
    this.loadCustomPropertyDefs();
    this.loadFiltersData();
    this.loadData();
  }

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
    const calls = rows.map(r =>
      this.propApi.getValues('CONTACT', r.id).pipe(catchError(() => of({ data: [] })))
    );
    forkJoin(calls).subscribe(results => {
      const updated = rows.map((r, i) => {
        const map: Record<string, unknown> = {};
        (results[i].data as any[]).forEach((v: any) => { map[v.internalName] = v.value; });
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

  loadData() {
    this.loading.set(true);
    this.error.set(null);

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
        console.error('Failed to load contacts:', err);
        this.error.set('Failed to load contacts. Please try again.');
        this.loading.set(false);
      }
    });
  }

  onSearch(term: string) {
    this.search.set(term);
    this.page.set(0);
    this.loadData();
  }

  onViewSelected(viewId: string | null) {
    this.activeViewId.set(viewId);
    this.page.set(0);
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
              this.loadData();
            },
            error: () => {
              this.toast.success('Contact updated, but custom properties could not be saved');
              this.submitting.set(false);
              this.closeModals();
              this.loadData();
            }
          });
        } else {
          this.toast.success('Contact updated successfully');
          this.submitting.set(false);
          this.closeModals();
          this.loadData();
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
    this.showDeleteConfirm.set(true);
  }

  cancelDelete() {
    this.contactToDelete = undefined;
    this.showDeleteConfirm.set(false);
  }

  deleteContact() {
    if (!this.contactToDelete) return;
    
    this.submitting.set(true);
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
        this.loadData();
      },
      error: (err: HttpErrorResponse) => {
        this.submitting.set(false);
        this.showDeleteConfirm.set(false);
        if (err.status === 409) {
          this.toast.error('Cannot delete contact. It is associated with one or more deals.');
        } else {
          const errMsg = err.error?.error?.message || err.error?.message || 'Failed to delete contact';
          this.toast.error(errMsg);
        }
      }
    });
  }



  async exportToGoogleSheets() {
    try {
      this.exportingSheets.set(true);
      const token = await this.auth.getGoogleDriveAccessToken();
      this.api.exportToGoogleSheets(token, {
        search: this.search(),
        sort: this.sortColumn() + ',' + this.sortDirection(),
        ...(this.activeViewId() ? { viewId: this.activeViewId()! } : {}),
        ...this.filterValues()
      }).subscribe({
        next: (res) => {
          this.toast.success('Exported to Google Sheets successfully');
          window.open(res.data, '_blank');
          this.exportingSheets.set(false);
        },
        error: (err: HttpErrorResponse) => {
          this.toast.error('Failed to export to Google Sheets');
          this.exportingSheets.set(false);
        }
      });
    } catch (e: any) {
      this.toast.error(e.message || 'Authentication failed');
      this.exportingSheets.set(false);
    }
  }
}
