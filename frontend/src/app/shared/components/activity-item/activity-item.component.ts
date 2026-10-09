import { Component, Input, Output, EventEmitter, OnInit, signal, inject } from '@angular/core';
import { CommonModule, DatePipe } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { RouterModule } from '@angular/router';
import { ActivityResponse, ActivityType } from '../../../core/services/api/activity-api.service';
import { MeetingApiService, MeetingResponse } from '../../../core/services/api/meeting-api.service';
import { ToastService } from '../../../core/services/toast.service';
import { ConfirmDialogService } from '../../../core/services/confirm-dialog.service';
import { AuthService } from '../../../core/auth/auth.service';
import { RbacService } from '../../../core/auth/rbac.service';
import { parseUtcDate } from '../../utils/date.utils';
import { Observable, of } from 'rxjs';
import { catchError, shareReplay, switchMap } from 'rxjs/operators';
import { EmailHtmlRendererComponent } from '../email-html-renderer/email-html-renderer.component';
import { ReplyContext } from '../email-thread/email-thread.component';

@Component({
  selector: 'crm-activity-item',
  standalone: true,
  imports: [CommonModule, FormsModule, RouterModule, EmailHtmlRendererComponent],
  template: `
    <div class="timeline-entry">
      <!-- Connected Timeline Node (Differentiated per activity type) -->
      <div class="timeline-node" [ngClass]="'node-' + activity.activityType.toLowerCase()">
        <!-- NOTE ICON: Document with text lines -->
        <svg *ngIf="activity.activityType === 'NOTE'" width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2">
          <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"></path>
          <polyline points="14 2 14 8 20 8"></polyline>
          <line x1="16" y1="13" x2="8" y2="13"></line>
          <line x1="16" y1="17" x2="8" y2="17"></line>
        </svg>

        <!-- CALL ICON: Telephone handset -->
        <svg *ngIf="activity.activityType === 'CALL'" width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2">
          <path d="M22 16.92v3a2 2 0 0 1-2.18 2 19.79 19.79 0 0 1-8.63-3.07 19.5 19.5 0 0 1-6-6 19.79 19.79 0 0 1-3.07-8.67A2 2 0 0 1 4.11 2h3a2 2 0 0 1 2 1.72 12.84 12.84 0 0 0 .7 2.81 2 2 0 0 1-.45 2.11L8.09 9.91a16 16 0 0 0 6 6l1.27-1.27a2 2 0 0 1 2.11-.45 12.84 12.84 0 0 0 2.81.7A2 2 0 0 1 22 16.92z"></path>
        </svg>

        <!-- TASK ICON: Checklist checkmark -->
        <svg *ngIf="activity.activityType === 'TASK'" width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2">
          <polyline points="9 11 12 14 22 4"></polyline>
          <path d="M21 12v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11"></path>
        </svg>

        <!-- MEETING ICON: Calendar grid -->
        <svg *ngIf="activity.activityType === 'MEETING'" width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2">
          <rect x="3" y="4" width="18" height="18" rx="2" ry="2"></rect>
          <line x1="16" y1="2" x2="16" y2="6"></line>
          <line x1="8" y1="2" x2="8" y2="6"></line>
          <line x1="3" y1="10" x2="21" y2="10"></line>
        </svg>

        <!-- EMAIL ICON: Mail envelope -->
        <svg *ngIf="activity.activityType === 'EMAIL'" width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2">
          <path d="M4 4h16c1.1 0 2 .9 2 2v12c0 1.1-.9 2-2 2H4c-1.1 0-2-.9-2-2V6c0-1.1.9-2 2-2z"></path>
          <polyline points="22,6 12,13 2,6"></polyline>
        </svg>
      </div>

      <!-- Activity Card with subtle type theme -->
      <div 
        class="activity-card-body" 
        [ngClass]="'card-theme--' + activity.activityType.toLowerCase()"
        (click)="onCardClick($event)">
        
        <!-- Header Row -->
        <div class="activity-header-row">
          <div class="activity-title-group">
            <div class="title-with-icon">
              <!-- Type icon box with dedicated theme color -->
              <div class="card-type-icon" [ngClass]="'icon-box--' + activity.activityType.toLowerCase()">
                <!-- NOTE -->
                <svg *ngIf="activity.activityType === 'NOTE'" width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                  <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"></path>
                  <polyline points="14 2 14 8 20 8"></polyline>
                  <line x1="16" y1="13" x2="8" y2="13"></line>
                  <line x1="16" y1="17" x2="8" y2="17"></line>
                </svg>

                <!-- CALL -->
                <svg *ngIf="activity.activityType === 'CALL'" width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                  <path d="M22 16.92v3a2 2 0 0 1-2.18 2 19.79 19.79 0 0 1-8.63-3.07 19.5 19.5 0 0 1-6-6 19.79 19.79 0 0 1-3.07-8.67A2 2 0 0 1 4.11 2h3a2 2 0 0 1 2 1.72 12.84 12.84 0 0 0 .7 2.81 2 2 0 0 1-.45 2.11L8.09 9.91a16 16 0 0 0 6 6l1.27-1.27a2 2 0 0 1 2.11-.45 12.84 12.84 0 0 0 2.81.7A2 2 0 0 1 22 16.92z"></path>
                </svg>

                <!-- TASK -->
                <svg *ngIf="activity.activityType === 'TASK'" width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                  <polyline points="9 11 12 14 22 4"></polyline>
                  <path d="M21 12v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11"></path>
                </svg>

                <!-- MEETING -->
                <svg *ngIf="activity.activityType === 'MEETING'" width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                  <rect x="3" y="4" width="18" height="18" rx="2" ry="2"></rect>
                  <line x1="16" y1="2" x2="16" y2="6"></line>
                  <line x1="8" y1="2" x2="8" y2="6"></line>
                  <line x1="3" y1="10" x2="21" y2="10"></line>
                </svg>

                <!-- EMAIL -->
                <svg *ngIf="activity.activityType === 'EMAIL'" width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                  <path d="M4 4h16c1.1 0 2 .9 2 2v12c0 1.1-.9 2-2 2H4c-1.1 0-2-.9-2-2V6c0-1.1.9-2 2-2z"></path>
                  <polyline points="22,6 12,13 2,6"></polyline>
                </svg>
              </div>

              <h4 class="activity-subject-text">
                {{ (activity.meeting?.title || activity.subject) || ('Logged ' + (activity.activityType | titlecase)) }}
              </h4>
            </div>
          </div>

          <div class="activity-meta-right">
            <!-- Email Direction Badge -->
            <span *ngIf="activity.activityType === 'EMAIL' && activity.emailDirection"
              class="direction-badge"
              [class.direction-sent]="activity.emailDirection === 'SENT'"
              [class.direction-received]="activity.emailDirection === 'RECEIVED'">
              {{ activity.emailDirection === 'SENT' ? 'Sent' : 'Received' }}
            </span>

            <!-- Gmail Pill -->
            <span *ngIf="activity.activityType === 'EMAIL' && activity.gmailMessageId" class="gmail-badge" title="Synced from Gmail">
              <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                <path d="M4 4h16c1.1 0 2 .9 2 2v12c0 1.1-.9 2-2 2H4c-1.1 0-2-.9-2-2V6c0-1.1.9-2 2-2z"></path>
                <polyline points="22,6 12,13 2,6"></polyline>
              </svg>
              Gmail
            </span>

            <!-- Meeting Status / Outcome Pill in header -->
            <ng-container *ngIf="activity.activityType === 'MEETING' && activity.meeting as m">
              <span *ngIf="m.startTime" class="meta-chip chip-meeting-time">
                📅 {{ formatMeetingTime(m.startTime, m.endTime) }}
              </span>
              <span class="meta-chip" [ngClass]="getOutcomeChipClass(m.outcome)">
                {{ m.outcome }}
              </span>
              <span *ngIf="m.source === 'GOOGLE_CALENDAR'" class="meta-chip chip-neutral" title="Synced from Google Calendar">
                GCal Sync
              </span>
            </ng-container>

            <!-- Call Badges in header -->
            <ng-container *ngIf="activity.activityType === 'CALL'">
              <span *ngIf="activity.durationSeconds != null && activity.durationSeconds > 0" class="meta-chip chip-call-duration" title="Call duration">
                ☎ {{ formatCallDuration(activity.durationSeconds) }}
              </span>
              <span *ngIf="activity.outcome" class="meta-chip chip-call-outcome">
                {{ activity.outcome }}
              </span>
              <span *ngIf="activity.direction" class="meta-chip chip-call-dir">
                {{ activity.direction === 'OUTBOUND' ? '↗ Outbound' : '↙ Inbound' }}
              </span>
            </ng-container>

            <!-- Task Badges in header -->
            <ng-container *ngIf="activity.activityType === 'TASK'">
              <span *ngIf="getTaskDueDateDisplay()" class="meta-chip chip-task-due" title="Task due date">
                📅 Due: {{ getTaskDueDateDisplay() }}
              </span>
              <span *ngIf="activity.status" class="meta-chip chip-task" [class.chip-task-completed]="isTaskCompleted()">
                {{ isTaskCompleted() ? '✓ Completed' : activity.status }}
              </span>
              <span *ngIf="activity.priority && activity.priority !== 'NORMAL'" class="meta-chip" [ngClass]="'chip-priority-' + activity.priority.toLowerCase()">
                {{ activity.priority }}
              </span>
            </ng-container>

            <span class="activity-timestamp">
              {{ formatActivityDate(activity.activityDate || activity.createdAt) }}
              <span *ngIf="activity.createdByName && activity.activityType !== 'EMAIL'" class="activity-author-by">by {{ activity.createdByName }}</span>
            </span>

            <div class="activity-menu-wrapper" *ngIf="(canEdit || canDelete) && (!isMeeting() || isMeetingHost())">
              <button type="button" class="btn-menu-trigger" (click)="toggleMenu($event)" title="Options">•••</button>
              
              <div class="activity-dropdown-menu" *ngIf="showMenu()" (click)="$event.stopPropagation()">
                <button *ngIf="canEdit && (!isMeeting() || (isMeetingHost() && !isMeetingCancelled()))" type="button" class="menu-action-item" (click)="onEdit()">
                  <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V8z"></path><path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z"></path></svg>
                  Edit
                </button>
                <button *ngIf="canDelete && (!isMeeting() || isMeetingHost())" type="button" class="menu-action-item menu-action-danger" (click)="onDelete()">
                  <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="3 6 5 6 21 6"></polyline><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"></path></svg>
                  Delete
                </button>
              </div>
            </div>
          </div>
        </div>

        <!-- CALL SPECIFIC DETAIL BANNER -->
        <div *ngIf="activity.activityType === 'CALL' && (activity.durationSeconds || activity.outcome || activity.direction)" class="call-meta-banner">
          <div class="call-meta-item" *ngIf="activity.durationSeconds != null && activity.durationSeconds > 0">
            <span class="call-meta-icon">☎</span>
            <span class="call-meta-val"><strong>{{ formatCallDuration(activity.durationSeconds) }}</strong></span>
          </div>
          <div class="call-meta-item" *ngIf="activity.outcome">
            <span class="call-meta-label">Outcome:</span>
            <span class="call-meta-val">{{ activity.outcome }}</span>
          </div>
          <div class="call-meta-item" *ngIf="activity.direction">
            <span class="call-meta-label">Direction:</span>
            <span class="call-meta-val">{{ activity.direction === 'OUTBOUND' ? 'Outbound Call' : 'Inbound Call' }}</span>
          </div>
        </div>

        <!-- TASK SPECIFIC DETAIL BANNER -->
        <div *ngIf="activity.activityType === 'TASK' && (getTaskDueDateDisplay() || activity.status || activity.priority)" class="task-meta-banner">
          <div class="task-meta-item" *ngIf="getTaskDueDateDisplay()">
            <span class="task-meta-icon">📅</span>
            <span class="task-meta-label">Due:</span>
            <span class="task-meta-val"><strong>{{ getTaskDueDateDisplay() }}</strong></span>
          </div>
          <div class="task-meta-item" *ngIf="activity.status">
            <span class="task-meta-label">Status:</span>
            <span class="task-meta-val" [class.status-done]="isTaskCompleted()">{{ activity.status }}</span>
          </div>
          <div class="task-meta-item" *ngIf="activity.priority">
            <span class="task-meta-label">Priority:</span>
            <span class="task-meta-val">{{ activity.priority }}</span>
          </div>
        </div>

        <!-- EMAIL Meta Block (From, To, Cc) -->
        <div class="email-meta-block" *ngIf="activity.activityType === 'EMAIL'">
          <div class="meta-row" *ngIf="activity.emailFrom">
            <span class="meta-label">From:</span>
            <span class="meta-value">{{ activity.emailFrom }}</span>
          </div>
          <div class="meta-row" *ngIf="activity.emailTo">
            <span class="meta-label">To:</span>
            <span class="meta-value">{{ activity.emailTo }}</span>
          </div>
          <div class="meta-row" *ngIf="activity.emailCc">
            <span class="meta-label">Cc:</span>
            <span class="meta-value">{{ activity.emailCc }}</span>
          </div>
        </div>

        <!-- MEETING DETAILS & JOIN MEET ROW -->
        <div *ngIf="activity.activityType === 'MEETING' && activity.meeting as m" class="meeting-card-details">
          <div class="meeting-actions-row">
            <a
              *ngIf="m.googleMeetUrl"
              [href]="m.googleMeetUrl"
              target="_blank"
              rel="noopener noreferrer"
              class="btn-join-meet"
              (click)="$event.stopPropagation()">
              <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polygon points="23 7 16 12 23 17 23 7"></polygon><rect x="1" y="5" width="15" height="14" rx="2" ry="2"></rect></svg>
              Join Google Meet
            </a>
            <span *ngIf="!m.googleMeetUrl && m.location" class="meeting-location-text">
              📍 {{ m.location }}
            </span>

            <button
              *ngIf="m.googleEventId"
              type="button"
              class="btn-meeting-sync"
              title="Pull latest changes from Google Calendar"
              [disabled]="meetingBusy()"
              (click)="onSyncMeeting(m.id); $event.stopPropagation()">
              {{ meetingBusy() ? 'Working…' : '↻ Sync' }}
            </button>
            <button
              *ngIf="m.status !== 'CANCELLED' && isMeetingHost()"
              type="button"
              class="btn-meeting-cancel"
              title="Cancel this meeting in CRM and Google Calendar"
              [disabled]="meetingBusy()"
              (click)="onCancelMeeting(m.id); $event.stopPropagation()">
              Cancel Meeting
            </button>

            <!-- Outcome quick updater dropdown (only host can change) -->
            <div class="outcome-selector-wrap" (click)="$event.stopPropagation()">
              <span *ngIf="isMeetingCancelled()" class="meta-chip chip-outcome-cancelled">
                Cancelled
              </span>
              <select
                *ngIf="!isMeetingCancelled()"
                class="outcome-select-compact"
                [disabled]="!isMeetingHost()"
                [title]="!isMeetingHost() ? 'Only the meeting host (' + (m.organizerEmail || 'host') + ') can change the outcome' : 'Change outcome'"
                [ngModel]="m.outcome"
                (ngModelChange)="onOutcomeChange(m.id, $event)">
                <option value="SCHEDULED">Scheduled</option>
                <option value="COMPLETED">Completed</option>
                <option value="NO_SHOW">No Show</option>
                <option value="RESCHEDULED">Rescheduled</option>
              </select>
            </div>
          </div>

          <!-- Meeting Attendees List -->
          <div class="meeting-attendees-row" *ngIf="hasAttendees(m)">
            <span class="attendees-label">Attendees:</span>
            <div class="attendee-chips-wrap">
              <span
                *ngFor="let att of m.crmContactAttendees"
                class="att-chip att-chip--contact"
                [title]="att.email">
                <a *ngIf="att.contactId" [routerLink]="['/contacts', att.contactId]" class="att-link" (click)="$event.stopPropagation()">
                  {{ att.contactName || att.displayName || att.email }}
                </a>
                <span *ngIf="!att.contactId">{{ att.contactName || att.displayName || att.email }}</span>
              </span>
              <span
                *ngFor="let att of m.crmUserAttendees"
                class="att-chip att-chip--user"
                [title]="att.email">
                {{ att.crmUserName || att.displayName || att.email }} (Team)
              </span>
              <span
                *ngFor="let att of m.unknownAttendees"
                class="att-chip att-chip--external"
                [title]="att.email">
                {{ att.displayName || att.email }}
              </span>
            </div>
          </div>
        </div>

        <!-- EMAIL RICH BODY CONTENT -->
        <div class="email-body-area" *ngIf="activity.activityType === 'EMAIL'">
          <crm-email-html-renderer
            [htmlContent]="activity.bodyHtml"
            [fallbackText]="activity.body"
            [attachmentMetadata]="activity.attachmentMetadata"
            [gmailMessageId]="activity.gmailMessageId">
          </crm-email-html-renderer>

          <!-- Email Action Footer Buttons -->
          <div class="email-actions-footer" *ngIf="activity.gmailThreadId">
            <button type="button" class="btn-email-action" (click)="onReply('REPLY')" title="Reply to sender">
              ↩ Reply
            </button>
            <button type="button" class="btn-email-action" (click)="onReply('REPLY_ALL')" title="Reply to all">
              ⇇ Reply All
            </button>
            <button type="button" class="btn-email-action" (click)="onReply('FORWARD')" title="Forward email">
              ↪ Forward
            </button>
          </div>
        </div>

        <!-- NON-EMAIL Activity Body / Description (Notes, Calls, Tasks) -->
        <div class="activity-text-content" *ngIf="activity.activityType !== 'EMAIL' && activity.body">
          <p class="body-paragraph" [class.collapsed]="!expanded() && isLongBody()">
            {{ activity.body }}
          </p>
          <button *ngIf="isLongBody()" type="button" class="btn-read-more" (click)="expanded.set(!expanded())">
            {{ expanded() ? 'Show less' : 'Read more...' }}
          </button>
        </div>

        <!-- Associated With Chips Footer -->
        <div class="associated-chips-footer" *ngIf="activity.associations && activity.associations.length > 0">
          <span class="assoc-footer-label">Associated with:</span>
          <div class="assoc-badges-wrap">
            <a 
              *ngFor="let assoc of activity.associations" 
              [routerLink]="getAssocLink(assoc)"
              class="assoc-tag-badge"
              [ngClass]="'assoc-tag--' + assoc.toObjectType.toLowerCase()"
              (click)="$event.stopPropagation()">
              {{ assoc.targetDisplayName || assoc.toObjectType }}
            </a>
          </div>
        </div>

      </div>
    </div>
  `,
  styles: [`
    .timeline-entry {
      display: flex;
      gap: 6px;
      position: relative;
      padding-bottom: 8px;
    }
    .timeline-entry:last-child {
      padding-bottom: 2px;
    }

    /* Vertical line connecting nodes */
    .timeline-entry::before {
      content: '';
      position: absolute;
      left: 9px;
      top: 19px;
      bottom: 0;
      width: 2px;
      background: var(--border, #e2e8e2);
    }
    .timeline-entry:last-child::before {
      display: none;
    }

    /* Distinct timeline node per activity type */
    .timeline-node {
      width: 18px;
      height: 18px;
      border-radius: 50%;
      display: flex;
      align-items: center;
      justify-content: center;
      flex-shrink: 0;
      z-index: 1;
      border: 1.5px solid #ffffff;
      box-shadow: 0 0 0 1px #d6eee0, 0 1px 2px rgba(0,0,0,0.05);
      margin-top: 1px;
      transition: all 0.15s ease;
    }
    .node-note { background: #e2ede4; color: #1b5938; box-shadow: 0 0 0 1px #d0e6d6, 0 1px 2px rgba(0,0,0,0.04); }
    .node-call { background: #dcf0ec; color: #115e54; box-shadow: 0 0 0 1px #bde5de, 0 1px 2px rgba(0,0,0,0.04); }
    .node-task { background: #e8f2e2; color: #335c1d; box-shadow: 0 0 0 1px #d4e8cb, 0 1px 2px rgba(0,0,0,0.04); }
    .node-meeting { background: #e2ece2; color: #215426; box-shadow: 0 0 0 1px #cee4ce, 0 1px 2px rgba(0,0,0,0.04); }
    .node-email { background: #dfeef3; color: #175367; box-shadow: 0 0 0 1px #c9e3ec, 0 1px 2px rgba(0,0,0,0.04); }

    .activity-card-body {
      flex: 1;
      min-width: 0;
      background: #ffffff;
      border: 1px solid var(--border, #e2e8e2);
      border-radius: var(--radius-sm, 4px);
      padding: 6px 9px;
      box-shadow: var(--shadow-sm, 0 1px 2px rgba(18, 38, 26, 0.04));
      transition: all var(--transition, 0.16s ease);
      cursor: pointer;
    }
    .activity-card-body:hover {
      border-color: var(--border-dark, #cad5cc);
      box-shadow: var(--shadow-md, 0 3px 8px -2px rgba(18, 38, 26, 0.06));
    }

    /* Subtle left accent border for instant visual recognition */
    .card-theme--note { border-left: 2.5px solid #2e7d4c; }
    .card-theme--call { border-left: 2.5px solid #0f766e; }
    .card-theme--task { border-left: 2.5px solid #4d7c0f; }
    .card-theme--meeting { border-left: 2.5px solid #15803d; }
    .card-theme--email { border-left: 2.5px solid #0369a1; }

    .activity-header-row {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 6px;
      margin-bottom: 3px;
      flex-wrap: wrap;
    }
    .activity-title-group {
      flex: 1;
      min-width: 120px;
    }
    .title-with-icon {
      display: flex;
      align-items: center;
      gap: 5px;
    }

    /* Distinct icon box per activity type */
    .card-type-icon {
      width: 17px;
      height: 17px;
      border-radius: 3.5px;
      display: flex;
      align-items: center;
      justify-content: center;
      flex-shrink: 0;
      transition: all 0.15s ease;
    }
    .icon-box--note { background: #edf6f0; color: #1e593a; border: 1px solid #d4e8db; }
    .icon-box--call { background: #e6f6f3; color: #12645a; border: 1px solid #bde5de; }
    .icon-box--task { background: #f0f7ea; color: #386620; border: 1px solid #d4e8cb; }
    .icon-box--meeting { background: #edf5ed; color: #235b28; border: 1px solid #cee4ce; }
    .icon-box--email { background: #ebf5f8; color: #1a596e; border: 1px solid #c9e3ec; }

    .activity-subject-text {
      margin: 0;
      font-size: 10.5px;
      font-weight: 650;
      color: var(--text-primary, #14251a);
      line-height: 1.3;
      word-break: break-word;
    }

    .activity-meta-right {
      display: flex;
      align-items: center;
      gap: 5px;
      flex-shrink: 0;
    }

    .direction-badge {
      font-size: 8.5px;
      font-weight: 600;
      padding: 1px 5px;
      border-radius: 9999px;
      white-space: nowrap;
      background: #eaf5ee;
      color: #1b6338;
      border: 1px solid #cce7d5;
    }
    .direction-sent {
      background: #eaf5ee;
      color: #1b6338;
      border-color: #cce7d5;
    }
    .direction-received {
      background: #edf5fa;
      color: #1d658f;
      border-color: #c8e1f0;
    }

    .gmail-badge {
      display: inline-flex;
      align-items: center;
      gap: 2px;
      font-size: 8.5px;
      font-weight: 600;
      color: #485c50;
      background: #edf6f0;
      border: 1px solid #d4e8db;
      padding: 1px 4px;
      border-radius: 3px;
      white-space: nowrap;
    }

    .activity-timestamp {
      font-size: 9px;
      color: var(--text-muted, #788d81);
      white-space: nowrap;
    }
    .activity-author-by {
      color: var(--text-secondary, #485c50);
      font-weight: 500;
      margin-left: 2px;
    }

    .activity-menu-wrapper {
      position: relative;
    }
    .btn-menu-trigger {
      background: none;
      border: none;
      color: var(--text-muted, #788d81);
      cursor: pointer;
      font-size: 10px;
      letter-spacing: 1px;
      padding: 1px 3px;
      border-radius: 2px;
      line-height: 1;
      transition: all var(--transition);
    }
    .btn-menu-trigger:hover {
      background: var(--bg-surface-hover, #f2f6f3);
      color: var(--text-primary, #14251a);
    }
    .activity-dropdown-menu {
      position: absolute;
      right: 0;
      top: 100%;
      background: #ffffff;
      border: 1px solid var(--border, #e2e8e2);
      border-radius: var(--radius-sm, 4px);
      box-shadow: var(--shadow-md);
      z-index: 20;
      min-width: 85px;
      padding: 2px;
      display: flex;
      flex-direction: column;
    }
    .menu-action-item {
      display: flex;
      align-items: center;
      gap: 4px;
      width: 100%;
      padding: 3px 5px;
      border: none;
      background: none;
      font-size: 9.5px;
      color: var(--text-primary, #14251a);
      border-radius: 3px;
      cursor: pointer;
      text-align: left;
      transition: background var(--transition);
    }
    .menu-action-item:hover {
      background: var(--bg-surface-hover, #f2f6f3);
    }
    .menu-action-danger {
      color: var(--danger, #b91c1c);
    }
    .menu-action-danger:hover {
      background: var(--danger-light, #fbeeed);
    }

    /* Status & Meta Chips */
    .meta-chip {
      font-size: 8.5px;
      font-weight: 600;
      padding: 1px 5px;
      border-radius: 9999px;
      white-space: nowrap;
      border: 1px solid transparent;
    }
    .chip-call-duration { background: #e6f6f3; color: #12645a; border-color: #bde5de; }
    .chip-call-outcome { background: #edf6f0; color: #1e593a; border-color: #d4e8db; }
    .chip-call-dir { background: #f0f7f5; color: #145950; border-color: #c9e6e1; }
    .chip-task-due { background: #fdf7eb; color: #8a5806; border-color: #f5e1b2; }
    .chip-task { background: #f1f7ec; color: #396623; border-color: #d8e9cc; }
    .chip-task-completed { background: #eaf5ee; color: #1b6338; border-color: #cce7d5; }
    .chip-priority-high { background: #fdf2f2; color: #9c2727; border-color: #f8d7d7; }
    .chip-priority-low { background: #f0f4f1; color: #43584b; border-color: #d3dfd7; }
    .chip-meeting-time { background: #edf5fa; color: #1d658f; border-color: #c8e1f0; }
    .chip-neutral { background: #edf2ee; color: #43574c; border-color: #d6e0d9; }

    .chip-outcome-scheduled { background: #edf5fa; color: #1d658f; border-color: #c8e1f0; }
    .chip-outcome-completed { background: #eaf5ee; color: #1b6338; border-color: #cce7d5; }
    .chip-outcome-cancelled { background: #fdf2f2; color: #9c2727; border-color: #f8d7d7; }
    .chip-outcome-noshow { background: #fdf7eb; color: #925d07; border-color: #f6e1b3; }
    .chip-outcome-rescheduled { background: #edf2ee; color: #43574c; border-color: #d6e0d9; }

    /* Call Detail Banner */
    .call-meta-banner {
      background: #f4faf8;
      border: 1px solid #d7ece7;
      border-radius: var(--radius-sm, 4px);
      padding: 3px 6px;
      margin: 3px 0 4px 0;
      display: flex;
      align-items: center;
      gap: 8px;
      flex-wrap: wrap;
      font-size: 9.5px;
    }
    .call-meta-item {
      display: inline-flex;
      align-items: center;
      gap: 3px;
    }
    .call-meta-icon {
      color: #12645a;
      font-size: 9px;
    }
    .call-meta-label {
      color: var(--text-muted, #788d81);
      font-weight: 500;
    }
    .call-meta-val {
      color: #12645a;
      font-weight: 600;
    }

    /* Task Detail Banner */
    .task-meta-banner {
      background: #f8faf5;
      border: 1px solid #e1ecdb;
      border-radius: var(--radius-sm, 4px);
      padding: 3px 6px;
      margin: 3px 0 4px 0;
      display: flex;
      align-items: center;
      gap: 8px;
      flex-wrap: wrap;
      font-size: 9.5px;
    }
    .task-meta-item {
      display: inline-flex;
      align-items: center;
      gap: 3px;
    }
    .task-meta-icon {
      color: #386620;
      font-size: 9px;
    }
    .task-meta-label {
      color: var(--text-muted, #788d81);
      font-weight: 500;
    }
    .task-meta-val {
      color: var(--text-primary, #14251a);
      font-weight: 600;
    }
    .task-meta-val.status-done {
      color: #1b6338;
    }

    /* Email Meta Block */
    .email-meta-block {
      background: #f7fafc;
      border: 1px solid #deeaef;
      border-radius: var(--radius-sm, 4px);
      padding: 4px 7px;
      margin-bottom: 4px;
      display: flex;
      flex-direction: column;
      gap: 2px;
    }
    .meta-row {
      display: flex;
      align-items: baseline;
      gap: 4px;
      font-size: 9.5px;
      line-height: 1.3;
      word-break: break-word;
    }
    .meta-label {
      font-weight: 600;
      color: var(--text-muted, #788d81);
      min-width: 30px;
    }
    .meta-value {
      color: var(--text-primary, #14251a);
      font-weight: 500;
    }

    /* Email Body & Actions */
    .email-body-area {
      margin-top: 3px;
      margin-bottom: 4px;
    }
    .email-actions-footer {
      display: flex;
      align-items: center;
      gap: 4px;
      margin-top: 5px;
      padding-top: 4px;
      border-top: 1px solid var(--border-light, #edf2ed);
      flex-wrap: wrap;
    }
    .btn-email-action {
      background: #ffffff;
      border: 1px solid var(--border, #e2e8e2);
      padding: 2.5px 6px;
      border-radius: var(--radius-sm, 4px);
      font-size: 9.5px;
      font-weight: 550;
      color: var(--text-primary, #14251a);
      cursor: pointer;
      transition: all var(--transition);
      display: inline-flex;
      align-items: center;
      gap: 3px;
    }
    .btn-email-action:hover {
      background: var(--green-50, #edf6f0);
      color: var(--green-800, #19482f);
      border-color: var(--green-300, #77c299);
    }

    /* Meeting Specific Styles */
    .meeting-card-details {
      margin-top: 4px;
      margin-bottom: 4px;
      padding: 4px 7px;
      background: #fbfaf7;
      border: 1px solid var(--border-light, #edf2ed);
      border-radius: var(--radius-sm, 4px);
    }
    .meeting-actions-row {
      display: flex;
      align-items: center;
      gap: 4px;
      flex-wrap: wrap;
      margin-bottom: 3px;
    }
    .btn-join-meet {
      display: inline-flex;
      align-items: center;
      gap: 4px;
      padding: 2px 7px;
      height: 20px;
      background: var(--green-800, #19482f);
      color: #ffffff;
      border-radius: var(--radius-sm, 4px);
      font-size: 9.5px;
      font-weight: 600;
      text-decoration: none;
      transition: background var(--transition);
      box-shadow: 0 1px 2px rgba(18, 48, 30, 0.12);
    }
    .btn-join-meet:hover {
      background: var(--green-900, #112e1e);
      color: #ffffff;
    }
    .meeting-location-text {
      font-size: 9.5px;
      color: var(--text-secondary, #485c50);
      font-weight: 500;
    }
    .btn-meeting-sync, .btn-meeting-cancel {
      font-size: 9px;
      font-weight: 600;
      padding: 2px 5px;
      height: 20px;
      border-radius: var(--radius-sm, 4px);
      cursor: pointer;
      border: 1px solid var(--border, #e2e8e2);
      background: #ffffff;
      color: var(--text-primary, #14251a);
      transition: all var(--transition);
    }
    .btn-meeting-cancel { color: var(--danger, #b91c1c); border-color: var(--danger-border, #f6caca); }
    .btn-meeting-cancel:hover { background: var(--danger-light, #fbeeed); }
    .btn-meeting-sync:hover { background: var(--bg-surface-hover, #f2f6f3); border-color: var(--border-dark); }
    .btn-meeting-sync:disabled, .btn-meeting-cancel:disabled { opacity: 0.5; cursor: default; }
    .outcome-selector-wrap {
      margin-left: auto;
    }
    .outcome-select-compact {
      font-size: 9px;
      font-weight: 600;
      padding: 1.5px 4px;
      height: 20px;
      border-radius: var(--radius-sm, 4px);
      border: 1px solid var(--border, #e2e8e2);
      background-color: #ffffff;
      color: var(--text-primary, #14251a);
      cursor: pointer;
    }

    .meeting-attendees-row {
      display: flex;
      align-items: center;
      gap: 4px;
      flex-wrap: wrap;
      margin-top: 3px;
      padding-top: 3px;
      border-top: 1px dashed var(--border-light, #edf2ed);
    }
    .attendees-label {
      font-size: 9px;
      font-weight: 600;
      color: var(--text-muted, #788d81);
    }
    .attendee-chips-wrap {
      display: flex;
      flex-wrap: wrap;
      gap: 2.5px;
    }
    .att-chip {
      font-size: 8.5px;
      padding: 1px 4.5px;
      border-radius: 9999px;
      font-weight: 550;
      background: #edf6f0;
      color: #1e593a;
      border: 1px solid #cce5d6;
    }
    .att-chip--contact {
      background: #edf6f0;
      color: #1e593a;
      border: 1px solid #cce5d6;
    }
    .att-chip--user {
      background: #eaf5ee;
      color: #154228;
      border: 1px solid #bce3ce;
    }
    .att-chip--external {
      background: #f0f3f1;
      color: #485c50;
      border: 1px solid #d4ded6;
    }
    .att-link {
      color: inherit;
      text-decoration: none;
      font-weight: 600;
    }
    .att-link:hover {
      text-decoration: underline;
    }

    .activity-text-content {
      margin-top: 3px;
      margin-bottom: 4px;
    }
    .body-paragraph {
      margin: 0;
      font-size: 10px;
      color: var(--text-secondary, #485c50);
      line-height: 1.4;
      white-space: pre-wrap;
    }
    .body-paragraph.collapsed {
      display: -webkit-box;
      -webkit-line-clamp: 3;
      -webkit-box-orient: vertical;
      overflow: hidden;
    }
    .btn-read-more {
      background: none;
      border: none;
      padding: 0;
      margin-top: 2px;
      font-size: 9px;
      color: var(--primary, #1e593a);
      font-weight: 600;
      cursor: pointer;
    }

    .associated-chips-footer {
      display: flex;
      align-items: center;
      gap: 4px;
      margin-top: 4px;
      padding-top: 4px;
      border-top: 1px dashed var(--border-light, #edf2ed);
      flex-wrap: wrap;
    }
    .assoc-footer-label {
      font-size: 9px;
      color: var(--text-muted, #788d81);
      font-weight: 500;
    }
    .assoc-badges-wrap {
      display: flex;
      flex-wrap: wrap;
      gap: 2.5px;
    }
    .assoc-tag-badge {
      display: inline-flex;
      align-items: center;
      padding: 1px 4.5px;
      border-radius: 9999px;
      font-size: 8.5px;
      font-weight: 600;
      text-decoration: none;
      background: #edf6f0;
      color: #1e593a;
      border: 1px solid #cce5d6;
      transition: opacity var(--transition);
    }
    .assoc-tag-badge:hover {
      opacity: 0.85;
    }
    .assoc-tag--company { background: #edf6f0; color: #1e593a; }
    .assoc-tag--contact { background: #eaf5ee; color: #154228; }
    .assoc-tag--deal { background: #fdf7eb; color: #925d07; }
  `]
})
export class ActivityItemComponent implements OnInit {
  @Input({ required: true }) activity!: ActivityResponse;
  @Input() canEdit = true;
  @Input() canDelete = true;

  @Output() edit = new EventEmitter<ActivityResponse>();
  @Output() delete = new EventEmitter<ActivityResponse>();
  @Output() activityClick = new EventEmitter<ActivityResponse>();
  @Output() reply = new EventEmitter<ReplyContext>();

  private meetingApi = inject(MeetingApiService);
  private toast = inject(ToastService);
  private confirmDialog = inject(ConfirmDialogService);
  private authService = inject(AuthService);
  private rbac = inject(RbacService);

  expanded = signal(false);
  showMenu = signal(false);
  meetingBusy = signal(false);

  isMeeting(): boolean {
    return this.activity?.activityType === 'MEETING';
  }

  isMeetingHost(): boolean {
    if (!this.isMeeting()) return true;
    const m = this.activity?.meeting as MeetingResponse | undefined;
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
    const m = this.activity?.meeting as MeetingResponse | undefined;
    return m?.status === 'CANCELLED' || m?.outcome === 'CANCELLED';
  }

  /** Shared across all cards: one Calendar sync per 30s, then each card refreshes itself. */
  private static syncShared: Observable<unknown> | null = null;
  private static lastSyncAt = 0;

  ngOnInit() {
    const m = this.activity?.meeting as MeetingResponse | undefined;
    if (this.activity?.activityType !== 'MEETING' || !m?.googleEventId || m.status === 'CANCELLED') return;

    const now = Date.now();
    if (!ActivityItemComponent.syncShared || now - ActivityItemComponent.lastSyncAt > 30000) {
      ActivityItemComponent.lastSyncAt = now;
      const cachedToken = this.authService.getCachedGoogleToken() || undefined;
      ActivityItemComponent.syncShared = this.meetingApi.syncCalendar(cachedToken).pipe(
        catchError(() => of(null)),
        shareReplay(1)
      );
    }
    ActivityItemComponent.syncShared.pipe(
      switchMap(() => this.meetingApi.getById(m.id)),
      catchError(() => of(null))
    ).subscribe((res: any) => {
      if (res?.data) this.activity.meeting = res.data as any;
    });
  }

  formatCallDuration(seconds?: number): string {
    if (!seconds || seconds <= 0) return '';
    const mins = Math.floor(seconds / 60);
    const remainderSecs = seconds % 60;
    if (mins > 0 && remainderSecs > 0) return `${mins}m ${remainderSecs}s`;
    if (mins > 0) return `${mins} min`;
    return `${remainderSecs} sec`;
  }

  getTaskDueDateDisplay(): string | null {
    if (this.activity.activityType !== 'TASK') return null;
    const dateVal = this.activity.activityDate || (this.activity.metadata as any)?.dueDate;
    if (!dateVal) return null;
    const d = parseUtcDate(dateVal);
    if (!d) return null;
    return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
  }

  isTaskCompleted(): boolean {
    if (this.activity.activityType !== 'TASK') return false;
    const status = (this.activity.status || '').toUpperCase();
    return status === 'COMPLETED' || status === 'DONE' || status === 'RESOLVED';
  }

  async onSyncMeeting(meetingId: string) {
    this.meetingBusy.set(true);
    let googleToken: string | undefined;
    try {
      googleToken = await this.authService.getGoogleAccessToken();
    } catch {
      // User cancelled popup — proceed without token; backend uses stored token
    }
    this.meetingApi.syncMeeting(meetingId, googleToken).subscribe({
      next: (res) => {
        if (res.data) this.activity.meeting = res.data as any;
        this.meetingBusy.set(false);
        const status = (res.data as any)?.calendarSyncStatus;
        if (status === 'AUTH_EXPIRED' || status === 'NO_TOKEN') {
          this.toast.error('Google session expired — open Profile and reconnect Google Calendar.');
        } else if (status === 'FAILED') {
          this.toast.error('Meeting synced in CRM but could not update Google Calendar.');
        } else {
          this.toast.success('Meeting synced with Google Calendar');
        }
      },
      error: (err) => {
        this.meetingBusy.set(false);
        this.toast.error(err.error?.message || 'Failed to sync meeting');
      }
    });
  }

  async onCancelMeeting(meetingId: string) {
    if (!this.isMeetingHost()) {
      this.toast.error('Only the meeting host can cancel this meeting.');
      return;
    }
    const confirmed = await this.confirmDialog.confirm({
      title: 'Cancel Meeting?',
      message: 'Cancel this meeting? It will be cancelled in Google Calendar and all attendees will be notified.',
      confirmText: 'Cancel Meeting',
      confirmTheme: 'danger'
    });

    if (!confirmed) return;
    this.meetingBusy.set(true);
    let googleToken: string | undefined;
    try {
      googleToken = await this.authService.getGoogleAccessToken();
    } catch {
      // User cancelled popup
    }
    this.meetingApi.cancel(meetingId, googleToken).subscribe({
      next: (res) => {
        this.meetingApi.getById(meetingId).subscribe({
          next: (getRes) => {
            if (getRes.data) this.activity.meeting = getRes.data as any;
            this.meetingBusy.set(false);
            const calSync = res.data?.calendarSync;
            if (calSync === 'SYNCED') {
              this.toast.success('Meeting cancelled and Google Calendar updated');
            } else if (calSync === 'AUTH_EXPIRED' || calSync === 'NO_TOKEN') {
              this.toast.success('Meeting cancelled in CRM (reconnect Google Calendar to update the event).');
            } else {
              this.toast.success('Meeting cancelled');
            }
          },
          error: () => {
            if (this.activity.meeting) {
              (this.activity.meeting as any).status = 'CANCELLED';
              (this.activity.meeting as any).outcome = 'CANCELLED';
            }
            this.meetingBusy.set(false);
            this.toast.success('Meeting cancelled');
          }
        });
      },
      error: (err) => {
        this.meetingBusy.set(false);
        this.toast.error(err.error?.message || 'Failed to cancel meeting');
      }
    });
  }

  onCardClick(event: MouseEvent) {
    if ((event.target as HTMLElement).closest('.btn-menu-trigger') ||
        (event.target as HTMLElement).closest('.activity-dropdown-menu') ||
        (event.target as HTMLElement).closest('a') ||
        (event.target as HTMLElement).closest('select') ||
        (event.target as HTMLElement).closest('.btn-email-action') ||
        (event.target as HTMLElement).closest('.btn-join-meet') ||
        (event.target as HTMLElement).closest('.btn-meeting-sync') ||
        (event.target as HTMLElement).closest('.btn-meeting-cancel')) {
      return;
    }
    this.activityClick.emit(this.activity);
  }

  toggleMenu(event: MouseEvent) {
    event.stopPropagation();
    this.showMenu.set(!this.showMenu());
  }

  onEdit() {
    this.showMenu.set(false);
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

  onDelete() {
    this.showMenu.set(false);
    if (this.isMeeting() && !this.isMeetingHost()) {
      this.toast.error('Only the meeting host can delete this meeting.');
      return;
    }
    this.delete.emit(this.activity);
  }

  onReply(mode: 'REPLY' | 'REPLY_ALL' | 'FORWARD') {
    if (!this.activity.gmailThreadId) return;

    const rawSender = this.activity.emailDirection === 'RECEIVED'
      ? (this.activity.emailFrom || '')
      : (this.activity.emailTo || '');
    const cleanSender = this.extractPureEmail(rawSender) || rawSender.trim();

    let emailTo = '';
    let emailCc = '';
    let subject = this.activity.subject || '';

    if (mode === 'REPLY') {
      emailTo = cleanSender;
      if (!subject.toLowerCase().startsWith('re:')) subject = `Re: ${subject}`;
    } else if (mode === 'REPLY_ALL') {
      emailTo = cleanSender;
      if (this.activity.emailCc) emailCc = this.activity.emailCc;
      if (!subject.toLowerCase().startsWith('re:')) subject = `Re: ${subject}`;
    } else if (mode === 'FORWARD') {
      emailTo = '';
      if (!subject.toLowerCase().startsWith('fwd:')) subject = `Fwd: ${subject}`;
    }

    const threadAssocs = (this.activity.associations || []).map(a => ({
      objectType: a.toObjectType,
      recordId: a.toRecordId,
      name: a.targetDisplayName || `${a.toObjectType}`,
      isThreadLocked: true
    }));

    const dateStr = (this.activity.activityDate || this.activity.createdAt)
      ? new Date(this.activity.activityDate || this.activity.createdAt).toLocaleString()
      : '';
    const fromStr = this.activity.emailFrom || '';
    const content = this.activity.bodyHtml || (this.activity.body ? this.activity.body.replace(/\n/g, '<br>') : '');

    let bodyQuote = '';
    if (mode === 'FORWARD') {
      bodyQuote = `<br><div class="gmail_quote">---------- Forwarded message ---------<br>From: ${fromStr}<br>Date: ${dateStr}<br>Subject: ${this.activity.subject || ''}<br>To: ${this.activity.emailTo || ''}<br><br>${content}</div>`;
    } else {
      bodyQuote = `<br><div class="gmail_quote">On ${dateStr}, &lt;${fromStr}&gt; wrote:<br><blockquote style="margin: 0 0 0 0.8ex; border-left: 1px #ccc solid; padding-left: 1ex; color: #555;">${content}</blockquote></div>`;
    }

    this.reply.emit({
      gmailThreadId: this.activity.gmailThreadId,
      replyToGmailMessageId: this.activity.gmailMessageId || '',
      emailTo,
      emailCc,
      subject,
      bodyQuote,
      replyMode: mode,
      threadAssociations: threadAssocs
    });
  }

  private extractPureEmail(str: string): string | null {
    if (!str) return null;
    const angleMatch = str.match(/<([^>]+)>/);
    const candidate = angleMatch ? angleMatch[1].trim() : str.trim();
    const match = candidate.match(/[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/);
    return match ? match[0].toLowerCase() : null;
  }

  isLongBody(): boolean {
    return (this.activity.body?.length || 0) > 180;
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

  getOutcomeChipClass(outcome?: string): string {
    switch (outcome) {
      case 'COMPLETED': return 'chip-outcome-completed';
      case 'CANCELLED': return 'chip-outcome-cancelled';
      case 'NO_SHOW': return 'chip-outcome-noshow';
      case 'RESCHEDULED': return 'chip-outcome-rescheduled';
      default: return 'chip-outcome-scheduled';
    }
  }

  hasAttendees(m: MeetingResponse): boolean {
    return !!(
      (m.crmContactAttendees && m.crmContactAttendees.length > 0) ||
      (m.crmUserAttendees && m.crmUserAttendees.length > 0) ||
      (m.unknownAttendees && m.unknownAttendees.length > 0)
    );
  }

  onOutcomeChange(meetingId: string, newOutcome: any) {
    if (this.isMeetingCancelled()) {
      this.toast.error('Cancelled meetings cannot be modified.');
      return;
    }
    if (newOutcome === 'CANCELLED') {
      this.toast.error('Use the Cancel Meeting button to cancel this meeting.');
      return;
    }
    this.meetingApi.updateOutcome(meetingId, newOutcome).subscribe({
      next: (res) => {
        if (this.activity.meeting) {
          this.activity.meeting.outcome = res.data.outcome;
        }
        this.toast.success(`Meeting outcome updated to ${res.data.outcome}`);
      },
      error: (err) => {
        this.toast.error(err.error?.message || 'Failed to update meeting outcome');
      }
    });
  }

  formatActivityDate(dateStr?: string): string {
    if (!dateStr) return '';
    const date = parseUtcDate(dateStr);
    if (!date) return '';
    return date.toLocaleString('en-US', {
      month: 'short', day: 'numeric',
      hour: 'numeric', minute: '2-digit', hour12: true
    });
  }

  getAssocLink(assoc: { toObjectType: string; toRecordId: string }): string[] {
    const type = assoc.toObjectType.toUpperCase();
    if (type === 'COMPANY') return ['/companies', assoc.toRecordId];
    if (type === 'CONTACT') return ['/contacts', assoc.toRecordId];
    if (type === 'DEAL') return ['/deals', assoc.toRecordId];
    return ['/'];
  }
}
