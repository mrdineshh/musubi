import { Component, OnInit, inject, signal } from '@angular/core';
import { CommonModule, DatePipe, CurrencyPipe } from '@angular/common';
import { ActivatedRoute, Router, RouterModule } from '@angular/router';
import { HttpErrorResponse } from '@angular/common/http';
import { ContactApiService, Contact } from '../../core/services/api/contact-api.service';
import { Company } from '../../core/services/api/company-api.service';
import { Deal } from '../../core/services/api/deal-api.service';
import { ToastService } from '../../core/services/toast.service';
import { ContactFormComponent } from './components/contact-form/contact-form.component';
import { ConfirmationDialogComponent } from '../../shared/components/confirmation-dialog/confirmation-dialog.component';
import { LoadingStateComponent, ErrorStateComponent } from '../../shared/components/states/states.component';
import { CustomPropertiesPanelComponent } from '../../shared/components/custom-properties/custom-properties-panel.component';
import { CustomPropertyApiService } from '../../core/services/api/custom-property-api.service';
import { ActivityTimelineComponent } from '../../shared/components/activity-timeline/activity-timeline.component';
import { RelatedRecordsPanelComponent } from '../../shared/components/related-records/related-records-panel.component';
import { OwnershipPanelComponent } from '../../shared/components/ownership-panel/ownership-panel.component';
import { OwnerSummary } from '../../core/services/api/ownership-api.service';

@Component({
  selector: 'crm-contact-detail-page',
  standalone: true,
  imports: [
    CommonModule, RouterModule, DatePipe,
    ContactFormComponent, ConfirmationDialogComponent,
    LoadingStateComponent, ErrorStateComponent, CustomPropertiesPanelComponent,
    ActivityTimelineComponent, RelatedRecordsPanelComponent, OwnershipPanelComponent
  ],
  template: `
    <div class="workspace-page-container">
      <!-- Top Breadcrumb & Action Bar -->
      <div class="workspace-top-bar">
        <div class="workspace-breadcrumbs">
          <a routerLink="/contacts" class="breadcrumb-back-link">
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><line x1="19" y1="12" x2="5" y2="12"></line><polyline points="12 19 5 12 12 5"></polyline></svg>
            Contacts
          </a>
          <span class="breadcrumb-separator">›</span>
          <span class="breadcrumb-current">{{ contact()?.firstName }} {{ contact()?.lastName }}</span>
        </div>

        <div class="workspace-actions" *ngIf="contact() && !loading()">
          <button *ngIf="contact()?.canEdit !== false" class="btn btn-ghost btn-sm" (click)="openEdit()">
            <svg class="btn-icon-svg" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"></path><path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z"></path></svg>
            Edit
          </button>
          <button *ngIf="contact()?.canDelete !== false" class="btn btn-danger btn-sm" (click)="confirmDelete()">
            <svg class="btn-icon-svg" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="3 6 5 6 21 6"></polyline><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"></path></svg>
            Delete
          </button>
        </div>
      </div>

      <crm-loading-state *ngIf="loading()"></crm-loading-state>
      <crm-error-state *ngIf="error()" [message]="error()!" (retry)="loadData()"></crm-error-state>

      <!-- ─── 3-COLUMN WORKSPACE ────────────────────────────────────────────── -->
      <div class="workspace-grid" *ngIf="contact() && !loading()">
      
      <!-- ─── LEFT COLUMN: RECORD INFO ────────────────────────────────────── -->
      <div class="workspace-col workspace-col--left">
        
        <!-- Header / Identity Card -->
        <div class="record-profile-card">
          <div class="profile-avatar-row">
            <div class="record-avatar avatar-contact">
              {{ getInitials(contact()?.firstName, contact()?.lastName) }}
            </div>
            <div class="profile-title-block">
              <h2 class="profile-name">{{ contact()?.firstName }} {{ contact()?.lastName }}</h2>
              <div class="profile-tagline" *ngIf="contact()?.jobTitle || company()?.companyName">
                {{ contact()?.jobTitle }}
                <span *ngIf="contact()?.jobTitle && company()?.companyName">·</span>
                <a *ngIf="company()?.companyName" [routerLink]="['/companies', company()?.id]" class="link-muted">
                  {{ company()?.companyName }}
                </a>
              </div>
            </div>
          </div>

          <div class="profile-badges-row">
            <span class="status-badge" [ngClass]="getLifecycleBadgeClass(contact()?.lifecycleStage)" *ngIf="contact()?.lifecycleStage">
              {{ contact()?.lifecycleStage }}
            </span>
            <span class="status-badge" [ngClass]="getLeadStatusBadgeClass(contact()?.leadStatus)" *ngIf="contact()?.leadStatus">
              {{ contact()?.leadStatus }}
            </span>
          </div>
        </div>

        <!-- About Section -->
        <div class="info-card">
          <div class="info-card-header">
            <h3 class="info-card-title">About</h3>
          </div>

          <div class="property-rows-list">
            <div class="property-row">
              <span class="prop-label">First Name</span>
              <span class="prop-value font-medium">{{ contact()?.firstName }}</span>
            </div>

            <div class="property-row">
              <span class="prop-label">Last Name</span>
              <span class="prop-value font-medium">{{ contact()?.lastName }}</span>
            </div>

            <div class="property-row" *ngIf="contact()?.email">
              <span class="prop-label">Email</span>
              <span class="prop-value">
                <a [href]="'mailto:' + contact()?.email" class="link-with-icon">
                  <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M4 4h16c1.1 0 2 .9 2 2v12c0 1.1-.9 2-2 2H4c-1.1 0-2-.9-2-2V6c0-1.1.9-2 2-2z"></path><polyline points="22,6 12,13 2,6"></polyline></svg>
                  {{ contact()?.email }}
                </a>
              </span>
            </div>

            <div class="property-row" *ngIf="contact()?.phone">
              <span class="prop-label">Phone</span>
              <span class="prop-value">
                <a [href]="'tel:' + contact()?.phone" class="link-with-icon">
                  <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M22 16.92v3a2 2 0 0 1-2.18 2 19.79 19.79 0 0 1-8.63-3.07 19.5 19.5 0 0 1-6-6 19.79 19.79 0 0 1-3.07-8.67A2 2 0 0 1 4.11 2h3a2 2 0 0 1 2 1.72 12.84 12.84 0 0 0 .7 2.81 2 2 0 0 1-.45 2.11L8.09 9.91a16 16 0 0 0 6 6l1.27-1.27a2 2 0 0 1 2.11-.45 12.84 12.84 0 0 0 2.81.7A2 2 0 0 1 22 16.92z"></path></svg>
                  {{ contact()?.phone }}
                </a>
              </span>
            </div>

            <div class="property-row" *ngIf="contact()?.mobilePhone">
              <span class="prop-label">Mobile Phone</span>
              <span class="prop-value">{{ contact()?.mobilePhone }}</span>
            </div>

            <div class="property-row">
              <span class="prop-label">Job Title</span>
              <span class="prop-value">{{ contact()?.jobTitle || '—' }}</span>
            </div>

            <div class="property-row" *ngIf="company()?.companyName">
              <span class="prop-label">Company</span>
              <span class="prop-value">
                <a [routerLink]="['/companies', company()?.id]" class="link-primary font-medium">
                  {{ company()?.companyName }}
                </a>
              </span>
            </div>

            <div class="property-row">
              <span class="prop-label">Lifecycle Stage</span>
              <span class="prop-value">
                <span class="status-badge" [ngClass]="getLifecycleBadgeClass(contact()?.lifecycleStage)" *ngIf="contact()?.lifecycleStage">
                  {{ contact()?.lifecycleStage }}
                </span>
                <span *ngIf="!contact()?.lifecycleStage">—</span>
              </span>
            </div>

            <div class="property-row">
              <span class="prop-label">Lead Status</span>
              <span class="prop-value">
                <span class="status-badge" [ngClass]="getLeadStatusBadgeClass(contact()?.leadStatus)" *ngIf="contact()?.leadStatus">
                  {{ contact()?.leadStatus }}
                </span>
                <span *ngIf="!contact()?.leadStatus">—</span>
              </span>
            </div>

            <div class="property-row">
              <span class="prop-label">Assigned Team</span>
              <span class="prop-value">
                <span *ngIf="contact()?.assignedTeam" class="status-badge badge-blue">
                  {{ contact()?.assignedTeam?.name }}
                </span>
                <span *ngIf="!contact()?.assignedTeam" style="color: var(--text-muted);">—</span>
              </span>
            </div>

            <div class="property-row" *ngIf="contact()?.timeZone">
              <span class="prop-label">Time Zone</span>
              <span class="prop-value">{{ contact()?.timeZone }}</span>
            </div>

            <div class="property-row" *ngIf="contact()?.address || contact()?.city || contact()?.countryRegion">
              <span class="prop-label">Address</span>
              <span class="prop-value">
                {{ contact()?.address }}
                <span *ngIf="contact()?.city"><br/>{{ contact()?.city }}, {{ contact()?.stateRegion }} {{ contact()?.postalCode }}</span>
                <span *ngIf="contact()?.countryRegion"><br/>{{ contact()?.countryRegion }}</span>
              </span>
            </div>
          </div>
        </div>

        <!-- Ownership, Sharing & Team Access Panel -->
        <app-ownership-panel
          objectType="contact"
          [recordId]="contactId"
          [owner]="contact()?.owner"
          [assignedTeam]="contact()?.assignedTeam"
          [createdById]="contact()?.createdById"
          (ownerChanged)="onOwnerChanged($event)"
          (teamChanged)="onTeamChanged($event)">
        </app-ownership-panel>

        <!-- Custom Properties Panel -->
        <crm-custom-properties-panel
          entityType="CONTACT"
          [entityId]="contactId">
        </crm-custom-properties-panel>

        <!-- System Information -->
        <div class="info-card">
          <div class="info-card-header">
            <h3 class="info-card-title">System Information</h3>
          </div>
          <div class="property-rows-list">
            <div class="property-row">
              <span class="prop-label">Created Date</span>
              <span class="prop-value">{{ contact()?.createdAt | date:'mediumDate' }}</span>
            </div>
            <div class="property-row">
              <span class="prop-label">Modified By</span>
              <span class="prop-value">{{ contact()?.updatedByName || '—' }}</span>
            </div>
            <div class="property-row">
              <span class="prop-label">Last Modified</span>
              <span class="prop-value">{{ contact()?.updatedAt | date:'mediumDate' }}</span>
            </div>
          </div>
        </div>

      </div>

      <!-- ─── CENTER COLUMN: ACTIVITY WORKSPACE ───────────────────────────── -->
      <div class="workspace-col workspace-col--center">
        <crm-activity-timeline
          entityType="CONTACT"
          [entityId]="contactId"
          [entityDisplayName]="(contact()?.firstName || '') + ' ' + (contact()?.lastName || '')"
          [canCreate]="contact()?.canActivity !== false"
          [canEdit]="contact()?.canActivity !== false"
          [canDelete]="contact()?.canActivity !== false">
        </crm-activity-timeline>
      </div>

      <!-- ─── RIGHT COLUMN: RELATED RECORDS ───────────────────────────────── -->
      <div class="workspace-col workspace-col--right">
        <crm-related-records-panel
          [currentType]="'CONTACT'"
          [currentId]="contactId"
          [currentDisplayName]="(contact()?.firstName || '') + ' ' + (contact()?.lastName || '')"
          [company]="company() || null"
          [deals]="deals()">
        </crm-related-records-panel>
      </div>

    </div>
  </div>

    <!-- Edit Modal -->
    <div *ngIf="showEditModal()" class="modal-backdrop" (click)="closeEdit()">
      <div class="modal-box" (click)="$event.stopPropagation()">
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
      border-radius: 50%;
      display: flex;
      align-items: center;
      justify-content: center;
      flex-shrink: 0;
      font-weight: 700;
      font-size: 13.5px;
    }
    .avatar-contact {
      background: #fdf2f8;
      color: #db2777;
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
export class ContactDetailPageComponent implements OnInit {
  private route = inject(ActivatedRoute);
  private router = inject(Router);
  private api = inject(ContactApiService);
  private propApi = inject(CustomPropertyApiService);
  private toast = inject(ToastService);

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

  getLifecycleBadgeClass(stage?: string): string {
    if (!stage) return 'badge-gray';
    switch (stage.toLowerCase()) {
      case 'new': return 'badge-blue';
      case 'marketing qualified':
      case 'marketing qualified lead': return 'badge-purple';
      case 'sales qualified':
      case 'sales qualified lead': return 'badge-indigo';
      case 'opportunity': return 'badge-amber';
      case 'customer': return 'badge-green';
      default: return 'badge-gray';
    }
  }

  getLeadStatusBadgeClass(status?: string): string {
    if (!status) return 'badge-gray';
    switch (status.toLowerCase()) {
      case 'new': return 'badge-blue';
      case 'in progress': return 'badge-amber';
      case 'connected': return 'badge-connected';
      case 'low engagement': return 'badge-low-engagement';
      case 'high engagement': return 'badge-high-engagement';
      case 're-marketing':
      case 'remarketing': return 'badge-remarketing';
      case 'unqualified drop':
      case 'unqualified': return 'badge-unqualified';
      default: return 'badge-gray';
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

    this.api.get(this.contactId).subscribe({
      next: (res) => {
        this.contact.set(res.data);
        this.loadRelations();
      },
      error: (err: HttpErrorResponse) => {
        if (err?.status === 403) {
          this.error.set("You don't have the necessary permission to view this contact. Please contact an administrator.");
        } else if (err?.status === 404) {
          this.error.set('Contact not found.');
        } else {
          this.error.set('Failed to load contact details.');
        }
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

  onOwnerChanged(newOwner: OwnerSummary | null): void {
    this.contact.update(c => c ? { ...c, owner: newOwner || undefined } : c);
  }

  onTeamChanged(newTeam: any): void {
    this.contact.update(c => c ? { ...c, assignedTeam: newTeam || null } : c);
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
