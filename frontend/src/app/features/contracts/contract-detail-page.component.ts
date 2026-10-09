import { Component, OnInit, inject, signal } from '@angular/core';
import { CommonModule, DatePipe, CurrencyPipe } from '@angular/common';
import { ActivatedRoute, Router, RouterModule } from '@angular/router';
import { FormsModule } from '@angular/forms';
import { ContractMockService } from './services/contract-mock.service';
import { Contract, ContractStatus, ContractType, ContractActivity } from './models/contract.model';
import { ContractFormComponent } from './components/contract-form/contract-form.component';
import { ToastService } from '../../core/services/toast.service';
import { ConfirmationDialogComponent } from '../../shared/components/confirmation-dialog/confirmation-dialog.component';

import { CrmDatePipe } from '../../shared/pipes/crm-date.pipe';
import { CrmCurrencyPipe } from '../../shared/pipes/crm-currency.pipe';

@Component({
  selector: 'crm-contract-detail-page',
  standalone: true,
  imports: [
    CommonModule,
    RouterModule,
    FormsModule,
    CrmDatePipe,
    CrmCurrencyPipe,
    ContractFormComponent,
    ConfirmationDialogComponent
  ],
  template: `
    <div class="workspace-page-container">
      <!-- Top Breadcrumbs & Action Bar -->
      <div class="workspace-top-bar">
        <div class="workspace-breadcrumbs">
          <a routerLink="/contracts" class="breadcrumb-back-link">
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><polyline points="15 18 9 12 15 6"></polyline></svg>
            Contracts
          </a>
          <span class="breadcrumb-separator">›</span>
          <span class="breadcrumb-current">{{ contract()?.name || 'Loading...' }}</span>
        </div>

        <div class="workspace-actions" *ngIf="contract()">
          <button class="btn btn-secondary btn-sm" (click)="openEdit()">
            <svg class="btn-icon-svg" width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"></path><path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z"></path></svg>
            Edit
          </button>
          <button class="btn btn-ghost btn-sm btn-delete-record" (click)="confirmDelete()">
            <svg class="btn-icon-svg" width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="3 6 5 6 21 6"></polyline><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"></path></svg>
            Delete
          </button>
        </div>
      </div>

      <!-- 3-Column Workspace -->
      <div class="workspace-grid" *ngIf="contract()">
        
        <!-- ─── LEFT COLUMN: RECORD OVERVIEW & CORE ATTRIBUTES ──────────────── -->
        <div class="workspace-col workspace-col--left">
          
          <!-- Profile Card -->
          <div class="record-profile-card">
            <div class="profile-card-top">
              <div class="profile-avatar-row">
                <div class="record-avatar avatar-contract">
                  <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="4" y="2" width="16" height="20" rx="2" ry="2"></rect><line x1="9" y1="6" x2="15" y2="6"></line><line x1="9" y1="10" x2="15" y2="10"></line></svg>
                </div>
                <div class="profile-title-block">
                  <h2 class="profile-name">{{ contract()?.name }}</h2>
                  <div class="profile-tagline">
                    <span class="contract-code-pill">{{ contract()?.contractNumber }}</span>
                    <span>·</span>
                    <span>{{ contract()?.companyName }}</span>
                  </div>
                </div>
              </div>
            </div>

            <div class="profile-badges-row">
              <span class="status-badge" [ngClass]="getStatusBadgeClass(contract()?.status)">
                {{ contract()?.status }}
              </span>
              <span class="status-badge badge-gray">
                {{ contract()?.type }}
              </span>
            </div>
          </div>

          <!-- Contract Information Card -->
          <div class="info-card">
            <div class="info-card-header">
              <h3 class="info-card-title">Contract Overview</h3>
            </div>
            <div class="property-rows-list">
              <div class="property-row">
                <div class="prop-label-wrap">
                  <svg class="prop-icon" width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="4" y="2" width="16" height="20" rx="2" ry="2"></rect><line x1="9" y1="6" x2="15" y2="6"></line></svg>
                  <span class="prop-label">Contract Number</span>
                </div>
                <span class="prop-value font-mono">{{ contract()?.contractNumber }}</span>
              </div>

              <div class="property-row">
                <div class="prop-label-wrap">
                  <svg class="prop-icon" width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="4" y="2" width="16" height="20" rx="2" ry="2"></rect><line x1="9" y1="6" x2="9" y2="6.01"></line><line x1="15" y1="6" x2="15" y2="6.01"></line></svg>
                  <span class="prop-label">Company / Account</span>
                </div>
                <span class="prop-value font-medium">{{ contract()?.companyName }}</span>
              </div>

              <div class="property-row">
                <div class="prop-label-wrap">
                  <svg class="prop-icon" width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="2" y="7" width="20" height="14" rx="2" ry="2"></rect><path d="M16 21V5a2 2 0 0 0-2-2h-4a2 2 0 0 0-2 2v16"></path></svg>
                  <span class="prop-label">Contract Type</span>
                </div>
                <span class="prop-value">{{ contract()?.type }}</span>
              </div>

              <div class="property-row">
                <div class="prop-label-wrap">
                  <svg class="prop-icon" width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><line x1="12" y1="1" x2="12" y2="23"></line><path d="M17 5H9.5a3.5 3.5 0 0 0 0 7h5a3.5 3.5 0 0 1 0 7H6"></path></svg>
                  <span class="prop-label">Contract Value</span>
                </div>
                <span class="prop-value font-bold text-green">
                  {{ contract()?.value ? (contract()?.value | crmCurrency:contract()?.currency) : '₹0' }}
                </span>
              </div>

              <div class="property-row">
                <div class="prop-label-wrap">
                  <svg class="prop-icon" width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="10"></circle><polyline points="12 6 12 12 16 14"></polyline></svg>
                  <span class="prop-label">Status</span>
                </div>
                <span class="prop-value">
                  <span class="status-badge" [ngClass]="getStatusBadgeClass(contract()?.status)">
                    {{ contract()?.status }}
                  </span>
                </span>
              </div>

              <div class="property-row">
                <div class="prop-label-wrap">
                  <svg class="prop-icon" width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="3" y="4" width="18" height="18" rx="2" ry="2"></rect><line x1="16" y1="2" x2="16" y2="6"></line><line x1="8" y1="2" x2="8" y2="6"></line><line x1="3" y1="10" x2="21" y2="10"></line></svg>
                  <span class="prop-label">Term Duration</span>
                </div>
                <span class="prop-value">{{ contract()?.startDate | crmDate }} — {{ contract()?.endDate | crmDate }}</span>
              </div>

              <div class="property-row" *ngIf="contract()?.renewalDate">
                <div class="prop-label-wrap">
                  <svg class="prop-icon" width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="10"></circle><line x1="12" y1="8" x2="12" y2="12"></line><line x1="12" y1="16" x2="12.01" y2="16"></line></svg>
                  <span class="prop-label">Renewal Date</span>
                </div>
                <span class="prop-value text-amber font-medium">{{ contract()?.renewalDate | crmDate }}</span>
              </div>

              <div class="property-row">
                <div class="prop-label-wrap">
                  <svg class="prop-icon" width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2"></path><circle cx="12" cy="7" r="4"></circle></svg>
                  <span class="prop-label">Contract Owner</span>
                </div>
                <span class="prop-value font-medium">{{ contract()?.ownerName }}</span>
              </div>

              <div class="property-row" *ngIf="contract()?.description">
                <div class="prop-label-wrap">
                  <svg class="prop-icon" width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><line x1="21" y1="10" x2="3" y2="10"></line><line x1="21" y1="6" x2="3" y2="6"></line><line x1="21" y1="14" x2="3" y2="14"></line></svg>
                  <span class="prop-label">Summary / Notes</span>
                </div>
                <span class="prop-value description-text">{{ contract()?.description }}</span>
              </div>
            </div>
          </div>

          <!-- System Metadata -->
          <div class="info-card">
            <div class="info-card-header">
              <h3 class="info-card-title">System Information</h3>
            </div>
            <div class="property-rows-list">
              <div class="property-row">
                <span class="prop-label">Created</span>
                <span class="prop-value">{{ contract()?.createdAt | crmDate }}</span>
              </div>
              <div class="property-row">
                <span class="prop-label">Last Modified</span>
                <span class="prop-value">{{ contract()?.updatedAt | crmDate:'datetime' }}</span>
              </div>
            </div>
          </div>

        </div>

        <!-- ─── CENTER COLUMN: COMMERCIAL SUMMARY & ACTIVITY TIMELINE ───────── -->
        <div class="workspace-col workspace-col--center">
          
          <!-- Commercial Commitment Highlight -->
          <div class="commitment-card">
            <div class="commitment-header">
              <div class="card-title-group">
                <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" style="color: var(--green-700);"><rect x="2" y="5" width="20" height="14" rx="2"></rect><line x1="2" y1="10" x2="22" y2="10"></line></svg>
                <h3 class="center-card-title">Commercial Agreement Status</h3>
              </div>
              <span class="status-badge" [ngClass]="getStatusBadgeClass(contract()?.status)">
                {{ contract()?.status }}
              </span>
            </div>

            <div class="commitment-stats-grid">
              <div class="c-stat-box">
                <span class="c-stat-lbl">Contract Value (ARR)</span>
                <span class="c-stat-val text-green">{{ contract()?.value ? (contract()?.value | crmCurrency:contract()?.currency) : '₹0' }}</span>
                <span class="c-stat-sub">{{ contract()?.currency }} billing</span>
              </div>

              <div class="c-stat-box">
                <span class="c-stat-lbl">Contract Type</span>
                <span class="c-stat-val">{{ contract()?.type }}</span>
                <span class="c-stat-sub">Binding Agreement</span>
              </div>

              <div class="c-stat-box">
                <span class="c-stat-lbl">Active Period</span>
                <span class="c-stat-val">{{ contract()?.startDate | crmDate }} - {{ contract()?.endDate | crmDate }}</span>
                <span class="c-stat-sub">365 Days term</span>
              </div>
            </div>
          </div>

          <!-- Activity Timeline -->
          <div class="timeline-card">
            <div class="timeline-card-header">
              <div class="card-title-group">
                <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" style="color: var(--green-700);"><circle cx="12" cy="12" r="10"></circle><polyline points="12 6 12 12 14 14"></polyline></svg>
                <h3 class="center-card-title">Contract Lifecycle & Milestones</h3>
              </div>
              <button class="btn btn-secondary btn-xs" (click)="showAddMilestone = !showAddMilestone">
                <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><line x1="12" y1="5" x2="12" y2="19"></line><line x1="5" y1="12" x2="19" y2="12"></line></svg>
                Add Event
              </button>
            </div>

            <!-- Quick Add Event -->
            <div *ngIf="showAddMilestone" class="quick-add-note-wrap">
              <div class="note-input-row">
                <input
                  type="text"
                  [(ngModel)]="newEventTitle"
                  placeholder="Record contract milestone, approval or renewal event..."
                  class="crm-compact-input"
                  (keydown.enter)="addQuickMilestone()"
                />
                <select [(ngModel)]="newEventType" class="crm-compact-select" style="max-width: 120px;">
                  <option value="APPROVAL">Approval</option>
                  <option value="ACTIVATED">Activated</option>
                  <option value="RENEWAL">Renewal</option>
                  <option value="NOTE">Note</option>
                </select>
                <button class="btn btn-primary btn-sm" (click)="addQuickMilestone()">Log</button>
              </div>
            </div>

            <!-- Timeline List -->
            <div class="timeline-stream">
              <div *ngFor="let act of contract()?.activities" class="timeline-item">
                <div class="timeline-icon-wrap" [ngClass]="getActivityIconClass(act.type)">
                  <svg *ngIf="act.type === 'ACTIVATED'" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M22 11.08V12a10 10 0 1 1-5.93-9.14"></path><polyline points="22 4 12 14.01 9 11.01"></polyline></svg>
                  <svg *ngIf="act.type === 'APPROVAL'" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"></path><polyline points="14 2 14 8 20 8"></polyline><polyline points="9 15 11 17 15 13"></polyline></svg>
                  <svg *ngIf="act.type === 'RENEWAL'" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="23 4 23 10 17 10"></polyline><polyline points="1 20 1 14 7 14"></polyline><path d="M3.51 9a9 9 0 0 1 14.85-3.36L23 10M1 14l4.64 4.36A9 9 0 0 0 20.49 15"></path></svg>
                  <svg *ngIf="act.type === 'CREATED' || act.type === 'NOTE'" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="4" y="2" width="16" height="20" rx="2" ry="2"></rect><line x1="9" y1="6" x2="15" y2="6"></line></svg>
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
            </div>
          </div>

        </div>

        <!-- ─── RIGHT COLUMN: ASSOCIATIONS ─────────────────────────────────── -->
        <div class="workspace-col workspace-col--right">
          
          <div class="related-panel-container">
            <div class="related-panel-header">
              <h3 class="related-panel-title">Contract Associations</h3>
            </div>

            <!-- Associated Company -->
            <div class="related-section-card">
              <div class="related-card-header">
                <div class="related-card-title-group">
                  <svg class="section-icon" width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="4" y="2" width="16" height="20" rx="2" ry="2"></rect><line x1="9" y1="6" x2="9" y2="6.01"></line><line x1="15" y1="6" x2="15" y2="6.01"></line></svg>
                  <span class="related-card-heading">Company (1)</span>
                </div>
              </div>

              <div class="related-items-list">
                <div class="record-mini-card">
                  <div class="record-mini-avatar avatar-company">
                    <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M3 21h18"></path><path d="M5 21V5a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2v16"></path></svg>
                  </div>
                  <div class="record-mini-info">
                    <div class="record-mini-name">{{ contract()?.companyName }}</div>
                    <div class="record-mini-sub">Customer Account</div>
                  </div>
                </div>
              </div>
            </div>

            <!-- Associated Deal -->
            <div class="related-section-card">
              <div class="related-card-header">
                <div class="related-card-title-group">
                  <svg class="section-icon" width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="10"></circle><path d="M12 6v12M15 9.5a2.5 2.5 0 0 0-5 0c0 4 5 2 5 6a2.5 2.5 0 0 1-5 0"></path></svg>
                  <span class="related-card-heading">Associated Deal ({{ contract()?.associatedDealName ? 1 : 0 }})</span>
                </div>
              </div>

              <div *ngIf="contract()?.associatedDealName" class="related-items-list">
                <div class="record-mini-card">
                  <div class="record-mini-avatar avatar-deal">
                    <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><line x1="12" y1="1" x2="12" y2="23"></line><path d="M17 5H9.5a3.5 3.5 0 0 0 0 7h5a3.5 3.5 0 0 1 0 7H6"></path></svg>
                  </div>
                  <div class="record-mini-info">
                    <div class="record-mini-name">{{ contract()?.associatedDealName }}</div>
                    <div class="record-mini-sub" *ngIf="contract()?.associatedDealAmount">
                      {{ contract()?.associatedDealAmount | crmCurrency:'INR' }} · <span class="deal-won-pill">Closed Won</span>
                    </div>
                  </div>
                </div>
              </div>
              <div *ngIf="!contract()?.associatedDealName" class="empty-related-text">
                No direct CRM deal linked.
              </div>
            </div>

            <!-- Associated Contacts -->
            <div class="related-section-card">
              <div class="related-card-header">
                <div class="related-card-title-group">
                  <svg class="section-icon" width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"></path><circle cx="9" cy="7" r="4"></circle></svg>
                  <span class="related-card-heading">Key Contacts ({{ contract()?.associatedContacts?.length || 0 }})</span>
                </div>
                <button class="btn btn-ghost btn-xs" (click)="showAddContactModal = true">+ Add</button>
              </div>

              <div *ngIf="contract()?.associatedContacts?.length" class="related-items-list">
                <div *ngFor="let con of contract()?.associatedContacts" class="record-mini-card">
                  <div class="record-mini-avatar avatar-contact">
                    {{ con.name.slice(0, 2).toUpperCase() }}
                  </div>
                  <div class="record-mini-info">
                    <div class="record-mini-name">{{ con.name }}</div>
                    <div class="record-mini-sub">{{ con.role || con.email }}</div>
                  </div>
                  <button class="btn-remove-assoc" (click)="removeContact(con.id)" title="Remove">×</button>
                </div>
              </div>
              <div *ngIf="!contract()?.associatedContacts?.length" class="empty-related-text">
                No contacts associated yet.
              </div>
            </div>

          </div>

        </div>
      </div>
    </div>

    <!-- Edit Contract Modal -->
    <div *ngIf="showEditModal()" class="modal-backdrop" (click)="closeEdit()">
      <div class="crm-modal-container" style="max-width: 580px; max-height: 90vh; display: flex; flex-direction: column;" (click)="$event.stopPropagation()">
        <div class="crm-modal-header">
          <div class="crm-header-left">
            <div class="crm-type-badge-icon" style="background: #f0fdf4; color: #15803d;">
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="4" y="2" width="16" height="20" rx="2" ry="2"></rect><line x1="9" y1="6" x2="15" y2="6"></line></svg>
            </div>
            <div class="crm-header-text-block">
              <div class="crm-modal-main-title">Edit Contract</div>
              <div class="crm-modal-main-subtitle">Update agreement terms and commitments</div>
            </div>
          </div>
          <button type="button" class="crm-modal-close-btn" (click)="closeEdit()" title="Close">×</button>
        </div>
        <div style="padding: 14px 18px; overflow-y: auto;">
          <crm-contract-form
            [initialData]="contract()!"
            [submitting]="submitting()"
            (save)="updateContract($event)"
            (cancel)="closeEdit()"
          ></crm-contract-form>
        </div>
      </div>
    </div>

    <!-- Add Contact Modal -->
    <div *ngIf="showAddContactModal" class="modal-backdrop" (click)="showAddContactModal = false">
      <div class="crm-modal-container" style="max-width: 440px;" (click)="$event.stopPropagation()">
        <div class="crm-modal-header">
          <div class="crm-header-left">
            <div class="crm-modal-main-title">Associate Contact</div>
          </div>
          <button type="button" class="crm-modal-close-btn" (click)="showAddContactModal = false">×</button>
        </div>
        <div style="padding: 16px;">
          <div class="crm-form-field" style="margin-bottom: 12px;">
            <label class="crm-form-label">Contact Name *</label>
            <input type="text" [(ngModel)]="newContactName" class="crm-compact-input" placeholder="e.g. John Smith" />
          </div>
          <div class="crm-form-field" style="margin-bottom: 12px;">
            <label class="crm-form-label">Email Address</label>
            <input type="email" [(ngModel)]="newContactEmail" class="crm-compact-input" placeholder="e.g. jsmith@company.com" />
          </div>
          <div class="crm-form-field" style="margin-bottom: 12px;">
            <label class="crm-form-label">Signatory / Procurement Role</label>
            <input type="text" [(ngModel)]="newContactRole" class="crm-compact-input" placeholder="e.g. VP Procurement" />
          </div>
          <div style="display: flex; justify-content: flex-end; gap: 8px; margin-top: 16px;">
            <button class="btn btn-secondary btn-sm" (click)="showAddContactModal = false">Cancel</button>
            <button class="btn btn-primary btn-sm" (click)="saveNewContact()">Associate</button>
          </div>
        </div>
      </div>
    </div>

    <!-- Delete Confirmation -->
    <crm-confirmation-dialog
      *ngIf="showDeleteConfirm()"
      title="Delete Contract"
      message="Are you sure you want to delete this contract? This action cannot be undone."
      confirmText="Delete"
      confirmTheme="danger"
      [loading]="submitting()"
      (confirm)="deleteContract()"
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
    .record-avatar.avatar-contract {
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
    .contract-code-pill {
      font-family: monospace;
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
    .font-mono { font-family: monospace; }
    .font-bold { font-weight: 700; }
    .font-medium { font-weight: 600; }
    .text-green { color: #15803d; }
    .text-amber { color: #b45309; }
    .description-text {
      text-align: left;
      font-size: 9.5px;
      line-height: 1.3;
      color: var(--text-secondary, #334155);
    }
    .commitment-card, .timeline-card {
      background: var(--bg-surface, #ffffff);
      border: 1px solid var(--border, #e2e8f0);
      border-radius: var(--radius-sm, 4px);
      padding: 10px 12px;
    }
    .commitment-header, .timeline-card-header {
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
    .commitment-stats-grid {
      display: grid;
      grid-template-columns: repeat(3, 1fr);
      gap: 8px;
    }
    .c-stat-box {
      background: var(--bg-body, #f8fafc);
      border: 1px solid var(--border, #e2e8f0);
      border-radius: var(--radius-sm, 4px);
      padding: 8px;
      display: flex;
      flex-direction: column;
      gap: 2px;
    }
    .c-stat-lbl {
      font-size: 9px;
      font-weight: 600;
      color: var(--text-muted, #64748b);
      text-transform: uppercase;
      letter-spacing: 0.03em;
    }
    .c-stat-val {
      font-size: 14px;
      font-weight: 700;
      color: var(--text-primary, #0f172a);
    }
    .c-stat-sub {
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
    .timeline-icon-wrap.act-activated { background: #f0fdf4; color: #16a34a; }
    .timeline-icon-wrap.act-approval { background: #eff6ff; color: #2563eb; }
    .timeline-icon-wrap.act-renewal { background: #fffbeb; color: #b45309; }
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
    .deal-won-pill {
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
    .badge-pending { background: #eff6ff; color: #1d4ed8; border: 1px solid #bfdbfe; }
    .badge-expiring { background: #fffbeb; color: #b45309; border: 1px solid #fde68a; }
    .badge-expired { background: #fef2f2; color: #b91c1c; border: 1px solid #fecaca; }
    .badge-draft { background: #f8fafc; color: #64748b; border: 1px solid #e2e8f0; }
    .badge-terminated { background: #f1f5f9; color: #475569; border: 1px solid #cbd5e1; }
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
export class ContractDetailPageComponent implements OnInit {
  private route = inject(ActivatedRoute);
  private router = inject(Router);
  private contractService = inject(ContractMockService);
  private toast = inject(ToastService);

  contract = signal<Contract | undefined>(undefined);
  showEditModal = signal(false);
  showDeleteConfirm = signal(false);
  submitting = signal(false);

  // Timeline Milestone state
  showAddMilestone = false;
  newEventTitle = '';
  newEventType: 'APPROVAL' | 'ACTIVATED' | 'RENEWAL' | 'NOTE' = 'NOTE';

  // Contact modal state
  showAddContactModal = false;
  newContactName = '';
  newContactEmail = '';
  newContactRole = '';

  ngOnInit(): void {
    this.route.paramMap.subscribe(params => {
      const id = params.get('id');
      if (id) {
        this.loadContract(id);
      }
    });
  }

  loadContract(id: string): void {
    this.contractService.getContractById(id).subscribe(data => {
      if (data) {
        this.contract.set(data);
      } else {
        this.toast.error('Contract not found');
        this.router.navigate(['/contracts']);
      }
    });
  }

  openEdit(): void {
    this.showEditModal.set(true);
  }

  closeEdit(): void {
    this.showEditModal.set(false);
  }

  updateContract(formVal: Partial<Contract>): void {
    const cur = this.contract();
    if (!cur) return;
    this.submitting.set(true);
    this.contractService.updateContract(cur.id, formVal).subscribe({
      next: updated => {
        this.submitting.set(false);
        if (updated) {
          this.contract.set(updated);
          this.toast.success('Contract updated successfully');
        }
        this.closeEdit();
      },
      error: () => {
        this.submitting.set(false);
        this.toast.error('Failed to update contract');
      }
    });
  }

  confirmDelete(): void {
    this.showDeleteConfirm.set(true);
  }

  cancelDelete(): void {
    this.showDeleteConfirm.set(false);
  }

  deleteContract(): void {
    const cur = this.contract();
    if (!cur) return;
    this.submitting.set(true);
    this.contractService.deleteContract(cur.id).subscribe(() => {
      this.submitting.set(false);
      this.toast.success('Contract deleted');
      this.router.navigate(['/contracts']);
    });
  }

  addQuickMilestone(): void {
    const text = this.newEventTitle.trim();
    const cur = this.contract();
    if (!text || !cur) return;

    this.contractService.addActivity(cur.id, {
      title: text,
      author: cur.ownerName || 'Rahul Sharma',
      type: this.newEventType
    });
    this.loadContract(cur.id);
    this.newEventTitle = '';
    this.showAddMilestone = false;
    this.toast.success('Contract milestone recorded');
  }

  saveNewContact(): void {
    const cur = this.contract();
    if (!cur || !this.newContactName.trim()) {
      this.toast.error('Please enter contact name');
      return;
    }

    const newId = 'con-' + Date.now();
    this.contractService.associateContact(cur.id, {
      id: newId,
      name: this.newContactName.trim(),
      email: this.newContactEmail.trim() || 'contact@example.com',
      role: this.newContactRole.trim() || 'Signatory'
    });

    this.loadContract(cur.id);
    this.showAddContactModal = false;
    this.newContactName = '';
    this.newContactEmail = '';
    this.newContactRole = '';
    this.toast.success('Contact associated with contract');
  }

  removeContact(contactId: string): void {
    const cur = this.contract();
    if (!cur) return;
    this.contractService.removeContact(cur.id, contactId);
    this.loadContract(cur.id);
    this.toast.success('Contact removed');
  }

  getStatusBadgeClass(status?: ContractStatus): string {
    switch (status) {
      case 'Active': return 'badge-active';
      case 'Pending Approval': return 'badge-pending';
      case 'Expiring Soon': return 'badge-expiring';
      case 'Expired': return 'badge-expired';
      case 'Draft': return 'badge-draft';
      case 'Terminated': return 'badge-terminated';
      default: return 'badge-gray';
    }
  }

  getActivityIconClass(type: string): string {
    switch (type) {
      case 'ACTIVATED': return 'act-activated';
      case 'APPROVAL': return 'act-approval';
      case 'RENEWAL': return 'act-renewal';
      default: return '';
    }
  }
}
