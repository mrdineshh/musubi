import { Component, Input, Output, EventEmitter, inject } from '@angular/core';
import { CommonModule } from '@angular/common';
import { Router, RouterModule } from '@angular/router';
import { ActivityResponse, ActivityType } from '../../../core/services/api/activity-api.service';
import { formatCrmDate, formatCrmDateTime, parseUtcDate } from '../../utils/date.utils';
import { ToastService } from '../../../core/services/toast.service';
import { RbacService } from '../../../core/auth/rbac.service';
import { EmailHtmlRendererComponent } from '../email-html-renderer/email-html-renderer.component';

@Component({
  selector: 'crm-activity-detail-modal',
  standalone: true,
  imports: [CommonModule, RouterModule, EmailHtmlRendererComponent],
  template: `
    <div class="modal-backdrop" (click)="onBackdropClick($event)">
      <div class="modal-dialog" role="dialog" aria-modal="true">
        
        <!-- Header -->
        <div class="modal-header">
          <div class="header-left">
            <div class="type-icon-box" [ngClass]="'type-' + activity.activityType.toLowerCase()">
              <!-- NOTE -->
              <svg *ngIf="activity.activityType === 'NOTE'" width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2">
                <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"></path>
                <polyline points="14 2 14 8 20 8"></polyline>
                <line x1="16" y1="13" x2="8" y2="13"></line>
                <line x1="16" y1="17" x2="8" y2="17"></line>
              </svg>

              <!-- CALL -->
              <svg *ngIf="activity.activityType === 'CALL'" width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2">
                <path d="M22 16.92v3a2 2 0 0 1-2.18 2 19.79 19.79 0 0 1-8.63-3.07 19.5 19.5 0 0 1-6-6 19.79 19.79 0 0 1-3.07-8.67A2 2 0 0 1 4.11 2h3a2 2 0 0 1 2 1.72 12.84 12.84 0 0 0 .7 2.81 2 2 0 0 1-.45 2.11L8.09 9.91a16 16 0 0 0 6 6l1.27-1.27a2 2 0 0 1 2.11-.45 12.84 12.84 0 0 0 2.81.7A2 2 0 0 1 22 16.92z"></path>
              </svg>

              <!-- TASK -->
              <svg *ngIf="activity.activityType === 'TASK'" width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2">
                <polyline points="9 11 12 14 22 4"></polyline>
                <path d="M21 12v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11"></path>
              </svg>

              <!-- MEETING -->
              <svg *ngIf="activity.activityType === 'MEETING'" width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2">
                <rect x="3" y="4" width="18" height="18" rx="2" ry="2"></rect>
                <line x1="16" y1="2" x2="16" y2="6"></line>
                <line x1="8" y1="2" x2="8" y2="6"></line>
                <line x1="3" y1="10" x2="21" y2="10"></line>
              </svg>

              <!-- EMAIL -->
              <svg *ngIf="activity.activityType === 'EMAIL'" width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2">
                <path d="M4 4h16c1.1 0 2 .9 2 2v12c0 1.1-.9 2-2 2H4c-1.1 0-2-.9-2-2V6c0-1.1.9-2 2-2z"></path>
                <polyline points="22,6 12,13 2,6"></polyline>
              </svg>
            </div>

            <div class="header-titles">
              <div class="badges-row">
                <span class="badge-type" [ngClass]="'badge-' + activity.activityType.toLowerCase()">
                  {{ activity.activityType }}
                </span>

                <span *ngIf="activity.emailDirection" class="badge-direction" [ngClass]="activity.emailDirection === 'RECEIVED' ? 'direction-received' : 'direction-sent'">
                  {{ activity.emailDirection === 'RECEIVED' ? '📥 Inbound' : '📤 Sent' }}
                </span>

                <span *ngIf="activity.direction && activity.activityType === 'CALL'" class="badge-direction" [ngClass]="activity.direction === 'INBOUND' ? 'direction-received' : 'direction-sent'">
                  {{ activity.direction === 'INBOUND' ? '↙ Inbound Call' : '↗ Outbound Call' }}
                </span>

                <span *ngIf="activity.status && activity.activityType === 'TASK'" class="badge-status">
                  {{ activity.status }}
                </span>

                <span *ngIf="activity.priority && activity.activityType === 'TASK'" class="badge-priority" [ngClass]="'priority-' + activity.priority.toLowerCase()">
                  {{ activity.priority }}
                </span>

                <span *ngIf="activity.meeting?.outcome" class="badge-status">
                  {{ activity.meeting?.outcome }}
                </span>
              </div>
              <h3 class="modal-title">{{ (activity.meeting?.title || activity.subject) || '(No Subject)' }}</h3>
            </div>
          </div>

          <button type="button" class="btn-close" (click)="close.emit()" aria-label="Close modal">
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
              <line x1="18" y1="6" x2="6" y2="18"></line>
              <line x1="6" y1="6" x2="18" y2="18"></line>
            </svg>
          </button>
        </div>

        <!-- Meta info banner -->
        <div class="meta-banner">
          <div class="meta-item">
            <span class="meta-label">Date & Time</span>
            <span class="meta-value highlight">{{ formatFullDate(activity.activityDate || activity.createdAt) }}</span>
          </div>

          <div class="meta-item" *ngIf="activity.createdByName">
            <span class="meta-label">Recorded By</span>
            <span class="meta-value">{{ activity.createdByName }}</span>
          </div>

          <div class="meta-item" *ngIf="isEdited()">
            <span class="meta-label">Last Modified</span>
            <span class="meta-value">{{ formatFullDate(activity.updatedAt) }} <span *ngIf="activity.updatedByName">by {{ activity.updatedByName }}</span></span>
          </div>
        </div>

        <!-- Modal Body -->
        <div class="modal-body">
          
          <!-- EMAIL Specific Fields -->
          <div *ngIf="activity.activityType === 'EMAIL'" class="email-details-panel">
            <div class="detail-row" *ngIf="activity.emailFrom">
              <span class="detail-label">From:</span>
              <span class="detail-value address-tag">{{ activity.emailFrom }}</span>
            </div>
            
            <div class="detail-row" *ngIf="activity.emailTo">
              <span class="detail-label">To:</span>
              <span class="detail-value address-tag">{{ activity.emailTo }}</span>
            </div>

            <div class="detail-row" *ngIf="activity.emailCc">
              <span class="detail-label">Cc:</span>
              <span class="detail-value address-tag">{{ activity.emailCc }}</span>
            </div>

            <div class="detail-row" *ngIf="activity.emailBcc">
              <span class="detail-label">Bcc:</span>
              <span class="detail-value address-tag">{{ activity.emailBcc }}</span>
            </div>

            <div class="detail-row tech-id-row" *ngIf="activity.gmailThreadId">
              <span class="detail-label">Thread ID:</span>
              <span class="detail-value mono-text">{{ activity.gmailThreadId }}</span>
            </div>
          </div>

          <!-- CALL Specific Fields -->
          <div *ngIf="activity.activityType === 'CALL'" class="call-details-panel">
            <div class="detail-grid">
              <div class="grid-cell" *ngIf="activity.durationSeconds != null && activity.durationSeconds > 0">
                <span class="cell-label">Duration</span>
                <span class="cell-val">☎ {{ formatDuration(activity.durationSeconds) }}</span>
              </div>
              <div class="grid-cell" *ngIf="activity.outcome">
                <span class="cell-label">Call Outcome</span>
                <span class="cell-val">{{ activity.outcome }}</span>
              </div>
              <div class="grid-cell" *ngIf="activity.direction">
                <span class="cell-label">Direction</span>
                <span class="cell-val">{{ activity.direction === 'OUTBOUND' ? 'Outbound' : 'Inbound' }}</span>
              </div>
            </div>
          </div>

          <!-- TASK Specific Fields -->
          <div *ngIf="activity.activityType === 'TASK'" class="task-details-panel">
            <div class="detail-grid">
              <div class="grid-cell">
                <span class="cell-label">Due Date</span>
                <span class="cell-val">📅 {{ formatTaskDueDate() }}</span>
              </div>
              <div class="grid-cell" *ngIf="activity.status">
                <span class="cell-label">Status</span>
                <span class="cell-val">{{ activity.status }}</span>
              </div>
              <div class="grid-cell" *ngIf="activity.priority">
                <span class="cell-label">Priority</span>
                <span class="cell-val">{{ activity.priority }}</span>
              </div>
            </div>
          </div>

          <!-- MEETING Specific Fields -->
          <div *ngIf="activity.activityType === 'MEETING' && activity.meeting as m" class="meeting-details-panel">
            <div class="detail-grid">
              <div class="grid-cell" *ngIf="m.startTime">
                <span class="cell-label">Time</span>
                <span class="cell-val">📅 {{ formatMeetingTime(m.startTime, m.endTime) }}</span>
              </div>
              <div class="grid-cell" *ngIf="m.outcome">
                <span class="cell-label">Meeting Outcome</span>
                <span class="cell-val">{{ m.outcome }}</span>
              </div>
              <div class="grid-cell" *ngIf="m.location">
                <span class="cell-label">Location</span>
                <span class="cell-val">{{ m.location }}</span>
              </div>
              <div class="grid-cell" *ngIf="m.googleMeetUrl">
                <span class="cell-label">Video Call</span>
                <a [href]="m.googleMeetUrl" target="_blank" rel="noopener noreferrer" class="cell-val meet-link">
                  Join Google Meet ↗
                </a>
              </div>
            </div>

            <!-- Attendees -->
            <div class="meeting-modal-attendees" *ngIf="hasAttendees(m)">
              <span class="cell-label">Attendees:</span>
              <div class="modal-att-chips">
                <span *ngFor="let att of m.crmContactAttendees" class="modal-att-chip att-contact">
                  {{ att.contactName || att.displayName || att.email }}
                </span>
                <span *ngFor="let att of m.crmUserAttendees" class="modal-att-chip att-user">
                  {{ att.crmUserName || att.displayName || att.email }} (Team)
                </span>
                <span *ngFor="let att of m.unknownAttendees" class="modal-att-chip att-ext">
                  {{ att.displayName || att.email }}
                </span>
              </div>
            </div>
          </div>

          <!-- Content / Body Section -->
          <div class="content-section">
            <h4 class="section-title">
              {{ activity.activityType === 'EMAIL' ? 'Email Message' : (activity.activityType === 'CALL' ? 'Call Notes' : (activity.activityType === 'TASK' ? 'Task Description' : (activity.activityType === 'MEETING' ? 'Meeting Agenda / Notes' : 'Note Content'))) }}
            </h4>
            <div class="content-box">
              <ng-container *ngIf="activity.activityType === 'EMAIL'">
                <crm-email-html-renderer
                  [htmlContent]="activity.bodyHtml"
                  [fallbackText]="activity.body"
                  [attachmentMetadata]="activity.attachmentMetadata"
                  [gmailMessageId]="activity.gmailMessageId">
                </crm-email-html-renderer>
              </ng-container>
              <ng-container *ngIf="activity.activityType !== 'EMAIL'">
                <p *ngIf="activity.body" class="body-text">{{ activity.body }}</p>
                <p *ngIf="!activity.body" class="body-empty">(No text content)</p>
              </ng-container>
            </div>
          </div>

          <!-- Associated Records Section -->
          <div class="associations-section" *ngIf="activity.associations && activity.associations.length > 0">
            <h4 class="section-title">Associated Records</h4>
            <div class="assoc-pills-wrap">
              <div
                *ngFor="let assoc of activity.associations"
                (click)="onAssocClick(assoc, $event)"
                class="assoc-pill"
                [class.assoc-restricted]="assoc.canView === false"
                [ngClass]="'assoc-' + assoc.toObjectType.toLowerCase()"
                tabindex="0"
                (keydown.enter)="onAssocClick(assoc, $event)"
                style="cursor: pointer;">
                <span class="assoc-type-badge">{{ assoc.toObjectType }}</span>
                <span class="assoc-name">{{ assoc.targetDisplayName || assoc.toRecordId }}</span>
                <span *ngIf="assoc.canView === false" class="lock-indicator" style="margin-left: 3px; display: inline-flex; align-items: center; color: var(--danger);">
                  <svg width="9" height="9" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="3" y="11" width="18" height="11" rx="2" ry="2"></rect><path d="M7 11V7a5 5 0 0 1 10 0v4"></path></svg>
                </span>
              </div>
            </div>
          </div>

        </div>

        <!-- Footer -->
        <div class="modal-footer">
          <div class="footer-left">
            <button
              *ngIf="activity.activityType === 'EMAIL' && activity.gmailThreadId"
              type="button"
              class="btn btn-primary"
              (click)="onReply()">
              <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                <polyline points="9 17 4 12 9 7"></polyline>
                <path d="M20 18v-2a4 4 0 0 0-4-4H4"></path>
              </svg>
              Reply
            </button>

            <button
              *ngIf="canEdit && activity.activityType !== 'EMAIL' && (!isMeeting() || (isMeetingHost() && !isMeetingCancelled()))"
              type="button"
              class="btn btn-outline"
              (click)="onEdit()">
              <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                <path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"></path>
                <path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z"></path>
              </svg>
              Edit
            </button>
          </div>

          <button type="button" class="btn btn-secondary" (click)="close.emit()">
            Close
          </button>
        </div>

      </div>
    </div>
  `,
  styles: [`
    .modal-backdrop {
      position: fixed;
      inset: 0;
      background-color: var(--bg-overlay);
      backdrop-filter: blur(4px);
      display: flex;
      align-items: center;
      justify-content: center;
      z-index: 1050;
      padding: 10px;
      animation: fadeIn 0.15s ease-out;
    }

    .modal-dialog {
      background: var(--bg-surface);
      border-radius: 10px;
      box-shadow: 0 20px 48px -12px rgba(10, 14, 35, 0.22), 0 0 1px 1px rgba(10, 14, 35, 0.05);
      border: 1px solid var(--border);
      width: 100%;
      max-width: 520px;
      max-height: 88vh;
      display: flex;
      flex-direction: column;
      overflow: hidden;
      animation: slideUp 0.2s cubic-bezier(0.16, 1, 0.3, 1);
    }

    .modal-header {
      padding: 12px 16px;
      display: flex;
      align-items: flex-start;
      justify-content: space-between;
      border-bottom: 1px solid var(--border-light);
      background: var(--bg-surface);
      gap: 12px;
    }

    .header-left {
      display: flex;
      align-items: flex-start;
      gap: 8px;
      flex: 1;
      min-width: 0;
    }

    .type-icon-box {
      width: 22px;
      height: 22px;
      border-radius: 6px;
      display: flex;
      align-items: center;
      justify-content: center;
      flex-shrink: 0;
    }
    .type-note { background: var(--primary-50); color: var(--brand-text); border: 1px solid var(--primary-200); }
    .type-call { background: var(--primary-50); color: var(--brand-text); border: 1px solid var(--primary-200); }
    .type-task { background: var(--primary-50); color: var(--brand-text); border: 1px solid var(--primary-200); }
    .type-meeting { background: var(--primary-50); color: var(--brand-text); border: 1px solid var(--primary-200); }
    .type-email { background: var(--primary-50); color: var(--brand-text); border: 1px solid var(--primary-200); }

    .header-titles {
      flex: 1;
      min-width: 0;
    }

    .badges-row {
      display: flex;
      align-items: center;
      gap: 4px;
      flex-wrap: wrap;
      margin-bottom: 2px;
    }

    .badge-type {
      font-size: 8.5px;
      font-weight: 700;
      text-transform: uppercase;
      letter-spacing: 0.3px;
      padding: 1px 5px;
      border-radius: 5px;
    }
    .badge-note { background: var(--primary-50); color: var(--brand-text); }
    .badge-call { background: var(--primary-50); color: var(--brand-text); }
    .badge-task { background: var(--primary-50); color: var(--brand-text); }
    .badge-meeting { background: var(--primary-50); color: var(--brand-text); }
    .badge-email { background: var(--primary-50); color: var(--brand-text); }

    .badge-direction {
      font-size: 8.5px;
      font-weight: 600;
      padding: 1px 5px;
      border-radius: 5px;
    }
    .direction-sent { background: var(--primary-50); color: var(--brand-text); }
    .direction-received { background: var(--primary-50); color: var(--brand-text); }

    .badge-status {
      font-size: 8.5px;
      font-weight: 600;
      background: var(--primary-50);
      color: var(--brand-text);
      padding: 1px 5px;
      border-radius: 5px;
    }

    .badge-priority {
      font-size: 8.5px;
      font-weight: 600;
      padding: 1px 5px;
      border-radius: 5px;
    }
    .priority-high, .priority-urgent { background: var(--danger-light); color: var(--danger); }
    .priority-medium { background: var(--warning-bg); color: var(--warning); }
    .priority-low { background: var(--bg-surface-subtle); color: var(--text-secondary); }

    .modal-title {
      font-size: 13px;
      font-weight: 700;
      color: var(--text-heading);
      margin: 0;
      line-height: 1.3;
      word-break: break-word;
    }

    .btn-close {
      background: none;
      border: none;
      color: var(--text-muted);
      cursor: pointer;
      padding: 2px;
      border-radius: 6px;
      display: flex;
      align-items: center;
      justify-content: center;
      transition: all 0.15s ease;
    }
    .btn-close:hover {
      background: var(--primary-50);
      color: var(--text-heading);
    }

    .meta-banner {
      display: flex;
      align-items: center;
      gap: 10px;
      flex-wrap: wrap;
      padding: 5px 12px;
      background: var(--bg-surface-subtle);
      border-bottom: 1px solid var(--border-light);
      font-size: 9.5px;
    }

    .meta-item {
      display: flex;
      align-items: center;
      gap: 3px;
    }
    .meta-label {
      color: var(--text-muted);
      font-weight: 500;
    }
    .meta-value {
      color: var(--text-primary);
      font-weight: 600;
    }
    .meta-value.highlight {
      color: var(--brand-text);
    }

    .modal-body {
      padding: 10px 12px;
      overflow-y: auto;
      flex: 1;
      display: flex;
      flex-direction: column;
      gap: 8px;
    }

    .email-details-panel, .meeting-details-panel {
      background: var(--bg-surface-subtle);
      border: 1px solid var(--border-light);
      border-radius: var(--radius-lg, 11px);
      padding: 6px 10px;
      display: flex;
      flex-direction: column;
      gap: 4px;
      font-size: 9.5px;
    }

    .detail-row {
      display: flex;
      align-items: baseline;
      gap: 6px;
    }
    .detail-label {
      font-weight: 600;
      color: var(--text-muted);
      min-width: 40px;
      font-size: 8.5px;
      text-transform: uppercase;
      letter-spacing: 0.3px;
    }
    .detail-value {
      color: var(--text-primary);
      word-break: break-all;
    }
    .address-tag {
      background: var(--primary-50);
      padding: 1px 5px;
      border-radius: 5px;
      font-size: 9px;
    }
    .tech-id-row {
      margin-top: 2px;
      padding-top: 3px;
      border-top: 1px dashed var(--border);
    }
    .mono-text {
      font-family: monospace;
      font-size: 8.5px;
      color: var(--text-muted);
    }

    .detail-grid {
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(95px, 1fr));
      gap: 6px;
      background: var(--bg-surface-subtle);
      border: 1px solid var(--border-light);
      border-radius: 6px;
      padding: 6px 10px;
    }
    .grid-cell {
      display: flex;
      flex-direction: column;
      gap: 1px;
    }
    .cell-label {
      font-size: 8.5px;
      font-weight: 600;
      color: var(--text-muted);
      text-transform: uppercase;
    }
    .cell-val {
      font-size: 9.5px;
      font-weight: 600;
      color: var(--text-primary);
    }
    .meet-link {
      color: var(--brand-text);
      text-decoration: none;
    }
    .meet-link:hover {
      text-decoration: underline;
    }

    .meeting-modal-attendees {
      margin-top: 4px;
      display: flex;
      flex-direction: column;
      gap: 3px;
    }
    .modal-att-chips {
      display: flex;
      flex-wrap: wrap;
      gap: 3px;
    }
    .modal-att-chip {
      font-size: 8.5px;
      padding: 1px 5px;
      border-radius: 9999px;
      font-weight: 550;
      background: var(--primary-50);
      color: var(--brand-text);
      border: 1px solid var(--primary-200);
    }

    .content-section {
      display: flex;
      flex-direction: column;
      gap: 4px;
    }

    .section-title {
      font-size: 9.5px;
      font-weight: 600;
      color: var(--text-muted);
      text-transform: uppercase;
      letter-spacing: 0.4px;
      margin: 0;
    }

    .content-box {
      background: var(--bg-surface);
      border: 1px solid var(--border);
      border-radius: var(--radius-lg, 11px);
      padding: 8px 10px;
      min-height: 55px;
      max-height: 220px;
      overflow-y: auto;
    }

    .body-text {
      margin: 0;
      font-size: 10px;
      line-height: 1.45;
      color: var(--text-primary);
      white-space: pre-wrap;
      word-break: break-word;
    }

    .body-empty {
      margin: 0;
      font-size: 9.5px;
      color: var(--text-muted);
      font-style: italic;
    }

    .associations-section {
      display: flex;
      flex-direction: column;
      gap: 4px;
    }

    .assoc-pills-wrap {
      display: flex;
      flex-wrap: wrap;
      gap: 4px;
    }

    .assoc-pill {
      display: inline-flex;
      align-items: center;
      gap: 4px;
      padding: 2px 6px;
      border-radius: 5px;
      font-size: 9.5px;
      font-weight: 500;
      text-decoration: none;
      transition: all 0.15s ease;
      border: 1px solid var(--border);
      background: var(--bg-surface-subtle);
      color: var(--text-primary);
    }
    .assoc-pill:hover {
      border-color: var(--border-dark);
      background: var(--primary-50);
      color: var(--text-heading);
    }

    .assoc-type-badge {
      font-size: 8px;
      font-weight: 700;
      text-transform: uppercase;
      padding: 1px 3px;
      border-radius: 2px;
      background: var(--primary-50);
      color: var(--brand-text);
    }

    .modal-footer {
      padding: 8px 12px;
      border-top: 1px solid var(--border-light);
      background: var(--bg-surface-subtle);
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 8px;
    }

    .footer-left {
      display: flex;
      align-items: center;
      gap: 5px;
    }

    .btn {
      display: inline-flex;
      align-items: center;
      gap: 4px;
      padding: 0 8px;
      height: 24px;
      font-size: 9.5px;
      font-weight: 600;
      border-radius: 6px;
      cursor: pointer;
      transition: all 0.15s ease;
      border: 1px solid transparent;
    }

    .btn-primary {
      background: var(--primary);
      color: var(--text-on-primary);
    }
    .btn-primary:hover {
      background: var(--primary-800);
    }

    .btn-outline {
      background: var(--bg-surface);
      border-color: var(--border);
      color: var(--text-primary);
    }
    .btn-outline:hover {
      background: var(--primary-50);
      border-color: var(--primary);
      color: var(--text-heading);
    }

    .btn-secondary {
      background: var(--border);
      color: var(--text-primary);
      border-color: var(--border-dark);
    }
    .btn-secondary:hover {
      background: var(--bg-surface-hover);
    }

    @keyframes fadeIn {
      from { opacity: 0; }
      to { opacity: 1; }
    }

    @keyframes slideUp {
      from { opacity: 0; transform: translateY(8px) scale(0.99); }
      to { opacity: 1; transform: translateY(0) scale(1); }
    }
  `]
})
export class ActivityDetailModalComponent {
  private router = inject(Router);
  private toast = inject(ToastService);
  private rbac = inject(RbacService);

  @Input({ required: true }) activity!: ActivityResponse;
  @Input() canEdit = false;

  isMeeting(): boolean {
    return this.activity?.activityType === 'MEETING';
  }

  isMeetingHost(): boolean {
    if (!this.isMeeting()) return true;
    const m = this.activity?.meeting;
    if (!m) return true;
    if (m.isHost !== undefined && m.isHost !== null) return m.isHost;
    const currentProfile = this.rbac.profile();
    if (!currentProfile) return false;
    if (m.organizerEmail && currentProfile.email &&
        m.organizerEmail.trim().toLowerCase() === currentProfile.email.trim().toLowerCase()) {
      return true;
    }
    if (this.activity?.createdById && currentProfile.id &&
        this.activity.createdById === currentProfile.id) {
      return true;
    }
    return false;
  }

  isMeetingCancelled(): boolean {
    const m = this.activity?.meeting as any;
    return m?.status === 'CANCELLED' || m?.outcome === 'CANCELLED';
  }

  @Output() close = new EventEmitter<void>();
  @Output() reply = new EventEmitter<ActivityResponse>();
  @Output() edit = new EventEmitter<ActivityResponse>();

  onBackdropClick(event: MouseEvent) {
    if ((event.target as HTMLElement).classList.contains('modal-backdrop')) {
      this.close.emit();
    }
  }

  onAssocClick(assoc: any, event: Event): void {
    event.preventDefault();
    event.stopPropagation();
    if (assoc.canView === false) {
      this.toast.error("You don't have the necessary permission to view this record. Please contact an administrator.");
      return;
    }
    const link = this.getAssocLink(assoc);
    this.router.navigate(link);
    this.close.emit();
  }

  formatFullDate(dateStr?: string): string {
    if (!dateStr) return '';
    return formatCrmDateTime(dateStr, '');
  }

  formatDuration(seconds: number): string {
    if (!seconds) return '0s';
    const mins = Math.floor(seconds / 60);
    const secs = seconds % 60;
    if (mins > 0 && secs > 0) return `${mins}m ${secs}s`;
    if (mins > 0) return `${mins}m`;
    return `${secs}s`;
  }

  formatTaskDueDate(): string {
    const d = this.activity.activityDate || (this.activity.metadata as any)?.dueDate;
    if (!d) return 'None';
    const parsed = parseUtcDate(d);
    if (!parsed) return d;
    return formatCrmDate(parsed);
  }

  formatMeetingTime(startTime?: string, endTime?: string): string {
    if (!startTime) return '';
    const start = parseUtcDate(startTime);
    if (!start) return '';
    const timeStr = start.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
    if (!endTime) return timeStr;
    const end = parseUtcDate(endTime);
    if (!end) return timeStr;
    const endStr = end.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
    const diffMins = Math.round((end.getTime() - start.getTime()) / 60000);
    return `${timeStr} – ${endStr} (${diffMins} mins)`;
  }

  hasAttendees(m: any): boolean {
    return !!(
      (m.crmContactAttendees && m.crmContactAttendees.length > 0) ||
      (m.crmUserAttendees && m.crmUserAttendees.length > 0) ||
      (m.unknownAttendees && m.unknownAttendees.length > 0)
    );
  }

  isEdited(): boolean {
    if (!this.activity.updatedAt) return false;
    const created = this.activity.createdAt || this.activity.activityDate;
    if (!created) return false;
    const updatedTime = parseUtcDate(this.activity.updatedAt)?.getTime() || 0;
    const createdTime = parseUtcDate(created)?.getTime() || 0;
    return Math.abs(updatedTime - createdTime) > 5000;
  }

  getAssocLink(assoc: { toObjectType: string; toRecordId: string }): string[] {
    const type = assoc.toObjectType.toUpperCase();
    if (type === 'COMPANY') return ['/companies', assoc.toRecordId];
    if (type === 'CONTACT') return ['/contacts', assoc.toRecordId];
    if (type === 'DEAL') return ['/deals', assoc.toRecordId];
    return ['/'];
  }

  onReply() {
    this.reply.emit(this.activity);
  }

  onEdit() {
    if (this.isMeeting() && this.isMeetingCancelled()) {
      this.toast.error('Cancelled meetings cannot be edited.');
      return;
    }
    if (this.isMeeting() && !this.isMeetingHost()) {
      this.toast.error('Only the meeting host can edit this meeting.');
      return;
    }
    this.edit.emit(this.activity);
  }
}
