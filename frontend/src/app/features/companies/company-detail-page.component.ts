import { Component, OnInit, inject, signal } from '@angular/core';
import { CommonModule, DatePipe, CurrencyPipe } from '@angular/common';
import { ActivatedRoute, Router, RouterModule } from '@angular/router';
import { HttpErrorResponse } from '@angular/common/http';
import { CompanyApiService, Company, CompanyCreateRequest } from '../../core/services/api/company-api.service';
import { ToastService } from '../../core/services/toast.service';
import { CompanyFormComponent } from './components/company-form/company-form.component';
import { ConfirmationDialogComponent } from '../../shared/components/confirmation-dialog/confirmation-dialog.component';
import { LoadingStateComponent, ErrorStateComponent } from '../../shared/components/states/states.component';
import { Contact } from '../../core/services/api/contact-api.service';
import { Deal } from '../../core/services/api/deal-api.service';
import { CustomPropertiesPanelComponent } from '../../shared/components/custom-properties/custom-properties-panel.component';
import { CustomPropertyApiService } from '../../core/services/api/custom-property-api.service';
import { ActivityTimelineComponent } from '../../shared/components/activity-timeline/activity-timeline.component';

@Component({
  selector: 'crm-company-detail-page',
  standalone: true,
  imports: [
    CommonModule, RouterModule, DatePipe, CurrencyPipe,
    CompanyFormComponent, ConfirmationDialogComponent,
    LoadingStateComponent, ErrorStateComponent, CustomPropertiesPanelComponent,
    ActivityTimelineComponent
  ],
  template: `
    <div class="page-header" style="margin-bottom: 24px;">
      <a routerLink="/companies" class="btn btn-ghost" style="margin-bottom: 16px; display: inline-flex; align-items: center;">
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" style="margin-right: 8px;"><line x1="19" y1="12" x2="5" y2="12"></line><polyline points="12 19 5 12 12 5"></polyline></svg>
        Back to Companies
      </a>
    </div>

    <crm-loading-state *ngIf="loading()"></crm-loading-state>
    <crm-error-state *ngIf="error()" [message]="error()!" (retry)="loadData()"></crm-error-state>

    <div class="page-content" *ngIf="company() && !loading()">
      
      <!-- Record Header -->
      <div class="record-header-wrapper">
        <div class="record-avatar-container">
          <svg width="32" height="32" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M3 21h18"></path><path d="M5 21V5a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2v16"></path><path d="M9 7h6"></path><path d="M9 11h6"></path><path d="M9 15h6"></path></svg>
        </div>
        <div class="record-header-main">
          <div class="record-title-row">
            <h1 class="record-title">{{ company()?.companyName || 'Loading...' }}</h1>
            <svg class="record-verified-icon" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M22 11.08V12a10 10 0 1 1-5.93-9.14"></path><polyline points="22 4 12 14.01 9 11.01"></polyline></svg>
          </div>
          <div class="record-subtitle" *ngIf="company()?.domain || company()?.website">
            {{ company()?.domain }}
            <a *ngIf="company()?.website" [href]="company()?.website" target="_blank">
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" style="margin-left: 4px;"><path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6"></path><polyline points="15 3 21 3 21 9"></polyline><line x1="10" y1="14" x2="21" y2="3"></line></svg>
            </a>
          </div>
          <div class="record-badges">
            <span class="status-badge badge-blue" *ngIf="company()?.companyType">{{ company()?.companyType }}</span>
            <span class="status-badge" [ngClass]="getLifecycleBadgeClass(company()?.lifecycleStage)" *ngIf="company()?.lifecycleStage">{{ company()?.lifecycleStage }}</span>
            <span class="status-badge badge-gray" *ngIf="company()?.industry">{{ company()?.industry }}</span>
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
          <div class="metric-icon metric-icon-blue">
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"></path><circle cx="9" cy="7" r="4"></circle><path d="M23 21v-2a4 4 0 0 0-3-3.87"></path><path d="M16 3.13a4 4 0 0 1 0 7.75"></path></svg>
          </div>
          <div class="metric-content">
            <div class="metric-label">Employees</div>
            <div class="metric-value">{{ company()?.numberOfEmployees || '—' }}</div>
          </div>
        </div>
        <div class="metric-card">
          <div class="metric-icon metric-icon-green">
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><line x1="12" y1="1" x2="12" y2="23"></line><path d="M17 5H9.5a3.5 3.5 0 0 0 0 7h5a3.5 3.5 0 0 1 0 7H6"></path></svg>
          </div>
          <div class="metric-content">
            <div class="metric-label">Annual Revenue</div>
            <div class="metric-value">{{ company()?.annualRevenue ? (company()?.annualRevenue | currency:'INR':'symbol':'1.0-0') : '—' }}</div>
          </div>
        </div>
        <div class="metric-card">
          <div class="metric-icon metric-icon-purple">
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2"></path><circle cx="12" cy="7" r="4"></circle></svg>
          </div>
          <div class="metric-content">
            <div class="metric-label">Contacts</div>
            <div class="metric-value">{{ contacts().length }}</div>
          </div>
        </div>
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
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"></path><polyline points="14 2 14 8 20 8"></polyline><line x1="16" y1="13" x2="8" y2="13"></line><line x1="16" y1="17" x2="8" y2="17"></line><polyline points="10 9 9 9 8 9"></polyline></svg>
              Company Information
            </h3>
            <div class="detail-grid">
              <div class="detail-item">
                <span class="detail-label">Industry</span>
                <span class="detail-value">{{ company()?.industry || '—' }}</span>
              </div>
              <div class="detail-item">
                <span class="detail-label">Company Type</span>
                <span class="detail-value">{{ company()?.companyType || '—' }}</span>
              </div>
              <div class="detail-item">
                <span class="detail-label">Lifecycle Stage</span>
                <span class="detail-value">
                  <span class="status-badge" [ngClass]="getLifecycleBadgeClass(company()?.lifecycleStage)" *ngIf="company()?.lifecycleStage">
                    {{ company()?.lifecycleStage }}
                  </span>
                  <span *ngIf="!company()?.lifecycleStage">—</span>
                </span>
              </div>
              <div class="detail-item">
                <span class="detail-label">Website</span>
                <span class="detail-value">
                  <a *ngIf="company()?.website" [href]="company()?.website" target="_blank">{{ company()?.website }}</a>
                  <span *ngIf="!company()?.website">—</span>
                </span>
              </div>
              <div class="detail-item">
                <span class="detail-label">Domain</span>
                <span class="detail-value">{{ company()?.domain || '—' }}</span>
              </div>
              <div class="detail-item">
                <span class="detail-label">LinkedIn Page</span>
                <span class="detail-value">
                  <a *ngIf="company()?.linkedinCompanyPage" [href]="company()?.linkedinCompanyPage" target="_blank">View Profile <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6"></path><polyline points="15 3 21 3 21 9"></polyline><line x1="10" y1="14" x2="21" y2="3"></line></svg></a>
                  <span *ngIf="!company()?.linkedinCompanyPage">—</span>
                </span>
              </div>
              <div class="detail-item">
                <span class="detail-label">Phone</span>
                <span class="detail-value">{{ company()?.phone || '—' }}</span>
              </div>
              <div class="detail-item detail-item--full">
                <span class="detail-label">Description</span>
                <span class="detail-value" style="white-space: pre-wrap;">{{ company()?.description || '—' }}</span>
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
                  <ng-container *ngIf="company()?.address || company()?.city || company()?.stateRegion || company()?.postalCode || company()?.countryRegion">
                    {{ company()?.address }}<br *ngIf="company()?.address" />
                    {{ company()?.city }} {{ company()?.stateRegion }} {{ company()?.postalCode }}<br *ngIf="company()?.city || company()?.stateRegion" />
                    {{ company()?.countryRegion }}
                  </ng-container>
                  <span *ngIf="!company()?.address && !company()?.city && !company()?.stateRegion && !company()?.postalCode && !company()?.countryRegion">—</span>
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
                <span class="detail-value">{{ company()?.createdByName || '—' }}</span>
              </div>
              <div class="detail-item">
                <span class="detail-label">Created Date</span>
                <span class="detail-value">{{ company()?.createdAt | date:'medium' }}</span>
              </div>
              <div class="detail-item">
                <span class="detail-label">Modified By</span>
                <span class="detail-value">{{ company()?.updatedByName || '—' }}</span>
              </div>
              <div class="detail-item">
                <span class="detail-label">Last Modified Date</span>
                <span class="detail-value">{{ company()?.updatedAt | date:'medium' }}</span>
              </div>
            </div>
          </div>

          <!-- Custom Properties — rendered inline inside the left column -->
          <crm-custom-properties-panel
            entityType="COMPANY"
            [entityId]="companyId">
          </crm-custom-properties-panel>

          <!-- Activity Timeline -->
          <crm-activity-timeline
            entityType="COMPANY"
            [entityId]="companyId"
            [entityDisplayName]="company()?.companyName">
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
              <a *ngIf="contacts().length > 0" routerLink="/contacts" class="btn btn-ghost" style="padding: 4px 8px; font-size: 12px; height: auto;">View all</a>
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

          <div class="record-section" style="padding: 16px;">
            <div class="related-list-header">
              <h3 class="record-section-title" style="margin: 0;">
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="2" y="7" width="20" height="14" rx="2" ry="2"></rect><path d="M16 21V5a2 2 0 0 0-2-2h-4a2 2 0 0 0-2 2v16"></path></svg>
                Related Deals
              </h3>
              <a *ngIf="deals().length > 0" routerLink="/deals" class="btn btn-ghost" style="padding: 4px 8px; font-size: 12px; height: auto;">View all</a>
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
          <h2 class="details-title">Edit Company</h2>
          <button class="btn btn-icon" (click)="closeEdit()">×</button>
        </div>
        <div style="padding: 24px;">
          <crm-company-form 
            [initialData]="company()!"
            [submitting]="submitting()"
            (save)="updateCompany($event)" 
            (cancel)="closeEdit()">
          </crm-company-form>
        </div>
      </div>
    </div>


    <!-- Delete Confirmation -->
    <crm-confirmation-dialog
      *ngIf="showDeleteConfirm()"
      title="Delete Company"
      message="Are you sure you want to delete {{ company()?.companyName }}? This action cannot be undone."
      confirmText="Delete"
      confirmTheme="danger"
      [loading]="submitting()"
      (confirm)="deleteCompany()"
      (cancel)="cancelDelete()">
    </crm-confirmation-dialog>
  `
})
export class CompanyDetailPageComponent implements OnInit {
  private route = inject(ActivatedRoute);
  private router = inject(Router);
  private api = inject(CompanyApiService);
  private toast = inject(ToastService);

  private propApi = inject(CustomPropertyApiService);

  companyId = '';
  company = signal<Company | undefined>(undefined);
  contacts = signal<Contact[]>([]);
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
        this.companyId = id;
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

    this.api.get(this.companyId).subscribe({
      next: (res) => {
        this.company.set(res.data);
        this.loadRelations();
      },
      error: (err: HttpErrorResponse) => {
        this.error.set('Failed to load company details.');
        this.loading.set(false);
      }
    });
  }

  loadRelations() {
    this.api.getContacts(this.companyId).subscribe({
      next: (res) => this.contacts.set(res.data as Contact[])
    });
    this.api.getDeals(this.companyId).subscribe({
      next: (res) => {
        this.deals.set(res.data as Deal[]);
        this.loading.set(false);
      }
    });
  }

  openEdit() {
    this.showEditModal.set(true);
  }

  closeEdit() {
    this.showEditModal.set(false);
  }

  updateCompany(data: any) {
    this.submitting.set(true);
    const { customProperties, ...entityPayload } = data;
    this.api.update(this.companyId, entityPayload).subscribe({
      next: () => {
        if (customProperties && Object.keys(customProperties).length > 0) {
          this.propApi.setValues('COMPANY', this.companyId, customProperties).subscribe({
            next: () => {
              this.toast.success('Company updated successfully');
              this.submitting.set(false);
              this.closeEdit();
              this.loadData();
            },
            error: () => {
              this.toast.success('Company updated, but custom properties could not be saved');
              this.submitting.set(false);
              this.closeEdit();
              this.loadData();
            }
          });
        } else {
          this.toast.success('Company updated successfully');
          this.submitting.set(false);
          this.closeEdit();
          this.loadData();
        }
      },
      error: (err: HttpErrorResponse) => {
        const errMsg = err.error?.error?.message || err.error?.message || 'Failed to update company';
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

  deleteCompany() {
    this.submitting.set(true);
    this.api.delete(this.companyId).subscribe({
      next: () => {
        this.toast.success('Company deleted successfully');
        this.submitting.set(false);
        this.showDeleteConfirm.set(false);
        this.router.navigate(['/companies']);
      },
      error: (err: HttpErrorResponse) => {
        this.submitting.set(false);
        this.showDeleteConfirm.set(false);
        if (err.status === 409) {
          this.toast.error('Cannot delete company. It has associated contacts or deals.');
        } else {
          const errMsg = err.error?.error?.message || err.error?.message || 'Failed to delete company';
          this.toast.error(errMsg);
        }
      }
    });
  }
}

