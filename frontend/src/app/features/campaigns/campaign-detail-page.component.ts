import { Component, OnInit, inject, signal } from '@angular/core';
import { CommonModule, DatePipe, CurrencyPipe, PercentPipe } from '@angular/common';
import { ActivatedRoute, Router, RouterModule } from '@angular/router';
import { FormsModule } from '@angular/forms';
import { CampaignMockService } from './services/campaign-mock.service';
import { Campaign, CampaignStatus, CampaignType, CampaignActivity } from './models/campaign.model';
import { CampaignFormComponent } from './components/campaign-form/campaign-form.component';
import { ToastService } from '../../core/services/toast.service';
import { ConfirmationDialogComponent } from '../../shared/components/confirmation-dialog/confirmation-dialog.component';

import { CrmDatePipe } from '../../shared/pipes/crm-date.pipe';
import { CrmCurrencyPipe } from '../../shared/pipes/crm-currency.pipe';

@Component({
  selector: 'crm-campaign-detail-page',
  standalone: true,
  imports: [
    CommonModule,
    RouterModule,
    FormsModule,
    CrmDatePipe,
    CrmCurrencyPipe,
    PercentPipe,
    CampaignFormComponent,
    ConfirmationDialogComponent
  ],
  template: `
    <div class="workspace-page-container">
      <!-- Top Breadcrumbs & Actions -->
      <div class="workspace-top-bar">
        <div class="workspace-breadcrumbs">
          <a routerLink="/campaigns" class="breadcrumb-back-link">
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><polyline points="15 18 9 12 15 6"></polyline></svg>
            Campaigns
          </a>
          <span class="breadcrumb-separator">›</span>
          <span class="breadcrumb-current">{{ campaign()?.name || 'Loading...' }}</span>
        </div>

        <div class="workspace-actions" *ngIf="campaign()">
          <button class="btn btn-secondary btn-sm" (click)="openEdit()">
            <svg class="btn-icon-svg" width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"></path><path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z"></path></svg>
            Edit
          </button>
          <button class="btn btn-secondary btn-sm" (click)="duplicateCampaign()" title="Duplicate this campaign">
            <svg class="btn-icon-svg" width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="9" y="9" width="13" height="13" rx="2" ry="2"></rect><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"></path></svg>
            Duplicate
          </button>
          <button class="btn btn-ghost btn-sm btn-delete-record" (click)="confirmDelete()">
            <svg class="btn-icon-svg" width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="3 6 5 6 21 6"></polyline><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"></path></svg>
            Delete
          </button>
        </div>
      </div>

      <!-- Detail Content 3-Column Layout -->
      <div class="workspace-grid" *ngIf="campaign()">
        <!-- ─── LEFT COLUMN: IDENTITY & CAMPAIGN DETAILS ────────────────────── -->
        <div class="workspace-col workspace-col--left">
          
          <!-- Profile / Header Card -->
          <div class="record-profile-card">
            <div class="profile-card-top">
              <div class="profile-avatar-row">
                <div class="record-avatar avatar-campaign">
                  <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M22 12h-4l-3 9L9 3l-3 9H2"></path></svg>
                </div>
                <div class="profile-title-block">
                  <h2 class="profile-name">{{ campaign()?.name }}</h2>
                  <div class="profile-tagline">
                    <span class="campaign-type-pill">{{ campaign()?.type }}</span>
                    <span>·</span>
                    <span>{{ campaign()?.ownerName }}</span>
                  </div>
                </div>
              </div>
            </div>

            <div class="profile-badges-row">
              <span class="status-badge" [ngClass]="getStatusBadgeClass(campaign()?.status)">
                {{ campaign()?.status }}
              </span>
              <span class="status-badge badge-gray" *ngIf="campaign()?.goal">
                Goal: {{ campaign()?.goal }}
              </span>
            </div>
          </div>

          <!-- Campaign Information Card -->
          <div class="info-card">
            <div class="info-card-header">
              <h3 class="info-card-title">Campaign Information</h3>
            </div>
            <div class="property-rows-list">
              <div class="property-row">
                <div class="prop-label-wrap">
                  <svg class="prop-icon" width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M4 15s1-1 4-1 5 2 8 2 4-1 4-1V3s-1 1-4 1-5-2-8-2-4 1-4 1z"></path><line x1="4" y1="22" x2="4" y2="15"></line></svg>
                  <span class="prop-label">Campaign Name</span>
                </div>
                <span class="prop-value font-medium">{{ campaign()?.name }}</span>
              </div>

              <div class="property-row">
                <div class="prop-label-wrap">
                  <svg class="prop-icon" width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="2" y="7" width="20" height="14" rx="2" ry="2"></rect><path d="M16 21V5a2 2 0 0 0-2-2h-4a2 2 0 0 0-2 2v16"></path></svg>
                  <span class="prop-label">Type</span>
                </div>
                <span class="prop-value">{{ campaign()?.type }}</span>
              </div>

              <div class="property-row">
                <div class="prop-label-wrap">
                  <svg class="prop-icon" width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="10"></circle><polyline points="12 6 12 12 16 14"></polyline></svg>
                  <span class="prop-label">Status</span>
                </div>
                <span class="prop-value">
                  <span class="status-badge" [ngClass]="getStatusBadgeClass(campaign()?.status)">
                    {{ campaign()?.status }}
                  </span>
                </span>
              </div>

              <div class="property-row">
                <div class="prop-label-wrap">
                  <svg class="prop-icon" width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2"></path><circle cx="12" cy="7" r="4"></circle></svg>
                  <span class="prop-label">Owner</span>
                </div>
                <span class="prop-value font-medium">{{ campaign()?.ownerName }}</span>
              </div>

              <div class="property-row">
                <div class="prop-label-wrap">
                  <svg class="prop-icon" width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="3" y="4" width="18" height="18" rx="2" ry="2"></rect><line x1="16" y1="2" x2="16" y2="6"></line><line x1="8" y1="2" x2="8" y2="6"></line><line x1="3" y1="10" x2="21" y2="10"></line></svg>
                  <span class="prop-label">Duration</span>
                </div>
                <span class="prop-value">{{ campaign()?.startDate | crmDate }} — {{ campaign()?.endDate | crmDate }}</span>
              </div>

              <div class="property-row">
                <div class="prop-label-wrap">
                  <svg class="prop-icon" width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><line x1="12" y1="1" x2="12" y2="23"></line><path d="M17 5H9.5a3.5 3.5 0 0 0 0 7h5a3.5 3.5 0 0 1 0 7H6"></path></svg>
                  <span class="prop-label">Budget</span>
                </div>
                <span class="prop-value">{{ campaign()?.budget ? (campaign()?.budget | crmCurrency:'INR') : '₹0' }}</span>
              </div>

              <div class="property-row" *ngIf="campaign()?.description">
                <div class="prop-label-wrap">
                  <svg class="prop-icon" width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><line x1="21" y1="10" x2="3" y2="10"></line><line x1="21" y1="6" x2="3" y2="6"></line><line x1="21" y1="14" x2="3" y2="14"></line><line x1="21" y1="18" x2="7" y2="18"></line></svg>
                  <span class="prop-label">Description</span>
                </div>
                <span class="prop-value description-text">{{ campaign()?.description }}</span>
              </div>
            </div>
          </div>

          <!-- System Metadata Card -->
          <div class="info-card">
            <div class="info-card-header">
              <h3 class="info-card-title">System Information</h3>
            </div>
            <div class="property-rows-list">
              <div class="property-row">
                <span class="prop-label">Created</span>
                <span class="prop-value">{{ campaign()?.createdAt | crmDate }}</span>
              </div>
              <div class="property-row">
                <span class="prop-label">Last Updated</span>
                <span class="prop-value">{{ campaign()?.updatedAt | crmDate:'datetime' }}</span>
              </div>
            </div>
          </div>

        </div>

        <!-- ─── CENTER COLUMN: PERFORMANCE & ACTIVITY WORKSPACE ──────────────── -->
        <div class="workspace-col workspace-col--center">
          
          <!-- Performance Metrics Section -->
          <div class="center-metrics-card">
            <div class="center-card-header">
              <div class="card-title-group">
                <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" style="color: var(--green-700);"><line x1="18" y1="20" x2="18" y2="10"></line><line x1="12" y1="20" x2="12" y2="4"></line><line x1="6" y1="20" x2="6" y2="14"></line></svg>
                <h3 class="center-card-title">Campaign Performance Metrics</h3>
              </div>
              <span class="status-badge badge-green">Live Mock Telemetry</span>
            </div>

            <div class="performance-grid">
              <div class="perf-stat-item">
                <span class="perf-stat-label">Contacts Reached</span>
                <span class="perf-stat-value">{{ campaign()?.contactsReached | number }}</span>
                <span class="perf-stat-sub">Total recipients</span>
              </div>
              <div class="perf-stat-item">
                <span class="perf-stat-label">Engagement Rate</span>
                <span class="perf-stat-value">{{ (campaign()?.engagementRate || 0) / 100 | percent:'1.1-1' }}</span>
                <span class="perf-stat-sub">Opens & Clicks</span>
              </div>
              <div class="perf-stat-item">
                <span class="perf-stat-label">Responses</span>
                <span class="perf-stat-value">{{ campaign()?.responsesCount || 0 }}</span>
                <span class="perf-stat-sub">Inquiries received</span>
              </div>
              <div class="perf-stat-item">
                <span class="perf-stat-label">Conversions</span>
                <span class="perf-stat-value">{{ campaign()?.conversionsCount || 0 }}</span>
                <span class="perf-stat-sub">MQL to SQL</span>
              </div>
              <div class="perf-stat-item">
                <span class="perf-stat-label">Deals Influenced</span>
                <span class="perf-stat-value">{{ campaign()?.dealsInfluencedCount || 0 }}</span>
                <span class="perf-stat-sub">Associated pipeline</span>
              </div>
              <div class="perf-stat-item highlight-metric">
                <span class="perf-stat-label">Revenue Influenced</span>
                <span class="perf-stat-value revenue-val">{{ campaign()?.revenueInfluenced ? (campaign()?.revenueInfluenced | crmCurrency:'INR') : '₹0' }}</span>
                <span class="perf-stat-sub">Pipeline value</span>
              </div>
            </div>
          </div>

          <!-- Activity / Timeline Card -->
          <div class="timeline-card">
            <div class="timeline-card-header">
              <div class="card-title-group">
                <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" style="color: var(--green-700);"><circle cx="12" cy="12" r="10"></circle><polyline points="12 6 12 12 14 14"></polyline></svg>
                <h3 class="center-card-title">Campaign Activity Timeline</h3>
              </div>
              <button class="btn btn-secondary btn-xs" (click)="showAddNote = !showAddNote">
                <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><line x1="12" y1="5" x2="12" y2="19"></line><line x1="5" y1="12" x2="19" y2="12"></line></svg>
                Add Activity
              </button>
            </div>

            <!-- Quick Add Activity Bar -->
            <div *ngIf="showAddNote" class="quick-add-note-wrap">
              <div class="note-input-row">
                <input
                  type="text"
                  [(ngModel)]="newNoteText"
                  placeholder="Log an activity, note or status update..."
                  class="crm-compact-input"
                  (keydown.enter)="addQuickActivity()"
                />
                <select [(ngModel)]="newNoteType" class="crm-compact-select" style="max-width: 110px;">
                  <option value="NOTE">Note</option>
                  <option value="EMAIL">Email</option>
                  <option value="CALL">Call</option>
                  <option value="MEETING">Meeting</option>
                  <option value="TASK">Task</option>
                </select>
                <button class="btn btn-primary btn-sm" (click)="addQuickActivity()">Post</button>
              </div>
            </div>

            <!-- Timeline Entries -->
            <div class="timeline-stream">
              <div *ngFor="let act of campaign()?.activities" class="timeline-item">
                <div class="timeline-icon-wrap" [ngClass]="getActivityIconClass(act.type)">
                  <svg *ngIf="act.type === 'EMAIL'" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M4 4h16c1.1 0 2 .9 2 2v12c0 1.1-.9 2-2 2H4c-1.1 0-2-.9-2-2V6c0-1.1.9-2 2-2z"></path><polyline points="22,6 12,13 2,6"></polyline></svg>
                  <svg *ngIf="act.type === 'STATUS_CHANGE'" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M22 11.08V12a10 10 0 1 1-5.93-9.14"></path><polyline points="22 4 12 14.01 9 11.01"></polyline></svg>
                  <svg *ngIf="act.type === 'NOTE'" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"></path><polyline points="14 2 14 8 20 8"></polyline><line x1="16" y1="13" x2="8" y2="13"></line><line x1="16" y1="17" x2="8" y2="17"></line></svg>
                  <svg *ngIf="act.type === 'CALL'" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M22 16.92v3a2 2 0 0 1-2.18 2 19.79 19.79 0 0 1-8.63-3.07 19.5 19.5 0 0 1-6-6 19.79 19.79 0 0 1-3.07-8.67A2 2 0 0 1 4.11 2h3a2 2 0 0 1 2 1.72 12.84 12.84 0 0 0 .7 2.81 2 2 0 0 1-.45 2.11L8.09 9.91a16 16 0 0 0 6 6l1.27-1.27a2 2 0 0 1 2.11-.45 12.84 12.84 0 0 0 2.81.7A2 2 0 0 1 22 16.92z"></path></svg>
                  <svg *ngIf="act.type === 'MEETING'" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="3" y="4" width="18" height="18" rx="2" ry="2"></rect><line x1="16" y1="2" x2="16" y2="6"></line><line x1="8" y1="2" x2="8" y2="6"></line><line x1="3" y1="10" x2="21" y2="10"></line></svg>
                  <svg *ngIf="act.type === 'TASK'" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="9 11 12 14 22 4"></polyline><path d="M21 12v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11"></path></svg>
                </div>
                <div class="timeline-content">
                  <div class="timeline-meta-row">
                    <span class="timeline-author">{{ act.author }}</span>
                    <span class="timeline-date">{{ act.date | crmDate:'datetime' }}</span>
                  </div>
                  <div class="timeline-title">{{ act.title }}</div>
                  <div class="timeline-detail" *ngIf="act.detail">{{ act.detail }}</div>
                </div>
              </div>

              <div *ngIf="!campaign()?.activities || campaign()?.activities?.length === 0" class="empty-timeline">
                No activity history recorded yet.
              </div>
            </div>
          </div>

        </div>

        <!-- ─── RIGHT COLUMN: ASSOCIATIONS ─────────────────────────────────── -->
        <div class="workspace-col workspace-col--right">
          
          <div class="related-panel-container">
            <div class="related-panel-header">
              <h3 class="related-panel-title">Campaign Associations</h3>
            </div>

            <!-- Associated Contacts -->
            <div class="related-section-card">
              <div class="related-card-header">
                <div class="related-card-title-group">
                  <svg class="section-icon" width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"></path><circle cx="9" cy="7" r="4"></circle></svg>
                  <span class="related-card-heading">Contacts ({{ campaign()?.associatedContacts?.length || 0 }})</span>
                </div>
                <button class="btn btn-ghost btn-xs" (click)="openAssociateDialog('CONTACT')">+ Add</button>
              </div>

              <div *ngIf="campaign()?.associatedContacts?.length" class="related-items-list">
                <div *ngFor="let item of campaign()?.associatedContacts" class="record-mini-card">
                  <div class="record-mini-avatar avatar-contact">
                    {{ item.name.slice(0, 2).toUpperCase() }}
                  </div>
                  <div class="record-mini-info">
                    <div class="record-mini-name">{{ item.name }}</div>
                    <div class="record-mini-sub">{{ item.companyName || item.email }}</div>
                  </div>
                  <button class="btn-remove-assoc" (click)="removeAssociation('CONTACT', item.id)" title="Remove">×</button>
                </div>
              </div>
              <div *ngIf="!campaign()?.associatedContacts?.length" class="empty-related-text">
                No contacts associated yet.
              </div>
            </div>

            <!-- Associated Companies -->
            <div class="related-section-card">
              <div class="related-card-header">
                <div class="related-card-title-group">
                  <svg class="section-icon" width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="4" y="2" width="16" height="20" rx="2" ry="2"></rect><line x1="9" y1="6" x2="9" y2="6.01"></line><line x1="15" y1="6" x2="15" y2="6.01"></line></svg>
                  <span class="related-card-heading">Companies ({{ campaign()?.associatedCompanies?.length || 0 }})</span>
                </div>
                <button class="btn btn-ghost btn-xs" (click)="openAssociateDialog('COMPANY')">+ Add</button>
              </div>

              <div *ngIf="campaign()?.associatedCompanies?.length" class="related-items-list">
                <div *ngFor="let item of campaign()?.associatedCompanies" class="record-mini-card">
                  <div class="record-mini-avatar avatar-company">
                    <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M3 21h18"></path><path d="M5 21V5a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2v16"></path></svg>
                  </div>
                  <div class="record-mini-info">
                    <div class="record-mini-name">{{ item.name }}</div>
                    <div class="record-mini-sub">{{ item.industry || item.domain || 'Enterprise' }}</div>
                  </div>
                  <button class="btn-remove-assoc" (click)="removeAssociation('COMPANY', item.id)" title="Remove">×</button>
                </div>
              </div>
              <div *ngIf="!campaign()?.associatedCompanies?.length" class="empty-related-text">
                No companies associated yet.
              </div>
            </div>

            <!-- Associated Deals -->
            <div class="related-section-card">
              <div class="related-card-header">
                <div class="related-card-title-group">
                  <svg class="section-icon" width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="10"></circle><path d="M12 6v12M15 9.5a2.5 2.5 0 0 0-5 0c0 4 5 2 5 6a2.5 2.5 0 0 1-5 0"></path></svg>
                  <span class="related-card-heading">Deals ({{ campaign()?.associatedDeals?.length || 0 }})</span>
                </div>
                <button class="btn btn-ghost btn-xs" (click)="openAssociateDialog('DEAL')">+ Add</button>
              </div>

              <div *ngIf="campaign()?.associatedDeals?.length" class="related-items-list">
                <div *ngFor="let item of campaign()?.associatedDeals" class="record-mini-card">
                  <div class="record-mini-avatar avatar-deal">
                    <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><line x1="12" y1="1" x2="12" y2="23"></line><path d="M17 5H9.5a3.5 3.5 0 0 0 0 7h5a3.5 3.5 0 0 1 0 7H6"></path></svg>
                  </div>
                  <div class="record-mini-info">
                    <div class="record-mini-name">{{ item.name }}</div>
                    <div class="record-mini-sub" *ngIf="item.amount">
                      {{ item.amount | crmCurrency:'INR' }} · <span class="deal-stage-pill">{{ item.stage || 'Pipeline' }}</span>
                    </div>
                  </div>
                  <button class="btn-remove-assoc" (click)="removeAssociation('DEAL', item.id)" title="Remove">×</button>
                </div>
              </div>
              <div *ngIf="!campaign()?.associatedDeals?.length" class="empty-related-text">
                No deals associated yet.
              </div>
            </div>

          </div>

        </div>
      </div>
    </div>

    <!-- Edit Campaign Modal -->
    <div *ngIf="showEditModal()" class="modal-backdrop" (click)="closeEdit()">
      <div class="crm-modal-container" style="max-width: 580px; max-height: 90vh; display: flex; flex-direction: column;" (click)="$event.stopPropagation()">
        <div class="crm-modal-header">
          <div class="crm-header-left">
            <div class="crm-type-badge-icon" style="background: #f0fdf4; color: #15803d;">
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M22 12h-4l-3 9L9 3l-3 9H2"></path></svg>
            </div>
            <div class="crm-header-text-block">
              <div class="crm-modal-main-title">Edit Campaign</div>
              <div class="crm-modal-main-subtitle">Update marketing campaign attributes and goals</div>
            </div>
          </div>
          <button type="button" class="crm-modal-close-btn" (click)="closeEdit()" title="Close">×</button>
        </div>
        <div style="padding: 14px 18px; overflow-y: auto;">
          <crm-campaign-form
            [initialData]="campaign()!"
            [submitting]="submitting()"
            (save)="updateCampaign($event)"
            (cancel)="closeEdit()"
          ></crm-campaign-form>
        </div>
      </div>
    </div>

    <!-- Add Association Dialog -->
    <div *ngIf="assocDialogType" class="modal-backdrop" (click)="assocDialogType = null">
      <div class="crm-modal-container" style="max-width: 440px;" (click)="$event.stopPropagation()">
        <div class="crm-modal-header">
          <div class="crm-header-left">
            <div class="crm-modal-main-title">Associate {{ assocDialogType | titlecase }}</div>
          </div>
          <button type="button" class="crm-modal-close-btn" (click)="assocDialogType = null">×</button>
        </div>
        <div style="padding: 16px;">
          <div class="crm-form-field" style="margin-bottom: 12px;">
            <label class="crm-form-label">Name / Title *</label>
            <input type="text" [(ngModel)]="assocName" class="crm-compact-input" placeholder="Enter name or title" />
          </div>
          <div class="crm-form-field" *ngIf="assocDialogType === 'CONTACT'" style="margin-bottom: 12px;">
            <label class="crm-form-label">Email Address</label>
            <input type="email" [(ngModel)]="assocSecondary" class="crm-compact-input" placeholder="e.g. user@example.com" />
          </div>
          <div class="crm-form-field" *ngIf="assocDialogType === 'COMPANY'" style="margin-bottom: 12px;">
            <label class="crm-form-label">Domain or Industry</label>
            <input type="text" [(ngModel)]="assocSecondary" class="crm-compact-input" placeholder="e.g. acme.com or Technology" />
          </div>
          <div class="crm-form-field" *ngIf="assocDialogType === 'DEAL'" style="margin-bottom: 12px;">
            <label class="crm-form-label">Deal Amount (₹)</label>
            <input type="number" [(ngModel)]="assocAmount" class="crm-compact-input" placeholder="e.g. 500000" />
          </div>
          <div style="display: flex; justify-content: flex-end; gap: 8px; margin-top: 16px;">
            <button class="btn btn-secondary btn-sm" (click)="assocDialogType = null">Cancel</button>
            <button class="btn btn-primary btn-sm" (click)="saveAssociation()">Save Association</button>
          </div>
        </div>
      </div>
    </div>

    <!-- Delete Confirmation Dialog -->
    <crm-confirmation-dialog
      *ngIf="showDeleteConfirm()"
      title="Delete Campaign"
      message="Are you sure you want to delete this campaign? This action cannot be undone."
      confirmText="Delete"
      confirmTheme="danger"
      [loading]="submitting()"
      (confirm)="deleteCampaign()"
      (cancel)="cancelDelete()"
    ></crm-confirmation-dialog>
  `,
  styles: [`
    .workspace-page-container {
      display: flex;
      flex-direction: column;
      gap: 8px;
      padding: 10px 14px;
      background: var(--bg-body, #f8fafc);
      min-height: calc(100vh - 48px);
    }
    .workspace-top-bar {
      display: flex;
      align-items: center;
      justify-content: space-between;
      padding: 6px 12px;
      background: var(--bg-surface, #ffffff);
      border: 1px solid var(--border, #e2e8f0);
      border-radius: var(--radius-sm, 4px);
    }
    .workspace-breadcrumbs {
      display: flex;
      align-items: center;
      gap: 6px;
      font-size: 11px;
      color: var(--text-muted, #64748b);
    }
    .breadcrumb-back-link {
      display: flex;
      align-items: center;
      gap: 3px;
      color: var(--text-primary, #0f172a);
      font-weight: 600;
      text-decoration: none;
    }
    .breadcrumb-back-link:hover {
      color: var(--green-700, #15803d);
    }
    .breadcrumb-separator {
      color: var(--text-muted, #94a3b8);
    }
    .breadcrumb-current {
      color: var(--text-primary, #0f172a);
      font-weight: 500;
    }
    .workspace-actions {
      display: flex;
      align-items: center;
      gap: 6px;
    }
    .workspace-grid {
      display: grid;
      grid-template-columns: 280px 1fr 270px;
      gap: 10px;
      align-items: start;
    }
    @media (max-width: 1024px) {
      .workspace-grid {
        grid-template-columns: 1fr;
      }
    }
    .workspace-col {
      display: flex;
      flex-direction: column;
      gap: 8px;
    }
    .record-profile-card {
      background: var(--bg-surface, #ffffff);
      border: 1px solid var(--border, #e2e8f0);
      border-radius: var(--radius-sm, 4px);
      padding: 10px 12px;
    }
    .profile-card-top {
      display: flex;
      align-items: flex-start;
      justify-content: space-between;
      margin-bottom: 8px;
    }
    .profile-avatar-row {
      display: flex;
      align-items: center;
      gap: 8px;
    }
    .record-avatar.avatar-campaign {
      width: 32px;
      height: 32px;
      border-radius: 6px;
      background: #f0fdf4;
      color: #15803d;
      display: flex;
      align-items: center;
      justify-content: center;
      flex-shrink: 0;
    }
    .profile-title-block {
      display: flex;
      flex-direction: column;
    }
    .profile-name {
      font-size: 13px;
      font-weight: 700;
      color: var(--text-primary, #0f172a);
      margin: 0;
      line-height: 1.2;
    }
    .profile-tagline {
      font-size: 10px;
      color: var(--text-muted, #64748b);
      display: flex;
      align-items: center;
      gap: 4px;
      margin-top: 2px;
    }
    .campaign-type-pill {
      font-weight: 600;
      color: var(--text-primary, #0f172a);
    }
    .profile-badges-row {
      display: flex;
      flex-wrap: wrap;
      gap: 4px;
    }
    .info-card {
      background: var(--bg-surface, #ffffff);
      border: 1px solid var(--border, #e2e8f0);
      border-radius: var(--radius-sm, 4px);
      padding: 8px 10px;
    }
    .info-card-header {
      padding-bottom: 4px;
      border-bottom: 1px solid var(--border-light, #f1f5f9);
      margin-bottom: 6px;
    }
    .info-card-title {
      font-size: 10px;
      font-weight: 700;
      color: var(--text-primary, #0f172a);
      margin: 0;
    }
    .property-rows-list {
      display: flex;
      flex-direction: column;
      gap: 5px;
    }
    .property-row {
      display: flex;
      justify-content: space-between;
      align-items: center;
      font-size: 10px;
      gap: 6px;
    }
    .prop-label-wrap {
      display: flex;
      align-items: center;
      gap: 4px;
      color: var(--text-muted, #64748b);
    }
    .prop-icon {
      color: var(--text-muted, #94a3b8);
      flex-shrink: 0;
    }
    .prop-value {
      color: var(--text-primary, #0f172a);
      text-align: right;
    }
    .description-text {
      text-align: left;
      font-size: 9.5px;
      line-height: 1.3;
      color: var(--text-secondary, #334155);
    }
    .center-metrics-card, .timeline-card {
      background: var(--bg-surface, #ffffff);
      border: 1px solid var(--border, #e2e8f0);
      border-radius: var(--radius-sm, 4px);
      padding: 10px 12px;
    }
    .center-card-header, .timeline-card-header {
      display: flex;
      align-items: center;
      justify-content: space-between;
      padding-bottom: 6px;
      border-bottom: 1px solid var(--border-light, #f1f5f9);
      margin-bottom: 8px;
    }
    .card-title-group {
      display: flex;
      align-items: center;
      gap: 5px;
    }
    .center-card-title {
      font-size: 11px;
      font-weight: 700;
      color: var(--text-primary, #0f172a);
      margin: 0;
    }
    .performance-grid {
      display: grid;
      grid-template-columns: repeat(3, 1fr);
      gap: 8px;
    }
    .perf-stat-item {
      background: var(--bg-body, #f8fafc);
      border: 1px solid var(--border, #e2e8f0);
      border-radius: var(--radius-sm, 4px);
      padding: 8px;
      display: flex;
      flex-direction: column;
      gap: 2px;
    }
    .perf-stat-item.highlight-metric {
      background: #f0fdf4;
      border-color: #bbf7d0;
    }
    .perf-stat-label {
      font-size: 9px;
      font-weight: 600;
      color: var(--text-muted, #64748b);
      text-transform: uppercase;
      letter-spacing: 0.03em;
    }
    .perf-stat-value {
      font-size: 14px;
      font-weight: 700;
      color: var(--text-primary, #0f172a);
    }
    .revenue-val {
      color: #15803d;
    }
    .perf-stat-sub {
      font-size: 8.5px;
      color: var(--text-muted, #94a3b8);
    }
    .quick-add-note-wrap {
      margin-bottom: 8px;
      padding: 6px;
      background: var(--bg-body, #f8fafc);
      border: 1px solid var(--border-light, #f1f5f9);
      border-radius: var(--radius-sm, 4px);
    }
    .note-input-row {
      display: flex;
      gap: 6px;
      align-items: center;
    }
    .timeline-stream {
      display: flex;
      flex-direction: column;
      gap: 8px;
      position: relative;
      padding-left: 4px;
    }
    .timeline-item {
      display: flex;
      align-items: flex-start;
      gap: 8px;
      position: relative;
    }
    .timeline-icon-wrap {
      width: 22px;
      height: 22px;
      border-radius: 50%;
      background: #f1f5f9;
      color: #475569;
      display: flex;
      align-items: center;
      justify-content: center;
      flex-shrink: 0;
    }
    .timeline-icon-wrap.act-email { background: #eff6ff; color: #2563eb; }
    .timeline-icon-wrap.act-status { background: #f0fdf4; color: #16a34a; }
    .timeline-icon-wrap.act-call { background: #fefce8; color: #ca8a04; }
    .timeline-content {
      flex: 1;
      font-size: 10px;
    }
    .timeline-meta-row {
      display: flex;
      justify-content: space-between;
      color: var(--text-muted, #64748b);
      font-size: 8.5px;
    }
    .timeline-author {
      font-weight: 600;
      color: var(--text-primary, #0f172a);
    }
    .timeline-title {
      font-weight: 600;
      color: var(--text-primary, #0f172a);
      margin-top: 1px;
    }
    .timeline-detail {
      color: var(--text-secondary, #475569);
      font-size: 9px;
      margin-top: 1px;
    }
    .empty-timeline {
      font-size: 9.5px;
      color: var(--text-muted, #94a3b8);
      font-style: italic;
      padding: 8px 0;
      text-align: center;
    }
    .related-panel-container {
      display: flex;
      flex-direction: column;
      gap: 6px;
    }
    .related-panel-header {
      padding-bottom: 1px;
    }
    .related-panel-title {
      font-size: 10px;
      font-weight: 700;
      color: var(--text-primary, #0f172a);
      margin: 0;
    }
    .related-section-card {
      background: var(--bg-surface, #ffffff);
      border: 1px solid var(--border, #e2e8f0);
      border-radius: var(--radius-sm, 4px);
      padding: 6px 8px;
    }
    .related-card-header {
      display: flex;
      align-items: center;
      justify-content: space-between;
      margin-bottom: 4px;
      padding-bottom: 3px;
      border-bottom: 1px solid var(--border-light, #f1f5f9);
    }
    .related-card-title-group {
      display: flex;
      align-items: center;
      gap: 5px;
    }
    .section-icon {
      color: var(--green-700, #15803d);
      flex-shrink: 0;
    }
    .related-card-heading {
      font-size: 9.5px;
      font-weight: 650;
      color: var(--text-primary, #0f172a);
    }
    .related-items-list {
      display: flex;
      flex-direction: column;
      gap: 3px;
    }
    .record-mini-card {
      display: flex;
      align-items: center;
      gap: 5px;
      padding: 3px 6px;
      background: var(--bg-surface, #ffffff);
      border: 1px solid var(--border-light, #f1f5f9);
      border-radius: var(--radius-sm, 4px);
    }
    .record-mini-avatar {
      width: 18px;
      height: 18px;
      border-radius: 50%;
      font-size: 7.5px;
      font-weight: 700;
      display: flex;
      align-items: center;
      justify-content: center;
      flex-shrink: 0;
    }
    .avatar-contact { background: #eff6ff; color: #2563eb; }
    .avatar-company { background: #f0fdf4; color: #16a34a; }
    .avatar-deal { background: #fdf4ff; color: #9333ea; }
    .record-mini-info {
      flex: 1;
      min-width: 0;
    }
    .record-mini-name {
      font-size: 9.5px;
      font-weight: 600;
      color: var(--text-primary, #0f172a);
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
    }
    .record-mini-sub {
      font-size: 8px;
      color: var(--text-muted, #64748b);
    }
    .deal-stage-pill {
      font-weight: 600;
      color: #16a34a;
    }
    .btn-remove-assoc {
      background: none;
      border: none;
      color: var(--text-muted, #94a3b8);
      cursor: pointer;
      font-size: 12px;
      padding: 0 3px;
    }
    .btn-remove-assoc:hover {
      color: #ef4444;
    }
    .empty-related-text {
      font-size: 8.5px;
      color: var(--text-muted, #94a3b8);
      font-style: italic;
      padding: 4px 0;
    }
    .status-badge {
      display: inline-flex;
      align-items: center;
      font-size: 9px;
      font-weight: 600;
      padding: 1px 6px;
      border-radius: 999px;
    }
    .badge-active { background: #f0fdf4; color: #15803d; border: 1px solid #bbf7d0; }
    .badge-draft { background: #f8fafc; color: #64748b; border: 1px solid #e2e8f0; }
    .badge-scheduled { background: #eff6ff; color: #1d4ed8; border: 1px solid #bfdbfe; }
    .badge-paused { background: #fffbeb; color: #b45309; border: 1px solid #fde68a; }
    .badge-completed { background: #f5f3ff; color: #6d28d9; border: 1px solid #ddd6fe; }
    .badge-archived { background: #f1f5f9; color: #475569; border: 1px solid #cbd5e1; }
    .badge-green { background: #f0fdf4; color: #15803d; border: 1px solid #bbf7d0; }
    .badge-gray { background: #f1f5f9; color: #475569; border: 1px solid #e2e8f0; }
    .crm-compact-input, .crm-compact-select {
      height: 28px;
      font-size: 11px;
      padding: 2px 8px;
      border: 1px solid var(--border, #cbd5e1);
      border-radius: var(--radius-sm, 4px);
      color: var(--text-primary, #0f172a);
      background: #ffffff;
      outline: none;
      width: 100%;
    }
    .crm-compact-input:focus, .crm-compact-select:focus {
      border-color: #1e593a;
    }
    .crm-form-label {
      font-size: 10px;
      font-weight: 600;
      color: var(--text-primary, #0f172a);
      margin-bottom: 3px;
      display: block;
    }
    .modal-backdrop {
      position: fixed;
      top: 0;
      left: 0;
      width: 100vw;
      height: 100vh;
      background: rgba(15, 23, 42, 0.45);
      backdrop-filter: blur(2px);
      display: flex;
      align-items: center;
      justify-content: center;
      z-index: 1000;
    }
    .crm-modal-container {
      background: #ffffff;
      border-radius: 8px;
      box-shadow: 0 10px 25px rgba(0,0,0,0.15);
      border: 1px solid #e2e8f0;
      width: 90%;
    }
    .crm-modal-header {
      padding: 10px 14px;
      border-bottom: 1px solid #e2e8f0;
      display: flex;
      align-items: center;
      justify-content: space-between;
    }
    .crm-header-left {
      display: flex;
      align-items: center;
      gap: 8px;
    }
    .crm-type-badge-icon {
      width: 28px;
      height: 28px;
      border-radius: 6px;
      display: flex;
      align-items: center;
      justify-content: center;
    }
    .crm-modal-main-title {
      font-size: 12px;
      font-weight: 700;
      color: #0f172a;
    }
    .crm-modal-main-subtitle {
      font-size: 9.5px;
      color: #64748b;
    }
    .crm-modal-close-btn {
      background: none;
      border: none;
      font-size: 16px;
      cursor: pointer;
      color: #64748b;
    }
    .btn {
      display: inline-flex;
      align-items: center;
      gap: 4px;
      font-size: 10.5px;
      font-weight: 600;
      padding: 4px 10px;
      border-radius: 4px;
      border: 1px solid transparent;
      cursor: pointer;
      transition: all 0.15s;
    }
    .btn-sm { height: 26px; }
    .btn-xs { height: 20px; font-size: 9px; padding: 2px 6px; }
    .btn-primary { background: #1e593a; color: #ffffff; }
    .btn-primary:hover { background: #153c27; }
    .btn-secondary { background: #ffffff; border-color: #cbd5e1; color: #0f172a; }
    .btn-secondary:hover { background: #f8fafc; }
    .btn-ghost { background: transparent; color: #475569; }
    .btn-ghost:hover { background: #f1f5f9; }
    .btn-delete-record { color: #dc2626; }
    .btn-delete-record:hover { background: #fef2f2; }
  `]
})
export class CampaignDetailPageComponent implements OnInit {
  private route = inject(ActivatedRoute);
  private router = inject(Router);
  private campaignService = inject(CampaignMockService);
  private toast = inject(ToastService);

  campaign = signal<Campaign | undefined>(undefined);
  showEditModal = signal(false);
  showDeleteConfirm = signal(false);
  submitting = signal(false);

  // Timeline note state
  showAddNote = false;
  newNoteText = '';
  newNoteType: 'NOTE' | 'EMAIL' | 'CALL' | 'MEETING' | 'TASK' = 'NOTE';

  // Association dialog state
  assocDialogType: 'CONTACT' | 'COMPANY' | 'DEAL' | null = null;
  assocName = '';
  assocSecondary = '';
  assocAmount: number | null = null;

  ngOnInit(): void {
    this.route.paramMap.subscribe(params => {
      const id = params.get('id');
      if (id) {
        this.loadCampaign(id);
      }
    });
  }

  loadCampaign(id: string): void {
    this.campaignService.getCampaignById(id).subscribe(data => {
      if (data) {
        this.campaign.set(data);
      } else {
        this.toast.error('Campaign not found');
        this.router.navigate(['/campaigns']);
      }
    });
  }

  openEdit(): void {
    this.showEditModal.set(true);
  }

  closeEdit(): void {
    this.showEditModal.set(false);
  }

  updateCampaign(formVal: Partial<Campaign>): void {
    const cur = this.campaign();
    if (!cur) return;
    this.submitting.set(true);
    this.campaignService.updateCampaign(cur.id, formVal).subscribe({
      next: updated => {
        this.submitting.set(false);
        if (updated) {
          this.campaign.set(updated);
          this.toast.success('Campaign updated successfully');
        }
        this.closeEdit();
      },
      error: () => {
        this.submitting.set(false);
        this.toast.error('Failed to update campaign');
      }
    });
  }

  duplicateCampaign(): void {
    const cur = this.campaign();
    if (!cur) return;
    this.campaignService.duplicateCampaign(cur.id).subscribe(dup => {
      if (dup) {
        this.toast.success(`Duplicated as "${dup.name}"`);
        this.router.navigate(['/campaigns', dup.id]);
      }
    });
  }

  confirmDelete(): void {
    this.showDeleteConfirm.set(true);
  }

  cancelDelete(): void {
    this.showDeleteConfirm.set(false);
  }

  deleteCampaign(): void {
    const cur = this.campaign();
    if (!cur) return;
    this.submitting.set(true);
    this.campaignService.deleteCampaign(cur.id).subscribe(() => {
      this.submitting.set(false);
      this.toast.success('Campaign deleted');
      this.router.navigate(['/campaigns']);
    });
  }

  addQuickActivity(): void {
    const text = this.newNoteText.trim();
    const cur = this.campaign();
    if (!text || !cur) return;

    this.campaignService.addActivity(cur.id, {
      title: text,
      author: cur.ownerName || 'Sarah Johnson',
      type: this.newNoteType
    });
    this.loadCampaign(cur.id);
    this.newNoteText = '';
    this.showAddNote = false;
    this.toast.success('Activity logged');
  }

  openAssociateDialog(type: 'CONTACT' | 'COMPANY' | 'DEAL'): void {
    this.assocDialogType = type;
    this.assocName = '';
    this.assocSecondary = '';
    this.assocAmount = null;
  }

  saveAssociation(): void {
    const cur = this.campaign();
    if (!cur || !this.assocDialogType || !this.assocName.trim()) {
      this.toast.error('Please enter a name');
      return;
    }

    const newId = 'assoc-' + Date.now();
    if (this.assocDialogType === 'CONTACT') {
      this.campaignService.associateRecord(cur.id, 'CONTACT', {
        id: newId,
        name: this.assocName.trim(),
        email: this.assocSecondary.trim()
      });
    } else if (this.assocDialogType === 'COMPANY') {
      this.campaignService.associateRecord(cur.id, 'COMPANY', {
        id: newId,
        name: this.assocName.trim(),
        domain: this.assocSecondary.trim()
      });
    } else if (this.assocDialogType === 'DEAL') {
      this.campaignService.associateRecord(cur.id, 'DEAL', {
        id: newId,
        name: this.assocName.trim(),
        amount: this.assocAmount || 0,
        stage: 'Qualified'
      });
    }

    this.loadCampaign(cur.id);
    this.assocDialogType = null;
    this.toast.success('Record associated');
  }

  removeAssociation(type: 'CONTACT' | 'COMPANY' | 'DEAL', id: string): void {
    const cur = this.campaign();
    if (!cur) return;
    this.campaignService.removeAssociation(cur.id, type, id);
    this.loadCampaign(cur.id);
    this.toast.success('Association removed');
  }

  getStatusBadgeClass(status?: CampaignStatus): string {
    switch (status) {
      case 'Active': return 'badge-active';
      case 'Draft': return 'badge-draft';
      case 'Scheduled': return 'badge-scheduled';
      case 'Paused': return 'badge-paused';
      case 'Completed': return 'badge-completed';
      case 'Archived': return 'badge-archived';
      default: return 'badge-gray';
    }
  }

  getActivityIconClass(type: string): string {
    switch (type) {
      case 'EMAIL': return 'act-email';
      case 'STATUS_CHANGE': return 'act-status';
      case 'CALL': return 'act-call';
      default: return '';
    }
  }
}
