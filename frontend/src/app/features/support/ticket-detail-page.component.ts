import { Component, OnInit, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { ActivatedRoute, Router, RouterModule } from '@angular/router';
import { FormsModule } from '@angular/forms';
import { TicketMockService } from './services/ticket-mock.service';
import { Ticket, TicketStatus, TicketPriority, TicketCategory } from './models/ticket.model';
import { TicketFormComponent } from './components/ticket-form/ticket-form.component';
import { ToastService } from '../../core/services/toast.service';
import { ConfirmationDialogComponent } from '../../shared/components/confirmation-dialog/confirmation-dialog.component';
import { CrmDatePipe } from '../../shared/pipes/crm-date.pipe';
import { CrmCurrencyPipe } from '../../shared/pipes/crm-currency.pipe';

@Component({
  selector: 'crm-ticket-detail-page',
  standalone: true,
  imports: [
    CommonModule,
    RouterModule,
    FormsModule,
    CrmDatePipe,
    CrmCurrencyPipe,
    TicketFormComponent,
    ConfirmationDialogComponent
  ],
  template: `
    <div class="workspace-page-container">
      <!-- Top Breadcrumbs & Actions -->
      <div class="workspace-top-bar">
        <div class="workspace-breadcrumbs">
          <a routerLink="/support/tickets" class="breadcrumb-back-link">
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><polyline points="15 18 9 12 15 6"></polyline></svg>
            Tickets
          </a>
          <span class="breadcrumb-separator">›</span>
          <span class="breadcrumb-current">{{ ticket()?.ticketNumber }} — {{ ticket()?.subject }}</span>
        </div>

        <div class="workspace-actions" *ngIf="ticket()">
          <button class="btn btn-secondary btn-sm" (click)="openEdit()">
            <svg class="btn-icon-svg" width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"></path><path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z"></path></svg>
            Edit
          </button>
          <button class="btn btn-secondary btn-sm" (click)="showAssignModal = true">
            <svg class="btn-icon-svg" width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"></path><circle cx="9" cy="7" r="4"></circle><path d="M23 21v-2a4 4 0 0 0-3-3.87"></path><path d="M16 3.13a4 4 0 0 1 0 7.75"></path></svg>
            Assign
          </button>
          <button class="btn btn-ghost btn-sm btn-delete-record" (click)="confirmDelete()">
            <svg class="btn-icon-svg" width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="3 6 5 6 21 6"></polyline><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"></path></svg>
            Delete
          </button>
        </div>
      </div>

      <!-- 3-Column Layout -->
      <div class="workspace-grid" *ngIf="ticket()">
        
        <!-- ─── LEFT COLUMN: TICKET IDENTITY & INFO ─────────────────────────── -->
        <div class="workspace-col workspace-col--left">
          
          <!-- Identity Card -->
          <div class="record-profile-card">
            <div class="profile-card-top">
              <div class="profile-avatar-row">
                <div class="record-avatar avatar-ticket">
                  <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"></path></svg>
                </div>
                <div class="profile-title-block">
                  <span class="ticket-badge-mono">#{{ ticket()?.ticketNumber }}</span>
                  <h2 class="profile-name">{{ ticket()?.subject }}</h2>
                  <div class="profile-tagline">
                    <span>{{ ticket()?.companyName }}</span>
                    <span>·</span>
                    <span>{{ ticket()?.contactName }}</span>
                  </div>
                </div>
              </div>
            </div>

            <div class="profile-badges-row">
              <span class="priority-badge" [ngClass]="getPriorityBadgeClass(ticket()?.priority)">
                {{ ticket()?.priority }} Priority
              </span>
              <span class="status-badge" [ngClass]="getStatusBadgeClass(ticket()?.status)">
                {{ ticket()?.status }}
              </span>
            </div>
          </div>

          <!-- Ticket Information Card -->
          <div class="info-card">
            <div class="info-card-header">
              <h3 class="info-card-title">Ticket Information</h3>
            </div>
            <div class="property-rows-list">
              <div class="property-row">
                <div class="prop-label-wrap">
                  <svg class="prop-icon" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10"/><circle cx="12" cy="12" r="1"/></svg>
                  <span class="prop-label">Status</span>
                </div>
                <span class="prop-value">
                  <span class="status-badge" [ngClass]="getStatusBadgeClass(ticket()?.status)">{{ ticket()?.status }}</span>
                </span>
              </div>

              <div class="property-row">
                <div class="prop-label-wrap">
                  <svg class="prop-icon" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M4 15s1-1 4-1 5 2 8 2 4-1 4-1V3s-1 1-4 1-5-2-8-2-4 1-4 1z"/><line x1="4" y1="22" x2="4" y2="15"/></svg>
                  <span class="prop-label">Priority</span>
                </div>
                <span class="prop-value">
                  <span class="priority-badge" [ngClass]="getPriorityBadgeClass(ticket()?.priority)">{{ ticket()?.priority }}</span>
                </span>
              </div>

              <div class="property-row">
                <div class="prop-label-wrap">
                  <svg class="prop-icon" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M12.586 2.586A2 2 0 0 0 11.172 2H4a2 2 0 0 0-2 2v7.172a2 2 0 0 0 .586 1.414l8.704 8.704a2.426 2.426 0 0 0 3.42 0l6.58-6.58a2.426 2.426 0 0 0 0-3.42z"/><circle cx="7.5" cy="7.5" r=".5" fill="currentColor"/></svg>
                  <span class="prop-label">Category</span>
                </div>
                <span class="prop-value font-medium">{{ ticket()?.category }}</span>
              </div>

              <div class="property-row">
                <div class="prop-label-wrap">
                  <svg class="prop-icon" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><polyline points="22 12 16 12 14 15 10 15 8 12 2 12"/><path d="M5.45 5.11 2 12v6a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2v-6l-3.45-6.89A2 2 0 0 0 16.76 4H7.24a2 2 0 0 0-1.79 1.11z"/></svg>
                  <span class="prop-label">Source</span>
                </div>
                <span class="prop-value">{{ ticket()?.source }}</span>
              </div>

              <div class="property-row">
                <div class="prop-label-wrap">
                  <svg class="prop-icon" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><polyline points="16 11 18 13 22 9"/></svg>
                  <span class="prop-label">Assigned Agent</span>
                </div>
                <span class="prop-value font-medium">{{ ticket()?.assigneeName }}</span>
              </div>

              <div class="property-row" *ngIf="ticket()?.description">
                <div class="prop-label-wrap">
                  <svg class="prop-icon" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/></svg>
                  <span class="prop-label">Initial Issue</span>
                </div>
                <span class="prop-value description-text">{{ ticket()?.description }}</span>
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
                <span class="prop-label">Created Date</span>
                <span class="prop-value">{{ ticket()?.createdAt | crmDate }}</span>
              </div>
              <div class="property-row">
                <span class="prop-label">Last Updated</span>
                <span class="prop-value">{{ ticket()?.updatedAt | crmDate:'datetime' }}</span>
              </div>
            </div>
          </div>

        </div>

        <!-- ─── CENTER COLUMN: CONVERSATION & TIMELINE WORKSPACE ─────────────── -->
        <div class="workspace-col workspace-col--center">
          
          <div class="conversation-container-card">
            <div class="convo-header">
              <div class="card-title-group">
                <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" style="color: var(--primary-700);"><path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"></path></svg>
                <h3 class="center-card-title">Support Conversation Thread</h3>
              </div>
              <span class="status-badge badge-green">{{ ticket()?.messages?.length || 0 }} Activities</span>
            </div>

            <!-- Message Stream -->
            <div class="messages-stream">
              <div *ngFor="let msg of ticket()?.messages" [ngSwitch]="msg.type">
                
                <!-- 1. Customer or Agent Message Card -->
                <div *ngSwitchDefault class="message-bubble-card" [class.agent-msg]="msg.senderRole === 'AGENT'" [class.customer-msg]="msg.senderRole === 'CUSTOMER'">
                  <div class="msg-header">
                    <div class="msg-sender-info">
                      <div class="msg-avatar" [class.avatar-agent]="msg.senderRole === 'AGENT'" [class.avatar-cust]="msg.senderRole === 'CUSTOMER'">
                        {{ msg.avatarInitials || msg.senderName.slice(0, 2).toUpperCase() }}
                      </div>
                      <div class="msg-sender-names">
                        <span class="sender-name">{{ msg.senderName }}</span>
                        <span class="sender-role-tag" *ngIf="msg.senderRole === 'CUSTOMER'">Customer</span>
                        <span class="sender-role-tag agent-tag" *ngIf="msg.senderRole === 'AGENT'">Support Agent</span>
                      </div>
                    </div>
                    <span class="msg-time">{{ msg.timestamp | crmDate:'datetime' }}</span>
                  </div>
                  <div class="msg-body">
                    {{ msg.message }}
                  </div>
                </div>

                <!-- 2. System / Status Change Event Pill -->
                <div *ngSwitchCase="'STATUS_CHANGE'" class="system-event-row">
                  <div class="system-event-pill">
                    <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="10"></circle><polyline points="12 6 12 12 14 14"></polyline></svg>
                    <span>{{ msg.message }}</span>
                    <span class="sys-time">· {{ msg.timestamp | crmDate:'datetime' }}</span>
                  </div>
                </div>

                <!-- 3. Assignment Event Pill -->
                <div *ngSwitchCase="'ASSIGNMENT'" class="system-event-row">
                  <div class="system-event-pill assignment-pill">
                    <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"></path><circle cx="9" cy="7" r="4"></circle></svg>
                    <span>{{ msg.message }}</span>
                    <span class="sys-time">· {{ msg.timestamp | crmDate:'datetime' }}</span>
                  </div>
                </div>

              </div>
            </div>

            <!-- Reply Box Composer -->
            <div class="reply-composer-wrap">
              <div class="composer-tabs">
                <button
                  type="button"
                  class="composer-tab-btn"
                  [class.active]="composerMode === 'REPLY'"
                  (click)="composerMode = 'REPLY'"
                >
                  <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M4 4h16c1.1 0 2 .9 2 2v12c0 1.1-.9 2-2 2H4c-1.1 0-2-.9-2-2V6c0-1.1.9-2 2-2z"></path><polyline points="22,6 12,13 2,6"></polyline></svg>
                  Reply as Agent
                </button>
                <button
                  type="button"
                  class="composer-tab-btn"
                  [class.active]="composerMode === 'NOTE'"
                  (click)="composerMode = 'NOTE'"
                >
                  <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"></path><polyline points="14 2 14 8 20 8"></polyline><line x1="16" y1="13" x2="8" y2="13"></line><line x1="16" y1="17" x2="8" y2="17"></line></svg>
                  Internal Note
                </button>
              </div>

              <div class="composer-body">
                <textarea
                  [(ngModel)]="replyText"
                  rows="3"
                  class="composer-textarea"
                  [placeholder]="composerMode === 'REPLY' ? 'Type response to customer...' : 'Record private internal note for support team...'"
                ></textarea>
                <div class="composer-actions-bar">
                  <div class="quick-status-picker">
                    <span class="quick-status-label">Next Status:</span>
                    <select [(ngModel)]="replyNextStatus" class="crm-compact-select quick-status-select">
                      <option value="NO_CHANGE">Leave Status</option>
                      <option value="Waiting on Customer">Waiting on Customer</option>
                      <option value="Open">Open</option>
                      <option value="Resolved">Resolved</option>
                    </select>
                  </div>
                  <button class="btn btn-primary btn-sm" (click)="postReply()" [disabled]="!replyText.trim()">
                    Send Response
                  </button>
                </div>
              </div>
            </div>

          </div>

        </div>

        <!-- ─── RIGHT COLUMN: ASSOCIATIONS & QUICK CONTROLS ─────────────────── -->
        <div class="workspace-col workspace-col--right">
          
          <div class="related-panel-container">
            <div class="related-panel-header">
              <h3 class="related-panel-title">Customer & Account</h3>
            </div>

            <!-- Customer Contact Card -->
            <div class="related-section-card">
              <div class="related-card-header">
                <div class="related-card-title-group">
                  <svg class="section-icon" width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"></path><circle cx="9" cy="7" r="4"></circle></svg>
                  <span class="related-card-heading">Contact Details</span>
                </div>
              </div>
              <div class="related-items-list">
                <div class="record-mini-card">
                  <div class="record-mini-avatar avatar-contact">
                    {{ ticket()?.contactName?.slice(0, 2)?.toUpperCase() }}
                  </div>
                  <div class="record-mini-info">
                    <div class="record-mini-name">{{ ticket()?.contactName }}</div>
                    <div class="record-mini-sub">{{ ticket()?.contactEmail }}</div>
                    <div class="record-mini-sub" *ngIf="ticket()?.contactPhone">{{ ticket()?.contactPhone }}</div>
                  </div>
                </div>
              </div>
            </div>

            <!-- Associated Company Card -->
            <div class="related-section-card">
              <div class="related-card-header">
                <div class="related-card-title-group">
                  <svg class="section-icon" width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="4" y="2" width="16" height="20" rx="2" ry="2"></rect><line x1="9" y1="6" x2="9" y2="6.01"></line><line x1="15" y1="6" x2="15" y2="6.01"></line></svg>
                  <span class="related-card-heading">Company</span>
                </div>
              </div>
              <div class="related-items-list">
                <div class="record-mini-card">
                  <div class="record-mini-avatar avatar-company">
                    <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M3 21h18"></path><path d="M5 21V5a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2v16"></path></svg>
                  </div>
                  <div class="record-mini-info">
                    <div class="record-mini-name">{{ ticket()?.companyName }}</div>
                    <div class="record-mini-sub">Customer Account</div>
                  </div>
                </div>
              </div>
            </div>

            <!-- Associated Deal Card -->
            <div class="related-section-card">
              <div class="related-card-header">
                <div class="related-card-title-group">
                  <svg class="section-icon" width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="10"></circle><path d="M12 6v12M15 9.5a2.5 2.5 0 0 0-5 0c0 4 5 2 5 6a2.5 2.5 0 0 1-5 0"></path></svg>
                  <span class="related-card-heading">Related Deal</span>
                </div>
              </div>
              <div *ngIf="ticket()?.relatedDealName" class="related-items-list">
                <div class="record-mini-card">
                  <div class="record-mini-avatar avatar-deal">
                    <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><line x1="12" y1="1" x2="12" y2="23"></line><path d="M17 5H9.5a3.5 3.5 0 0 0 0 7h5a3.5 3.5 0 0 1 0 7H6"></path></svg>
                  </div>
                  <div class="record-mini-info">
                    <div class="record-mini-name">{{ ticket()?.relatedDealName }}</div>
                    <div class="record-mini-sub" *ngIf="ticket()?.relatedDealAmount">
                      {{ ticket()?.relatedDealAmount | crmCurrency:'INR' }}
                    </div>
                  </div>
                </div>
              </div>
              <div *ngIf="!ticket()?.relatedDealName" class="empty-related-text">
                No direct CRM deal linked.
              </div>
            </div>

            <!-- Quick Workflow Actions Card -->
            <div class="related-section-card">
              <div class="related-card-header">
                <span class="related-card-heading">Quick Ticket Actions</span>
              </div>
              <div class="quick-actions-list">
                <button class="btn btn-secondary btn-xs btn-full" (click)="quickChangeStatus('Resolved')">
                  Mark as Resolved
                </button>
                <button class="btn btn-secondary btn-xs btn-full" (click)="quickChangeStatus('Waiting on Customer')">
                  Request Customer Info
                </button>
                <button class="btn btn-secondary btn-xs btn-full" (click)="quickChangePriority('Urgent')">
                  Escalate to Urgent
                </button>
              </div>
            </div>

          </div>

        </div>
      </div>
    </div>

    <!-- Edit Ticket Modal -->
    <div *ngIf="showEditModal()" class="modal-backdrop" (click)="closeEdit()">
      <div class="crm-modal-container" style="max-width: 580px; max-height: 90vh; display: flex; flex-direction: column;" (click)="$event.stopPropagation()">
        <div class="crm-modal-header">
          <div class="crm-header-left">
            <div class="crm-type-badge-icon" style="background: var(--info-bg); color: var(--brand-text);">
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"></path></svg>
            </div>
            <div class="crm-header-text-block">
              <div class="crm-modal-main-title">Edit Ticket</div>
              <div class="crm-modal-main-subtitle">Update ticket properties and classification</div>
            </div>
          </div>
          <button type="button" class="crm-modal-close-btn" (click)="closeEdit()" title="Close">×</button>
        </div>
        <div style="padding: 14px 18px; overflow-y: auto;">
          <crm-ticket-form
            [initialData]="ticket()!"
            [submitting]="submitting()"
            (save)="updateTicket($event)"
            (cancel)="closeEdit()"
          ></crm-ticket-form>
        </div>
      </div>
    </div>

    <!-- Reassign Ticket Modal -->
    <div *ngIf="showAssignModal" class="modal-backdrop" (click)="showAssignModal = false">
      <div class="crm-modal-container" style="max-width: 400px;" (click)="$event.stopPropagation()">
        <div class="crm-modal-header">
          <div class="crm-header-left">
            <div class="crm-modal-main-title">Reassign Ticket</div>
          </div>
          <button type="button" class="crm-modal-close-btn" (click)="showAssignModal = false">×</button>
        </div>
        <div style="padding: 16px;">
          <div class="crm-form-field" style="margin-bottom: 12px;">
            <label class="crm-form-label">Select Support Agent</label>
            <select [(ngModel)]="newAssignee" class="crm-compact-select">
              <option value="Rahul Sharma">Rahul Sharma (rahul.s&#64;econz.net)</option>
              <option value="Sarah Johnson">Sarah Johnson (sarah.j&#64;econz.net)</option>
              <option value="Pardhesh M">Pardhesh M (pardhesh.m&#64;econz.net)</option>
              <option value="John Doe">John Doe (john.doe&#64;econz.net)</option>
            </select>
          </div>
          <div style="display: flex; justify-content: flex-end; gap: 8px; margin-top: 16px;">
            <button class="btn btn-secondary btn-sm" (click)="showAssignModal = false">Cancel</button>
            <button class="btn btn-primary btn-sm" (click)="saveReassignment()">Confirm Assignment</button>
          </div>
        </div>
      </div>
    </div>

    <!-- Delete Confirmation -->
    <crm-confirmation-dialog
      *ngIf="showDeleteConfirm()"
      title="Delete Ticket"
      message="Are you sure you want to delete this ticket? This action cannot be undone."
      confirmText="Delete"
      confirmTheme="danger"
      [loading]="submitting()"
      (confirm)="deleteTicket()"
      (cancel)="cancelDelete()"
    ></crm-confirmation-dialog>
  `,
  styles: [`
    .record-avatar.avatar-ticket {
      width: 32px;
      height: 32px;
      border-radius: 6px;
      background: var(--info-bg);
      color: var(--brand-text);
      display: flex;
      align-items: center;
      justify-content: center;
      flex-shrink: 0;
    }
    .ticket-badge-mono {
      font-family: monospace;
      font-size: 9.5px;
      font-weight: 700;
      color: var(--brand-text);
    }
    .profile-name {
      font-size: 13px;
      font-weight: 700;
      color: var(--text-primary);
      margin: 1px 0;
      line-height: 1.2;
    }
    .profile-tagline {
      font-size: 10px;
      color: var(--text-muted);
      display: flex;
      align-items: center;
      gap: 4px;
    }
    .font-medium { font-weight: 600; }
    .conversation-container-card {
      background: var(--bg-surface);
      border: 1px solid var(--border);
      border-radius: var(--radius-sm, 4px);
      padding: 10px 12px;
      display: flex;
      flex-direction: column;
      gap: 10px;
    }
    .convo-header {
      display: flex;
      align-items: center;
      justify-content: space-between;
      padding-bottom: 6px;
      border-bottom: 1px solid var(--border-light);
    }
    .messages-stream {
      display: flex;
      flex-direction: column;
      gap: 10px;
    }
    .message-bubble-card {
      border-radius: 6px;
      padding: 8px 10px;
      border: 1px solid var(--border);
      background: var(--bg-surface-subtle);
    }
    .message-bubble-card.agent-msg {
      background: var(--bg-surface-subtle);
      border-color: var(--primary-200);
    }
    .message-bubble-card.customer-msg {
      background: var(--bg-surface);
      border-color: var(--border);
    }
    .msg-header {
      display: flex;
      align-items: center;
      justify-content: space-between;
      margin-bottom: 4px;
    }
    .msg-sender-info {
      display: flex;
      align-items: center;
      gap: 6px;
    }
    .msg-avatar {
      width: 18px;
      height: 18px;
      border-radius: 50%;
      font-size: 7.5px;
      font-weight: 700;
      display: flex;
      align-items: center;
      justify-content: center;
    }
    .avatar-agent { background: var(--primary); color: var(--text-on-primary); }
    .avatar-cust { background: var(--viz-blue); color: var(--text-on-primary); }
    .msg-sender-names {
      display: flex;
      align-items: center;
      gap: 4px;
    }
    .sender-name {
      font-size: 10px;
      font-weight: 700;
      color: var(--text-primary);
    }
    .sender-role-tag {
      font-size: 8px;
      color: var(--text-muted);
      background: var(--bg-surface-subtle);
      padding: 0 4px;
      border-radius: 3px;
    }
    .sender-role-tag.agent-tag {
      background: var(--primary-50);
      color: var(--brand-text);
    }
    .msg-time {
      font-size: 8.5px;
      color: var(--text-muted);
    }
    .msg-body {
      font-size: 10.5px;
      line-height: 1.4;
      color: var(--text-primary);
    }
    .system-event-row {
      display: flex;
      justify-content: center;
      margin: 2px 0;
    }
    .system-event-pill {
      display: inline-flex;
      align-items: center;
      gap: 4px;
      font-size: 9px;
      color: var(--text-secondary);
      background: var(--bg-surface-subtle);
      padding: 2px 8px;
      border-radius: 999px;
      border: 1px solid var(--border);
    }
    .assignment-pill {
      background: var(--info-bg);
      color: var(--brand-text);
      border-color: var(--info-border);
    }
    .sys-time {
      color: var(--text-muted);
    }
    .reply-composer-wrap {
      border: 1px solid var(--border);
      border-radius: var(--radius-sm, 4px);
      background: var(--bg-surface);
      overflow: hidden;
      margin-top: 4px;
    }
    .composer-tabs {
      display: flex;
      background: var(--bg-surface-subtle);
      border-bottom: 1px solid var(--border);
    }
    .composer-tab-btn {
      display: flex;
      align-items: center;
      gap: 4px;
      font-size: 10px;
      font-weight: 600;
      color: var(--text-muted);
      padding: 6px 12px;
      background: none;
      border: none;
      border-right: 1px solid var(--border);
      cursor: pointer;
    }
    .composer-tab-btn.active {
      color: var(--brand-text);
      background: var(--bg-surface);
      font-weight: 700;
    }
    .composer-body {
      padding: 8px;
      display: flex;
      flex-direction: column;
      gap: 6px;
    }
    .composer-textarea {
      width: 100%;
      border: none;
      outline: none;
      font-size: 11px;
      font-family: inherit;
      color: var(--text-primary);
      resize: vertical;
      background: transparent;
    }
    .composer-actions-bar {
      display: flex;
      align-items: center;
      justify-content: space-between;
      border-top: 1px solid var(--border-light);
      padding-top: 6px;
    }
    .quick-status-picker {
      display: flex;
      align-items: center;
      gap: 4px;
    }
    .quick-status-label {
      font-size: 9.5px;
      color: var(--text-muted);
    }
    .quick-status-select {
      height: 24px;
      font-size: 10px;
      padding: 1px 22px 1px 6px;
      background-position: right 6px center;
    }
    .quick-actions-list {
      display: flex;
      flex-direction: column;
      gap: 4px;
    }
    .btn-full {
      width: 100%;
      justify-content: center;
      text-align: center;
    }
    .priority-badge {
      display: inline-flex;
      align-items: center;
      font-size: 9px;
      font-weight: 600;
      padding: 1px 6px;
      border-radius: 999px;
    }
    .p-urgent { background: var(--danger-light); color: var(--danger); border: 1px solid var(--danger-border); }
    .p-high { background: var(--warning-bg); color: var(--warning); border: 1px solid var(--warning-border); }
    .p-medium { background: var(--info-bg); color: var(--brand-text); border: 1px solid var(--primary-200); }
    .p-low { background: var(--bg-surface-subtle); color: var(--text-muted); border: 1px solid var(--border); }
    .badge-open { background: var(--info-bg); color: var(--brand-text); border: 1px solid var(--info-border); }
    .badge-new { background: var(--bg-surface); color: var(--viz-violet); border: 1px solid var(--border); }
    .badge-pending { background: var(--warning-bg); color: var(--warning); border: 1px solid var(--warning-border); }
    .badge-waiting { background: var(--warning-bg); color: var(--danger); border: 1px solid var(--warning-border); }
    .badge-resolved { background: var(--bg-surface-subtle); color: var(--brand-text); border: 1px solid var(--primary-200); }
    .badge-closed { background: var(--bg-surface-subtle); color: var(--text-secondary); border: 1px solid var(--border-dark); }
    .badge-green { background: var(--bg-surface-subtle); color: var(--brand-text); border: 1px solid var(--primary-200); }
    .btn-primary:hover:not(:disabled) { background: var(--primary); }
    .btn-secondary:hover:not(:disabled) { background: var(--bg-surface-subtle); }
    .btn:disabled { opacity: 0.5; cursor: not-allowed; }
  `],
  styleUrls: ['../../shared/styles/workitem-detail-workspace.css']
})
export class TicketDetailPageComponent implements OnInit {
  private route = inject(ActivatedRoute);
  private router = inject(Router);
  private ticketService = inject(TicketMockService);
  private toast = inject(ToastService);

  ticket = signal<Ticket | undefined>(undefined);
  showEditModal = signal(false);
  showAssignModal = false;
  showDeleteConfirm = signal(false);
  submitting = signal(false);

  // Reply Composer
  composerMode: 'REPLY' | 'NOTE' = 'REPLY';
  replyText = '';
  replyNextStatus: string = 'NO_CHANGE';

  // Reassignment state
  newAssignee = 'Sarah Johnson';

  ngOnInit(): void {
    this.route.paramMap.subscribe(params => {
      const id = params.get('id');
      if (id) {
        this.loadTicket(id);
      }
    });
  }

  loadTicket(id: string): void {
    this.ticketService.getTicketById(id).subscribe(data => {
      if (data) {
        this.ticket.set(data);
      } else {
        this.toast.error('Ticket not found');
        this.router.navigate(['/support/tickets']);
      }
    });
  }

  openEdit(): void {
    this.showEditModal.set(true);
  }

  closeEdit(): void {
    this.showEditModal.set(false);
  }

  updateTicket(formVal: Partial<Ticket>): void {
    const cur = this.ticket();
    if (!cur) return;
    this.submitting.set(true);
    this.ticketService.updateTicket(cur.id, formVal).subscribe({
      next: updated => {
        this.submitting.set(false);
        if (updated) {
          this.ticket.set(updated);
          this.toast.success('Ticket updated successfully');
        }
        this.closeEdit();
      },
      error: (err) => {
        this.submitting.set(false);
        this.toast.error(err, 'Failed to update ticket');
      }
    });
  }

  confirmDelete(): void {
    this.showDeleteConfirm.set(true);
  }

  cancelDelete(): void {
    this.showDeleteConfirm.set(false);
  }

  deleteTicket(): void {
    const cur = this.ticket();
    if (!cur) return;
    this.submitting.set(true);
    this.ticketService.deleteTicket(cur.id).subscribe(() => {
      this.submitting.set(false);
      this.toast.success('Ticket deleted');
      this.router.navigate(['/support/tickets']);
    });
  }

  postReply(): void {
    const cur = this.ticket();
    const text = this.replyText.trim();
    if (!cur || !text) return;

    this.ticketService.addMessage(cur.id, {
      senderName: cur.assigneeName || 'Sarah Johnson',
      senderRole: 'AGENT',
      senderEmail: cur.assigneeEmail || 'sarah.j@econz.net',
      message: text,
      type: this.composerMode === 'REPLY' ? 'MESSAGE' : 'NOTE'
    });

    if (this.replyNextStatus !== 'NO_CHANGE') {
      this.ticketService.changeStatus(cur.id, this.replyNextStatus as TicketStatus);
    }

    this.loadTicket(cur.id);
    this.replyText = '';
    this.toast.success(this.composerMode === 'REPLY' ? 'Response posted to customer' : 'Internal note saved');
  }

  saveReassignment(): void {
    const cur = this.ticket();
    if (!cur) return;

    const emailMap: Record<string, string> = {
      'Rahul Sharma': 'rahul.s@econz.net',
      'Sarah Johnson': 'sarah.j@econz.net',
      'Pardhesh M': 'pardhesh.m@econz.net',
      'John Doe': 'john.doe@econz.net'
    };

    const targetEmail = emailMap[this.newAssignee] || 'agent@econz.net';
    this.ticketService.reassignTicket(cur.id, this.newAssignee, targetEmail);
    this.loadTicket(cur.id);
    this.showAssignModal = false;
    this.toast.success(`Assigned to ${this.newAssignee}`);
  }

  quickChangeStatus(status: TicketStatus): void {
    const cur = this.ticket();
    if (!cur) return;
    this.ticketService.changeStatus(cur.id, status);
    this.loadTicket(cur.id);
    this.toast.success(`Status changed to ${status}`);
  }

  quickChangePriority(priority: TicketPriority): void {
    const cur = this.ticket();
    if (!cur) return;
    this.ticketService.changePriority(cur.id, priority);
    this.loadTicket(cur.id);
    this.toast.success(`Priority updated to ${priority}`);
  }

  getPriorityBadgeClass(priority?: TicketPriority): string {
    switch (priority) {
      case 'Urgent': return 'p-urgent';
      case 'High': return 'p-high';
      case 'Medium': return 'p-medium';
      case 'Low': return 'p-low';
      default: return 'p-low';
    }
  }

  getStatusBadgeClass(status?: TicketStatus): string {
    switch (status) {
      case 'Open': return 'badge-open';
      case 'New': return 'badge-new';
      case 'Pending': return 'badge-pending';
      case 'Waiting on Customer': return 'badge-waiting';
      case 'Resolved': return 'badge-resolved';
      case 'Closed': return 'badge-closed';
      default: return 'badge-gray';
    }
  }
}
