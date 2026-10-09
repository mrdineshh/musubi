import { Component, OnInit, inject, signal } from '@angular/core';
import { CommonModule, DatePipe, CurrencyPipe } from '@angular/common';
import { ActivatedRoute, Router, RouterModule } from '@angular/router';
import { HttpErrorResponse } from '@angular/common/http';
import { CompanyApiService, Company } from '../../core/services/api/company-api.service';
import { ToastService } from '../../core/services/toast.service';
import { CompanyFormComponent } from './components/company-form/company-form.component';
import { ConfirmationDialogComponent } from '../../shared/components/confirmation-dialog/confirmation-dialog.component';
import { LoadingStateComponent, ErrorStateComponent } from '../../shared/components/states/states.component';
import { Contact } from '../../core/services/api/contact-api.service';
import { Deal } from '../../core/services/api/deal-api.service';
import { CustomPropertiesPanelComponent } from '../../shared/components/custom-properties/custom-properties-panel.component';
import { CustomPropertyApiService } from '../../core/services/api/custom-property-api.service';
import { ActivityTimelineComponent } from '../../shared/components/activity-timeline/activity-timeline.component';
import { RelatedRecordsPanelComponent } from '../../shared/components/related-records/related-records-panel.component';
import { OwnershipPanelComponent } from '../../shared/components/ownership-panel/ownership-panel.component';
import { OwnerSummary } from '../../core/services/api/ownership-api.service';

import { CrmDatePipe } from '../../shared/pipes/crm-date.pipe';
import { CrmCurrencyPipe } from '../../shared/pipes/crm-currency.pipe';
import { CrmPhonePipe } from '../../shared/pipes/crm-phone.pipe';

@Component({
  selector: 'crm-company-detail-page',
  standalone: true,
  imports: [
    CommonModule, RouterModule, CrmDatePipe, CrmCurrencyPipe, CrmPhonePipe,
    CompanyFormComponent, ConfirmationDialogComponent,
    LoadingStateComponent, ErrorStateComponent, CustomPropertiesPanelComponent,
    ActivityTimelineComponent, RelatedRecordsPanelComponent, OwnershipPanelComponent
  ],
  template: `
    <div class="workspace-page-container">
      <!-- Top Breadcrumb & Action Bar -->
      <div class="workspace-top-bar">
        <div class="workspace-breadcrumbs">
          <a routerLink="/companies" class="breadcrumb-back-link">
            <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><polyline points="15 18 9 12 15 6"></polyline></svg>
            Companies
          </a>
          <span class="breadcrumb-separator">›</span>
          <span class="breadcrumb-current">{{ company()?.companyName || 'Loading...' }}</span>
        </div>

        <div class="workspace-actions" *ngIf="company() && !loading()">
          <button *ngIf="company()?.canEdit !== false" class="btn btn-secondary btn-sm" (click)="openEdit()">
            <svg class="btn-icon-svg" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"></path><path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z"></path></svg>
            Edit
          </button>
          <button *ngIf="company()?.canDelete !== false" class="btn btn-ghost btn-sm btn-delete-record" (click)="confirmDelete()">
            <svg class="btn-icon-svg" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="3 6 5 6 21 6"></polyline><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"></path></svg>
            Delete
          </button>
        </div>
      </div>

      <crm-loading-state *ngIf="loading()"></crm-loading-state>
      <crm-error-state *ngIf="error()" [message]="error()!" (retry)="loadData()"></crm-error-state>

      <!-- ─── 3-COLUMN WORKSPACE ────────────────────────────────────────────── -->
      <div class="workspace-grid" *ngIf="company() && !loading()">
      
      <!-- ─── LEFT COLUMN: RECORD INFO ────────────────────────────────────── -->
      <div class="workspace-col workspace-col--left">
        
        <!-- Header / Identity Card -->
        <div class="record-profile-card">
          <div class="profile-card-top">
            <div class="profile-avatar-row">
              <div class="record-avatar avatar-company">
                <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M3 21h18"></path><path d="M5 21V5a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2v16"></path><path d="M9 7h6"></path><path d="M9 11h6"></path><path d="M9 15h6"></path></svg>
              </div>
              <div class="profile-title-block">
                <h2 class="profile-name">{{ company()?.companyName }}</h2>
                <div class="profile-tagline" *ngIf="company()?.domain || company()?.website">
                  {{ company()?.domain || company()?.website }}
                </div>
              </div>
            </div>
            <div class="profile-menu-wrap">
              <button class="btn btn-icon btn-sm" (click)="openEdit()" title="Options">•••</button>
            </div>
          </div>

          <div class="profile-badges-row" *ngIf="company()?.lifecycleStage || company()?.companyType || company()?.industry">
            <span class="status-badge" [ngClass]="getLifecycleBadgeClass(company()?.lifecycleStage)" *ngIf="company()?.lifecycleStage">
              {{ company()?.lifecycleStage }}
            </span>
            <span class="status-badge badge-gray" *ngIf="company()?.companyType">{{ company()?.companyType }}</span>
            <span class="status-badge badge-gray" *ngIf="company()?.industry">{{ company()?.industry }}</span>
          </div>
        </div>

        <!-- About Section -->
        <div class="info-card">
          <div class="info-card-header">
            <h3 class="info-card-title">Company Information</h3>
          </div>

          <div class="property-rows-list">
            <div class="property-row">
              <div class="prop-label-wrap">
                <svg class="prop-icon" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M3 21h18"></path><path d="M5 21V5a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2v16"></path><path d="M9 7h6"></path><path d="M9 11h6"></path><path d="M9 15h6"></path></svg>
                <span class="prop-label">Company Name</span>
              </div>
              <span class="prop-value font-medium">{{ company()?.companyName }}</span>
            </div>

            <div class="property-row" *ngIf="company()?.domain || company()?.website">
              <div class="prop-label-wrap">
                <svg class="prop-icon" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="10"></circle><line x1="2" y1="12" x2="22" y2="12"></line><path d="M12 2a15.3 15.3 0 0 1 4 10 15.3 15.3 0 0 1-4 10 15.3 15.3 0 0 1-4-10 15.3 15.3 0 0 1 4-10z"></path></svg>
                <span class="prop-label">Domain</span>
              </div>
              <span class="prop-value">
                <a [href]="company()?.website || ('http://' + company()?.domain)" target="_blank" class="link-primary link-with-icon">
                  {{ company()?.domain || company()?.website }}
                  <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6"></path><polyline points="15 3 21 3 21 9"></polyline><line x1="10" y1="14" x2="21" y2="3"></line></svg>
                </a>
              </span>
            </div>

            <div class="property-row">
              <div class="prop-label-wrap">
                <svg class="prop-icon" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="2" y="7" width="20" height="14" rx="2" ry="2"></rect><path d="M16 21V5a2 2 0 0 0-2-2h-4a2 2 0 0 0-2 2v16"></path></svg>
                <span class="prop-label">Industry</span>
              </div>
              <span class="prop-value">{{ company()?.industry || '—' }}</span>
            </div>

            <div class="property-row">
              <div class="prop-label-wrap">
                <svg class="prop-icon" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M16 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"></path><circle cx="8.5" cy="7" r="4"></circle><polyline points="17 11 19 13 23 9"></polyline></svg>
                <span class="prop-label">Lifecycle Stage</span>
              </div>
              <span class="prop-value">
                <span class="status-badge" [ngClass]="getLifecycleBadgeClass(company()?.lifecycleStage)" *ngIf="company()?.lifecycleStage">
                  {{ company()?.lifecycleStage }}
                </span>
                <span *ngIf="!company()?.lifecycleStage">—</span>
              </span>
            </div>

            <div class="property-row">
              <div class="prop-label-wrap">
                <svg class="prop-icon" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"></path><circle cx="9" cy="7" r="4"></circle><path d="M23 21v-2a4 4 0 0 0-3-3.87"></path><path d="M16 3.13a4 4 0 0 1 0 7.75"></path></svg>
                <span class="prop-label">Assigned Team</span>
              </div>
              <span class="prop-value">
                <span *ngIf="company()?.assignedTeam" class="status-badge badge-gray">
                  {{ company()?.assignedTeam?.name }}
                </span>
                <span *ngIf="!company()?.assignedTeam" style="color: var(--text-muted);">—</span>
              </span>
            </div>

            <div class="property-row">
              <div class="prop-label-wrap">
                <svg class="prop-icon" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"></path><circle cx="9" cy="7" r="4"></circle></svg>
                <span class="prop-label">Employees</span>
              </div>
              <span class="prop-value">{{ company()?.numberOfEmployees || '—' }}</span>
            </div>

            <div class="property-row">
              <div class="prop-label-wrap">
                <svg class="prop-icon" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><line x1="12" y1="1" x2="12" y2="23"></line><path d="M17 5H9.5a3.5 3.5 0 0 0 0 7h5a3.5 3.5 0 0 1 0 7H6"></path></svg>
                <span class="prop-label">Annual Revenue</span>
              </div>
              <span class="prop-value">{{ company()?.annualRevenue ? (company()?.annualRevenue | crmCurrency:'INR') : '—' }}</span>
            </div>

            <div class="property-row" *ngIf="company()?.phone">
              <div class="prop-label-wrap">
                <svg class="prop-icon" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M22 16.92v3a2 2 0 0 1-2.18 2 19.79 19.79 0 0 1-8.63-3.07 19.5 19.5 0 0 1-6-6 19.79 19.79 0 0 1-3.07-8.67A2 2 0 0 1 4.11 2h3a2 2 0 0 1 2 1.72 12.84 12.84 0 0 0 .7 2.81 2 2 0 0 1-.45 2.11L8.09 9.91a16 16 0 0 0 6 6l1.27-1.27a2 2 0 0 1 2.11-.45 12.84 12.84 0 0 0 2.81.7A2 2 0 0 1 22 16.92z"></path></svg>
                <span class="prop-label">Phone</span>
              </div>
              <span class="prop-value">
                <a [href]="'tel:' + company()?.phone" class="link-primary link-with-icon">
                  {{ company()?.phone | crmPhone }}
                </a>
              </span>
            </div>

            <div class="property-row" *ngIf="company()?.address || company()?.city || company()?.countryRegion">
              <div class="prop-label-wrap">
                <svg class="prop-icon" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M21 10c0 7-9 13-9 13s-9-6-9-13a9 9 0 0 1 18 0z"></path><circle cx="12" cy="10" r="3"></circle></svg>
                <span class="prop-label">Address</span>
              </div>
              <span class="prop-value">
                {{ company()?.address }}
                <span *ngIf="company()?.city"><br/>{{ company()?.city }}, {{ company()?.stateRegion }} {{ company()?.postalCode }}</span>
                <span *ngIf="company()?.countryRegion"><br/>{{ company()?.countryRegion }}</span>
              </span>
            </div>
          </div>
        </div>

        <!-- Ownership, Sharing & Team Access Panel -->
        <app-ownership-panel
          objectType="company"
          [recordId]="companyId"
          [owner]="company()?.owner"
          [assignedTeam]="company()?.assignedTeam"
          [createdById]="company()?.createdById"
          (ownerChanged)="onOwnerChanged($event)"
          (teamChanged)="onTeamChanged($event)">
        </app-ownership-panel>

        <!-- Custom Properties Panel -->
        <crm-custom-properties-panel
          entityType="COMPANY"
          [entityId]="companyId">
        </crm-custom-properties-panel>

        <!-- System Information -->
        <div class="info-card">
          <div class="info-card-header">
            <h3 class="info-card-title">System Information</h3>
          </div>
          <div class="property-rows-list">
            <div class="property-row">
              <span class="prop-label">Created By</span>
              <span class="prop-value">{{ company()?.createdByName || '—' }}</span>
            </div>
            <div class="property-row">
              <span class="prop-label">Created Date</span>
              <span class="prop-value">{{ company()?.createdAt | crmDate }}</span>
            </div>
            <div class="property-row">
              <span class="prop-label">Modified By</span>
              <span class="prop-value">{{ company()?.updatedByName || '—' }}</span>
            </div>
            <div class="property-row">
              <span class="prop-label">Last Modified</span>
              <span class="prop-value">{{ company()?.updatedAt | crmDate }}</span>
            </div>
          </div>
        </div>

      </div>

      <!-- ─── CENTER COLUMN: ACTIVITY WORKSPACE ───────────────────────────── -->
      <div class="workspace-col workspace-col--center">
        <crm-activity-timeline
          entityType="COMPANY"
          [entityId]="companyId"
          [entityDisplayName]="company()?.companyName"
          [canCreate]="company()?.canActivity !== false"
          [canEdit]="company()?.canActivity !== false"
          [canDelete]="company()?.canActivity !== false">
        </crm-activity-timeline>
      </div>

      <!-- ─── RIGHT COLUMN: RELATED RECORDS ───────────────────────────────── -->
      <div class="workspace-col workspace-col--right">
        <crm-related-records-panel
          [currentType]="'COMPANY'"
          [currentId]="companyId"
          [currentDisplayName]="company()?.companyName"
          [contacts]="contacts()"
          [deals]="deals()">
        </crm-related-records-panel>
      </div>

    </div>
  </div>

    <!-- Edit Modal -->
    <div *ngIf="showEditModal()" class="modal-backdrop" (click)="closeEdit()">
      <div class="crm-modal-container" style="max-width: 580px; max-height: 90vh; display: flex; flex-direction: column;" (click)="$event.stopPropagation()">
        <div class="crm-modal-header">
          <div class="crm-header-left">
            <div class="crm-type-badge-icon" style="background: #f0fdf4; color: #15803d;">
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="4" y="2" width="16" height="20" rx="2" ry="2"></rect><line x1="9" y1="22" x2="9" y2="22.01"></line><line x1="15" y1="22" x2="15" y2="22.01"></line><line x1="9" y1="18" x2="9" y2="18.01"></line><line x1="15" y1="18" x2="15" y2="18.01"></line><line x1="9" y1="14" x2="9" y2="14.01"></line><line x1="15" y1="14" x2="15" y2="14.01"></line><line x1="9" y1="10" x2="9" y2="10.01"></line><line x1="15" y1="10" x2="15" y2="10.01"></line><line x1="9" y1="6" x2="9" y2="6.01"></line><line x1="15" y1="6" x2="15" y2="6.01"></line></svg>
            </div>
            <div class="crm-header-text-block">
              <div class="crm-modal-main-title">Edit Company</div>
              <div class="crm-modal-main-subtitle">Update company information and CRM properties</div>
            </div>
          </div>
          <button type="button" class="crm-modal-close-btn" (click)="closeEdit()" title="Close">×</button>
        </div>
        <div style="padding: 14px 18px; overflow-y: auto;">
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
      padding: 0 4px 12px 4px;
    }

    /* ─── Top Bar ───────────────────────────────────────────────────────── */
    .workspace-top-bar {
      flex-shrink: 0;
      display: flex;
      align-items: center;
      justify-content: space-between;
      margin-bottom: 8px;
      padding: 2px 2px 4px 2px;
      border-bottom: 1px solid var(--border-light);
      flex-wrap: wrap;
      gap: 6px;
    }
    .workspace-breadcrumbs {
      display: flex;
      align-items: center;
      gap: 4px;
      font-size: 10px;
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
      color: var(--primary);
      background: var(--green-50);
    }
    .breadcrumb-separator {
      color: var(--text-muted);
      font-size: 9.5px;
    }
    .breadcrumb-current {
      font-weight: 700;
      color: var(--text-primary);
    }
    .workspace-actions {
      display: flex;
      align-items: center;
      gap: 5px;
    }
    .btn-delete-record {
      color: #b91c1c;
    }
    .btn-delete-record:hover {
      background: #fee2e2;
      color: #991b1b;
    }

    /* ─── 3-Column Workspace Grid (Compact Enterprise Scale) ────────────── */
    .workspace-grid {
      display: grid;
      grid-template-columns: minmax(190px, 215px) minmax(300px, 1fr) minmax(165px, 195px);
      gap: 8px;
      align-items: stretch;
      flex: 1;
      min-height: 0;
      height: 100%;
      overflow: hidden;
    }

    @media (max-width: 1200px) {
      .workspace-grid {
        grid-template-columns: minmax(180px, 205px) minmax(280px, 1fr) minmax(155px, 185px);
        gap: 6px;
      }
    }

    .workspace-col {
      display: flex;
      flex-direction: column;
      gap: 6px;
      min-height: 0;
      height: 100%;
      overflow-y: auto;
      overflow-x: hidden;
      padding-right: 2px;
    }

    .workspace-col::-webkit-scrollbar {
      width: 3px;
    }
    .workspace-col::-webkit-scrollbar-track {
      background: transparent;
    }
    .workspace-col::-webkit-scrollbar-thumb {
      background: #cbd6ce;
      border-radius: 3px;
    }
    .workspace-col::-webkit-scrollbar-thumb:hover {
      background: #9ab0a2;
    }

    /* ─── Left Column Cards ─────────────────────────────────────────────── */
    .record-profile-card {
      background: var(--bg-surface);
      border: 1px solid var(--border);
      border-radius: var(--radius-md);
      padding: 6px 9px;
      box-shadow: var(--shadow-sm);
    }
    .profile-card-top {
      display: flex;
      align-items: flex-start;
      justify-content: space-between;
      gap: 6px;
    }
    .profile-avatar-row {
      display: flex;
      align-items: center;
      gap: 8px;
    }
    .record-avatar {
      width: 28px;
      height: 28px;
      border-radius: 6px;
      display: flex;
      align-items: center;
      justify-content: center;
      flex-shrink: 0;
      font-weight: 700;
      font-size: 11px;
      background: #e2ede4;
      color: #143523;
      border: 1px solid #c7dcd0;
    }
    .avatar-company {
      background: #e2ede4;
      color: #143523;
      border-radius: 6px;
    }
    .profile-title-block {
      flex: 1;
      min-width: 0;
    }
    .profile-name {
      font-size: 12px;
      font-weight: 700;
      color: var(--text-primary);
      margin: 0;
      line-height: 1.25;
      word-break: break-word;
    }
    .profile-tagline {
      font-size: 9.5px;
      color: var(--text-muted);
      margin-top: 1px;
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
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

    .info-card {
      background: var(--bg-surface);
      border: 1px solid var(--border);
      border-radius: var(--radius-md);
      padding: 6px 9px;
      box-shadow: var(--shadow-sm);
    }
    .info-card-header {
      display: flex;
      align-items: center;
      justify-content: space-between;
      margin-bottom: 5px;
      padding-bottom: 3px;
      border-bottom: 1px solid var(--border-light);
    }
    .info-card-title {
      font-size: 10px;
      font-weight: 700;
      color: var(--text-primary);
      margin: 0;
      display: flex;
      align-items: center;
      gap: 4px;
    }

    .property-rows-list {
      display: flex;
      flex-direction: column;
      gap: 2px;
    }
    .property-row {
      display: flex;
      justify-content: space-between;
      align-items: center;
      gap: 4px;
      font-size: 9.5px;
      padding: 1px 0;
    }
    .prop-label-wrap {
      display: flex;
      align-items: center;
      gap: 4px;
      color: var(--text-secondary);
      flex-shrink: 0;
    }
    .prop-icon {
      color: var(--green-600);
      flex-shrink: 0;
      width: 11px;
      height: 11px;
    }
    .prop-label {
      color: var(--text-secondary);
      font-weight: 500;
      font-size: 9.5px;
    }
    .prop-value {
      color: var(--text-primary);
      text-align: right;
      word-break: break-word;
      min-width: 0;
      font-size: 9.5px;
    }
    .font-medium {
      font-weight: 600;
    }
    .link-primary {
      color: var(--primary);
      text-decoration: none;
      font-weight: 550;
    }
    .link-primary:hover {
      text-decoration: underline;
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
        grid-template-columns: minmax(280px, 320px) minmax(0px, 1fr);
        height: auto;
        overflow: visible;
        gap: 16px;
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
export class CompanyDetailPageComponent implements OnInit {
  private route = inject(ActivatedRoute);
  private router = inject(Router);
  private api = inject(CompanyApiService);
  private propApi = inject(CustomPropertyApiService);
  private toast = inject(ToastService);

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

  getLifecycleBadgeClass(stage?: string): string {
    if (!stage) return 'badge-gray';
    switch (stage.toLowerCase()) {
      case 'new': return 'badge-green';
      case 'marketing qualified':
      case 'marketing qualified lead': return 'badge-green';
      case 'sales qualified':
      case 'sales qualified lead': return 'badge-green';
      case 'opportunity': return 'badge-amber';
      case 'customer': return 'badge-green';
      default: return 'badge-gray';
    }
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
        if (err?.status === 403) {
          this.error.set("You don't have the necessary permission to view this company. Please contact an administrator.");
        } else if (err?.status === 404) {
          this.error.set('Company not found.');
        } else {
          this.error.set('Failed to load company details.');
        }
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

  onOwnerChanged(newOwner: OwnerSummary | null): void {
    this.company.update(c => c ? { ...c, owner: newOwner || undefined } : c);
  }

  onTeamChanged(newTeam: any): void {
    this.company.update(c => c ? { ...c, assignedTeam: newTeam || null } : c);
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
