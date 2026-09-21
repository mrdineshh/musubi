import { Component, Input, Output, EventEmitter, OnInit, inject, signal, computed } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { ActivityApiService, ActivityCreateRequest, ActivityResponse, ActivityType, ActivityUpdateRequest } from '../../../core/services/api/activity-api.service';
import { AssociationRef, ObjectType } from '../../../core/services/api/association-api.service';
import { CompanyApiService, Company } from '../../../core/services/api/company-api.service';
import { ContactApiService, Contact } from '../../../core/services/api/contact-api.service';
import { DealApiService, Deal } from '../../../core/services/api/deal-api.service';
import { CommunicationApiService, SendEmailRequest } from '../../../core/services/api/communication-api.service';
import { ReplyContext } from '../email-thread/email-thread.component';
import { AuthService } from '../../../core/auth/auth.service';
import { ToastService } from '../../../core/services/toast.service';

export interface AssociatedRecordItem {
  objectType: ObjectType;
  recordId: string;
  name: string;
  isCurrent?: boolean;
  isThreadLocked?: boolean;
}

export interface RelatedContactChoice {
  id: string;
  name: string;
  email: string;
}

export interface ToRecipientItem {
  email: string;
  name?: string;
  contactId?: string;
  isFixed?: boolean;
}

@Component({
  selector: 'crm-activity-composer',
  standalone: true,
  imports: [CommonModule, FormsModule],
  template: `
    <div class="composer-card">
      <div class="composer-header">
        <div class="tab-pills" *ngIf="!editActivity">
          <button
            type="button"
            class="tab-pill tab-pill--note"
            [class.active]="activeType() === 'NOTE'"
            (click)="selectType('NOTE')">
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"></path><polyline points="14 2 14 8 20 8"></polyline><line x1="16" y1="13" x2="8" y2="13"></line><line x1="16" y1="17" x2="8" y2="17"></line></svg>
            Note
          </button>
          <button
            type="button"
            class="tab-pill tab-pill--call"
            [class.active]="activeType() === 'CALL'"
            (click)="selectType('CALL')">
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M22 16.92v3a2 2 0 0 1-2.18 2 19.79 19.79 0 0 1-8.63-3.07 19.5 19.5 0 0 1-6-6 19.79 19.79 0 0 1-3.07-8.67A2 2 0 0 1 4.11 2h3a2 2 0 0 1 2 1.72 12.84 12.84 0 0 0 .7 2.81 2 2 0 0 1-.45 2.11L8.09 9.91a16 16 0 0 0 6 6l1.27-1.27a2 2 0 0 1 2.11-.45 12.84 12.84 0 0 0 2.81.7A2 2 0 0 1 22 16.92z"></path></svg>
            Call
          </button>
          <button
            type="button"
            class="tab-pill tab-pill--task"
            [class.active]="activeType() === 'TASK'"
            (click)="selectType('TASK')">
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="9 11 12 14 22 4"></polyline><path d="M21 12v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11"></path></svg>
            Task
          </button>
          <button
            type="button"
            class="tab-pill tab-pill--email"
            [class.active]="activeType() === 'EMAIL'"
            (click)="selectType('EMAIL')">
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M4 4h16c1.1 0 2 .9 2 2v12c0 1.1-.9 2-2 2H4c-1.1 0-2-.9-2-2V6c0-1.1.9-2 2-2z"></path><polyline points="22,6 12,13 2,6"></polyline></svg>
            Email
          </button>
        </div>

        <h4 *ngIf="editActivity" style="margin:0; font-size:15px; font-weight:600;">
          Edit {{ editActivity.activityType }}
        </h4>

        <button type="button" class="btn-close-composer" (click)="onCancel()" title="Close">×</button>
      </div>

      <form (ngSubmit)="onSubmit()" class="composer-body">

        <!-- SUBJECT ROW -->
        <div class="form-group" style="margin-bottom: 12px;">
          <input
            type="text"
            class="form-control"
            [(ngModel)]="subject"
            name="subject"
            [placeholder]="getSubjectPlaceholder()"
            [required]="activeType() === 'TASK' || activeType() === 'EMAIL'" />
        </div>

        <!-- CALL SPECIFIC FIELDS -->
        <div *ngIf="activeType() === 'CALL'" class="composer-row" style="margin-bottom: 12px; display: grid; grid-template-columns: 1fr 1fr 1fr; gap: 12px;">
          <div class="form-group" style="margin: 0;">
            <label class="form-label" style="font-size: 12px;">Direction</label>
            <select class="form-control form-control-sm" [(ngModel)]="callDirection" name="callDirection">
              <option value="OUTBOUND">Outbound</option>
              <option value="INBOUND">Inbound</option>
            </select>
          </div>
          <div class="form-group" style="margin: 0;">
            <label class="form-label" style="font-size: 12px;">Outcome</label>
            <select class="form-control form-control-sm" [(ngModel)]="callOutcome" name="callOutcome">
              <option value="Connected">Connected</option>
              <option value="Left voicemail">Left voicemail</option>
              <option value="No answer">No answer</option>
              <option value="Busy">Busy</option>
              <option value="Wrong number">Wrong number</option>
            </select>
          </div>
          <div class="form-group" style="margin: 0;">
            <label class="form-label" style="font-size: 12px;">Duration (minutes)</label>
            <input type="number" min="0" step="1" class="form-control form-control-sm" [(ngModel)]="callDurationMinutes" name="callDurationMinutes" placeholder="e.g. 5" />
          </div>
        </div>

        <!-- TASK SPECIFIC FIELDS -->
        <div *ngIf="activeType() === 'TASK'" class="composer-row" style="margin-bottom: 12px; display: grid; grid-template-columns: 1fr 1fr; gap: 12px;">
          <div class="form-group" style="margin: 0;">
            <label class="form-label" style="font-size: 12px;">Priority</label>
            <select class="form-control form-control-sm" [(ngModel)]="taskPriority" name="taskPriority">
              <option value="HIGH">High</option>
              <option value="MEDIUM">Medium</option>
              <option value="LOW">Low</option>
            </select>
          </div>
          <div class="form-group" style="margin: 0;">
            <label class="form-label" style="font-size: 12px;">Status</label>
            <select class="form-control form-control-sm" [(ngModel)]="taskStatus" name="taskStatus">
              <option value="OPEN">Open</option>
              <option value="IN_PROGRESS">In Progress</option>
              <option value="COMPLETED">Completed</option>
              <option value="DEFERRED">Deferred</option>
            </select>
          </div>
        </div>

        <!-- SEND EMAIL SPECIFIC FIELDS -->
        <div *ngIf="activeType() === 'EMAIL'" class="send-email-fields">
          <div class="send-email-notice">
            <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="10"></circle><line x1="12" y1="8" x2="12" y2="12"></line><line x1="12" y1="16" x2="12.01" y2="16"></line></svg>
            Gmail will send this email from your Google account. You'll be prompted to authorise if needed.
          </div>
          <div style="display: grid; grid-template-columns: 1fr 1fr; gap: 10px; margin-bottom: 10px;">
            <div class="form-group" style="margin: 0;">
              <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 4px;">
                <label class="form-label" style="font-size: 12px; margin: 0;">To <span class="required-star">*</span></label>
                <select *ngIf="entityType !== 'CONTACT' && availableContactsForTo().length > 0" class="contact-email-select" (change)="onContactSelectChange($event)">
                  <option value="">+ Add contact...</option>
                  <option *ngFor="let c of availableContactsForTo()" [value]="c.email">
                    {{ c.name }} ({{ c.email }})
                  </option>
                </select>
              </div>

              <!-- Recipient chips & inline input -->
              <div class="recipient-input-box" (click)="onRecipientBoxClick($event)">
                <div class="recipient-chips-list">
                  <span
                    *ngFor="let r of toRecipients()"
                    class="recipient-chip"
                    [class.recipient-chip--fixed]="r.isFixed">
                    <span class="recipient-chip-text">{{ r.name && r.name !== r.email ? (r.name + ' <' + r.email + '>') : r.email }}</span>
                    <button
                      *ngIf="!r.isFixed && entityType !== 'CONTACT'"
                      type="button"
                      class="recipient-chip-remove"
                      (click)="$event.stopPropagation(); removeToRecipient(r)"
                      title="Remove recipient">×</button>
                  </span>
                  <input
                    *ngIf="entityType !== 'CONTACT'"
                    #toInlineInput
                    type="text"
                    class="recipient-inline-input"
                    [(ngModel)]="manualToInput"
                    name="sendEmailManualTo"
                    (keydown)="onToInputKeydown($event)"
                    (blur)="addManualEmail()"
                    [placeholder]="toRecipients().length === 0 ? (relatedContacts().length > 0 ? 'Select contact(s) or type email' : 'e.g. user@example.com') : ''" />
                </div>
              </div>
            </div>
            <div class="form-group" style="margin: 0;">
              <label class="form-label" style="font-size: 12px; margin-bottom: 4px; display: block;">CC</label>
              <input type="text" class="form-control form-control-sm" [(ngModel)]="emailCc" name="sendEmailCc" placeholder="cc@example.com, team@example.com" />
            </div>
          </div>
          <div style="display: grid; grid-template-columns: 1fr 1fr; gap: 10px; margin-bottom: 10px;">
            <div class="form-group" style="margin: 0;">
              <label class="form-label" style="font-size: 12px; margin-bottom: 4px; display: block;">BCC</label>
              <input type="text" class="form-control form-control-sm" [(ngModel)]="emailBcc" name="sendEmailBcc" placeholder="bcc@example.com" />
            </div>
          </div>
        </div>

        <!-- BODY / NOTES TEXTAREA -->
        <div class="form-group" style="margin-bottom: 14px;">
          <textarea
            class="form-control"
            rows="4"
            [(ngModel)]="body"
            name="body"
            [placeholder]="getBodyPlaceholder()"></textarea>
        </div>

        <!-- ASSOCIATED RECORDS SECTION -->
        <div class="form-group assoc-section" style="margin-bottom: 16px;">
          <div class="assoc-section-header">
            <span class="assoc-title">Associated Records</span>
            <span class="assoc-subtitle">Activity will appear on the timeline of each selected record</span>
          </div>

          <!-- Selected Association Chips -->
          <div class="assoc-chips-container">
            <div
              *ngFor="let item of selectedAssociations()"
              class="assoc-chip"
              [ngClass]="'assoc-chip--' + item.objectType.toLowerCase()">
              <span *ngIf="item.isThreadLocked" class="assoc-chip-lock" title="Thread association (locked)">
                <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><rect x="3" y="11" width="18" height="11" rx="2" ry="2"></rect><path d="M7 11V7a5 5 0 0 1 10 0v4"></path></svg>
              </span>
              <span *ngIf="!item.isThreadLocked" class="assoc-chip-check">✓</span>
              <span class="assoc-chip-type">{{ item.objectType }}</span>
              <span class="assoc-chip-name">{{ item.name }}</span>
              <button
                *ngIf="canRemoveAssociation(item)"
                type="button"
                class="assoc-chip-remove"
                (click)="removeAssociation(item)"
                title="Remove association">
                ×
              </button>
            </div>
          </div>

          <!-- Add Related Record Dropdown Trigger -->
          <div class="add-assoc-container" *ngIf="availableCandidates().length > 0">
            <div *ngIf="!showAddDropdown()">
              <button type="button" class="btn btn-ghost btn-sm add-assoc-trigger-btn" (click)="toggleAddDropdown()">
                <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><line x1="12" y1="5" x2="12" y2="19"></line><line x1="5" y1="12" x2="19" y2="12"></line></svg>
                {{ getAddButtonLabel() }}
              </button>
            </div>

            <!-- Candidate Picker Menu -->
            <div *ngIf="showAddDropdown()" class="assoc-picker-dropdown">
              <div class="assoc-picker-header">
                <span>Select record to associate</span>
                <button type="button" class="btn-close-picker" (click)="toggleAddDropdown()">×</button>
              </div>
              <div class="assoc-picker-list">
                <button
                  *ngFor="let cand of availableCandidates()"
                  type="button"
                  class="assoc-picker-item"
                  (click)="addAssociation(cand)">
                  <span class="assoc-picker-type-badge" [ngClass]="'badge-' + cand.objectType.toLowerCase()">
                    {{ cand.objectType }}
                  </span>
                  <span class="assoc-picker-name">{{ cand.name }}</span>
                  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" class="assoc-picker-plus"><line x1="12" y1="5" x2="12" y2="19"></line><line x1="5" y1="12" x2="19" y2="12"></line></svg>
                </button>
              </div>
            </div>
          </div>
        </div>

        <!-- ACTIONS ROW -->
        <div class="composer-footer">
          <div></div>

          <div style="display: flex; gap: 8px;">
            <button type="button" class="btn btn-ghost btn-sm" (click)="onCancel()" [disabled]="submitting()">
              Cancel
            </button>
            <button
              type="submit"
              class="btn btn-sm"
              [class.btn-primary]="activeType() !== 'EMAIL'"
              [class.btn-send-email]="activeType() === 'EMAIL'"
              [disabled]="submitting() || !isValid()">
              <ng-container *ngIf="!submitting()">
                <ng-container *ngIf="editActivity">Update Activity</ng-container>
                <ng-container *ngIf="!editActivity && activeType() !== 'EMAIL'">Save {{ activeType() }}</ng-container>
                <ng-container *ngIf="!editActivity && activeType() === 'EMAIL'">
                  <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" style="margin-right:5px;"><line x1="22" y1="2" x2="11" y2="13"></line><polygon points="22 2 15 22 11 13 2 9 22 2"></polygon></svg>
                  Send Email
                </ng-container>
              </ng-container>
              <ng-container *ngIf="submitting()">
                {{ activeType() === 'EMAIL' ? 'Sending...' : 'Saving...' }}
              </ng-container>
            </button>
          </div>
        </div>
      </form>
    </div>
  `,
  styles: [`
    .composer-card {
      background: var(--bg-surface);
      border: 1px solid var(--border);
      border-radius: var(--radius-lg);
      box-shadow: var(--shadow-lg);
      margin-bottom: 0;
      overflow: visible;
    }
    .composer-header {
      display: flex;
      align-items: center;
      justify-content: space-between;
      padding: 14px 18px;
      background: #f8fafc;
      border-bottom: 1px solid var(--border);
    }
    .tab-pills {
      display: flex;
      gap: 6px;
      align-items: center;
    }
    .tab-pill {
      display: inline-flex;
      align-items: center;
      gap: 6px;
      padding: 6px 12px;
      border-radius: var(--radius-sm);
      border: 1px solid transparent;
      background: transparent;
      font-size: 13px;
      font-weight: 500;
      color: var(--text-secondary);
      cursor: pointer;
      transition: all var(--transition);
    }
    .tab-pill:hover {
      background: #f1f5f9;
      color: var(--text-primary);
    }
    .tab-pill.active {
      background: var(--bg-surface);
      font-weight: 600;
      box-shadow: 0 1px 2px rgba(0,0,0,0.05);
    }
    .tab-pill--note.active {
      color: #2563eb;
      border-color: #bfdbfe;
      background: #eff6ff;
    }
    .tab-pill--call.active {
      color: #16a34a;
      border-color: #bbf7d0;
      background: #f0fdf4;
    }
    .tab-pill--task.active {
      color: #ea580c;
      border-color: #fed7aa;
      background: #fff7ed;
    }
    .tab-pill--email.active {
      color: #7c3aed;
      border-color: #ddd6fe;
      background: #f5f3ff;
    }

    .btn-close-composer {
      background: none;
      border: none;
      font-size: 20px;
      line-height: 1;
      color: var(--text-muted);
      cursor: pointer;
      padding: 2px 6px;
      border-radius: var(--radius-sm);
    }
    .btn-close-composer:hover {
      color: var(--text-primary);
      background: #f1f5f9;
    }

    .send-email-notice {
      display: flex;
      align-items: center;
      gap: 6px;
      padding: 7px 10px;
      background: #eff6ff;
      border: 1px solid #bfdbfe;
      border-radius: var(--radius-sm);
      color: #1e40af;
      font-size: 11.5px;
      margin-bottom: 10px;
    }

    .contact-email-select {
      font-size: 11px;
      padding: 2px 6px;
      border: 1px solid #bfdbfe;
      border-radius: 4px;
      background: #eff6ff;
      color: #1e40af;
      font-weight: 500;
      cursor: pointer;
      outline: none;
      max-width: 200px;
    }

    .recipient-input-box {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: 4px;
      min-height: 32px;
      padding: 3px 6px;
      background-color: var(--bg-surface);
      border: 1px solid var(--border);
      border-radius: var(--radius-sm);
      cursor: text;
      transition: border-color var(--transition);
    }
    .recipient-input-box:focus-within {
      border-color: var(--primary);
      box-shadow: 0 0 0 2px rgba(37, 99, 235, 0.1);
    }
    .recipient-chips-list {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: 4px;
      width: 100%;
    }
    .recipient-chip {
      display: inline-flex;
      align-items: center;
      gap: 4px;
      padding: 2px 7px;
      background: #eff6ff;
      border: 1px solid #bfdbfe;
      border-radius: 12px;
      font-size: 11.5px;
      color: #1e40af;
      font-weight: 500;
      max-width: 100%;
    }
    .recipient-chip--fixed {
      background: #f1f5f9;
      border-color: #cbd5e1;
      color: var(--text-primary);
    }
    .recipient-chip-text {
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }
    .recipient-chip-remove {
      background: none;
      border: none;
      color: #3b82f6;
      cursor: pointer;
      font-size: 13px;
      line-height: 1;
      padding: 0 2px;
      border-radius: 50%;
      display: flex;
      align-items: center;
      justify-content: center;
    }
    .recipient-chip-remove:hover {
      color: var(--danger);
      background: rgba(239, 68, 68, 0.1);
    }
    .recipient-inline-input {
      flex: 1;
      min-width: 110px;
      border: none;
      outline: none;
      background: transparent;
      font-size: 12px;
      color: var(--text-primary);
      padding: 2px 4px;
    }

    .required-star {
      color: var(--danger);
    }

    .btn-send-email {
      background: linear-gradient(135deg, #2563eb, #3b82f6);
      color: #fff;
      border: none;
      display: inline-flex;
      align-items: center;
    }
    .btn-send-email:hover:not(:disabled) {
      background: linear-gradient(135deg, #1e40af, #1d4ed8);
    }
    .btn-send-email:disabled { opacity: 0.6; cursor: not-allowed; }

    .composer-body {
      padding: 18px;
      max-height: 80vh;
      overflow-y: auto;
    }

    .form-control-sm {
      padding: 6px 10px;
      font-size: 13px;
    }

    .readonly-input {
      background-color: #f8fafc !important;
      cursor: not-allowed;
      color: var(--text-primary);
    }

    /* Associated Records Section Styles */
    .assoc-section {
      background: #f8fafc;
      border: 1px solid var(--border);
      border-radius: var(--radius-sm);
      padding: 12px 14px;
    }
    .assoc-section-header {
      display: flex;
      align-items: center;
      justify-content: space-between;
      flex-wrap: wrap;
      gap: 8px;
      margin-bottom: 10px;
    }
    .assoc-title {
      font-size: 12px;
      font-weight: 600;
      color: var(--text-primary);
      text-transform: uppercase;
      letter-spacing: 0.03em;
    }
    .assoc-subtitle {
      font-size: 11px;
      color: var(--text-muted);
    }
    .assoc-chips-container {
      display: flex;
      flex-wrap: wrap;
      gap: 8px;
      align-items: center;
      margin-bottom: 10px;
    }
    .assoc-chip {
      display: inline-flex;
      align-items: center;
      gap: 6px;
      padding: 4px 10px;
      background: var(--bg-surface);
      border: 1px solid var(--border);
      border-radius: 20px;
      font-size: 12px;
      box-shadow: 0 1px 2px rgba(0,0,0,0.03);
    }
    .assoc-chip--company { border-color: #bfdbfe; background: #eff6ff; }
    .assoc-chip--contact { border-color: #fed7aa; background: #fff7ed; }
    .assoc-chip--deal { border-color: #bbf7d0; background: #f0fdf4; }

    .assoc-chip-check {
      color: #16a34a;
      font-weight: 700;
      font-size: 12px;
    }
    .assoc-chip-lock {
      display: inline-flex;
      align-items: center;
      color: #64748b;
    }
    .assoc-chip-type {
      font-size: 10px;
      font-weight: 700;
      text-transform: uppercase;
      padding: 1px 5px;
      border-radius: 3px;
      background: rgba(0,0,0,0.06);
      color: var(--text-secondary);
    }
    .assoc-chip-name {
      font-weight: 600;
      color: var(--text-primary);
    }
    .assoc-chip-remove {
      background: none;
      border: none;
      color: var(--text-muted);
      cursor: pointer;
      font-size: 14px;
      line-height: 1;
      padding: 0 2px;
      border-radius: 50%;
      display: flex;
      align-items: center;
      justify-content: center;
    }
    .assoc-chip-remove:hover {
      color: var(--danger);
      background: var(--danger-light);
    }

    .add-assoc-container {
      position: relative;
      margin-top: 4px;
    }
    .add-assoc-trigger-btn {
      color: var(--primary);
      font-size: 12px;
      font-weight: 600;
      padding: 4px 10px;
      border-radius: var(--radius-sm);
      display: inline-flex;
      align-items: center;
      gap: 5px;
      background: #f1f5f9;
      border: 1px dashed var(--border);
    }
    .add-assoc-trigger-btn:hover {
      background: #e2e8f0;
    }

    .assoc-picker-dropdown {
      background: var(--bg-surface);
      border: 1px solid var(--border);
      border-radius: var(--radius-sm);
      box-shadow: var(--shadow-md);
      max-width: 380px;
      width: 100%;
      overflow: hidden;
      margin-top: 6px;
    }
    .assoc-picker-header {
      display: flex;
      align-items: center;
      justify-content: space-between;
      padding: 8px 12px;
      background: #f1f5f9;
      border-bottom: 1px solid var(--border);
      font-size: 12px;
      font-weight: 600;
      color: var(--text-secondary);
    }
    .btn-close-picker {
      background: none;
      border: none;
      font-size: 14px;
      color: var(--text-muted);
      cursor: pointer;
    }
    .assoc-picker-list {
      max-height: 180px;
      overflow-y: auto;
      padding: 4px;
    }
    .assoc-picker-item {
      width: 100%;
      display: flex;
      align-items: center;
      gap: 8px;
      padding: 8px 10px;
      background: none;
      border: none;
      border-radius: 4px;
      text-align: left;
      cursor: pointer;
      transition: background var(--transition);
    }
    .assoc-picker-item:hover {
      background: #f1f5f9;
    }
    .assoc-picker-type-badge {
      font-size: 10px;
      font-weight: 700;
      padding: 2px 6px;
      border-radius: 3px;
      text-transform: uppercase;
    }
    .badge-company { background: #dbeafe; color: #1e40af; }
    .badge-contact { background: #ffedd5; color: #9a3412; }
    .badge-deal { background: #dcfce7; color: #166534; }

    .assoc-picker-name {
      flex: 1;
      font-size: 13px;
      font-weight: 500;
      color: var(--text-primary);
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }
    .assoc-picker-plus {
      color: var(--primary);
      flex-shrink: 0;
    }

    .composer-footer {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 12px;
      padding-top: 14px;
      border-top: 1px solid var(--border-light);
    }
  `]
})
export class ActivityComposerComponent implements OnInit {
  @Input({ required: true }) entityType!: ObjectType;
  @Input({ required: true }) entityId!: string;
  @Input() entityDisplayName?: string;
  @Input() editActivity?: ActivityResponse;
  @Input() defaultType: ActivityType = 'NOTE';
  @Input() replyContext?: ReplyContext;

  @Output() saved = new EventEmitter<ActivityResponse>();
  @Output() cancelled = new EventEmitter<void>();

  private api = inject(ActivityApiService);
  private communicationApi = inject(CommunicationApiService);
  private authService = inject(AuthService);
  private companyApi = inject(CompanyApiService);
  private contactApi = inject(ContactApiService);
  private dealApi = inject(DealApiService);
  private toast = inject(ToastService);

  activeType = signal<ActivityType>('NOTE');
  submitting = signal(false);

  // Form Fields
  subject = '';
  body = '';

  // Call fields
  callDirection = 'OUTBOUND';
  callOutcome = 'Connected';
  callDurationMinutes?: number;

  // Task fields
  taskPriority = 'MEDIUM';
  taskStatus = 'OPEN';

  // Email fields
  toRecipients = signal<ToRecipientItem[]>([]);
  manualToInput = '';
  emailCc = '';
  emailBcc = '';

  get emailTo(): string {
    return this.toRecipients().map(r => r.email).join(', ');
  }

  // Related contacts with email choices
  relatedContacts = signal<RelatedContactChoice[]>([]);

  availableContactsForTo = computed(() => {
    const currentRecipients = this.toRecipients();
    const selectedEmails = new Set(currentRecipients.map(r => r.email.toLowerCase()));
    return this.relatedContacts().filter(c => !selectedEmails.has(c.email.toLowerCase()));
  });

  // Associated records
  selectedAssociations = signal<AssociatedRecordItem[]>([]);
  allCandidates = signal<AssociatedRecordItem[]>([]);
  showAddDropdown = signal(false);

  availableCandidates = computed(() => {
    const selected = this.selectedAssociations();
    return this.allCandidates().filter(c =>
      !selected.some(s => s.objectType === c.objectType && s.recordId === c.recordId)
    );
  });

  ngOnInit() {
    if (this.replyContext) {
      this.activeType.set('EMAIL');
    } else if (this.defaultType) {
      this.activeType.set(this.defaultType);
    }
    this.initForm();
    this.loadAssociatedRecordsAndCandidates();
  }

  initForm() {
    if (this.replyContext) {
      this.activeType.set('EMAIL');
      if (this.replyContext.emailTo) {
        const parts = this.replyContext.emailTo.split(',').map(s => s.trim()).filter(Boolean);
        const isFixed = (this.entityType === 'CONTACT');
        this.toRecipients.set(parts.map(p => {
          const pure = this.extractPureEmail(p) || p;
          return {
            email: pure,
            name: p.includes('<') ? p.split('<')[0].trim() : pure,
            isFixed: isFixed
          };
        }));
      }
      if (this.replyContext.emailCc) {
        this.emailCc = this.replyContext.emailCc;
      }
      const s = this.replyContext.subject || '';
      this.subject = s.startsWith('Re: ') ? s : (s ? `Re: ${s}` : '');
    } else if (this.editActivity) {
      this.activeType.set(this.editActivity.activityType);
      this.subject = this.editActivity.subject || '';
      this.body = this.editActivity.body || '';
      this.callDirection = this.editActivity.direction || 'OUTBOUND';
      this.callOutcome = this.editActivity.outcome || 'Connected';
      if (this.editActivity.durationSeconds != null) {
        this.callDurationMinutes = Math.round(this.editActivity.durationSeconds / 60);
      }
      this.taskPriority = this.editActivity.priority || 'MEDIUM';
      this.taskStatus = this.editActivity.status || 'OPEN';
      if (this.editActivity.emailTo) {
        const parts = this.editActivity.emailTo.split(',').map(s => s.trim()).filter(Boolean);
        this.toRecipients.set(parts.map(p => {
          const pure = this.extractPureEmail(p) || p;
          return {
            email: pure,
            name: pure,
            isFixed: (this.entityType === 'CONTACT')
          };
        }));
      }
      this.emailCc = this.editActivity.emailCc || '';
      this.emailBcc = this.editActivity.emailBcc || '';
    } else {
      if (this.defaultType) {
        this.activeType.set(this.defaultType);
      }
    }
  }

  loadAssociatedRecordsAndCandidates() {
    if (this.replyContext && this.replyContext.threadAssociations && this.replyContext.threadAssociations.length > 0) {
      const threadAssocs: AssociatedRecordItem[] = this.replyContext.threadAssociations.map(a => ({
        objectType: a.objectType,
        recordId: a.recordId,
        name: a.name || `${a.objectType} (${a.recordId.substring(0, 8)})`,
        isCurrent: (a.objectType === this.entityType && a.recordId === this.entityId),
        isThreadLocked: true
      }));
      if (!threadAssocs.some(a => a.objectType === this.entityType && a.recordId === this.entityId)) {
        threadAssocs.unshift({
          objectType: this.entityType,
          recordId: this.entityId,
          name: this.entityDisplayName || `${this.entityType} (Current)`,
          isCurrent: true,
          isThreadLocked: true
        });
      }
      this.selectedAssociations.set(threadAssocs);
    } else if (this.editActivity && this.editActivity.associations && this.editActivity.associations.length > 0) {
      const initialAssocs: AssociatedRecordItem[] = this.editActivity.associations.map(a => ({
        objectType: a.toObjectType,
        recordId: a.toRecordId,
        name: a.targetDisplayName || `${a.toObjectType} (${a.toRecordId.substring(0, 8)})`,
        isCurrent: (a.toObjectType === this.entityType && a.toRecordId === this.entityId)
      }));
      this.selectedAssociations.set(initialAssocs);
    } else {
      const currentItem: AssociatedRecordItem = {
        objectType: this.entityType,
        recordId: this.entityId,
        name: this.entityDisplayName || `${this.entityType} (Current)`,
        isCurrent: true
      };
      this.selectedAssociations.set([currentItem]);
    }

    // Load candidates and contacts for current entity context
    this.loadCandidatesForEntity(this.entityType, this.entityId, true);

    // If reply or editing, also load candidates for any other associated entities
    if (this.replyContext && this.replyContext.threadAssociations) {
      for (const assoc of this.replyContext.threadAssociations) {
        if (assoc.objectType !== this.entityType || assoc.recordId !== this.entityId) {
          this.loadCandidatesForEntity(assoc.objectType, assoc.recordId, false);
        }
      }
    } else if (this.editActivity && this.editActivity.associations) {
      for (const assoc of this.editActivity.associations) {
        if (assoc.toObjectType !== this.entityType || assoc.toRecordId !== this.entityId) {
          this.loadCandidatesForEntity(assoc.toObjectType, assoc.toRecordId, false);
        }
      }
    }
  }

  private loadCandidatesForEntity(type: ObjectType, id: string, isCurrentBase = false) {
    if (type === 'COMPANY') {
      this.companyApi.get(id).subscribe({
        next: (res) => {
          if (res.data) {
            if (isCurrentBase) this.updateCurrentRecordName(res.data.companyName);
            this.appendCandidates([{ objectType: 'COMPANY', recordId: id, name: res.data.companyName }]);
          }
        }
      });
      this.companyApi.getContacts(id).subscribe({
        next: (res) => {
          const contacts = (res.data || []) as Contact[];
          const withEmails: RelatedContactChoice[] = contacts
            .filter(c => !!c.email)
            .map(c => ({
              id: c.id,
              name: `${c.firstName || ''} ${c.lastName || ''}`.trim() || c.email,
              email: c.email!
            }));
          this.appendRelatedContacts(withEmails);
          this.appendCandidates(contacts.map(c => ({
            objectType: 'CONTACT' as ObjectType,
            recordId: c.id,
            name: `${c.firstName || ''} ${c.lastName || ''}`.trim() || c.email
          })));
        }
      });
      this.companyApi.getDeals(id).subscribe({
        next: (res) => {
          const deals = (res.data || []) as Deal[];
          this.appendCandidates(deals.map(d => ({
            objectType: 'DEAL' as ObjectType,
            recordId: d.id,
            name: d.dealName
          })));
        }
      });
    } else if (type === 'CONTACT') {
      this.contactApi.get(id).subscribe({
        next: (res) => {
          if (res.data) {
            const name = `${res.data.firstName || ''} ${res.data.lastName || ''}`.trim() || res.data.email || 'Contact';
            if (isCurrentBase) {
              this.updateCurrentRecordName(name);
              if (res.data.email && this.entityType === 'CONTACT') {
                this.toRecipients.set([{
                  email: res.data.email,
                  name: name,
                  contactId: res.data.id,
                  isFixed: true
                }]);
              }
            }
            if (res.data.email) {
              this.appendRelatedContacts([{
                id: res.data.id,
                name: name,
                email: res.data.email
              }]);
            }
            this.appendCandidates([{ objectType: 'CONTACT', recordId: id, name: name }]);
            if (res.data.companyId) {
              const compName = res.data.companyName || res.data.company?.companyName || 'Company';
              this.appendCandidates([{ objectType: 'COMPANY', recordId: res.data.companyId, name: compName }]);
            }
          }
        }
      });
      this.contactApi.getDeals(id).subscribe({
        next: (res) => {
          const deals = (res.data || []) as Deal[];
          this.appendCandidates(deals.map(d => ({
            objectType: 'DEAL' as ObjectType,
            recordId: d.id,
            name: d.dealName
          })));
        }
      });
    } else if (type === 'DEAL') {
      this.dealApi.get(id).subscribe({
        next: (res) => {
          if (res.data) {
            if (isCurrentBase) this.updateCurrentRecordName(res.data.dealName);
            this.appendCandidates([{ objectType: 'DEAL', recordId: id, name: res.data.dealName }]);
            if (res.data.companyId) {
              const compName = res.data.companyName || res.data.company?.companyName || 'Company';
              this.appendCandidates([{ objectType: 'COMPANY', recordId: res.data.companyId, name: compName }]);
            }
          }
        }
      });
      this.dealApi.getContacts(id).subscribe({
        next: (res) => {
          const contacts = (res.data || []) as Contact[];
          const withEmails: RelatedContactChoice[] = contacts
            .filter(c => !!c.email)
            .map(c => ({
              id: c.id,
              name: `${c.firstName || ''} ${c.lastName || ''}`.trim() || c.email,
              email: c.email!
            }));
          this.appendRelatedContacts(withEmails);
          this.appendCandidates(contacts.map(c => ({
            objectType: 'CONTACT' as ObjectType,
            recordId: c.id,
            name: `${c.firstName || ''} ${c.lastName || ''}`.trim() || c.email
          })));
        }
      });
    }
  }

  private appendRelatedContacts(newContacts: RelatedContactChoice[]) {
    this.relatedContacts.update(current => {
      const existingIds = new Set(current.map(c => c.id));
      const filtered = newContacts.filter(c => !existingIds.has(c.id));
      return [...current, ...filtered];
    });

    // Enrich existing toRecipients if they match any loaded contact
    this.toRecipients.update(recips =>
      recips.map(r => {
        if (!r.contactId || !r.name || r.name === r.email) {
          const match = newContacts.find(c => c.email.toLowerCase() === r.email.toLowerCase());
          if (match) {
            return {
              ...r,
              name: match.name,
              contactId: match.id
            };
          }
        }
        return r;
      })
    );
  }

  private updateCurrentRecordName(name: string) {
    if (!name) return;
    this.selectedAssociations.update(items =>
      items.map(item => (item.isCurrent || (item.objectType === this.entityType && item.recordId === this.entityId))
        ? { ...item, name }
        : item
      )
    );
  }

  private appendCandidates(newCandidates: AssociatedRecordItem[]) {
    this.allCandidates.update(current => {
      const existingIds = new Set(current.map(c => `${c.objectType}:${c.recordId}`));
      const filtered = newCandidates.filter(c => !existingIds.has(`${c.objectType}:${c.recordId}`));
      return [...current, ...filtered];
    });
  }

  onContactSelectChange(event: Event) {
    const select = event.target as HTMLSelectElement;
    const selectedEmail = select.value;
    if (!selectedEmail) return;

    const contact = this.relatedContacts().find(c => c.email.toLowerCase() === selectedEmail.toLowerCase());
    const pureEmail = this.extractPureEmail(selectedEmail) || selectedEmail.trim();

    // 1. Add to toRecipients if not already present
    if (!this.toRecipients().some(r => r.email.toLowerCase() === pureEmail.toLowerCase())) {
      this.toRecipients.update(items => [
        ...items,
        {
          email: pureEmail,
          name: contact ? contact.name : undefined,
          contactId: contact ? contact.id : undefined,
          isFixed: false
        }
      ]);
    }

    // 2. Auto-add contact to selected associations if not already present
    if (contact) {
      const alreadySelected = this.selectedAssociations().some(
        a => a.objectType === 'CONTACT' && a.recordId === contact.id
      );
      if (!alreadySelected) {
        this.selectedAssociations.update(items => [
          ...items,
          {
            objectType: 'CONTACT',
            recordId: contact.id,
            name: contact.name
          }
        ]);
      }
    }

    // Reset select to default
    select.value = '';
  }

  removeToRecipient(item: ToRecipientItem) {
    if (item.isFixed || this.entityType === 'CONTACT') return;
    this.toRecipients.update(items => items.filter(r => r.email.toLowerCase() !== item.email.toLowerCase()));

    // 2-way sync: Remove from selectedAssociations if it was added from contact and not locked
    if (item.contactId) {
      this.selectedAssociations.update(assocs =>
        assocs.filter(a => !(a.objectType === 'CONTACT' && a.recordId === item.contactId && !a.isCurrent && !a.isThreadLocked))
      );
    } else {
      const contact = this.relatedContacts().find(c => c.email.toLowerCase() === item.email.toLowerCase());
      if (contact) {
        this.selectedAssociations.update(assocs =>
          assocs.filter(a => !(a.objectType === 'CONTACT' && a.recordId === contact.id && !a.isCurrent && !a.isThreadLocked))
        );
      }
    }
  }

  onRecipientBoxClick(event: MouseEvent) {
    const target = event.currentTarget as HTMLElement;
    const input = target.querySelector('input');
    if (input) {
      input.focus();
    }
  }

  onToInputKeydown(event: KeyboardEvent) {
    if (event.key === 'Enter' || event.key === ',') {
      event.preventDefault();
      this.addManualEmail();
    }
  }

  addManualEmail() {
    const val = this.manualToInput.trim();
    if (!val) return;

    const parts = val.split(',').map(p => p.trim()).filter(Boolean);
    for (const part of parts) {
      const pure = this.extractPureEmail(part) || part;
      if (pure && !this.toRecipients().some(r => r.email.toLowerCase() === pure.toLowerCase())) {
        const contact = this.relatedContacts().find(c => c.email.toLowerCase() === pure.toLowerCase());
        this.toRecipients.update(items => [
          ...items,
          {
            email: pure,
            name: contact ? contact.name : undefined,
            contactId: contact ? contact.id : undefined,
            isFixed: false
          }
        ]);
        if (contact) {
          const alreadySelected = this.selectedAssociations().some(
            a => a.objectType === 'CONTACT' && a.recordId === contact.id
          );
          if (!alreadySelected) {
            this.selectedAssociations.update(assocs => [
              ...assocs,
              {
                objectType: 'CONTACT',
                recordId: contact.id,
                name: contact.name
              }
            ]);
          }
        }
      }
    }
    this.manualToInput = '';
  }

  canRemoveAssociation(item: AssociatedRecordItem): boolean {
    if (item.isCurrent) return false;
    if (item.isThreadLocked) return false;
    if (this.entityType === 'CONTACT' && item.objectType === 'CONTACT' && item.recordId === this.entityId) {
      return false;
    }
    return true;
  }

  getAddButtonLabel(): string {
    switch (this.entityType) {
      case 'COMPANY': return '+ Add Contact or Deal';
      case 'CONTACT': return '+ Add Company or Deal';
      case 'DEAL': return '+ Add Company or Contact';
      default: return '+ Add Associated Record';
    }
  }

  toggleAddDropdown() { this.showAddDropdown.update(v => !v); }

  addAssociation(item: AssociatedRecordItem) {
    this.selectedAssociations.update(items => [...items, item]);
    this.showAddDropdown.set(false);

    // 2-way sync: If adding a CONTACT association during Email compose, auto-add to toRecipients
    if (this.activeType() === 'EMAIL' && item.objectType === 'CONTACT') {
      const contact = this.relatedContacts().find(c => c.id === item.recordId);
      if (contact && contact.email) {
        const pure = this.extractPureEmail(contact.email) || contact.email;
        if (!this.toRecipients().some(r => r.email.toLowerCase() === pure.toLowerCase())) {
          this.toRecipients.update(recips => [
            ...recips,
            {
              email: pure,
              name: contact.name,
              contactId: contact.id,
              isFixed: false
            }
          ]);
        }
      }
    }
  }

  removeAssociation(item: AssociatedRecordItem) {
    if (!this.canRemoveAssociation(item)) return;

    this.selectedAssociations.update(items =>
      items.filter(i => !(i.objectType === item.objectType && i.recordId === item.recordId))
    );

    // 2-way sync: If removing a CONTACT association, also remove from toRecipients (if not fixed)
    if (item.objectType === 'CONTACT') {
      this.toRecipients.update(recips =>
        recips.filter(r => {
          if (r.isFixed) return true;
          if (r.contactId === item.recordId) return false;
          const contact = this.relatedContacts().find(c => c.id === item.recordId);
          if (contact && r.email.toLowerCase() === contact.email.toLowerCase()) return false;
          return true;
        })
      );
    }
  }

  selectType(type: ActivityType) {
    this.activeType.set(type);
  }

  getSubjectPlaceholder(): string {
    switch (this.activeType()) {
      case 'NOTE': return 'Note Title / Subject (optional)';
      case 'CALL': return 'Call Subject (e.g. Follow-up demo call)';
      case 'TASK': return 'Task Title / Subject (required)';
      case 'EMAIL': return 'Email Subject (required)';
    }
  }

  getBodyPlaceholder(): string {
    switch (this.activeType()) {
      case 'NOTE': return 'Write note details here...';
      case 'CALL': return 'Call notes, key discussion points, or next steps...';
      case 'TASK': return 'Task description or instructions...';
      case 'EMAIL': return 'Email body content...';
    }
  }

  isValid(): boolean {
    if (this.selectedAssociations().length === 0) return false;
    if (this.activeType() === 'TASK' && !this.subject.trim()) return false;
    if (this.activeType() === 'NOTE' && !this.body.trim() && !this.subject.trim()) return false;
    if (this.activeType() === 'EMAIL') {
      const hasTo = this.toRecipients().length > 0 || !!this.manualToInput.trim();
      return !!this.subject.trim() && hasTo && !!this.body.trim();
    }
    return true;
  }

  onSubmit() {
    if (!this.isValid()) return;

    // Send Email via Gmail API
    if (this.activeType() === 'EMAIL' && !this.editActivity) {
      this.submitSendEmail();
      return;
    }

    // Create / Update Note, Call, Task
    this.submitActivity();
  }

  /** Send Email flow: obtain Gmail OAuth token, then call communications endpoint */
  private async submitSendEmail() {
    this.addManualEmail();
    this.submitting.set(true);

    let googleAccessToken: string;
    try {
      googleAccessToken = await this.authService.getGmailAccessToken();
    } catch (err: unknown) {
      this.submitting.set(false);
      const msg = err instanceof Error ? err.message : 'Gmail authorisation failed.';
      this.toast.error(msg);
      return;
    }

    const associationRefs = this.selectedAssociations().map(item => ({
      objectType: item.objectType,
      recordId: item.recordId,
      associationType: `ACTIVITY_TO_${item.objectType}`
    }));

    // Clean multi-TO emails
    const toList: string[] = [];
    this.toRecipients().forEach(r => {
      const pure = this.extractPureEmail(r.email) || r.email;
      if (pure && !toList.includes(pure)) {
        toList.push(pure);
      }
    });

    const cleanTo = toList.join(', ');
    if (!cleanTo) {
      this.submitting.set(false);
      this.toast.error('Recipient email (To) is required');
      return;
    }

    const cleanCc = this.cleanEmailList(this.emailCc, cleanTo);
    const cleanBcc = this.cleanEmailList(this.emailBcc, cleanTo);

    const req: SendEmailRequest = {
      googleAccessToken,
      to: cleanTo,
      cc: cleanCc,
      bcc: cleanBcc,
      subject: this.subject.trim(),
      body: this.body.trim(),
      associations: associationRefs,
      replyToGmailMessageId: this.replyContext?.replyToGmailMessageId,
      replyToGmailThreadId: this.replyContext?.gmailThreadId
    };

    this.communicationApi.sendEmail(req).subscribe({
      next: (res) => {
        this.toast.success('Email sent successfully');
        this.submitting.set(false);
        this.saved.emit(res.data.activity);
        // Setup Gmail watch in the background if not already active
        this.communicationApi.setupGmailWatch(googleAccessToken).subscribe({
          error: (e) => console.debug('Gmail watch setup notice:', e)
        });
      },
      error: (err) => {
        this.submitting.set(false);
        this.toast.error(err.error?.error?.message || err.error?.message || 'Failed to send email');
      }
    });
  }

  /** Save activity (Note / Call / Task / Edit) */
  private submitActivity() {
    this.addManualEmail();
    this.submitting.set(true);

    const durationSeconds = this.callDurationMinutes ? this.callDurationMinutes * 60 : undefined;

    const associationRefs: AssociationRef[] = this.selectedAssociations().map(item => ({
      objectType: item.objectType,
      recordId: item.recordId,
      associationType: `ACTIVITY_TO_${item.objectType}`
    }));

    const cleanTo = this.toRecipients().map(r => r.email).join(', ');

    if (this.editActivity) {
      const updateReq: ActivityUpdateRequest = {
        subject: this.subject.trim() || undefined,
        body: this.body.trim() || undefined,
        associations: associationRefs
      };
      if (this.activeType() === 'CALL') {
        updateReq.direction = this.callDirection;
        updateReq.outcome = this.callOutcome;
        updateReq.durationSeconds = durationSeconds;
      } else if (this.activeType() === 'TASK') {
        updateReq.priority = this.taskPriority;
        updateReq.status = this.taskStatus;
      } else if (this.activeType() === 'EMAIL') {
        updateReq.emailTo = cleanTo || undefined;
        updateReq.emailCc = this.emailCc.trim() || undefined;
        updateReq.emailBcc = this.emailBcc.trim() || undefined;
      }
      this.api.update(this.editActivity.id, updateReq).subscribe({
        next: (res) => {
          this.toast.success('Activity updated successfully');
          this.submitting.set(false);
          this.saved.emit(res.data);
        },
        error: (err) => {
          this.submitting.set(false);
          this.toast.error(err.error?.error?.message || err.error?.message || 'Failed to update activity');
        }
      });
    } else {
      const createReq: ActivityCreateRequest = {
        activityType: this.activeType(),
        subject: this.subject.trim() || undefined,
        body: this.body.trim() || undefined,
        associations: associationRefs
      };
      if (this.activeType() === 'CALL') {
        createReq.direction = this.callDirection;
        createReq.outcome = this.callOutcome;
        createReq.durationSeconds = durationSeconds;
      } else if (this.activeType() === 'TASK') {
        createReq.priority = this.taskPriority;
        createReq.status = this.taskStatus;
      } else if (this.activeType() === 'EMAIL') {
        createReq.emailTo = cleanTo || undefined;
        createReq.emailCc = this.emailCc.trim() || undefined;
        createReq.emailBcc = this.emailBcc.trim() || undefined;
      }
      this.api.create(createReq).subscribe({
        next: (res) => {
          this.toast.success(`${this.activeType()} logged successfully`);
          this.submitting.set(false);
          this.saved.emit(res.data);
        },
        error: (err) => {
          this.submitting.set(false);
          this.toast.error(err.error?.error?.message || err.error?.message || 'Failed to log activity');
        }
      });
    }
  }

  private cleanEmailList(raw: string, excludeToList?: string): string | undefined {
    if (!raw || !raw.trim()) return undefined;
    const excludeEmails = excludeToList
      ? excludeToList.split(',').map(e => this.extractPureEmail(e)).filter(Boolean) as string[]
      : [];
    const emails: string[] = [];
    raw.split(',').forEach(part => {
      const email = this.extractPureEmail(part);
      if (email && !excludeEmails.includes(email.toLowerCase()) && !emails.includes(email)) {
        emails.push(email);
      }
    });
    return emails.length > 0 ? emails.join(', ') : undefined;
  }

  private extractPureEmail(str: string): string | null {
    if (!str) return null;
    const angleMatch = str.match(/<([^>]+)>/);
    const candidate = angleMatch ? angleMatch[1].trim() : str.trim();
    const match = candidate.match(/[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/);
    return match ? match[0].toLowerCase() : null;
  }

  onCancel() {
    this.cancelled.emit();
  }
}
