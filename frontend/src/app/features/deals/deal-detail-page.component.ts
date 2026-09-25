import { Component, OnInit, inject, signal } from '@angular/core';
import { CommonModule, DatePipe, CurrencyPipe } from '@angular/common';
import { ActivatedRoute, Router, RouterModule } from '@angular/router';
import { HttpErrorResponse } from '@angular/common/http';
import { DealApiService, Deal } from '../../core/services/api/deal-api.service';
import { Company } from '../../core/services/api/company-api.service';
import { Contact } from '../../core/services/api/contact-api.service';
import { ToastService } from '../../core/services/toast.service';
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

@Component({
  selector: 'crm-deal-detail-page',
  standalone: true,
  imports: [
    CommonModule, RouterModule, DatePipe, CurrencyPipe,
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
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><line x1="19" y1="12" x2="5" y2="12"></line><polyline points="12 19 5 12 12 5"></polyline></svg>
            Deals
          </a>
          <span class="breadcrumb-separator">›</span>
          <span class="breadcrumb-current">{{ deal()?.dealName || 'Loading...' }}</span>
        </div>

        <div class="workspace-actions" *ngIf="deal() && !loading()">
          <button *ngIf="deal()?.canEdit !== false" class="btn btn-ghost btn-sm" (click)="openEdit()">
            <svg class="btn-icon-svg" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"></path><path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z"></path></svg>
            Edit
          </button>
          <button *ngIf="deal()?.canDelete !== false" class="btn btn-danger btn-sm" (click)="confirmDelete()">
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
          <div class="profile-avatar-row">
            <div class="record-avatar avatar-deal">
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="2" y="7" width="20" height="14" rx="2" ry="2"></rect><path d="M16 21V5a2 2 0 0 0-2-2h-4a2 2 0 0 0-2 2v16"></path></svg>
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

          <div class="profile-badges-row">
            <span class="status-badge" [ngClass]="getStageBadgeClass(deal()?.dealStage)" *ngIf="deal()?.dealStage">
              {{ deal()?.dealStage }}
            </span>
            <span class="status-badge badge-gray" *ngIf="deal()?.dealType">{{ deal()?.dealType }}</span>
          </div>
        </div>

        <!-- About Section -->
        <div class="info-card">
          <div class="info-card-header">
            <h3 class="info-card-title">About</h3>
          </div>

          <div class="property-rows-list">
            <div class="property-row">
              <span class="prop-label">Deal Name</span>
              <span class="prop-value font-medium">{{ deal()?.dealName }}</span>
            </div>

            <div class="property-row">
              <span class="prop-label">Amount</span>
              <span class="prop-value font-medium">
                {{ deal()?.amount ? (deal()?.amount | currency:deal()?.currency:'symbol':'1.0-0') : '—' }}
              </span>
            </div>

            <div class="property-row">
              <span class="prop-label">Top Line (Revenue)</span>
              <span class="prop-value font-medium">
                {{ deal()?.topLine ? (deal()?.topLine | currency:deal()?.currency:'symbol':'1.0-0') : '—' }}
              </span>
            </div>

            <div class="property-row">
              <span class="prop-label">Bottom Line (Profit)</span>
              <span class="prop-value font-medium">
                {{ deal()?.bottomLine ? (deal()?.bottomLine | currency:deal()?.currency:'symbol':'1.0-0') : '—' }}
              </span>
            </div>

            <div class="property-row">
              <span class="prop-label">Deal Stage</span>
              <span class="prop-value">
                <span class="status-badge" [ngClass]="getStageBadgeClass(deal()?.dealStage)" *ngIf="deal()?.dealStage">
                  {{ deal()?.dealStage }}
                </span>
                <span *ngIf="!deal()?.dealStage">—</span>
              </span>
            </div>

            <div class="property-row">
              <span class="prop-label">Pipeline</span>
              <span class="prop-value">{{ deal()?.pipeline || '—' }}</span>
            </div>

            <div class="property-row">
              <span class="prop-label">Deal Type</span>
              <span class="prop-value">{{ deal()?.dealType || '—' }}</span>
            </div>

            <div class="property-row">
              <span class="prop-label">Assigned Team</span>
              <span class="prop-value">
                <span *ngIf="deal()?.assignedTeam" class="status-badge badge-blue">
                  {{ deal()?.assignedTeam?.name }}
                </span>
                <span *ngIf="!deal()?.assignedTeam" style="color: var(--text-muted);">—</span>
              </span>
            </div>

            <div class="property-row" *ngIf="deal()?.closeDate">
              <span class="prop-label">Close Date</span>
              <span class="prop-value">{{ deal()?.closeDate | date:'mediumDate' }}</span>
            </div>

            <div class="property-row" *ngIf="company()?.companyName">
              <span class="prop-label">Company</span>
              <span class="prop-value">
                <a [routerLink]="['/companies', company()?.id]" class="link-primary font-medium">
                  {{ company()?.companyName }}
                </a>
              </span>
            </div>

            <div class="property-row" *ngIf="deal()?.description">
              <span class="prop-label">Description</span>
              <span class="prop-value" style="white-space: pre-wrap;">{{ deal()?.description }}</span>
            </div>
          </div>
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
              <span class="prop-value">{{ deal()?.createdAt | date:'mediumDate' }}</span>
            </div>
            <div class="property-row">
              <span class="prop-label">Modified By</span>
              <span class="prop-value">{{ deal()?.updatedByName || '—' }}</span>
            </div>
            <div class="property-row">
              <span class="prop-label">Last Modified</span>
              <span class="prop-value">{{ deal()?.updatedAt | date:'mediumDate' }}</span>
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
      <div class="modal-box" (click)="$event.stopPropagation()">
        <div class="details-header">
          <h2 class="details-title">Edit Deal</h2>
          <button class="btn btn-icon" (click)="closeEdit()">×</button>
        </div>
        <div style="padding: 24px;">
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
    :host {
      display: flex;
      flex-direction: column;
      flex: 1;
      min-height: 0;
      height: 100%;
    }

    .workspace-page-container {
      display: flex;
      flex-direction: column;
      flex: 1;
      min-height: 0;
      height: 100%;
      overflow: hidden;
    }

    /* ─── Top Bar ───────────────────────────────────────────────────────── */
    .workspace-top-bar {
      flex-shrink: 0;
      display: flex;
      align-items: center;
      justify-content: space-between;
      margin-bottom: 10px;
      padding-bottom: 8px;
      border-bottom: 1px solid var(--border);
      flex-wrap: wrap;
      gap: 8px;
    }
    .workspace-breadcrumbs {
      display: flex;
      align-items: center;
      gap: 6px;
      font-size: 13px;
    }
    .breadcrumb-back-link {
      display: inline-flex;
      align-items: center;
      gap: 5px;
      color: var(--text-secondary);
      text-decoration: none;
      font-weight: 500;
    }
    .breadcrumb-back-link:hover {
      color: var(--primary);
    }
    .breadcrumb-separator {
      color: var(--text-muted);
      font-size: 14px;
    }
    .breadcrumb-current {
      font-weight: 700;
      color: var(--text-primary);
    }
    .workspace-actions {
      display: flex;
      gap: 6px;
    }

    /* ─── 3-Column Workspace Grid ───────────────────────────────────────── */
    .workspace-grid {
      display: grid;
      grid-template-columns: minmax(210px, min(24%, 300px)) minmax(320px, 1fr) minmax(220px, min(27%, 330px));
      gap: 12px;
      align-items: stretch;
      flex: 1;
      min-height: 0;
      height: 100%;
      overflow: hidden;
    }

    .workspace-col {
      display: flex;
      flex-direction: column;
      gap: 10px;
      min-height: 0;
      height: 100%;
      overflow-y: auto;
      overflow-x: hidden;
      padding-right: 4px;
    }

    .workspace-col::-webkit-scrollbar {
      width: 4px;
    }
    .workspace-col::-webkit-scrollbar-track {
      background: transparent;
    }
    .workspace-col::-webkit-scrollbar-thumb {
      background: #cbd5e1;
      border-radius: 4px;
    }
    .workspace-col::-webkit-scrollbar-thumb:hover {
      background: #94a3b8;
    }

    /* ─── Left Column Cards ─────────────────────────────────────────────── */
    .record-profile-card {
      background: var(--bg-surface);
      border: 1px solid var(--border);
      border-radius: var(--radius-md);
      padding: 10px 12px;
      box-shadow: var(--shadow-sm);
    }
    .profile-avatar-row {
      display: flex;
      align-items: center;
      gap: 10px;
      margin-bottom: 8px;
    }
    .record-avatar {
      width: 36px;
      height: 36px;
      border-radius: var(--radius-sm);
      display: flex;
      align-items: center;
      justify-content: center;
      flex-shrink: 0;
    }
    .avatar-deal {
      background: #fef3c7;
      color: #d97706;
    }
    .profile-title-block {
      flex: 1;
      min-width: 0;
    }
    .profile-name {
      font-size: 15px;
      font-weight: 700;
      color: var(--text-primary);
      margin: 0;
      line-height: 1.25;
      word-break: break-word;
    }
    .profile-tagline {
      font-size: 11.5px;
      color: var(--text-muted);
      margin-top: 1px;
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
    }
    .link-muted {
      color: var(--primary);
      text-decoration: none;
    }
    .link-muted:hover {
      text-decoration: underline;
    }
    .profile-badges-row {
      display: flex;
      flex-wrap: wrap;
      gap: 4px;
    }

    .info-card {
      background: var(--bg-surface);
      border: 1px solid var(--border);
      border-radius: var(--radius-md);
      padding: 10px 12px;
      box-shadow: var(--shadow-sm);
    }
    .info-card-header {
      display: flex;
      align-items: center;
      justify-content: space-between;
      margin-bottom: 8px;
      padding-bottom: 4px;
      border-bottom: 1px solid #f1f5f9;
    }
    .info-card-title {
      font-size: 13px;
      font-weight: 700;
      color: var(--text-primary);
      margin: 0;
    }

    .property-rows-list {
      display: flex;
      flex-direction: column;
      gap: 6px;
    }
    .property-row {
      display: flex;
      justify-content: space-between;
      align-items: flex-start;
      gap: 8px;
      font-size: 12.5px;
    }
    .prop-label {
      color: var(--text-muted);
      font-weight: 500;
      font-size: 11.5px;
      flex-shrink: 0;
      max-width: 48%;
    }
    .prop-value {
      color: var(--text-primary);
      text-align: right;
      word-break: break-word;
      min-width: 0;
    }
    .font-medium {
      font-weight: 600;
    }
    .link-with-icon {
      display: inline-flex;
      align-items: center;
      gap: 3px;
      color: var(--primary);
      text-decoration: none;
    }
    .link-with-icon:hover {
      text-decoration: underline;
    }

    /* ─── Responsive Stacking ───────────────────────────────────────────── */
    @media (max-width: 1120px) {
      :host {
        height: auto;
      }
      .workspace-page-container {
        height: auto;
        overflow: visible;
      }
      .workspace-grid {
        grid-template-columns: minmax(230px, 280px) minmax(0, 1fr);
        height: auto;
        overflow: visible;
        gap: 12px;
      }
      .workspace-col {
        height: auto;
        overflow-y: visible;
        padding-right: 0;
      }
      .workspace-col--right {
        grid-column: 1 / -1;
      }
    }

    @media (max-width: 768px) {
      .workspace-grid {
        grid-template-columns: 1fr;
      }
    }
  `]
})
export class DealDetailPageComponent implements OnInit {
  private route = inject(ActivatedRoute);
  private router = inject(Router);
  private api = inject(DealApiService);
  private propApi = inject(CustomPropertyApiService);
  private toast = inject(ToastService);

  dealId = '';
  deal = signal<Deal | undefined>(undefined);
  company = signal<Company | undefined>(undefined);
  contacts = signal<Contact[]>([]);

  loading = signal(false);
  error = signal<string | null>(null);
  
  showEditModal = signal(false);
  showDeleteConfirm = signal(false);
  submitting = signal(false);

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
