import { Component, Input, Output, EventEmitter, OnInit, signal, inject } from '@angular/core';
import { CommonModule, DatePipe } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { RouterModule } from '@angular/router';
import { ActivityResponse, ActivityType } from '../../../core/services/api/activity-api.service';
import { MeetingApiService, MeetingResponse } from '../../../core/services/api/meeting-api.service';
import { ToastService } from '../../../core/services/toast.service';
import { AuthService } from '../../../core/auth/auth.service';
import { RbacService } from '../../../core/auth/rbac.service';
import { parseUtcDate } from '../../utils/date.utils';
import { Observable, of } from 'rxjs';
import { catchError, shareReplay, switchMap } from 'rxjs/operators';

@Component({
  selector: 'crm-activity-item',
  standalone: true,
  imports: [CommonModule, FormsModule, RouterModule],
  template: `
    <div class="timeline-entry">
      <!-- Connected Timeline Node (Icon on vertical line) -->
      <div class="timeline-node" [ngClass]="'node-' + activity.activityType.toLowerCase()">
        <!-- NOTE ICON -->
        <svg *ngIf="activity.activityType === 'NOTE'" width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2">
          <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"></path>
          <polyline points="14 2 14 8 20 8"></polyline>
          <line x1="16" y1="13" x2="8" y2="13"></line>
          <line x1="16" y1="17" x2="8" y2="17"></line>
        </svg>

        <!-- CALL ICON -->
        <svg *ngIf="activity.activityType === 'CALL'" width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2">
          <path d="M22 16.92v3a2 2 0 0 1-2.18 2 19.79 19.79 0 0 1-8.63-3.07 19.5 19.5 0 0 1-6-6 19.79 19.79 0 0 1-3.07-8.67A2 2 0 0 1 4.11 2h3a2 2 0 0 1 2 1.72 12.84 12.84 0 0 0 .7 2.81 2 2 0 0 1-.45 2.11L8.09 9.91a16 16 0 0 0 6 6l1.27-1.27a2 2 0 0 1 2.11-.45 12.84 12.84 0 0 0 2.81.7A2 2 0 0 1 22 16.92z"></path>
        </svg>

        <!-- TASK ICON -->
        <svg *ngIf="activity.activityType === 'TASK'" width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2">
          <polyline points="9 11 12 14 22 4"></polyline>
          <path d="M21 12v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11"></path>
        </svg>

        <!-- MEETING ICON -->
        <svg *ngIf="activity.activityType === 'MEETING'" width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2">
          <rect x="3" y="4" width="18" height="18" rx="2" ry="2"></rect>
          <line x1="16" y1="2" x2="16" y2="6"></line>
          <line x1="8" y1="2" x2="8" y2="6"></line>
          <line x1="3" y1="10" x2="21" y2="10"></line>
        </svg>

        <!-- EMAIL ICON -->
        <svg *ngIf="activity.activityType === 'EMAIL'" width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2">
          <path d="M4 4h16c1.1 0 2 .9 2 2v12c0 1.1-.9 2-2 2H4c-1.1 0-2-.9-2-2V6c0-1.1.9-2 2-2z"></path>
          <polyline points="22,6 12,13 2,6"></polyline>
        </svg>
      </div>

      <!-- Activity Card -->
      <div class="activity-card-body" (click)="onCardClick($event)" style="cursor: pointer;">
        <div class="activity-header-row">
          <div class="activity-title-group">
            <h4 class="activity-subject-text">
              {{ (activity.meeting?.title || activity.subject) || ('Logged ' + (activity.activityType | titlecase)) }}
            </h4>
          </div>

          <div class="activity-meta-right">
            <div class="activity-timestamp-group">
              <span class="activity-timestamp">
                {{ formatActivityDate(activity.activityDate || activity.createdAt) }}
                <span *ngIf="activity.createdByName" class="activity-author-by">by {{ activity.createdByName }}</span>
              </span>
              <span *ngIf="isEdited()" class="activity-edited-timestamp" title="Last modified">
                Last modified: {{ formatActivityDate(activity.updatedAt) }}<span *ngIf="activity.updatedByName"> by {{ activity.updatedByName }}</span>
              </span>
            </div>

            <div class="activity-menu-wrapper" *ngIf="(canEdit || canDelete) && (!isMeeting() || isMeetingHost())">
              <button type="button" class="btn-menu-trigger" (click)="toggleMenu($event)">•••</button>
              
              <div class="activity-dropdown-menu" *ngIf="showMenu()" (click)="$event.stopPropagation()">
                <button *ngIf="canEdit && (!isMeeting() || isMeetingHost())" type="button" class="menu-action-item" (click)="onEdit()">
                  <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"></path><path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z"></path></svg>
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

        <!-- Call / Task / Email / Meeting Specific Badges -->
        <div class="activity-chips-row" *ngIf="hasSpecificDetails()">
          <span *ngIf="activity.activityType === 'CALL' && activity.direction" class="meta-chip chip-call">
            {{ activity.direction === 'OUTBOUND' ? '↗ Outbound' : '↙ Inbound' }}
          </span>
          <span *ngIf="activity.activityType === 'CALL' && activity.outcome" class="meta-chip chip-neutral">
            Outcome: {{ activity.outcome }}
          </span>
          <span *ngIf="activity.activityType === 'CALL' && activity.durationSeconds" class="meta-chip chip-neutral">
            ⏱ {{ formatDuration(activity.durationSeconds) }}
          </span>

          <span *ngIf="activity.activityType === 'TASK' && activity.status" class="meta-chip chip-task">
            Status: {{ activity.status }}
          </span>
          <span *ngIf="activity.activityType === 'TASK' && activity.priority" class="meta-chip chip-priority">
            Priority: {{ activity.priority }}
          </span>

          <span *ngIf="activity.activityType === 'EMAIL' && activity.emailTo" class="meta-chip chip-email">
            To: {{ activity.emailTo }}
          </span>

          <!-- MEETING TIMING & OUTCOME BADGES -->
          <ng-container *ngIf="activity.activityType === 'MEETING' && activity.meeting as m">
            <span class="meta-chip chip-meeting">
              📅 {{ formatMeetingTime(m.startTime, m.endTime) }}
            </span>
            <span class="meta-chip" [ngClass]="getOutcomeChipClass(m.outcome)">
              {{ m.outcome }}
            </span>
            <span *ngIf="m.source === 'GOOGLE_CALENDAR'" class="meta-chip chip-neutral" title="Synced from Google Calendar">
              GCal Sync
            </span>
          </ng-container>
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
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polygon points="23 7 16 12 23 17 23 7"></polygon><rect x="1" y="5" width="15" height="14" rx="2" ry="2"></rect></svg>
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
              <select
                class="outcome-select-compact"
                [disabled]="!isMeetingHost()"
                [title]="!isMeetingHost() ? 'Only the meeting host (' + (m.organizerEmail || 'host') + ') can change the outcome' : 'Change outcome'"
                [ngModel]="m.outcome"
                (ngModelChange)="onOutcomeChange(m.id, $event)">
                <option value="SCHEDULED">Scheduled</option>
                <option value="COMPLETED">Completed</option>
                <option value="NO_SHOW">No Show</option>
                <option value="RESCHEDULED">Rescheduled</option>
                <option value="CANCELLED">Cancelled</option>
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
                  {{ att.displayName || att.email }}
                </a>
                <span *ngIf="!att.contactId">{{ att.displayName || att.email }}</span>
              </span>
              <span
                *ngFor="let att of m.crmUserAttendees"
                class="att-chip att-chip--user"
                [title]="att.email">
                {{ att.displayName || att.email }} (Team)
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

        <!-- Activity Body / Description -->
        <div class="activity-text-content" *ngIf="activity.body">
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
              [ngClass]="'assoc-tag--' + assoc.toObjectType.toLowerCase()">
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
      gap: 10px;
      position: relative;
      padding-bottom: 14px;
    }
    .timeline-entry:last-child {
      padding-bottom: 4px;
    }

    /* Vertical line connecting nodes */
    .timeline-entry::before {
      content: '';
      position: absolute;
      left: 13px;
      top: 28px;
      bottom: 0;
      width: 2px;
      background: #e2e8f0;
    }
    .timeline-entry:last-child::before {
      display: none;
    }

    .timeline-node {
      width: 28px;
      height: 28px;
      border-radius: 50%;
      display: flex;
      align-items: center;
      justify-content: center;
      flex-shrink: 0;
      z-index: 1;
      box-shadow: 0 0 0 3px var(--bg-surface, #fff);
      color: #fff;
    }
    .node-note { background: #2563eb; }  /* Blue note */
    .node-call { background: #16a34a; }  /* Green call phone */
    .node-task { background: #f97316; }  /* Orange task */
    .node-meeting { background: #4f46e5; } /* Indigo meeting */
    .node-email { background: #8b5cf6; } /* Purple email */

    .activity-card-body {
      flex: 1;
      min-width: 0;
      background: var(--bg-surface);
      border: 1px solid var(--border);
      border-radius: var(--radius-md);
      padding: 9px 12px;
      box-shadow: var(--shadow-sm);
      transition: all var(--transition);
    }
    .activity-card-body:hover {
      border-color: #cbd5e1;
      box-shadow: var(--shadow-md);
    }

    .activity-header-row {
      display: flex;
      align-items: flex-start;
      justify-content: space-between;
      gap: 8px;
      margin-bottom: 4px;
      flex-wrap: wrap;
    }
    .activity-title-group {
      flex: 1;
      min-width: 120px;
    }
    .activity-subject-text {
      margin: 0;
      font-size: 13px;
      font-weight: 600;
      color: var(--text-primary);
      line-height: 1.35;
      word-break: break-word;
    }

    .activity-meta-right {
      display: flex;
      align-items: center;
      gap: 6px;
      flex-shrink: 0;
    }
    .activity-timestamp-group {
      display: flex;
      flex-direction: column;
      align-items: flex-end;
      gap: 1px;
    }
    .activity-timestamp {
      font-size: 11.5px;
      color: var(--text-muted);
    }
    .activity-edited-timestamp {
      font-size: 10px;
      color: #64748b;
      font-weight: 500;
    }
    .activity-author-by {
      color: var(--text-secondary);
      font-weight: 500;
      margin-left: 3px;
      font-size: 11px;
    }

    .activity-menu-wrapper {
      position: relative;
    }
    .btn-menu-trigger {
      background: none;
      border: none;
      color: var(--text-muted);
      cursor: pointer;
      font-size: 12px;
      letter-spacing: 1px;
      padding: 1px 4px;
      border-radius: 3px;
      line-height: 1;
    }
    .btn-menu-trigger:hover {
      background: #f1f5f9;
      color: var(--text-primary);
    }
    .activity-dropdown-menu {
      position: absolute;
      right: 0;
      top: 100%;
      background: var(--bg-surface);
      border: 1px solid var(--border);
      border-radius: var(--radius-md);
      box-shadow: var(--shadow-lg);
      z-index: 20;
      min-width: 100px;
      padding: 3px;
      display: flex;
      flex-direction: column;
    }
    .menu-action-item {
      display: flex;
      align-items: center;
      gap: 5px;
      width: 100%;
      padding: 5px 8px;
      border: none;
      background: none;
      font-size: 11.5px;
      color: var(--text-primary);
      border-radius: var(--radius-sm);
      cursor: pointer;
      text-align: left;
    }
    .menu-action-item:hover {
      background: #f1f5f9;
    }
    .menu-action-danger {
      color: var(--danger);
    }
    .menu-action-danger:hover {
      background: var(--danger-light);
    }

    .activity-chips-row {
      display: flex;
      flex-wrap: wrap;
      gap: 4px;
      margin-bottom: 6px;
    }
    .meta-chip {
      font-size: 10.5px;
      font-weight: 600;
      padding: 1px 6px;
      border-radius: 10px;
    }
    .chip-call { background: #eff6ff; color: #1d4ed8; }
    .chip-task { background: #fff7ed; color: #c2410c; }
    .chip-meeting { background: #eef2ff; color: #4338ca; }
    .chip-email { background: #f5f3ff; color: #6d28d9; }
    .chip-priority { background: #fef2f2; color: #b91c1c; }
    .chip-neutral { background: #f1f5f9; color: var(--text-secondary); }

    .chip-outcome-scheduled { background: #eff6ff; color: #1d4ed8; }
    .chip-outcome-completed { background: #f0fdf4; color: #15803d; }
    .chip-outcome-cancelled { background: #fef2f2; color: #b91c1c; }
    .chip-outcome-noshow { background: #fff7ed; color: #c2410c; }
    .chip-outcome-rescheduled { background: #faf5ff; color: #7e22ce; }

    /* Meeting Specific Styles */
    .meeting-card-details {
      margin-top: 6px;
      margin-bottom: 8px;
      padding: 8px 10px;
      background: #f8fafc;
      border: 1px solid #e2e8f0;
      border-radius: var(--radius-sm);
    }
    .meeting-actions-row {
      display: flex;
      align-items: center;
      gap: 8px;
      flex-wrap: wrap;
      margin-bottom: 6px;
    }
    .btn-join-meet {
      display: inline-flex;
      align-items: center;
      gap: 6px;
      padding: 4px 10px;
      background: #2563eb;
      color: #fff;
      border-radius: 4px;
      font-size: 11.5px;
      font-weight: 600;
      text-decoration: none;
      transition: background 0.15s ease;
    }
    .btn-join-meet:hover {
      background: #1d4ed8;
      color: #fff;
    }
    .meeting-location-text {
      font-size: 11.5px;
      color: var(--text-secondary);
      font-weight: 500;
    }
    .btn-meeting-sync, .btn-meeting-cancel {
      font-size: 11px;
      font-weight: 600;
      padding: 3px 8px;
      border-radius: 4px;
      cursor: pointer;
      border: 1px solid #cbd5e1;
      background: #fff;
      color: var(--text-primary);
    }
    .btn-meeting-cancel { color: #b91c1c; border-color: #fecaca; }
    .btn-meeting-cancel:hover { background: #fef2f2; }
    .btn-meeting-sync:hover { background: #f1f5f9; }
    .btn-meeting-sync:disabled, .btn-meeting-cancel:disabled { opacity: 0.6; cursor: default; }
    .outcome-selector-wrap {
      margin-left: auto;
    }
    .outcome-select-compact {
      font-size: 11px;
      font-weight: 600;
      padding: 2px 6px;
      border: 1px solid #cbd5e1;
      border-radius: 4px;
      background: #fff;
      color: var(--text-primary);
      cursor: pointer;
    }
    .meeting-attendees-row {
      display: flex;
      align-items: center;
      gap: 6px;
      flex-wrap: wrap;
      margin-top: 4px;
      padding-top: 4px;
      border-top: 1px dashed #e2e8f0;
    }
    .attendees-label {
      font-size: 10.5px;
      font-weight: 600;
      color: var(--text-muted);
    }
    .attendee-chips-wrap {
      display: flex;
      flex-wrap: wrap;
      gap: 4px;
    }
    .att-chip {
      font-size: 10.5px;
      padding: 1px 6px;
      border-radius: 10px;
      font-weight: 500;
    }
    .att-chip--contact {
      background: #eff6ff;
      color: #1e40af;
      border: 1px solid #bfdbfe;
    }
    .att-chip--user {
      background: #f5f3ff;
      color: #6d28d9;
      border: 1px solid #ddd6fe;
    }
    .att-chip--external {
      background: #f1f5f9;
      color: var(--text-secondary);
      border: 1px solid #cbd5e1;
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
      margin-bottom: 6px;
    }
    .body-paragraph {
      margin: 0;
      font-size: 12.5px;
      color: var(--text-secondary);
      line-height: 1.45;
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
      margin-top: 3px;
      font-size: 11.5px;
      color: var(--primary);
      font-weight: 600;
      cursor: pointer;
    }

    .associated-chips-footer {
      display: flex;
      align-items: center;
      gap: 6px;
      margin-top: 6px;
      padding-top: 6px;
      border-top: 1px dashed #e2e8f0;
      flex-wrap: wrap;
    }
    .assoc-footer-label {
      font-size: 10.5px;
      color: var(--text-muted);
      font-weight: 500;
    }
    .assoc-badges-wrap {
      display: flex;
      flex-wrap: wrap;
      gap: 4px;
    }
    .assoc-tag-badge {
      display: inline-flex;
      align-items: center;
      padding: 1px 6px;
      border-radius: 10px;
      font-size: 10px;
      font-weight: 600;
      text-decoration: none;
      transition: opacity var(--transition);
    }
    .assoc-tag-badge:hover {
      opacity: 0.85;
    }
    .assoc-tag--company { background: #dbeafe; color: #1e40af; }
    .assoc-tag--contact { background: #fce7f3; color: #9d174d; }
    .assoc-tag--deal { background: #dcfce7; color: #166534; }
  `]
})
export class ActivityItemComponent implements OnInit {
  @Input({ required: true }) activity!: ActivityResponse;
  @Input() canEdit = true;
  @Input() canDelete = true;

  @Output() edit = new EventEmitter<ActivityResponse>();
  @Output() delete = new EventEmitter<ActivityResponse>();
  @Output() activityClick = new EventEmitter<ActivityResponse>();

  private meetingApi = inject(MeetingApiService);
  private toast = inject(ToastService);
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

  /** Shared across all cards: one Calendar sync per 30s, then each card refreshes itself. */
  private static syncShared: Observable<unknown> | null = null;
  private static lastSyncAt = 0;

  ngOnInit() {
    const m = this.activity?.meeting as MeetingResponse | undefined;
    if (this.activity?.activityType !== 'MEETING' || !m?.googleEventId || m.status === 'CANCELLED') return;

    const now = Date.now();
    if (!ActivityItemComponent.syncShared || now - ActivityItemComponent.lastSyncAt > 30000) {
      ActivityItemComponent.lastSyncAt = now;
      // Auto-sync: use cached token only (no popup) to avoid disruptive Google sign-in prompts.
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
    if (!confirm('Cancel this meeting? It will be cancelled in Google Calendar and attendees will be notified.')) return;
    this.meetingBusy.set(true);
    let googleToken: string | undefined;
    try {
      googleToken = await this.authService.getGoogleAccessToken();
    } catch {
      // User cancelled popup — proceed without token; backend uses stored token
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
        (event.target as HTMLElement).closest('select')) {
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

  isLongBody(): boolean {
    return (this.activity.body?.length || 0) > 180;
  }

  hasSpecificDetails(): boolean {
    return !!(
      (this.activity.activityType === 'CALL' && (this.activity.direction || this.activity.outcome || this.activity.durationSeconds)) ||
      (this.activity.activityType === 'TASK' && (this.activity.status || this.activity.priority)) ||
      (this.activity.activityType === 'EMAIL' && this.activity.emailTo) ||
      (this.activity.activityType === 'MEETING' && this.activity.meeting)
    );
  }

  formatDuration(seconds: number): string {
    const mins = Math.round(seconds / 60);
    return `${mins} min${mins === 1 ? '' : 's'}`;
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
    const now = new Date();
    const isToday = date.toDateString() === now.toDateString();
    
    if (isToday) {
      return `Today, ${date.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}`;
    }
    
    const yesterday = new Date();
    yesterday.setDate(now.getDate() - 1);
    if (date.toDateString() === yesterday.toDateString()) {
      return `Yesterday, ${date.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}`;
    }

    return date.toLocaleDateString([], { month: 'short', day: 'numeric', year: 'numeric', hour: 'numeric', minute: '2-digit' });
  }

  isEdited(): boolean {
    if (!this.activity.updatedAt) return false;
    const created = this.activity.createdAt || this.activity.activityDate;
    if (!created) return false;
    const updatedTime = parseUtcDate(this.activity.updatedAt)?.getTime() || 0;
    const createdTime = parseUtcDate(created)?.getTime() || 0;
    const diff = Math.abs(updatedTime - createdTime);
    return diff > 5000; // More than 5 seconds difference indicates manual edit
  }

  getAssocLink(assoc: { toObjectType: string; toRecordId: string }): string[] {
    const type = assoc.toObjectType.toUpperCase();
    if (type === 'COMPANY') return ['/companies', assoc.toRecordId];
    if (type === 'CONTACT') return ['/contacts', assoc.toRecordId];
    if (type === 'DEAL') return ['/deals', assoc.toRecordId];
    return ['/'];
  }
}
