import { Component, OnInit, inject, signal } from '@angular/core';
import { CommonModule, DatePipe, CurrencyPipe } from '@angular/common';
import { ActivatedRoute, Router, RouterModule } from '@angular/router';
import { HttpErrorResponse } from '@angular/common/http';
import { DealApiService, Deal } from '../../core/services/api/deal-api.service';
import { Company } from '../../core/services/api/company-api.service';
import { Contact } from '../../core/services/api/contact-api.service';
import { ToastService } from '../../core/services/toast.service';
import { RbacService } from '../../core/auth/rbac.service';
import { ContractApiService } from '../../core/services/api/contract-api.service';
import { LiveUpdatesService, LiveBatch, onLiveChanges } from '../../core/services/live-updates.service';
import { DealFormComponent } from './components/deal-form/deal-form.component';
import { ConfirmationDialogComponent } from '../../shared/components/confirmation-dialog/confirmation-dialog.component';
import { LoadingStateComponent, ErrorStateComponent } from '../../shared/components/states/states.component';
import { CustomPropertiesPanelComponent } from '../../shared/components/custom-properties/custom-properties-panel.component';
import { CustomPropertyApiService } from '../../core/services/api/custom-property-api.service';
import { ActivityTimelineComponent } from '../../shared/components/activity-timeline/activity-timeline.component';
import { RelatedRecordsPanelComponent } from '../../shared/components/related-records/related-records-panel.component';
import { getDealStageBadgeClass } from '../../shared/constants/deal-stage-options';
import { OwnershipPanelComponent } from '../../shared/components/ownership-panel/ownership-panel.component';
import { OwnerSummary } from '../../core/services/api/ownership-api.service';

import { CrmDatePipe } from '../../shared/pipes/crm-date.pipe';
import { CrmCurrencyPipe } from '../../shared/pipes/crm-currency.pipe';

@Component({
  selector: 'crm-deal-detail-page',
  standalone: true,
  imports: [
    CommonModule, RouterModule, CrmDatePipe, CrmCurrencyPipe,
    DealFormComponent, ConfirmationDialogComponent,
    LoadingStateComponent, ErrorStateComponent, CustomPropertiesPanelComponent,
    ActivityTimelineComponent, RelatedRecordsPanelComponent, OwnershipPanelComponent
  ],
  template: `
    <div class="workspace-page-container">
      <!-- Top Breadcrumb & Action Bar -->
      <div class="workspace-top-bar">
        <div class="workspace-breadcrumbs">
          <a routerLink="/deals" class="breadcrumb-back-link">
            <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><polyline points="15 18 9 12 15 6"></polyline></svg>
            Deals
          </a>
          <span class="breadcrumb-separator">›</span>
          <span class="breadcrumb-current">{{ deal()?.dealName || 'Loading...' }}</span>
        </div>

        <div class="workspace-actions" *ngIf="deal() && !loading()">
          <button *ngIf="deal()?.canEdit !== false" class="btn btn-secondary btn-sm" (click)="openEdit()">
            <svg class="btn-icon-svg" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"></path><path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z"></path></svg>
            Edit
          </button>
          <button *ngIf="deal()?.canDelete !== false" class="btn btn-ghost btn-sm btn-delete-record" (click)="confirmDelete()">
            <svg class="btn-icon-svg" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="3 6 5 6 21 6"></polyline><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"></path></svg>
            Delete
          </button>
        </div>
      </div>

      <crm-loading-state *ngIf="loading()"></crm-loading-state>
      <crm-error-state *ngIf="error()" [message]="error()!" (retry)="loadData()"></crm-error-state>

      <!-- ─── 3-COLUMN WORKSPACE ────────────────────────────────────────────── -->
      <div class="workspace-grid" *ngIf="deal() && !loading()">
      
      <!-- ─── LEFT COLUMN: RECORD INFO ────────────────────────────────────── -->
      <div class="workspace-col workspace-col--left">
        
        <!-- Header / Identity Card -->
        <div class="record-profile-card">
          <div class="profile-card-top">
            <div class="profile-avatar-row">
              <div class="record-avatar avatar-deal">
                <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="2" y="7" width="20" height="14" rx="2" ry="2"></rect><path d="M16 21V5a2 2 0 0 0-2-2h-4a2 2 0 0 0-2 2v16"></path></svg>
              </div>
              <div class="profile-title-block">
                <h2 class="profile-name">{{ deal()?.dealName }}</h2>
                <div class="profile-tagline" *ngIf="company()?.companyName">
                  <a [routerLink]="['/companies', company()?.id]" class="link-muted">
                    {{ company()?.companyName }}
                  </a>
                </div>
              </div>
            </div>
          </div>

        </div>

        <!-- About Section -->
        <div class="info-card">
          <div class="info-card-header">
            <h3 class="info-card-title">Deal Information</h3>
          </div>

          <div class="property-rows-list">
            <div class="property-row">
              <div class="prop-label-wrap">
                <svg class="prop-icon" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/></svg>
                <span class="prop-label">Deal Name</span>
              </div>
              <span class="prop-value font-medium">{{ deal()?.dealName }}</span>
            </div>

            <div class="property-row">
              <div class="prop-label-wrap">
                <svg class="prop-icon" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><rect x="2" y="6" width="20" height="12" rx="2"/><circle cx="12" cy="12" r="2"/><path d="M6 12h.01M18 12h.01"/></svg>
                <span class="prop-label">Amount</span>
              </div>
              <span class="prop-value font-medium">
                {{ deal()?.amount ? (deal()?.amount | crmCurrency:deal()?.currency) : '—' }}
              </span>
            </div>

            <div class="property-row">
              <div class="prop-label-wrap">
                <svg class="prop-icon" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><polyline points="22 7 13.5 15.5 8.5 10.5 2 17"/><polyline points="16 7 22 7 22 13"/></svg>
                <span class="prop-label">Top Line (Revenue)</span>
              </div>
              <span class="prop-value font-medium">
                {{ deal()?.topLine ? (deal()?.topLine | crmCurrency:deal()?.currency) : '—' }}
              </span>
            </div>

            <div class="property-row">
              <div class="prop-label-wrap">
                <svg class="prop-icon" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><line x1="19" y1="5" x2="5" y2="19"/><circle cx="6.5" cy="6.5" r="2.5"/><circle cx="17.5" cy="17.5" r="2.5"/></svg>
                <span class="prop-label">Bottom Line (Profit)</span>
              </div>
              <span class="prop-value font-medium">
                {{ deal()?.bottomLine ? (deal()?.bottomLine | crmCurrency:deal()?.currency) : '—' }}
              </span>
            </div>

            <div class="property-row">
              <div class="prop-label-wrap">
                <svg class="prop-icon" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="m12.83 2.18a2 2 0 0 0-1.66 0L2.6 6.08a1 1 0 0 0 0 1.83l8.58 3.91a2 2 0 0 0 1.66 0l8.58-3.9a1 1 0 0 0 0-1.83Z"/><path d="m22 17.65-9.17 4.16a2 2 0 0 1-1.66 0L2 17.65"/><path d="m22 12.65-9.17 4.16a2 2 0 0 1-1.66 0L2 12.65"/></svg>
                <span class="prop-label">Deal Stage</span>
              </div>
              <span class="prop-value">
                <span class="status-badge" [ngClass]="getStageBadgeClass(deal()?.dealStage)" *ngIf="deal()?.dealStage">
                  {{ deal()?.dealStage }}
                </span>
                <span *ngIf="!deal()?.dealStage">—</span>
              </span>
            </div>

            <div class="property-row">
              <div class="prop-label-wrap">
                <svg class="prop-icon" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><line x1="6" y1="3" x2="6" y2="15"/><circle cx="18" cy="6" r="3"/><circle cx="6" cy="18" r="3"/><path d="M18 9a9 9 0 0 1-9 9"/></svg>
                <span class="prop-label">Pipeline</span>
              </div>
              <span class="prop-value">{{ deal()?.pipeline || '—' }}</span>
            </div>

            <div class="property-row">
              <div class="prop-label-wrap">
                <svg class="prop-icon" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M12.586 2.586A2 2 0 0 0 11.172 2H4a2 2 0 0 0-2 2v7.172a2 2 0 0 0 .586 1.414l8.704 8.704a2.426 2.426 0 0 0 3.42 0l6.58-6.58a2.426 2.426 0 0 0 0-3.42z"/><circle cx="7.5" cy="7.5" r=".5" fill="currentColor"/></svg>
                <span class="prop-label">Deal Type</span>
              </div>
              <span class="prop-value">{{ deal()?.dealType || '—' }}</span>
            </div>

            <div class="property-row">
              <div class="prop-label-wrap">
                <svg class="prop-icon" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M22 21v-2a4 4 0 0 0-3-3.87"/><path d="M16 3.13a4 4 0 0 1 0 7.75"/></svg>
                <span class="prop-label">Assigned Team</span>
              </div>
              <span class="prop-value">
                <span *ngIf="deal()?.assignedTeam" class="status-badge badge-gray">
                  {{ deal()?.assignedTeam?.name }}
                </span>
                <span *ngIf="!deal()?.assignedTeam" style="color: var(--text-muted);">—</span>
              </span>
            </div>

            <div class="property-row" *ngIf="deal()?.closeDate">
              <div class="prop-label-wrap">
                <svg class="prop-icon" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="4" width="18" height="18" rx="2"/><path d="M16 2v4M8 2v4M3 10h18"/></svg>
                <span class="prop-label">Close Date</span>
              </div>
              <span class="prop-value">{{ deal()?.closeDate | crmDate }}</span>
            </div>

            <div class="property-row" *ngIf="company()?.companyName">
              <div class="prop-label-wrap">
                <svg class="prop-icon" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M6 22V4a2 2 0 0 1 2-2h8a2 2 0 0 1 2 2v18Z"/><path d="M6 12H4a2 2 0 0 0-2 2v6a2 2 0 0 0 2 2h2"/><path d="M18 9h2a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2h-2"/><path d="M10 6h4M10 10h4M10 14h4M10 18h4"/></svg>
                <span class="prop-label">Company</span>
              </div>
              <span class="prop-value">
                <a [routerLink]="['/companies', company()?.id]" class="link-primary font-medium">
                  {{ company()?.companyName }}
                </a>
              </span>
            </div>

            <div class="property-row" *ngIf="deal()?.description">
              <div class="prop-label-wrap">
                <svg class="prop-icon" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><line x1="21" y1="6" x2="3" y2="6"/><line x1="15" y1="12" x2="3" y2="12"/><line x1="17" y1="18" x2="3" y2="18"/></svg>
                <span class="prop-label">Description</span>
              </div>
              <span class="prop-value" style="white-space: pre-wrap;">{{ deal()?.description }}</span>
            </div>
          </div>
        </div>

        <!-- Order: the deal's stage and amounts follow it -->
        <div class="info-card order-card">
          <div class="info-card-header">
            <h3 class="info-card-title">Contract</h3>
          </div>
          @if (deal()?.linkedOrder; as o) {
            <a class="order-row" [routerLink]="['/contracts', o.id]" title="Open the contract">
              <span class="order-no">{{ o.contractNumber }}</span>
              <span class="status-badge" [ngClass]="orderBadge(o.status)">{{ o.statusLabel }}</span>
              <span class="order-value" *ngIf="o.priced">{{ o.totalValue | crmCurrency:o.currency }}</span>
            </a>
            <p class="order-note">The stage and amounts of this deal follow this contract.</p>
          } @else {
            <p class="order-note">No active contract. Every deal gets a draft contract when it is created; make a new one if the earlier one was cancelled or deleted.</p>
            <button *ngIf="canCreateOrder()" type="button" class="btn btn-secondary btn-sm order-create" [disabled]="creatingContract()" (click)="createContract()" id="btn-create-contract">
              {{ creatingContract() ? 'Creating…' : 'Create contract' }}
            </button>
          }
        </div>

        <!-- Ownership, Sharing & Team Access Panel -->
        <app-ownership-panel
          objectType="deal"
          [recordId]="dealId"
          [owner]="deal()?.owner"
          [assignedTeam]="deal()?.assignedTeam"
          [createdById]="deal()?.createdById"
          (ownerChanged)="onOwnerChanged($event)"
          (teamChanged)="onTeamChanged($event)">
        </app-ownership-panel>

        <!-- Custom Properties Panel -->
        <crm-custom-properties-panel
          entityType="DEAL"
          [entityId]="dealId">
        </crm-custom-properties-panel>

        <!-- System Information -->
        <div class="info-card">
          <div class="info-card-header">
            <h3 class="info-card-title">System Information</h3>
          </div>
          <div class="property-rows-list">
            <div class="property-row">
              <span class="prop-label">Created Date</span>
              <span class="prop-value">{{ deal()?.createdAt | crmDate }}</span>
            </div>
            <div class="property-row">
              <span class="prop-label">Modified By</span>
              <span class="prop-value">{{ deal()?.updatedByName || '—' }}</span>
            </div>
            <div class="property-row">
              <span class="prop-label">Last Modified</span>
              <span class="prop-value">{{ deal()?.updatedAt | crmDate }}</span>
            </div>
          </div>
        </div>

      </div>

      <!-- ─── CENTER COLUMN: ACTIVITY WORKSPACE ───────────────────────────── -->
      <div class="workspace-col workspace-col--center">
        <crm-activity-timeline
          entityType="DEAL"
          [entityId]="dealId"
          [entityDisplayName]="deal()?.dealName"
          [canCreate]="deal()?.canActivity !== false"
          [canEdit]="deal()?.canActivity !== false"
          [canDelete]="deal()?.canActivity !== false">
        </crm-activity-timeline>
      </div>

      <!-- ─── RIGHT COLUMN: RELATED RECORDS ───────────────────────────────── -->
      <div class="workspace-col workspace-col--right">
        <crm-related-records-panel
          [currentType]="'DEAL'"
          [currentId]="dealId"
          [currentDisplayName]="deal()?.dealName"
          [company]="company() || null"
          [contacts]="contacts()">
        </crm-related-records-panel>
      </div>

    </div>
  </div>

    <!-- Edit Modal -->
    <div *ngIf="showEditModal()" class="modal-backdrop" (click)="closeEdit()">
      <div class="crm-modal-container rf-modal" (click)="$event.stopPropagation()">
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
          <button type="button" class="crm-modal-close-btn" (click)="closeEdit()" title="Close">×</button>
        </div>
        <div class="rf-modal-body">
          <crm-deal-form 
            [initialData]="deal()!"
            [submitting]="submitting()"
            (save)="updateDeal($event)" 
            (cancel)="closeEdit()">
          </crm-deal-form>
        </div>
      </div>
    </div>

    <!-- Delete Confirmation -->
    <crm-confirmation-dialog
      *ngIf="showDeleteConfirm()"
      title="Delete Deal"
      message="Are you sure you want to delete {{ deal()?.dealName }}? This action cannot be undone."
      confirmText="Delete"
      confirmTheme="danger"
      [loading]="submitting()"
      (confirm)="deleteDeal()"
      (cancel)="cancelDelete()">
    </crm-confirmation-dialog>
  `,
  styles: [`
    /* Order card: same type sizes as the property rows above it. */
    .order-card .order-row {
      display: flex; align-items: center; gap: 6px; flex-wrap: wrap; padding: 6px 8px; margin: 2px 0 4px;
      border: 1px solid var(--border); border-radius: 6px; background: var(--bg-surface-subtle);
      text-decoration: none; color: inherit; transition: border-color .15s ease, background .15s ease;
    }
    .order-card .order-row:hover { border-color: var(--primary); background: var(--bg-surface-hover); }
    .order-no { font-size: 10.5px; font-weight: 700; color: var(--brand-text); }
    .order-value { margin-left: auto; font-size: 10.5px; font-weight: 650; color: var(--text-primary); }
    .order-note { font-size: 9.5px; line-height: 1.45; color: var(--text-secondary); margin: 2px 0 0; }
    .order-note strong { color: var(--text-primary); font-weight: 650; }
    .order-create { margin-top: 6px; }

    .workspace-page-container {
      display: flex;
      flex-direction: column;
      flex: 1;
      min-height: 0;
      height: 100%;
      overflow: hidden;
      padding: 0 4px 12px 4px;
    }

    /* ─── Top Bar ───────────────────────────────────────────────────────── */
    .workspace-top-bar {
      flex-shrink: 0;
      display: flex;
      align-items: center;
      justify-content: space-between;
      margin-bottom: 8px;
      padding: 2px 2px 6px 2px;
      border-bottom: 1px solid var(--border-light);
      flex-wrap: wrap;
      gap: 8px;
    }
    .breadcrumb-back-link {
      display: inline-flex;
      align-items: center;
      gap: 3px;
      color: var(--text-secondary);
      text-decoration: none;
      font-weight: 500;
      padding: 1px 4px;
      border-radius: var(--radius-sm);
      transition: background 0.15s, color 0.15s;
    }
    .breadcrumb-back-link:hover {
      color: var(--brand-text);
      background: var(--primary-50);
    }
    .workspace-actions {
      display: flex;
      align-items: center;
      gap: 5px;
    }
    .btn-delete-record {
      color: var(--danger);
    }
    .btn-delete-record:hover {
      background: var(--danger-light);
      color: var(--danger-hover);
    }
    .record-avatar {
      width: 28px;
      height: 28px;
      border-radius: 8px;
      display: flex;
      align-items: center;
      justify-content: center;
      flex-shrink: 0;
      font-weight: 700;
      font-size: 11px;
      background: var(--border);
      color: var(--text-heading);
      border: 1px solid var(--border-dark);
    }
    .avatar-deal {
      background: var(--border);
      color: var(--text-heading);
      border-radius: 8px;
    }
    .link-muted {
      color: var(--brand-text);
      text-decoration: none;
      font-weight: 550;
    }
    .link-muted:hover {
      text-decoration: underline;
    }
    .profile-menu-wrap {
      flex-shrink: 0;
    }
    .profile-badges-row {
      display: flex;
      flex-wrap: wrap;
      gap: 3px;
      margin-top: 4px;
    }
  `],
  styleUrls: ['../../shared/styles/record-detail-workspace.css']
})
export class DealDetailPageComponent implements OnInit {
  private route = inject(ActivatedRoute);
  private router = inject(Router);
  private api = inject(DealApiService);
  private propApi = inject(CustomPropertyApiService);
  private toast = inject(ToastService);
  private rbac = inject(RbacService);
  private contractApi = inject(ContractApiService);

  /** Anyone who may create contracts and edit this deal can start its order by hand. */
  readonly creatingContract = signal(false);

  /** Makes a draft contract for this deal and opens it. */
  createContract(): void {
    if (this.creatingContract()) return;
    this.creatingContract.set(true);
    this.contractApi.fromDeal(this.dealId).subscribe({
      next: r => {
        this.creatingContract.set(false);
        this.toast.success('Draft contract created');
        this.router.navigate(['/contracts', r.data.summary.id]);
      },
      error: err => { this.creatingContract.set(false); this.toast.error(err, 'Could not create the contract'); }
    });
  }

  canCreateOrder(): boolean {
    return this.rbac.can('contract.create') && this.deal()?.canEdit !== false;
  }

  orderBadge(status: string): string {
    switch (status) {
      case 'COMPLETED': return 'badge-green';
      case 'REJECTED': return 'badge-danger';
      case 'CANCELLED': return 'badge-gray';
      default: return 'badge-amber';
    }
  }

  dealId = '';
  deal = signal<Deal | undefined>(undefined);
  company = signal<Company | undefined>(undefined);
  contacts = signal<Contact[]>([]);

  loading = signal(false);
  error = signal<string | null>(null);
  
  showEditModal = signal(false);
  showDeleteConfirm = signal(false);
  submitting = signal(false);

  private live = inject(LiveUpdatesService);
  /** Another user changed this deal while the edit dialog was open: reload once it closes. */
  private refreshAfterEdit = false;

  constructor() {
    // Other users' edits (fields, owner, sharing, links) show up without a page refresh.
    onLiveChanges(this.live.watchRecord('DEAL', () => this.dealId), b => this.onLiveChange(b));
  }

  ngOnInit() {
    this.route.paramMap.subscribe(params => {
      const id = params.get('id');
      if (id) {
        this.dealId = id;
        this.loadData();
      }
    });
  }

  getStageBadgeClass(stage?: string): string {
    return getDealStageBadgeClass(stage);
  }

  loadData() {
    this.loading.set(true);
    this.error.set(null);

    this.api.get(this.dealId).subscribe({
      next: (res) => {
        this.deal.set(res.data);
        this.loadRelations();
      },
      error: (err: HttpErrorResponse) => {
        if (err?.status === 403) {
          this.error.set("You don't have the necessary permission to view this deal. Please contact an administrator.");
        } else if (err?.status === 404) {
          this.error.set('Deal not found.');
        } else {
          this.error.set('Failed to load deal details.');
        }
        this.loading.set(false);
      }
    });
  }

  loadRelations() {
    this.api.getCompany(this.dealId).subscribe({
      next: (res) => this.company.set(res.data as Company),
      error: () => this.company.set(undefined)
    });

    this.api.getContacts(this.dealId).subscribe({
      next: (res) => {
        this.contacts.set(res.data as Contact[]);
        this.loading.set(false);
      },
      error: () => this.loading.set(false)
    });
  }

  openEdit() {
    this.showEditModal.set(true);
  }

  closeEdit() {
    this.showEditModal.set(false);
    if (this.refreshAfterEdit) {
      this.refreshAfterEdit = false;
      this.refreshRecord();
    }
  }

  private onLiveChange(batch: LiveBatch): void {
    if (!this.deal() || this.loading()) return;
    const kinds = new Set(batch.changes.map(c => c.kind));
    if (batch.overflow || kinds.has('RECORD')) this.refreshRecord();
    if (batch.overflow || kinds.has('RELATED')) this.loadRelations();
  }

  /** Re-read the deal quietly (no spinner); while the edit dialog is open, wait until it closes. */
  private refreshRecord(): void {
    if (this.showEditModal()) {
      this.refreshAfterEdit = true;
      return;
    }
    this.api.get(this.dealId).subscribe({
      next: (res) => this.deal.set(res.data),
      error: (err: HttpErrorResponse) => {
        if (err?.status === 404) {
          this.deal.set(undefined);
          this.error.set('This deal has been deleted.');
        } else if (err?.status === 403) {
          this.deal.set(undefined);
          this.error.set("You no longer have access to this deal.");
        }
      }
    });
  }

  updateDeal(data: any) {
    this.submitting.set(true);
    const { customProperties, ...entityPayload } = data;
    this.api.update(this.dealId, entityPayload).subscribe({
      next: () => {
        if (customProperties && Object.keys(customProperties).length > 0) {
          this.propApi.setValues('DEAL', this.dealId, customProperties).subscribe({
            next: () => {
              this.toast.success('Deal updated successfully');
              this.submitting.set(false);
              this.closeEdit();
              this.loadData();
            },
            error: () => {
              this.toast.success('Deal updated, but custom properties could not be saved');
              this.submitting.set(false);
              this.closeEdit();
              this.loadData();
            }
          });
        } else {
          this.toast.success('Deal updated successfully');
          this.submitting.set(false);
          this.closeEdit();
          this.loadData();
        }
      },
      error: (err: HttpErrorResponse) => {
        const errMsg = err.error?.error?.message || err.error?.message || 'Failed to update deal';
        this.toast.error(errMsg);
        this.submitting.set(false);
      }
    });
  }

  confirmDelete() {
    this.showDeleteConfirm.set(true);
  }

  cancelDelete() {
    this.showDeleteConfirm.set(false);
  }

  onOwnerChanged(newOwner: OwnerSummary | null): void {
    this.deal.update(d => d ? { ...d, owner: newOwner || undefined, dealOwnerId: newOwner?.id, dealOwnerName: newOwner?.name } : d);
  }

  onTeamChanged(newTeam: any): void {
    this.deal.update(d => d ? { ...d, assignedTeam: newTeam || null } : d);
  }

  deleteDeal() {
    this.submitting.set(true);
    this.api.delete(this.dealId).subscribe({
      next: () => {
        this.toast.success('Deal deleted successfully');
        this.submitting.set(false);
        this.showDeleteConfirm.set(false);
        this.router.navigate(['/deals']);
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
