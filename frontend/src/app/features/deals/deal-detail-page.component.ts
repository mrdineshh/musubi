import { Component, OnInit, inject, signal } from '@angular/core';
import { CommonModule, DatePipe, CurrencyPipe } from '@angular/common';
import { ActivatedRoute, Router, RouterModule } from '@angular/router';
import { HttpErrorResponse } from '@angular/common/http';
import { DealApiService, Deal, DealCreateRequest } from '../../core/services/api/deal-api.service';
import { Company } from '../../core/services/api/company-api.service';
import { Contact } from '../../core/services/api/contact-api.service';
import { ToastService } from '../../core/services/toast.service';
import { DealFormComponent } from './components/deal-form/deal-form.component';
import { ConfirmationDialogComponent } from '../../shared/components/confirmation-dialog/confirmation-dialog.component';
import { LoadingStateComponent, ErrorStateComponent } from '../../shared/components/states/states.component';
import { CustomPropertiesPanelComponent } from '../../shared/components/custom-properties/custom-properties-panel.component';
import { CustomPropertyApiService } from '../../core/services/api/custom-property-api.service';
import { ActivityTimelineComponent } from '../../shared/components/activity-timeline/activity-timeline.component';

@Component({
  selector: 'crm-deal-detail-page',
  standalone: true,
  imports: [
    CommonModule, RouterModule, DatePipe, CurrencyPipe,
    DealFormComponent, ConfirmationDialogComponent,
    LoadingStateComponent, ErrorStateComponent, CustomPropertiesPanelComponent,
    ActivityTimelineComponent
  ],
  template: `
    <div class="page-header" style="margin-bottom: 24px;">
      <a routerLink="/deals" class="btn btn-ghost" style="margin-bottom: 16px; display: inline-flex; align-items: center;">
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" style="margin-right: 8px;"><line x1="19" y1="12" x2="5" y2="12"></line><polyline points="12 19 5 12 12 5"></polyline></svg>
        Back to Deals
      </a>
    </div>

    <crm-loading-state *ngIf="loading()"></crm-loading-state>
    <crm-error-state *ngIf="error()" [message]="error()!" (retry)="loadData()"></crm-error-state>

    <div class="page-content" *ngIf="deal() && !loading()">
      
      <!-- Record Header -->
      <div class="record-header-wrapper">
        <div class="record-avatar-container" style="background-color: #fffbeb; color: #f59e0b; border-color: #fde68a;">
          <svg width="32" height="32" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="2" y="7" width="20" height="14" rx="2" ry="2"></rect><path d="M16 21V5a2 2 0 0 0-2-2h-4a2 2 0 0 0-2 2v16"></path></svg>
        </div>
        <div class="record-header-main">
          <div class="record-title-row">
            <h1 class="record-title">{{ deal()?.dealName || 'Loading...' }}</h1>
          </div>
          <div class="record-subtitle" *ngIf="company()?.companyName">
            <a [routerLink]="['/companies', company()?.id]">{{ company()?.companyName }}</a>
          </div>
          <div class="record-badges">
            <span class="status-badge" [ngClass]="getStageBadgeClass(deal()?.dealStage)" *ngIf="deal()?.dealStage">{{ deal()?.dealStage }}</span>
            <span class="status-badge badge-gray" *ngIf="deal()?.dealType">{{ deal()?.dealType }}</span>
          </div>
        </div>
        <div class="record-actions">
          <button class="btn btn-ghost" (click)="openEdit()">
            <svg class="btn-icon-svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"></path><path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z"></path></svg>
            Edit
          </button>
          <button class="btn btn-danger" (click)="confirmDelete()">
            <svg class="btn-icon-svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="3 6 5 6 21 6"></polyline><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"></path></svg>
            Delete
          </button>
          <button class="btn btn-icon btn-ghost">
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="1"></circle><circle cx="12" cy="5" r="1"></circle><circle cx="12" cy="19" r="1"></circle></svg>
          </button>
        </div>
      </div>

      <!-- Metrics Grid -->
      <div class="metrics-grid">
        <div class="metric-card">
          <div class="metric-icon metric-icon-green">
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><line x1="12" y1="1" x2="12" y2="23"></line><path d="M17 5H9.5a3.5 3.5 0 0 0 0 7h5a3.5 3.5 0 0 1 0 7H6"></path></svg>
          </div>
          <div class="metric-content">
            <div class="metric-label">Amount</div>
            <div class="metric-value">{{ deal()?.amount ? (deal()?.amount | currency:deal()?.currency:'symbol':'1.0-0') : '—' }}</div>
          </div>
        </div>
        <div class="metric-card">
          <div class="metric-icon metric-icon-amber">
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="10"></circle><polyline points="12 6 12 12 16 14"></polyline></svg>
          </div>
          <div class="metric-content">
            <div class="metric-label">Close Date</div>
            <div class="metric-value">{{ deal()?.closeDate ? (deal()?.closeDate | date:'mediumDate') : '—' }}</div>
          </div>
        </div>
      </div>

      <!-- 2-Column Layout -->
      <div class="record-layout">
        
        <!-- Left Column -->
        <div class="record-main">
          
          <div class="record-section">
            <h3 class="record-section-title">
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="2" y="7" width="20" height="14" rx="2" ry="2"></rect><path d="M16 21V5a2 2 0 0 0-2-2h-4a2 2 0 0 0-2 2v16"></path></svg>
              Deal Overview
            </h3>
            <div class="detail-grid">
              <div class="detail-item">
                <span class="detail-label">Deal Stage</span>
                <span class="detail-value">
                  <span class="status-badge" [ngClass]="getStageBadgeClass(deal()?.dealStage)" *ngIf="deal()?.dealStage">
                    {{ deal()?.dealStage }}
                  </span>
                  <span *ngIf="!deal()?.dealStage">—</span>
                </span>
              </div>
              <div class="detail-item">
                <span class="detail-label">Pipeline</span>
                <span class="detail-value">{{ deal()?.pipeline || '—' }}</span>
              </div>
              <div class="detail-item">
                <span class="detail-label">Deal Type</span>
                <span class="detail-value">{{ deal()?.dealType || '—' }}</span>
              </div>
              <div class="detail-item detail-item--full">
                <span class="detail-label">Description</span>
                <span class="detail-value" style="white-space: pre-wrap;">{{ deal()?.description || '—' }}</span>
              </div>
            </div>
          </div>

          <div class="record-section">
            <h3 class="record-section-title">
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><line x1="12" y1="1" x2="12" y2="23"></line><path d="M17 5H9.5a3.5 3.5 0 0 0 0 7h5a3.5 3.5 0 0 1 0 7H6"></path></svg>
              Financial Information
            </h3>
            <div class="detail-grid">
              <div class="detail-item">
                <span class="detail-label">Amount</span>
                <span class="detail-value">{{ deal()?.amount ? (deal()?.amount | currency:deal()?.currency) : '—' }}</span>
              </div>
              <div class="detail-item">
                <span class="detail-label">Close Date</span>
                <span class="detail-value">{{ deal()?.closeDate ? (deal()?.closeDate | date:'mediumDate') : '—' }}</span>
              </div>
            </div>
          </div>
          
          <div class="record-section">
            <h3 class="record-section-title">
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"></path><circle cx="9" cy="7" r="4"></circle><path d="M23 21v-2a4 4 0 0 0-3-3.87"></path><path d="M16 3.13a4 4 0 0 1 0 7.75"></path></svg>
              Company & Contacts
            </h3>
            <div class="detail-grid">
              <div class="detail-item">
                <span class="detail-label">Associated Company</span>
                <span class="detail-value">
                  <a *ngIf="company()" [routerLink]="['/companies', company()?.id]">{{ company()?.companyName }}</a>
                  <span *ngIf="!company()">—</span>
                </span>
              </div>
              <div class="detail-item">
                <span class="detail-label">Number of Contacts</span>
                <span class="detail-value">{{ contacts().length }}</span>
              </div>
            </div>
          </div>

          <div class="record-section">
            <h3 class="record-section-title">
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="3"></circle><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 0 1 0 2.83 2 2 0 0 1-2.83 0l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-2 2 2 2 0 0 1-2-2v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 0 1-2.83 0 2 2 0 0 1 0-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1-2-2 2 2 0 0 1 2-2h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 0 1 0-2.83 2 2 0 0 1 2.83 0l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 2-2 2 2 0 0 1 2 2v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 0 1 2.83 0 2 2 0 0 1 0 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 2 2 2 2 0 0 1-2 2h-.09a1.65 1.65 0 0 0-1.51 1z"></path></svg>
              System Information
            </h3>
            <div class="detail-grid">
              <div class="detail-item">
                <span class="detail-label">Created By</span>
                <span class="detail-value">{{ deal()?.createdByName || '—' }}</span>
              </div>
              <div class="detail-item">
                <span class="detail-label">Created Date</span>
                <span class="detail-value">{{ deal()?.createdAt | date:'medium' }}</span>
              </div>
              <div class="detail-item">
                <span class="detail-label">Modified By</span>
                <span class="detail-value">{{ deal()?.updatedByName || '—' }}</span>
              </div>
              <div class="detail-item">
                <span class="detail-label">Last Modified Date</span>
                <span class="detail-value">{{ deal()?.updatedAt | date:'medium' }}</span>
              </div>
            </div>
          </div>

          <!-- Custom Properties — rendered inline inside the left column -->
          <crm-custom-properties-panel
            entityType="DEAL"
            [entityId]="dealId">
          </crm-custom-properties-panel>

          <!-- Activity Timeline -->
          <crm-activity-timeline
            entityType="DEAL"
            [entityId]="dealId"
            [entityDisplayName]="deal()?.dealName">
          </crm-activity-timeline>

        </div>
        
        <!-- Right Column -->
        <div class="record-sidebar">
          
          <div class="record-section" style="padding: 16px;">
            <div class="related-list-header">
              <h3 class="record-section-title" style="margin: 0;">
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"></path><circle cx="9" cy="7" r="4"></circle><path d="M23 21v-2a4 4 0 0 0-3-3.87"></path><path d="M16 3.13a4 4 0 0 1 0 7.75"></path></svg>
                Related Contacts
              </h3>
            </div>
            
            <div *ngIf="contacts().length === 0" style="padding: 24px 16px; color: var(--text-secondary); text-align: center;">
              No contacts associated.
            </div>
            
            <div class="related-list" *ngIf="contacts().length > 0">
              <a class="related-item" *ngFor="let contact of contacts()" [routerLink]="['/contacts', contact.id]">
                <div class="related-item-content">
                  <div class="related-item-avatar avatar-contact">
                    {{ getInitials(contact.firstName, contact.lastName) }}
                  </div>
                  <div class="related-item-details">
                    <div class="related-item-title">{{ contact.firstName }} {{ contact.lastName }}</div>
                    <div class="related-item-subtitle">{{ contact.email || '—' }}</div>
                  </div>
                </div>
                <div class="related-item-right">
                  <div class="related-item-extra">
                    {{ contact.jobTitle || '—' }}
                  </div>
                  <svg class="related-item-icon" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="9 18 15 12 9 6"></polyline></svg>
                </div>
              </a>
            </div>
          </div>

        </div>
      </div>
    </div>

    <!-- Edit Modal -->
    <div *ngIf="showEditModal()" class="modal-backdrop">
      <div class="modal-box">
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
  `
})
export class DealDetailPageComponent implements OnInit {
  private route = inject(ActivatedRoute);
  private router = inject(Router);
  private api = inject(DealApiService);
  private toast = inject(ToastService);

  private propApi = inject(CustomPropertyApiService);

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
    if (!stage) return 'badge-gray';
    switch (stage.toLowerCase()) {
      case 'lead':
      case 'qualified':
        return 'badge-blue';
      case 'proposal':
      case 'negotiation':
        return 'badge-amber';
      case 'closed won':
        return 'badge-green';
      case 'closed lost':
        return 'badge-red';
      default:
        return 'badge-gray';
    }
  }

  getInitials(firstName?: string, lastName?: string): string {
    const first = firstName ? firstName.charAt(0).toUpperCase() : '';
    const last = lastName ? lastName.charAt(0).toUpperCase() : '';
    return (first + last) || '?';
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
        this.error.set('Failed to load deal details.');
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

