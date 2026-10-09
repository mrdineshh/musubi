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
            <div class="profile-menu-wrap">
              <button class="btn btn-icon btn-sm" (click)="openEdit()" title="Options">•••</button>
            </div>
          </div>

          <div class="profile-badges-row" *ngIf="deal()?.dealStage || deal()?.dealType">
            <span class="status-badge" [ngClass]="getStageBadgeClass(deal()?.dealStage)" *ngIf="deal()?.dealStage">
              {{ deal()?.dealStage }}
            </span>
            <span class="status-badge badge-gray" *ngIf="deal()?.dealType">{{ deal()?.dealType }}</span>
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
                <svg class="prop-icon" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="2" y="7" width="20" height="14" rx="2" ry="2"></rect><path d="M16 21V5a2 2 0 0 0-2-2h-4a2 2 0 0 0-2 2v16"></path></svg>
                <span class="prop-label">Deal Name</span>
              </div>
              <span class="prop-value font-medium">{{ deal()?.dealName }}</span>
            </div>

            <div class="property-row">
              <div class="prop-label-wrap">
                <svg class="prop-icon" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><line x1="12" y1="1" x2="12" y2="23"></line><path d="M17 5H9.5a3.5 3.5 0 0 0 0 7h5a3.5 3.5 0 0 1 0 7H6"></path></svg>
                <span class="prop-label">Amount</span>
              </div>
              <span class="prop-value font-medium">
                {{ deal()?.amount ? (deal()?.amount | crmCurrency:deal()?.currency) : '—' }}
              </span>
            </div>

            <div class="property-row">
              <div class="prop-label-wrap">
                <svg class="prop-icon" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="23 6 13.5 15.5 8.5 10.5 1 18"></polyline><polyline points="17 6 23 6 23 12"></polyline></svg>
                <span class="prop-label">Top Line (Revenue)</span>
              </div>
              <span class="prop-value font-medium">
                {{ deal()?.topLine ? (deal()?.topLine | crmCurrency:deal()?.currency) : '—' }}
              </span>
            </div>

            <div class="property-row">
              <div class="prop-label-wrap">
                <svg class="prop-icon" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="23 18 13.5 8.5 8.5 13.5 1 6"></polyline><polyline points="17 18 23 18 23 12"></polyline></svg>
                <span class="prop-label">Bottom Line (Profit)</span>
              </div>
              <span class="prop-value font-medium">
                {{ deal()?.bottomLine ? (deal()?.bottomLine | crmCurrency:deal()?.currency) : '—' }}
              </span>
            </div>

            <div class="property-row">
              <div class="prop-label-wrap">
                <svg class="prop-icon" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="10"></circle><polyline points="12 6 12 12 16 14"></polyline></svg>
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
                <svg class="prop-icon" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polygon points="22 3 2 3 10 12.46 10 19 14 21 14 12.46 22 3"></polygon></svg>
                <span class="prop-label">Pipeline</span>
              </div>
              <span class="prop-value">{{ deal()?.pipeline || '—' }}</span>
            </div>

            <div class="property-row">
              <div class="prop-label-wrap">
                <svg class="prop-icon" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M20.59 13.41l-7.17 7.17a2 2 0 0 1-2.83 0L2 12V2h10l8.59 8.59a2 2 0 0 1 0 2.82z"></path><line x1="7" y1="7" x2="7.01" y2="7"></line></svg>
                <span class="prop-label">Deal Type</span>
              </div>
              <span class="prop-value">{{ deal()?.dealType || '—' }}</span>
            </div>

            <div class="property-row">
              <div class="prop-label-wrap">
                <svg class="prop-icon" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"></path><circle cx="9" cy="7" r="4"></circle><path d="M23 21v-2a4 4 0 0 0-3-3.87"></path><path d="M16 3.13a4 4 0 0 1 0 7.75"></path></svg>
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
                <svg class="prop-icon" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="3" y="4" width="18" height="18" rx="2" ry="2"></rect><line x1="16" y1="2" x2="16" y2="6"></line><line x1="8" y1="2" x2="8" y2="6"></line><line x1="3" y1="10" x2="21" y2="10"></line></svg>
                <span class="prop-label">Close Date</span>
              </div>
              <span class="prop-value">{{ deal()?.closeDate | crmDate }}</span>
            </div>

            <div class="property-row" *ngIf="company()?.companyName">
              <div class="prop-label-wrap">
                <svg class="prop-icon" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M3 21h18"></path><path d="M5 21V5a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2v16"></path></svg>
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
                <svg class="prop-icon" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"></path><polyline points="14 2 14 8 20 8"></polyline><line x1="16" y1="13" x2="8" y2="13"></line><line x1="16" y1="17" x2="8" y2="17"></line><polyline points="10 9 9 9 8 9"></polyline></svg>
                <span class="prop-label">Description</span>
              </div>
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
      <div class="crm-modal-container" style="max-width: 580px; max-height: 90vh; display: flex; flex-direction: column;" (click)="$event.stopPropagation()">
        <div class="crm-modal-header">
          <div class="crm-header-left">
            <div class="crm-type-badge-icon" style="background: #f0fdf4; color: #15803d;">
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><line x1="12" y1="1" x2="12" y2="23"></line><path d="M17 5H9.5a3.5 3.5 0 0 0 0 7h5a3.5 3.5 0 0 1 0 7H6"></path></svg>
            </div>
            <div class="crm-header-text-block">
              <div class="crm-modal-main-title">Edit Deal</div>
              <div class="crm-modal-main-subtitle">Update deal information and pipeline details</div>
            </div>
          </div>
          <button type="button" class="crm-modal-close-btn" (click)="closeEdit()" title="Close">×</button>
        </div>
        <div style="padding: 14px 18px; overflow-y: auto;">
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
    .avatar-deal {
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
    .link-muted {
      color: var(--primary);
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
