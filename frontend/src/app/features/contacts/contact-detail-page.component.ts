import { Component, OnInit, inject, signal } from '@angular/core';
import { CommonModule, DatePipe, CurrencyPipe } from '@angular/common';
import { ActivatedRoute, Router, RouterModule } from '@angular/router';
import { HttpErrorResponse } from '@angular/common/http';
import { ContactApiService, Contact, ContactCreateRequest } from '../../core/services/api/contact-api.service';
import { Company } from '../../core/services/api/company-api.service';
import { Deal } from '../../core/services/api/deal-api.service';
import { ToastService } from '../../core/services/toast.service';
import { ContactFormComponent } from './components/contact-form/contact-form.component';
import { ConfirmationDialogComponent } from '../../shared/components/confirmation-dialog/confirmation-dialog.component';
import { LoadingStateComponent, ErrorStateComponent } from '../../shared/components/states/states.component';
import { CustomPropertiesPanelComponent } from '../../shared/components/custom-properties/custom-properties-panel.component';
import { CustomPropertyApiService } from '../../core/services/api/custom-property-api.service';
import { ActivityTimelineComponent } from '../../shared/components/activity-timeline/activity-timeline.component';

@Component({
  selector: 'crm-contact-detail-page',
  standalone: true,
  imports: [
    CommonModule, RouterModule, DatePipe, CurrencyPipe,
    ContactFormComponent, ConfirmationDialogComponent,
    LoadingStateComponent, ErrorStateComponent, CustomPropertiesPanelComponent,
    ActivityTimelineComponent
  ],
  template: `
    <div class="page-header" style="margin-bottom: 24px;">
      <a routerLink="/contacts" class="btn btn-ghost" style="margin-bottom: 16px; display: inline-flex; align-items: center;">
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" style="margin-right: 8px;"><line x1="19" y1="12" x2="5" y2="12"></line><polyline points="12 19 5 12 12 5"></polyline></svg>
        Back to Contacts
      </a>
    </div>

    <crm-loading-state *ngIf="loading()"></crm-loading-state>
    <crm-error-state *ngIf="error()" [message]="error()!" (retry)="loadData()"></crm-error-state>

    <div class="page-content" *ngIf="contact() && !loading()">
      
      <!-- Record Header -->
      <div class="record-header-wrapper">
        <div class="record-avatar-container avatar-contact">
          <span style="font-size: 28px; font-weight: 600;">{{ getInitials(contact()?.firstName, contact()?.lastName) }}</span>
        </div>
        <div class="record-header-main">
          <div class="record-title-row">
            <h1 class="record-title">{{ contact()?.firstName }} {{ contact()?.lastName }}</h1>
          </div>
          <div class="record-subtitle" *ngIf="contact()?.jobTitle || company()?.companyName">
            {{ contact()?.jobTitle }} <span *ngIf="contact()?.jobTitle && company()?.companyName">•</span>
            <a *ngIf="company()?.companyName" [routerLink]="['/companies', company()?.id]">{{ company()?.companyName }}</a>
          </div>
          <div class="record-badges">
            <span class="status-badge" [ngClass]="getLifecycleBadgeClass(contact()?.lifecycleStage)" *ngIf="contact()?.lifecycleStage">{{ contact()?.lifecycleStage }}</span>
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
          <div class="metric-icon metric-icon-amber">
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="2" y="7" width="20" height="14" rx="2" ry="2"></rect><path d="M16 21V5a2 2 0 0 0-2-2h-4a2 2 0 0 0-2 2v16"></path></svg>
          </div>
          <div class="metric-content">
            <div class="metric-label">Open Deals</div>
            <div class="metric-value">{{ getOpenDealsCount() }}</div>
          </div>
        </div>
        <div class="metric-card">
          <div class="metric-icon metric-icon-blue">
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="22 12 18 12 15 21 9 3 6 12 2 12"></polyline></svg>
          </div>
          <div class="metric-content">
            <div class="metric-label">Total Deal Value</div>
            <div class="metric-value">{{ getTotalDealValue() | currency:'INR':'symbol':'1.0-0' }}</div>
          </div>
        </div>
      </div>

      <!-- 2-Column Layout -->
      <div class="record-layout">
        
        <!-- Left Column -->
        <div class="record-main">
          
          <div class="record-section">
            <h3 class="record-section-title">
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2"></path><circle cx="12" cy="7" r="4"></circle></svg>
              Contact Information
            </h3>
            <div class="detail-grid">
              <div class="detail-item">
                <span class="detail-label">Email</span>
                <span class="detail-value">
                  <a *ngIf="contact()?.email" [href]="'mailto:' + contact()?.email">{{ contact()?.email }}</a>
                  <span *ngIf="!contact()?.email">—</span>
                </span>
              </div>
              <div class="detail-item">
                <span class="detail-label">Phone</span>
                <span class="detail-value">{{ contact()?.phone || '—' }}</span>
              </div>
              <div class="detail-item">
                <span class="detail-label">Mobile Phone</span>
                <span class="detail-value">{{ contact()?.mobilePhone || '—' }}</span>
              </div>
              <div class="detail-item">
                <span class="detail-label">Job Title</span>
                <span class="detail-value">{{ contact()?.jobTitle || '—' }}</span>
              </div>
              <div class="detail-item">
                <span class="detail-label">Lifecycle Stage</span>
                <span class="detail-value">
                  <span class="status-badge" [ngClass]="getLifecycleBadgeClass(contact()?.lifecycleStage)" *ngIf="contact()?.lifecycleStage">
                    {{ contact()?.lifecycleStage }}
                  </span>
                  <span *ngIf="!contact()?.lifecycleStage">—</span>
                </span>
              </div>
              <div class="detail-item">
                <span class="detail-label">Time Zone</span>
                <span class="detail-value">{{ contact()?.timeZone || '—' }}</span>
              </div>
            </div>
          </div>

          <div class="record-section">
            <h3 class="record-section-title">
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M21 10c0 7-9 13-9 13s-9-6-9-13a9 9 0 0 1 18 0z"></path><circle cx="12" cy="10" r="3"></circle></svg>
              Location
            </h3>
            <div class="detail-grid">
              <div class="detail-item detail-item--full">
                <span class="detail-label">Address</span>
                <span class="detail-value">
                  <ng-container *ngIf="contact()?.address || contact()?.city || contact()?.stateRegion || contact()?.postalCode || contact()?.countryRegion || contact()?.country">
                    {{ contact()?.address }}<br *ngIf="contact()?.address" />
                    {{ contact()?.city }} {{ contact()?.stateRegion }} {{ contact()?.postalCode }}<br *ngIf="contact()?.city || contact()?.stateRegion" />
                    {{ contact()?.countryRegion || contact()?.country }}
                  </ng-container>
                  <span *ngIf="!contact()?.address && !contact()?.city && !contact()?.stateRegion && !contact()?.postalCode && !contact()?.countryRegion && !contact()?.country">—</span>
                </span>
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
                <span class="detail-value">{{ contact()?.createdByName || '—' }}</span>
              </div>
              <div class="detail-item">
                <span class="detail-label">Created Date</span>
                <span class="detail-value">{{ contact()?.createdAt | date:'medium' }}</span>
              </div>
              <div class="detail-item">
                <span class="detail-label">Modified By</span>
                <span class="detail-value">{{ contact()?.updatedByName || '—' }}</span>
              </div>
              <div class="detail-item">
                <span class="detail-label">Last Modified Date</span>
                <span class="detail-value">{{ contact()?.updatedAt | date:'medium' }}</span>
              </div>
            </div>
          </div>

          <!-- Custom Properties — rendered inline inside the left column -->
          <crm-custom-properties-panel
            entityType="CONTACT"
            [entityId]="contactId">
          </crm-custom-properties-panel>

          <!-- Activity Timeline -->
          <crm-activity-timeline
            entityType="CONTACT"
            [entityId]="contactId"
            [entityDisplayName]="(contact()?.firstName || '') + ' ' + (contact()?.lastName || '')">
          </crm-activity-timeline>

        </div>
        
        <!-- Right Column -->
        <div class="record-sidebar">
          
          <div class="record-section" style="padding: 16px;">
            <div class="related-list-header">
              <h3 class="record-section-title" style="margin: 0;">
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="2" y="7" width="20" height="14" rx="2" ry="2"></rect><path d="M16 21V5a2 2 0 0 0-2-2h-4a2 2 0 0 0-2 2v16"></path></svg>
                Related Deals
              </h3>
            </div>
            
            <div *ngIf="deals().length === 0" style="padding: 24px 16px; color: var(--text-secondary); text-align: center;">
              No deals associated.
            </div>
            
            <div class="related-list" *ngIf="deals().length > 0">
              <a class="related-item" *ngFor="let deal of deals()" [routerLink]="['/deals', deal.id]">
                <div class="related-item-content">
                  <div class="related-item-details">
                    <div class="related-item-title">{{ deal.dealName }}</div>
                    <div class="related-item-subtitle" style="font-family: monospace; font-size: 13px; color: var(--text-primary);">
                      {{ deal.amount ? (deal.amount | currency:'INR':'symbol':'1.0-0') : '—' }}
                    </div>
                  </div>
                </div>
                <div class="related-item-right">
                  <div class="related-item-extra">
                    <span class="status-badge" [ngClass]="getStageBadgeClass(deal.dealStage)" style="font-size: 11px; padding: 2px 6px;">
                      {{ deal.dealStage || '—' }}
                    </span>
                    <div style="font-size: 11px; margin-top: 4px; display: flex; align-items: center; gap: 4px;">
                      <svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="3" y="4" width="18" height="18" rx="2" ry="2"></rect><line x1="16" y1="2" x2="16" y2="6"></line><line x1="8" y1="2" x2="8" y2="6"></line><line x1="3" y1="10" x2="21" y2="10"></line></svg>
                      {{ deal.closeDate ? (deal.closeDate | date:'mediumDate') : '—' }}
                    </div>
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
          <h2 class="details-title">Edit Contact</h2>
          <button class="btn btn-icon" (click)="closeEdit()">×</button>
        </div>
        <div style="padding: 24px;">
          <crm-contact-form 
            [initialData]="contact()!"
            [submitting]="submitting()"
            (save)="updateContact($event)" 
            (cancel)="closeEdit()">
          </crm-contact-form>
        </div>
      </div>
    </div>


    <!-- Delete Confirmation -->
    <crm-confirmation-dialog
      *ngIf="showDeleteConfirm()"
      title="Delete Contact"
      message="Are you sure you want to delete {{ contact()?.firstName }} {{ contact()?.lastName }}? This action cannot be undone."
      confirmText="Delete"
      confirmTheme="danger"
      [loading]="submitting()"
      (confirm)="deleteContact()"
      (cancel)="cancelDelete()">
    </crm-confirmation-dialog>
  `
})
export class ContactDetailPageComponent implements OnInit {
  private route = inject(ActivatedRoute);
  private router = inject(Router);
  private api = inject(ContactApiService);
  private toast = inject(ToastService);

  private propApi = inject(CustomPropertyApiService);

  contactId = '';
  contact = signal<Contact | undefined>(undefined);
  company = signal<Company | undefined>(undefined);
  deals = signal<Deal[]>([]);

  loading = signal(false);
  error = signal<string | null>(null);
  
  showEditModal = signal(false);
  showDeleteConfirm = signal(false);
  submitting = signal(false);

  ngOnInit() {
    this.route.paramMap.subscribe(params => {
      const id = params.get('id');
      if (id) {
        this.contactId = id;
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

  getLifecycleBadgeClass(stage?: string): string {
    if (!stage) return 'badge-gray';
    switch (stage.toLowerCase()) {
      case 'lead':
        return 'badge-blue';
      case 'marketing qualified lead':
      case 'sales qualified lead':
        return 'badge-other';
      case 'opportunity':
        return 'badge-amber';
      case 'customer':
        return 'badge-green';
      case 'other':
      default:
        return 'badge-gray';
    }
  }

  getInitials(firstName?: string, lastName?: string): string {
    const first = firstName ? firstName.charAt(0).toUpperCase() : '';
    const last = lastName ? lastName.charAt(0).toUpperCase() : '';
    return (first + last) || '?';
  }

  getOpenDealsCount(): number {
    return this.deals().filter(d => !d.dealStage?.toLowerCase().includes('closed')).length;
  }

  getTotalDealValue(): number {
    return this.deals().reduce((sum, d) => sum + (d.amount || 0), 0);
  }

  loadData() {
    this.loading.set(true);
    this.error.set(null);

    this.api.get(this.contactId).subscribe({
      next: (res) => {
        this.contact.set(res.data);
        this.loadRelations();
      },
      error: (err: HttpErrorResponse) => {
        this.error.set('Failed to load contact details.');
        this.loading.set(false);
      }
    });
  }

  loadRelations() {
    this.api.getCompany(this.contactId).subscribe({
      next: (res) => this.company.set(res.data as Company),
      error: () => this.company.set(undefined)
    });
    this.api.getDeals(this.contactId).subscribe({
      next: (res) => {
        this.deals.set(res.data as Deal[]);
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

  updateContact(data: any) {
    this.submitting.set(true);
    const { customProperties, ...entityPayload } = data;
    this.api.update(this.contactId, entityPayload).subscribe({
      next: () => {
        if (customProperties && Object.keys(customProperties).length > 0) {
          this.propApi.setValues('CONTACT', this.contactId, customProperties).subscribe({
            next: () => {
              this.toast.success('Contact updated successfully');
              this.submitting.set(false);
              this.closeEdit();
              this.loadData();
            },
            error: () => {
              this.toast.success('Contact updated, but custom properties could not be saved');
              this.submitting.set(false);
              this.closeEdit();
              this.loadData();
            }
          });
        } else {
          this.toast.success('Contact updated successfully');
          this.submitting.set(false);
          this.closeEdit();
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

  confirmDelete() {
    this.showDeleteConfirm.set(true);
  }

  cancelDelete() {
    this.showDeleteConfirm.set(false);
  }

  deleteContact() {
    this.submitting.set(true);
    this.api.delete(this.contactId).subscribe({
      next: () => {
        this.toast.success('Contact deleted successfully');
        this.submitting.set(false);
        this.showDeleteConfirm.set(false);
        this.router.navigate(['/contacts']);
      },
      error: (err: HttpErrorResponse) => {
        this.submitting.set(false);
        this.showDeleteConfirm.set(false);
        if (err.status === 409) {
          this.toast.error('Cannot delete contact. It has associated deals.');
        } else {
          const errMsg = err.error?.error?.message || err.error?.message || 'Failed to delete contact';
          this.toast.error(errMsg);
        }
      }
    });
  }
}

