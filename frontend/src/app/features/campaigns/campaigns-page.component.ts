import { Component, OnInit, inject, signal, ChangeDetectionStrategy } from '@angular/core';
import { CommonModule, DecimalPipe, PercentPipe } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { Router, RouterModule } from '@angular/router';
import { Subject, debounceTime } from 'rxjs';
import { HttpErrorResponse } from '@angular/common/http';
import { CampaignApiService } from '../../core/services/api/campaign-api.service';
import { UserApiService, UserDto } from '../../core/services/api/user-api.service';
import { RbacService } from '../../core/auth/rbac.service';
import {
  CAMPAIGN_STATUSES,
  CAMPAIGN_STATUS_LABELS,
  Campaign,
  CampaignRequest,
  CampaignStatus,
  CampaignSummary,
  campaignStatusBadgeClass
} from './models/campaign.model';
import { CampaignFormComponent } from './components/campaign-form/campaign-form.component';
import { ConfirmationDialogComponent } from '../../shared/components/confirmation-dialog/confirmation-dialog.component';
import { PaginationComponent } from '../../shared/components/pagination/pagination.component';
import { ToastService } from '../../core/services/toast.service';
import { CrmDatePipe } from '../../shared/pipes/crm-date.pipe';

@Component({
  selector: 'crm-campaigns-page',
  standalone: true,
  imports: [
    CommonModule,
    FormsModule,
    RouterModule,
    CrmDatePipe,
    DecimalPipe,
    PercentPipe,
    CampaignFormComponent,
    ConfirmationDialogComponent,
    PaginationComponent
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="page-container">

      <div class="page-header">
        <div>
          <h1 class="page-title">Campaigns</h1>
          <p class="page-subtitle">Plan email campaigns, build their audience and track engagement</p>
        </div>
        <div class="page-actions">
          <button class="btn btn-primary" *ngIf="rbac.can('campaign.create')" (click)="openCreateModal()" id="btn-create-campaign">
            <svg class="btn-icon-svg" width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5">
              <line x1="12" y1="5" x2="12" y2="19"></line>
              <line x1="5" y1="12" x2="19" y2="12"></line>
            </svg>
            <span>Create Campaign</span>
          </button>
        </div>
      </div>

      <div class="summary-cards-grid">
        <div class="summary-card">
          <span class="summary-label">Total Campaigns</span>
          <div class="summary-value">{{ summary()?.totalCampaigns ?? '—' }}</div>
          <div class="summary-meta">All statuses</div>
        </div>
        <div class="summary-card">
          <span class="summary-label">Active Campaigns</span>
          <div class="summary-value">{{ summary()?.activeCampaigns ?? '—' }}</div>
          <div class="summary-meta">Currently running</div>
        </div>
        <div class="summary-card">
          <span class="summary-label">Contacts in Campaigns</span>
          <div class="summary-value">{{ summary() ? (summary()!.contactsInCampaigns | number) : '—' }}</div>
          <div class="summary-meta">Unique contacts across all audiences</div>
        </div>
      </div>

      <div class="filter-panel" style="margin-bottom: 8px;">
        <div class="search-bar" style="width: 220px;">
          <svg class="search-icon" width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
            <circle cx="11" cy="11" r="8"></circle>
            <line x1="21" y1="21" x2="16.65" y2="16.65"></line>
          </svg>
          <input
            type="text"
            class="input search-input"
            placeholder="Search campaigns..."
            [(ngModel)]="searchQuery"
            (ngModelChange)="search$.next($event)"
          />
          <button *ngIf="searchQuery" class="search-clear" (click)="searchQuery = ''; applyFilters()">✕</button>
        </div>

        <div class="filter-group">
          <label class="filter-label">Status:</label>
          <select class="input filter-select" [(ngModel)]="statusFilter" (change)="applyFilters()">
            <option value="">All Statuses</option>
            <option *ngFor="let s of statuses" [value]="s">{{ statusLabels[s] }}</option>
          </select>
        </div>

        <div class="filter-group" *ngIf="users().length">
          <label class="filter-label">Owner:</label>
          <select class="input filter-select" [(ngModel)]="ownerFilter" (change)="applyFilters()">
            <option value="">All Owners</option>
            <option *ngFor="let u of users()" [value]="u.id">{{ u.name }}</option>
          </select>
        </div>

        <button *ngIf="hasActiveFilters()" class="btn btn-ghost btn-sm" (click)="clearFilters()" style="margin-left: auto;">
          Clear Filters
        </button>
      </div>

      <div class="table-wrapper">
        <table class="crm-table">
          <thead>
            <tr>
              <th>Campaign</th>
              <th>Status</th>
              <th>Owner</th>
              <th>Dates</th>
              <th style="text-align: right;">Audience</th>
              <th style="text-align: right;">Emails</th>
              <th style="text-align: right;">Open Rate</th>
              <th style="text-align: right;">Click Rate</th>
              <th style="text-align: right;">Replies</th>
              <th class="col-actions">Actions</th>
            </tr>
          </thead>
          <tbody>
            <tr *ngFor="let item of campaigns()" class="clickable" (click)="navigateToDetail(item.id)">
              <td>
                <div style="display: flex; flex-direction: column; gap: 1px;">
                  <span style="font-weight: 600; color: var(--text-primary);">{{ item.name }}</span>
                  <span *ngIf="item.goal" style="font-size: 8.5px; color: var(--text-muted); max-width: 280px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis;">
                    {{ item.goal }}
                  </span>
                </div>
              </td>
              <td>
                <span class="status-badge" [ngClass]="badgeClass(item.status)">
                  <span class="status-dot"></span>
                  {{ statusLabels[item.status] }}
                </span>
              </td>
              <td><span style="font-size: 9.5px; font-weight: 500;">{{ item.ownerName }}</span></td>
              <td>
                <span style="font-size: 9px; color: var(--text-secondary);">
                  <ng-container *ngIf="item.startDate || item.endDate; else noDates">
                    {{ item.startDate ? (item.startDate | crmDate) : '—' }} &ndash; {{ item.endDate ? (item.endDate | crmDate) : '—' }}
                  </ng-container>
                  <ng-template #noDates>—</ng-template>
                </span>
              </td>
              <td style="text-align: right;"><span class="num-cell">{{ item.contactCount | number }}</span></td>
              <td style="text-align: right;"><span class="num-cell">{{ item.emailCount | number }}</span></td>
              <td style="text-align: right;"><span class="num-cell">{{ item.openRate === null ? '—' : (item.openRate | percent:'1.0-1') }}</span></td>
              <td style="text-align: right;"><span class="num-cell">{{ item.clickRate === null ? '—' : (item.clickRate | percent:'1.0-1') }}</span></td>
              <td style="text-align: right;"><span class="num-cell">{{ item.replyCount === null ? '—' : item.replyCount }}</span></td>
              <td class="col-actions" (click)="$event.stopPropagation()">
                <button class="btn-icon" *ngIf="item.canEdit" (click)="openEditModal(item)" title="Edit Campaign">
                  <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                    <path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"></path>
                    <path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z"></path>
                  </svg>
                </button>
                <button class="btn-icon btn-delete" *ngIf="item.canDelete" (click)="itemToDelete = item" title="Delete Campaign">
                  <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                    <polyline points="3 6 5 6 21 6"></polyline>
                    <path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"></path>
                  </svg>
                </button>
              </td>
            </tr>

            <tr *ngIf="loading()">
              <td colspan="10" style="padding: 24px; text-align: center; color: var(--text-muted);">Loading campaigns…</td>
            </tr>

            <tr *ngIf="!loading() && campaigns().length === 0">
              <td colspan="10" style="padding: 24px; text-align: center;">
                <div class="state-container" style="border: none; margin: 0;">
                  <h3 class="state-title">{{ loadError() ? 'Could not load campaigns' : 'No campaigns found' }}</h3>
                  <p class="state-text">
                    {{ loadError() ? 'Please try again in a moment.' : (hasActiveFilters() ? 'Adjust your search or filters.' : 'Create your first email campaign.') }}
                  </p>
                  <button *ngIf="!loadError() && !hasActiveFilters() && rbac.can('campaign.create')" class="btn btn-primary btn-sm" (click)="openCreateModal()">+ Create Campaign</button>
                  <button *ngIf="loadError()" class="btn btn-secondary btn-sm" (click)="load()">Retry</button>
                </div>
              </td>
            </tr>
          </tbody>
        </table>
      </div>

      <crm-pagination
        [page]="page()"
        [size]="size"
        [totalElements]="totalElements()"
        [totalPages]="totalPages()"
        (pageChange)="onPageChange($event)">
      </crm-pagination>

      <div class="crm-modal-backdrop" *ngIf="showModal" (click)="closeModal()">
        <div class="crm-modal-container crm-modal-container--md" (click)="$event.stopPropagation()">
          <div class="crm-modal-header">
            <div class="crm-modal-header-left">
              <div class="crm-modal-header-text">
                <h3 class="crm-modal-title">{{ editingItem ? 'Edit Campaign' : 'Create Campaign' }}</h3>
                <p class="crm-modal-subtitle">
                  {{ editingItem ? 'Update the campaign definition' : 'Define the campaign; add its audience and emails next' }}
                </p>
              </div>
            </div>
            <button class="crm-modal-close-btn" (click)="closeModal()" aria-label="Close">✕</button>
          </div>

          <div class="crm-modal-body">
            <crm-campaign-form
              [initialData]="editingItem || undefined"
              [isEditMode]="!!editingItem"
              [submitting]="saving()"
              (save)="handleSave($event)"
              (cancel)="closeModal()">
            </crm-campaign-form>
          </div>
        </div>
      </div>

      <crm-confirmation-dialog
        *ngIf="itemToDelete"
        title="Delete Campaign"
        [message]="'Delete \\'' + itemToDelete.name + '\\'? Its audience and emails will be removed too. This cannot be undone.'"
        confirmText="Delete Campaign"
        confirmTheme="danger"
        (confirm)="executeDelete()"
        (cancel)="itemToDelete = null">
      </crm-confirmation-dialog>

    </div>
  `,
  styles: [`
    .summary-cards-grid { display: grid; grid-template-columns: repeat(3, 1fr); gap: 8px; margin-bottom: 8px; }
    @media (max-width: 700px) { .summary-cards-grid { grid-template-columns: 1fr; } }
    .summary-card {
      background: #ffffff; border: 1px solid #e2e8f0; border-radius: 8px; padding: 8px 12px;
      display: flex; flex-direction: column; gap: 2px; box-shadow: 0 1px 2px rgba(15, 23, 42, 0.04);
    }
    .summary-label { font-size: 9px; font-weight: 600; text-transform: uppercase; letter-spacing: 0.04em; color: #64748b; }
    .summary-value { font-size: 16px; font-weight: 750; color: #090d16; line-height: 1.2; }
    .summary-meta { font-size: 8.5px; color: #94a3b8; }
    .num-cell { font-size: 9.5px; font-weight: 600; color: var(--text-primary); }
  `]
})
export class CampaignsPageComponent implements OnInit {
  private api = inject(CampaignApiService);
  private userApi = inject(UserApiService);
  private router = inject(Router);
  private toast = inject(ToastService);
  rbac = inject(RbacService);

  readonly statuses = CAMPAIGN_STATUSES;
  readonly statusLabels = CAMPAIGN_STATUS_LABELS;
  readonly size = 25;

  campaigns = signal<Campaign[]>([]);
  summary = signal<CampaignSummary | null>(null);
  users = signal<UserDto[]>([]);
  page = signal(0);
  totalElements = signal(0);
  totalPages = signal(0);
  loading = signal(false);
  loadError = signal(false);
  saving = signal(false);

  searchQuery = '';
  statusFilter: CampaignStatus | '' = '';
  ownerFilter = '';
  search$ = new Subject<string>();

  showModal = false;
  editingItem: Campaign | null = null;
  itemToDelete: Campaign | null = null;

  constructor() {
    this.search$.pipe(debounceTime(300)).subscribe(() => this.applyFilters());
  }

  ngOnInit(): void {
    this.load();
    this.loadSummary();
    this.userApi.listActive().subscribe({ next: res => this.users.set(res.data), error: () => {} });
  }

  load(): void {
    this.loading.set(true);
    this.loadError.set(false);
    this.api.list({
      page: this.page(),
      size: this.size,
      search: this.searchQuery.trim(),
      status: this.statusFilter,
      ownerId: this.ownerFilter
    }).subscribe({
      next: res => {
        this.campaigns.set(res.data.content);
        this.totalElements.set(res.data.totalElements);
        this.totalPages.set(res.data.totalPages);
        this.loading.set(false);
      },
      error: () => {
        this.campaigns.set([]);
        this.loading.set(false);
        this.loadError.set(true);
      }
    });
  }

  private loadSummary(): void {
    this.api.summary().subscribe({ next: res => this.summary.set(res.data), error: () => {} });
  }

  applyFilters(): void {
    this.page.set(0);
    this.load();
  }

  onPageChange(page: number): void {
    this.page.set(page);
    this.load();
  }

  hasActiveFilters(): boolean {
    return !!this.searchQuery.trim() || !!this.statusFilter || !!this.ownerFilter;
  }

  clearFilters(): void {
    this.searchQuery = '';
    this.statusFilter = '';
    this.ownerFilter = '';
    this.applyFilters();
  }

  badgeClass(status: CampaignStatus): string {
    return campaignStatusBadgeClass(status);
  }

  navigateToDetail(id: string): void {
    this.router.navigate(['/campaigns', id]);
  }

  openCreateModal(): void {
    this.editingItem = null;
    this.showModal = true;
  }

  openEditModal(item: Campaign): void {
    this.editingItem = { ...item };
    this.showModal = true;
  }

  closeModal(): void {
    this.showModal = false;
    this.editingItem = null;
  }

  handleSave(data: CampaignRequest): void {
    this.saving.set(true);
    const editing = this.editingItem;
    const request = editing ? this.api.update(editing.id, data) : this.api.create(data);
    request.subscribe({
      next: res => {
        this.saving.set(false);
        this.closeModal();
        if (editing) {
          this.toast.success('Campaign updated successfully');
          this.load();
          this.loadSummary();
        } else {
          this.toast.success('Campaign created. Add its audience and emails next.');
          this.router.navigate(['/campaigns', res.data.id]);
        }
      },
      error: (err: HttpErrorResponse) => {
        this.saving.set(false);
        this.toast.error(err.error?.error?.message ?? 'Could not save the campaign');
      }
    });
  }

  executeDelete(): void {
    const item = this.itemToDelete;
    if (!item) return;
    this.api.delete(item.id).subscribe({
      next: () => {
        this.toast.success('Campaign deleted');
        this.itemToDelete = null;
        this.load();
        this.loadSummary();
      },
      error: (err: HttpErrorResponse) => {
        this.itemToDelete = null;
        this.toast.error(err.error?.error?.message ?? 'Could not delete the campaign');
      }
    });
  }
}
