import { Component, OnInit, inject, signal, computed, ChangeDetectionStrategy } from '@angular/core';
import { CommonModule, CurrencyPipe, DatePipe } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { Router, RouterModule } from '@angular/router';
import { CampaignMockService } from './services/campaign-mock.service';
import { Campaign, CampaignFilter, CampaignStatus, CampaignType } from './models/campaign.model';
import { CampaignFormComponent } from './components/campaign-form/campaign-form.component';
import { ConfirmationDialogComponent } from '../../shared/components/confirmation-dialog/confirmation-dialog.component';
import { ToastService } from '../../core/services/toast.service';

function getCampaignStatusBadgeClass(status: CampaignStatus): string {
  switch (status) {
    case 'Active':
      return 'badge-green';
    case 'Scheduled':
      return 'badge-blue';
    case 'Completed':
      return 'badge-gray';
    case 'Paused':
      return 'badge-amber';
    case 'Draft':
    case 'Archived':
    default:
      return 'badge-gray';
  }
}

import { CrmDatePipe } from '../../shared/pipes/crm-date.pipe';
import { CrmCurrencyPipe } from '../../shared/pipes/crm-currency.pipe';

@Component({
  selector: 'crm-campaigns-page',
  standalone: true,
  imports: [
    CommonModule,
    FormsModule,
    RouterModule,
    CrmCurrencyPipe,
    CrmDatePipe,
    CampaignFormComponent,
    ConfirmationDialogComponent
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="page-container">
      
      <!-- ── Page Header ────────────────────────────────────────────────────── -->
      <div class="page-header">
        <div>
          <h1 class="page-title">Campaigns</h1>
          <p class="page-subtitle">Manage marketing campaigns and track their performance</p>
        </div>
        <div class="page-actions">
          <button class="btn btn-primary" (click)="openCreateModal()" id="btn-create-campaign">
            <svg class="btn-icon-svg" width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5">
              <line x1="12" y1="5" x2="12" y2="19"></line>
              <line x1="5" y1="12" x2="19" y2="12"></line>
            </svg>
            <span>Create Campaign</span>
          </button>
        </div>
      </div>

      <!-- ── Summary KPI Metrics Bar ────────────────────────────────────────── -->
      <div class="summary-cards-grid">
        <div class="summary-card">
          <div class="summary-card-header">
            <span class="summary-label">Total Campaigns</span>
            <div class="summary-icon-box" style="background:#edf6f0; color:#1e593a;">
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                <polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2"></polygon>
              </svg>
            </div>
          </div>
          <div class="summary-value">{{ campaignService.summaryMetrics().totalCampaigns }}</div>
          <div class="summary-meta">Across all channels</div>
        </div>

        <div class="summary-card">
          <div class="summary-card-header">
            <span class="summary-label">Active Campaigns</span>
            <div class="summary-icon-box" style="background:#ecfdf5; color:#059669;">
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                <circle cx="12" cy="12" r="10"></circle>
                <polygon points="10 8 16 12 10 16 10 8"></polygon>
              </svg>
            </div>
          </div>
          <div class="summary-value">{{ campaignService.summaryMetrics().activeCampaigns }}</div>
          <div class="summary-meta">In flight &amp; tracking</div>
        </div>

        <div class="summary-card">
          <div class="summary-card-header">
            <span class="summary-label">Contacts Reached</span>
            <div class="summary-icon-box" style="background:#eff6ff; color:#2563eb;">
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                <path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"></path>
                <circle cx="9" cy="7" r="4"></circle>
                <path d="M23 21v-2a4 4 0 0 0-3-3.87"></path>
                <path d="M16 3.13a4 4 0 0 1 0 7.75"></path>
              </svg>
            </div>
          </div>
          <div class="summary-value">{{ campaignService.summaryMetrics().contactsReached | number }}</div>
          <div class="summary-meta">Total audience touchpoints</div>
        </div>

        <div class="summary-card">
          <div class="summary-card-header">
            <span class="summary-label">Pipeline Generated</span>
            <div class="summary-icon-box" style="background:#fef3c7; color:#d97706;">
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                <line x1="12" y1="1" x2="12" y2="23"></line>
                <path d="M17 5H9.5a3.5 3.5 0 0 0 0 7h5a3.5 3.5 0 0 1 0 7H6"></path>
              </svg>
            </div>
          </div>
          <div class="summary-value">₹{{ (campaignService.summaryMetrics().pipelineGenerated / 100000) | number:'1.1-1' }}L</div>
          <div class="summary-meta">Attributed deal revenue</div>
        </div>
      </div>

      <!-- ── Search & Filter Toolbar ────────────────────────────────────────── -->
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
            (ngModelChange)="onFilterChange()"
          />
          <button *ngIf="searchQuery" class="search-clear" (click)="searchQuery = ''; onFilterChange()">✕</button>
        </div>

        <div class="filter-group">
          <label class="filter-label">Status:</label>
          <select class="input filter-select" [(ngModel)]="statusFilter" (change)="onFilterChange()">
            <option value="ALL">All Statuses</option>
            <option value="Active">Active</option>
            <option value="Scheduled">Scheduled</option>
            <option value="Draft">Draft</option>
            <option value="Paused">Paused</option>
            <option value="Completed">Completed</option>
            <option value="Archived">Archived</option>
          </select>
        </div>

        <div class="filter-group">
          <label class="filter-label">Type:</label>
          <select class="input filter-select" [(ngModel)]="typeFilter" (change)="onFilterChange()">
            <option value="ALL">All Types</option>
            <option value="Email">Email</option>
            <option value="Product Launch">Product Launch</option>
            <option value="Webinar">Webinar</option>
            <option value="Event">Event</option>
            <option value="Lead Generation">Lead Generation</option>
            <option value="Advertising">Advertising</option>
            <option value="Social">Social</option>
          </select>
        </div>

        <div class="filter-group">
          <label class="filter-label">Owner:</label>
          <select class="input filter-select" [(ngModel)]="ownerFilter" (change)="onFilterChange()">
            <option value="ALL">All Owners</option>
            <option value="Sarah Johnson">Sarah Johnson</option>
            <option value="Rahul Sharma">Rahul Sharma</option>
            <option value="Vikram Mehta">Vikram Mehta</option>
            <option value="Priya Patel">Priya Patel</option>
          </select>
        </div>

        <button
          *ngIf="hasActiveFilters()"
          class="btn btn-ghost btn-sm"
          (click)="clearFilters()"
          style="margin-left: auto;">
          Clear Filters
        </button>
      </div>

      <!-- ── Data Table ─────────────────────────────────────────────────────── -->
      <div class="table-wrapper">
        <table class="crm-table">
          <thead>
            <tr>
              <th (click)="sort('name')" style="cursor:pointer;">
                Campaign {{ getSortIndicator('name') }}
              </th>
              <th (click)="sort('type')" style="cursor:pointer;">
                Type {{ getSortIndicator('type') }}
              </th>
              <th (click)="sort('status')" style="cursor:pointer;">
                Status {{ getSortIndicator('status') }}
              </th>
              <th>Owner</th>
              <th (click)="sort('startDate')" style="cursor:pointer;">
                Dates {{ getSortIndicator('startDate') }}
              </th>
              <th style="text-align: right;">Audience</th>
              <th style="text-align: right;">Deals</th>
              <th style="text-align: right; cursor:pointer;" (click)="sort('revenueInfluenced')">
                Revenue {{ getSortIndicator('revenueInfluenced') }}
              </th>
              <th class="col-actions">Actions</th>
            </tr>
          </thead>
          <tbody>
            <tr
              *ngFor="let item of filteredCampaigns()"
              class="clickable"
              (click)="navigateToDetail(item.id)">
              
              <!-- Campaign Name & Description -->
              <td>
                <div style="display: flex; flex-direction: column; gap: 1px;">
                  <span style="font-weight: 600; color: var(--text-primary);">{{ item.name }}</span>
                  <span style="font-size: 8.5px; color: var(--text-muted); max-width: 280px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis;">
                    {{ item.goal || item.description }}
                  </span>
                </div>
              </td>

              <!-- Type -->
              <td>
                <span style="font-size: 9.5px; color: var(--text-secondary); font-weight: 500;">
                  {{ item.type }}
                </span>
              </td>

              <!-- Status -->
              <td>
                <span class="status-badge" [ngClass]="getStatusBadge(item.status)">
                  <span class="status-dot"></span>
                  {{ item.status }}
                </span>
              </td>

              <!-- Owner -->
              <td>
                <span style="font-size: 9.5px; color: var(--text-primary); font-weight: 500;">
                  {{ item.ownerName }}
                </span>
              </td>

              <!-- Dates -->
              <td>
                <span style="font-size: 9px; color: var(--text-secondary);">
                  {{ item.startDate | crmDate }} &ndash; {{ item.endDate | crmDate }}
                </span>
              </td>

              <!-- Contacts Reached -->
              <td style="text-align: right;">
                <span style="font-size: 9.5px; font-weight: 600; color: var(--text-primary);">
                  {{ item.contactsReached | number }}
                </span>
              </td>

              <!-- Deals -->
              <td style="text-align: right;">
                <span style="font-size: 9.5px; font-weight: 600; color: var(--text-primary);">
                  {{ item.dealsInfluencedCount }}
                </span>
              </td>

              <!-- Revenue Influenced -->
              <td style="text-align: right;">
                <span style="font-size: 9.5px; font-weight: 650; color: var(--primary);">
                  {{ item.revenueInfluenced > 0 ? (item.revenueInfluenced | crmCurrency:'INR') : '—' }}
                </span>
              </td>

              <!-- Actions -->
              <td class="col-actions" (click)="$event.stopPropagation()">
                <button class="btn-icon" (click)="openEditModal(item)" title="Edit Campaign">
                  <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                    <path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"></path>
                    <path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z"></path>
                  </svg>
                </button>
                <button class="btn-icon" (click)="duplicate(item)" title="Duplicate Campaign">
                  <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                    <rect x="9" y="9" width="13" height="13" rx="2" ry="2"></rect>
                    <path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"></path>
                  </svg>
                </button>
                <button class="btn-icon btn-delete" (click)="confirmDelete(item)" title="Delete Campaign">
                  <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                    <polyline points="3 6 5 6 21 6"></polyline>
                    <path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"></path>
                  </svg>
                </button>
              </td>
            </tr>

            <!-- Empty State Row -->
            <tr *ngIf="filteredCampaigns().length === 0">
              <td colspan="9" style="padding: 24px; text-align: center;">
                <div class="state-container" style="border: none; margin: 0;">
                  <div class="state-icon">
                    <svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5">
                      <polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2"></polygon>
                    </svg>
                  </div>
                  <h3 class="state-title">No campaigns found</h3>
                  <p class="state-text">Create your first marketing campaign or adjust your search filters.</p>
                  <button class="btn btn-primary btn-sm" (click)="openCreateModal()">+ Create Campaign</button>
                </div>
              </td>
            </tr>
          </tbody>
        </table>
      </div>

      <!-- ── Create / Edit Modal ────────────────────────────────────────────── -->
      <div class="crm-modal-backdrop" *ngIf="showModal" (click)="closeModal()">
        <div class="crm-modal-container crm-modal-container--md" (click)="$event.stopPropagation()">
          <div class="crm-modal-header">
            <div class="crm-modal-header-left">
              <div class="crm-modal-header-icon">
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                  <polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2"></polygon>
                </svg>
              </div>
              <div class="crm-modal-header-text">
                <h3 class="crm-modal-title">{{ editingItem ? 'Edit Campaign' : 'Create Campaign' }}</h3>
                <p class="crm-modal-subtitle">
                  {{ editingItem ? 'Update marketing campaign parameters and timeline' : 'Add a new marketing campaign and track performance' }}
                </p>
              </div>
            </div>
            <button class="crm-modal-close-btn" (click)="closeModal()" aria-label="Close">✕</button>
          </div>

          <div class="crm-modal-body">
            <crm-campaign-form
              [initialData]="editingItem || undefined"
              [isEditMode]="!!editingItem"
              (save)="handleSave($event)"
              (cancel)="closeModal()">
            </crm-campaign-form>
          </div>
        </div>
      </div>

      <!-- ── Confirmation Dialog for Delete ─────────────────────────────────── -->
      <crm-confirmation-dialog
        *ngIf="itemToDelete"
        title="Delete Campaign"
        [message]="getDeleteMessage()"
        confirmText="Delete Campaign"
        confirmTheme="danger"
        (confirm)="executeDelete()"
        (cancel)="itemToDelete = null">
      </crm-confirmation-dialog>

    </div>
  `,
  styles: [`
    .summary-cards-grid {
      display: grid;
      grid-template-columns: repeat(4, 1fr);
      gap: 8px;
      margin-bottom: 8px;
    }
    @media (max-width: 900px) {
      .summary-cards-grid {
        grid-template-columns: repeat(2, 1fr);
      }
    }
    @media (max-width: 540px) {
      .summary-cards-grid {
        grid-template-columns: 1fr;
      }
    }
    .summary-card {
      background: #ffffff;
      border: 1px solid #e2e8f0;
      border-radius: 8px;
      padding: 8px 12px;
      display: flex;
      flex-direction: column;
      gap: 2px;
      box-shadow: 0 1px 2px rgba(15, 23, 42, 0.04);
    }
    .summary-card-header {
      display: flex;
      align-items: center;
      justify-content: space-between;
    }
    .summary-label {
      font-size: 9px;
      font-weight: 600;
      text-transform: uppercase;
      letter-spacing: 0.04em;
      color: #64748b;
    }
    .summary-icon-box {
      width: 22px;
      height: 22px;
      border-radius: 5px;
      display: flex;
      align-items: center;
      justify-content: center;
    }
    .summary-value {
      font-size: 16px;
      font-weight: 750;
      color: #090d16;
      line-height: 1.2;
    }
    .summary-meta {
      font-size: 8.5px;
      color: #94a3b8;
    }
  `]
})
export class CampaignsPageComponent implements OnInit {
  campaignService = inject(CampaignMockService);
  private router = inject(Router);
  private toast = inject(ToastService);

  searchQuery = '';
  statusFilter = 'ALL';
  typeFilter = 'ALL';
  ownerFilter = 'ALL';

  sortKey: 'name' | 'type' | 'status' | 'startDate' | 'revenueInfluenced' = 'startDate';
  sortAsc = false;

  showModal = false;
  editingItem: Campaign | null = null;
  itemToDelete: Campaign | null = null;

  private refreshSignal = signal<number>(0);

  filteredCampaigns = computed(() => {
    this.refreshSignal();
    const list = this.campaignService.campaigns();
    const q = this.searchQuery.toLowerCase().trim();

    return list
      .filter(c => {
        if (q) {
          const match =
            c.name.toLowerCase().includes(q) ||
            c.type.toLowerCase().includes(q) ||
            c.ownerName.toLowerCase().includes(q) ||
            c.description.toLowerCase().includes(q);
          if (!match) return false;
        }
        if (this.statusFilter !== 'ALL' && c.status.toLowerCase() !== this.statusFilter.toLowerCase()) {
          return false;
        }
        if (this.typeFilter !== 'ALL' && c.type.toLowerCase() !== this.typeFilter.toLowerCase()) {
          return false;
        }
        if (this.ownerFilter !== 'ALL' && !c.ownerName.toLowerCase().includes(this.ownerFilter.toLowerCase())) {
          return false;
        }
        return true;
      })
      .sort((a, b) => {
        const valA = a[this.sortKey];
        const valB = b[this.sortKey];
        if (valA < valB) return this.sortAsc ? -1 : 1;
        if (valA > valB) return this.sortAsc ? 1 : -1;
        return 0;
      });
  });

  ngOnInit(): void {}

  onFilterChange(): void {
    this.refreshSignal.update(v => v + 1);
  }

  hasActiveFilters(): boolean {
    return !!this.searchQuery || this.statusFilter !== 'ALL' || this.typeFilter !== 'ALL' || this.ownerFilter !== 'ALL';
  }

  clearFilters(): void {
    this.searchQuery = '';
    this.statusFilter = 'ALL';
    this.typeFilter = 'ALL';
    this.ownerFilter = 'ALL';
    this.onFilterChange();
  }

  sort(key: 'name' | 'type' | 'status' | 'startDate' | 'revenueInfluenced'): void {
    if (this.sortKey === key) {
      this.sortAsc = !this.sortAsc;
    } else {
      this.sortKey = key;
      this.sortAsc = true;
    }
    this.refreshSignal.update(v => v + 1);
  }

  getSortIndicator(key: string): string {
    if (this.sortKey !== key) return '↕';
    return this.sortAsc ? '↑' : '↓';
  }

  getStatusBadge(status: CampaignStatus): string {
    return getCampaignStatusBadgeClass(status);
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

  handleSave(data: Partial<Campaign>): void {
    if (this.editingItem) {
      this.campaignService.updateCampaign(this.editingItem.id, data).subscribe(() => {
        this.toast.success('Campaign updated successfully');
        this.closeModal();
      });
    } else {
      this.campaignService.createCampaign(data).subscribe(() => {
        this.toast.success('Campaign created successfully');
        this.closeModal();
      });
    }
  }

  duplicate(item: Campaign): void {
    this.campaignService.duplicateCampaign(item.id).subscribe(() => {
      this.toast.success(`Duplicated campaign as '${item.name} (Copy)'`);
    });
  }

  confirmDelete(item: Campaign): void {
    this.itemToDelete = item;
  }

  getDeleteMessage(): string {
    return `Are you sure you want to delete '${this.itemToDelete?.name || 'this campaign'}'? This will remove all associated mock analytics.`;
  }

  executeDelete(): void {
    if (!this.itemToDelete) return;
    this.campaignService.deleteCampaign(this.itemToDelete.id).subscribe(() => {
      this.toast.success('Campaign deleted');
      this.itemToDelete = null;
    });
  }
}
