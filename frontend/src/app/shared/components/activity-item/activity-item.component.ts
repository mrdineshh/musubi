import { Component, Input, Output, EventEmitter, OnInit, signal, inject, HostListener } from '@angular/core';
import { CommonModule, DatePipe } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { RouterModule } from '@angular/router';
import { ActivityResponse, ActivityType, ActivityApiService } from '../../../core/services/api/activity-api.service';
import { MeetingApiService, MeetingResponse } from '../../../core/services/api/meeting-api.service';
import { ToastService } from '../../../core/services/toast.service';
import { ConfirmDialogService } from '../../../core/services/confirm-dialog.service';
import { AuthService } from '../../../core/auth/auth.service';
import { pickReplyAddress } from '../../utils/email.utils';
import { RbacService } from '../../../core/auth/rbac.service';
import { formatCrmDate, formatCrmDateTime, parseUtcDate } from '../../utils/date.utils';
import { Observable, of } from 'rxjs';
import { catchError, shareReplay, switchMap } from 'rxjs/operators';
import { EmailHtmlRendererComponent } from '../email-html-renderer/email-html-renderer.component';
import { ReplyContext } from '../email-thread/email-thread.component';
import { FavoritesService } from '../../../core/services/favorites.service';
import { UserAvatarComponent } from '../user-avatar/user-avatar.component';
import { AddAssociationDialogComponent } from '../associations/add-association-dialog.component';
import { ObjectType } from '../../../core/services/api/association-api.service';

@Component({
  selector: 'crm-activity-item',
  standalone: true,
  imports: [CommonModule, FormsModule, RouterModule, EmailHtmlRendererComponent, UserAvatarComponent, AddAssociationDialogComponent],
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
        [class.ac-card]="activity.activityType !== 'EMAIL'"
        (click)="onCardClick($event)">
        
        <!-- Notes, calls, tasks and meetings: avatar, title, one quiet line of facts; time, star and menu on the right -->
        <ng-container *ngIf="activity.activityType !== 'EMAIL'">
          <div class="ac-head">
            <crm-user-avatar class="ac-avatar" [name]="activity.createdByName" [userId]="activity.createdById" [email]="activity.meeting?.organizerEmail" [size]="28"></crm-user-avatar>
            <div class="ac-who">
              <div class="ac-title">{{ activityTitle() }}</div>
              <div class="ac-meta" *ngIf="metaLine()">{{ metaLine() }}</div>
            </div>
            <div class="ac-right">
              <div class="ac-pop-wrap" *ngIf="attendeeCount() > 0">
                <button type="button" class="ac-pop-btn" [class.open]="openPop() === 'att'" (click)="togglePop('att', $event)">Attendees <span class="ac-caret">▾</span></button>
                <div class="ac-pop" *ngIf="openPop() === 'att'" (click)="$event.stopPropagation()">
                  <div class="ac-pop-title">Attendees</div>
                  <div class="attendee-chips-wrap">
                    <span *ngFor="let att of activity.meeting?.crmContactAttendees" class="att-chip att-chip--contact" [title]="att.email">
                      <a *ngIf="att.contactId" [routerLink]="['/contacts', att.contactId]" class="att-link" (click)="$event.stopPropagation()">{{ att.contactName || att.displayName || att.email }}</a>
                      <span *ngIf="!att.contactId">{{ att.contactName || att.displayName || att.email }}</span>
                    </span>
                    <span *ngFor="let att of activity.meeting?.crmUserAttendees" class="att-chip att-chip--user" [title]="att.email">{{ att.crmUserName || att.displayName || att.email }} (Team)</span>
                    <span *ngFor="let att of activity.meeting?.unknownAttendees" class="att-chip att-chip--external" [title]="att.email">{{ att.displayName || att.email }}</span>
                  </div>
                </div>
              </div>
              <div class="ac-pop-wrap" *ngIf="canLink() || (activity.associations?.length || 0) > 0">
                <button type="button" class="ac-pop-btn" [class.open]="openPop() === 'assoc'" (click)="togglePop('assoc', $event)">Associated <span class="ac-caret">▾</span></button>
                <div class="ac-pop" *ngIf="openPop() === 'assoc'" (click)="$event.stopPropagation()">
                  <div class="ac-pop-title">Associated with</div>
                  <div class="assoc-badges-wrap">
                    <a *ngFor="let assoc of activity.associations" [routerLink]="getAssocLink(assoc)" class="assoc-tag-badge" [ngClass]="'assoc-tag--' + assoc.toObjectType.toLowerCase()" (click)="$event.stopPropagation()">{{ assoc.targetDisplayName || assoc.toObjectType }}</a>
                    <button *ngIf="canLink()" type="button" class="assoc-add-btn" (click)="openLinkDialog($event)">+ Link record</button>
                  </div>
                </div>
              </div>
              <span class="ac-time" *ngIf="activity.activityType !== 'MEETING'">{{ formatActivityDate(activity.activityDate || activity.createdAt) }}</span>
              <button
                *ngIf="activity.activityType === 'MEETING' && activity.meeting?.googleEventId"
                type="button"
                class="btn-meeting-sync"
                title="Pull latest changes from Google Calendar"
                [disabled]="meetingBusy()"
                (click)="onSyncMeeting(activity.meeting!.id); $event.stopPropagation()">
                {{ meetingBusy() ? 'Working…' : 'Sync' }}
              </button>
              <button type="button" class="act-star" [class.on]="fav.isFav(activity.id)" (click)="fav.toggle(activity.id); $event.stopPropagation()" title="Favourite">{{ fav.isFav(activity.id) ? '★' : '☆' }}</button>
              <div class="activity-menu-wrapper" *ngIf="(canEdit || canDelete) && (!isMeeting() || isMeetingHost())">
                <button type="button" class="btn-menu-trigger" (click)="toggleMenu($event)" title="Options">•••</button>
                <div class="activity-dropdown-menu" *ngIf="showMenu()" (click)="$event.stopPropagation()">
                  <button *ngIf="canEdit && (!isMeeting() || (isMeetingHost() && !isMeetingCancelled()))" type="button" class="menu-action-item" (click)="onEdit()">Edit</button>
                  <button *ngIf="canDelete && (!isMeeting() || isMeetingHost())" type="button" class="menu-action-item menu-action-danger" (click)="onDelete()">Delete</button>
                </div>
              </div>
            </div>
          </div>

          <ng-container *ngIf="activity.activityType === 'MEETING' && activity.meeting as m">
            <p class="meeting-description" *ngIf="meetingDescription(m) as d">{{ d }}</p>
            <div class="ac-foot" *ngIf="!isMeetingCancelled() || m.location || m.googleMeetUrl">
              <div class="ac-foot-left">
                <a
                  *ngIf="m.googleMeetUrl && !isMeetingCancelled() && m.outcome !== 'COMPLETED'"
                  [href]="m.googleMeetUrl"
                  target="_blank"
                  rel="noopener noreferrer"
                  class="btn-join-meet"
                  (click)="$event.stopPropagation()">
                  Join Google Meet
                </a>
                <a
                  *ngIf="m.googleMeetUrl && m.outcome === 'COMPLETED'"
                  [href]="m.googleMeetUrl"
                  target="_blank"
                  rel="noopener noreferrer"
                  class="meeting-link"
                  (click)="$event.stopPropagation()">
                  Meeting link
                </a>
                <span *ngIf="!m.googleMeetUrl && m.location" class="meeting-location-text">{{ m.location }}</span>
                <div class="outcome-selector-wrap" *ngIf="!isMeetingCancelled()" (click)="$event.stopPropagation()">
                  <select
                    class="outcome-select-compact"
                    [disabled]="!isMeetingHost()"
                    [title]="!isMeetingHost() ? 'Only the meeting host (' + (m.organizerEmail || 'host') + ') can change the outcome' : 'Change outcome'"
                    [ngModel]="m.outcome"
                    (ngModelChange)="onOutcomeChange(m.id, $event)">
                    <option value="SCHEDULED">Scheduled</option>
                    <option value="COMPLETED">Completed</option>
                    <option value="NO_SHOW">No show</option>
                    <option value="RESCHEDULED">Rescheduled</option>
                  </select>
                </div>
              </div>
              <button
                *ngIf="m.status !== 'CANCELLED' && isMeetingHost() && !isMeetingCancelled()"
                type="button"
                class="btn-meeting-cancel"
                title="Cancel this meeting in CRM and Google Calendar"
                [disabled]="meetingBusy()"
                (click)="onCancelMeeting(m.id); $event.stopPropagation()">
                Cancel meeting
              </button>
            </div>
          </ng-container>
          <div class="ac-foot" *ngIf="activity.activityType === 'TASK' || activity.activityType === 'CALL'">
            <div class="ac-foot-left" (click)="$event.stopPropagation()">
              <select *ngIf="activity.activityType === 'TASK'" class="outcome-select-compact" [disabled]="!canEdit || busy()" title="Change status"
                      [ngModel]="activity.status" (ngModelChange)="onStatusChange($event)">
                <option *ngFor="let o of taskStatusOptions()" [value]="o.value">{{ o.label }}</option>
              </select>
              <select *ngIf="activity.activityType === 'CALL'" class="outcome-select-compact" [disabled]="!canEdit || busy()" title="Change outcome"
                      [ngModel]="activity.outcome" (ngModelChange)="onCallOutcomeChange($event)">
                <option *ngFor="let o of callOutcomeOptions()" [value]="o">{{ o }}</option>
              </select>
            </div>
            <span class="ac-foot-facts">{{ footFacts() }}</span>
          </div>
        </ng-container>

        <!-- Header Row -->
        <div class="activity-header-row" *ngIf="activity.activityType === 'EMAIL'">
          <div class="activity-title-group">
            <div class="title-with-icon">
              <h4 class="activity-subject-text">
                {{ (activity.meeting?.title || activity.subject) || ('Logged ' + (activity.activityType | titlecase)) }}
              </h4>
            </div>
          </div>

          <div class="activity-meta-right">
            <span *ngIf="activity.activityType === 'EMAIL' && activity.campaignId" class="campaign-badge" [title]="'Sent by the campaign ' + (activity.campaignName || '')"><svg width="8" height="8" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M3 11l18-5v12L3 14v-3z"/><path d="M11.6 16.8a3 3 0 1 1-5.8-1.6"/></svg>Campaign</span>
            <span *ngIf="activity.activityType === 'EMAIL' && activity.deletedInGmail" class="deleted-badge" title="The mailbox owner deleted this email in Gmail. The CRM keeps its copy.">Deleted in Gmail</span>

            <!-- Gmail Pill -->
            <span *ngIf="activity.activityType === 'EMAIL' && activity.gmailMessageId" class="gmail-badge" title="Synced from Gmail">
              <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                <path d="M4 4h16c1.1 0 2 .9 2 2v12c0 1.1-.9 2-2 2H4c-1.1 0-2-.9-2-2V6c0-1.1.9-2 2-2z"></path>
                <polyline points="22,6 12,13 2,6"></polyline>
              </svg>
              Gmail
            </span>




            <div class="ac-pop-wrap" *ngIf="canLink() || (activity.associations?.length || 0) > 0">
              <button type="button" class="ac-pop-btn" [class.open]="openPop() === 'assoc'" (click)="togglePop('assoc', $event)">Associated <span class="ac-caret">▾</span></button>
              <div class="ac-pop" *ngIf="openPop() === 'assoc'" (click)="$event.stopPropagation()">
                <div class="ac-pop-title">Associated with</div>
                <div class="assoc-badges-wrap">
                  <a *ngFor="let assoc of activity.associations" [routerLink]="getAssocLink(assoc)" class="assoc-tag-badge" [ngClass]="'assoc-tag--' + assoc.toObjectType.toLowerCase()" (click)="$event.stopPropagation()">{{ assoc.targetDisplayName || assoc.toObjectType }}</a>
                  <button *ngIf="canLink()" type="button" class="assoc-add-btn" (click)="openLinkDialog($event)">+ Link record</button>
                </div>
              </div>
            </div>
            <span class="activity-timestamp">
              {{ formatActivityDate(activity.activityDate || activity.createdAt) }}
            </span>


            <button type="button" class="act-star" [class.on]="fav.isFav(activity.id)" (click)="fav.toggle(activity.id); $event.stopPropagation()" title="Favourite">{{ fav.isFav(activity.id) ? '★' : '☆' }}</button>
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

      </div>
    </div>

    <crm-add-association-dialog
      *ngIf="showLinkDialog()"
      [baseType]="entityType"
      [baseId]="entityId"
      [activityId]="activity.id"
      [linked]="activity.associations || []"
      (saved)="onLinked()"
      (cancel)="showLinkDialog.set(false)">
    </crm-add-association-dialog>
  `,
  styles: [`
    .assoc-add-btn { border: 1px dashed var(--border-dark); background: transparent; color: var(--text-muted); font-size: 8.5px; font-weight: 600; border-radius: 9999px; padding: 1px 6px; cursor: pointer; }
    .assoc-add-btn:hover { background: var(--primary-50); color: var(--brand-text); border-color: var(--primary); }
    .ac-head { display: flex; align-items: flex-start; gap: 8px; }
    .ac-avatar { flex: none; }
    .ac-who { flex: 1; min-width: 0; }
    .ac-title { font-size: 12px; font-weight: 700; color: var(--text-heading); line-height: 1.3; overflow-wrap: anywhere; }
    .ac-meta { margin-top: 1px; font-size: 10px; color: var(--text-secondary); }
    .ac-right { flex: none; display: flex; align-items: center; gap: 4px; }
    .ac-time { font-size: 10px; color: var(--text-muted); white-space: nowrap; }
    .ac-card .activity-text-content, .ac-card .meeting-description, .ac-card .meeting-actions-row, .ac-card .details-toggle-row,
    .ac-card .meeting-attendees-row, .ac-card .associated-chips-footer { margin-left: 36px; }
    .ac-card .activity-text-content { margin-top: 4px; }
    /* meeting buttons: one row, one height, one rhythm: outcome and Cancel on the left, Join at the right end */
    .ac-pop-wrap { position: relative; }
    .ac-pop-btn { background: var(--bg-surface-subtle); border: 1px solid var(--border); border-radius: 6px; height: 24px; padding: 0 9px; font-size: 10px; font-weight: 600; color: var(--text-secondary); cursor: pointer; display: inline-flex; align-items: center; gap: 5px; }
    .ac-pop-btn:hover, .ac-pop-btn.open { color: var(--brand-text); border-color: var(--border-dark); }
    .ac-caret { font-size: 9px; }
    .ac-pop { position: absolute; right: 0; top: calc(100% + 4px); z-index: 40; min-width: 220px; max-width: 320px; padding: 8px 10px; background: var(--bg-surface); border: 1px solid var(--border); border-radius: 8px; box-shadow: var(--shadow-pop); cursor: default; }
    .ac-pop-title { font-size: 9px; font-weight: 700; letter-spacing: 0.04em; text-transform: uppercase; color: var(--text-muted); margin-bottom: 6px; }
    .ac-foot { display: flex; align-items: center; justify-content: space-between; gap: 10px; margin: 8px 0 2px 36px; }
    .ac-foot-left { display: flex; align-items: center; gap: 10px; min-width: 0; }
    .ac-foot-facts { font-size: 10px; color: var(--text-secondary); white-space: nowrap; }
    .meeting-link { font-size: 10.5px; font-weight: 600; color: var(--brand-text); text-decoration: underline; }
    .ac-foot .outcome-select-compact, .ac-foot .btn-meeting-cancel, .ac-foot .btn-join-meet { height: 24px; box-sizing: border-box; font-size: 10px; font-weight: 600; padding: 0 12px; display: inline-flex; align-items: center; }
    .ac-foot .outcome-select-compact { padding: 0 6px; }
    .ac-card .meeting-actions-row { margin-top: 6px; margin-bottom: 4px; display: flex; align-items: center; gap: 8px; flex-wrap: nowrap; }
    .ac-card .meeting-actions-row .outcome-select-compact, .ac-card .meeting-actions-row .btn-meeting-cancel, .ac-card .meeting-actions-row .btn-join-meet,
    .ac-card .ac-right .btn-meeting-sync { height: 24px; box-sizing: border-box; font-size: 10px; font-weight: 600; padding: 0 10px; display: inline-flex; align-items: center; }
    .ac-card .meeting-actions-row .outcome-select-compact { padding: 0 6px; }
    .act-star { background: none; border: 0; padding: 0 3px; font-size: 14px; line-height: 1; color: var(--text-muted); cursor: pointer; }
    .act-star:hover, .act-star.on { color: var(--viz-amber); }
    .details-toggle-row { margin-top: 4px; display: flex; gap: 14px; flex-wrap: wrap; }
    .details-toggle { background: var(--bg-surface-subtle); border: 1px solid var(--border); border-radius: 6px; padding: 2px 8px; font-size: 10px; font-weight: 600; color: var(--text-secondary); cursor: pointer; display: inline-flex; align-items: center; gap: 6px; line-height: 1.5; }
    .details-toggle:hover { color: var(--brand-text); border-color: var(--border-dark); }
    .details-caret { font-size: 8px; margin-left: 2px; }
    .timeline-entry {
      display: flex;
      gap: 9px;
      position: relative;
      padding-bottom: 12px;
    }

    /* Vertical line connecting nodes */
    .timeline-entry::before {
      content: '';
      position: absolute;
      left: 9px;
      top: 19px;
      bottom: 0;
      width: 2px;
      background: var(--border);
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
      border: 1.5px solid var(--bg-surface);
      box-shadow: 0 0 0 1px var(--primary-200), 0 1px 2px rgba(0,0,0,0.05);
      margin-top: 1px;
      transition: all 0.15s ease;
    }
    .node-note { background: var(--border); color: var(--brand-text); box-shadow: 0 0 0 1px var(--primary-200), 0 1px 2px rgba(0,0,0,0.04); }
    .node-call { background: var(--primary-50); color: var(--brand-text); box-shadow: 0 0 0 1px var(--primary-200), 0 1px 2px rgba(0,0,0,0.04); }
    .node-task { background: var(--primary-50); color: var(--brand-text); box-shadow: 0 0 0 1px var(--primary-200), 0 1px 2px rgba(0,0,0,0.04); }
    .node-meeting { background: var(--bg-surface-subtle); color: var(--brand-text); box-shadow: 0 0 0 1px var(--primary-200), 0 1px 2px rgba(0,0,0,0.04); }
    .node-email { background: var(--primary-50); color: var(--brand-text); box-shadow: 0 0 0 1px var(--primary-200), 0 1px 2px rgba(0,0,0,0.04); }

    .activity-card-body {
      flex: 1;
      min-width: 0;
      background: var(--bg-surface);
      border: 1px solid var(--border);
      border-radius: var(--radius-sm, 4px);
      padding: 6px 9px;
      box-shadow: var(--shadow-sm, 0 1px 2px rgba(10, 14, 35, 0.04));
      transition: all var(--transition, 0.16s ease);
      cursor: pointer;
    }
    .activity-card-body:hover {
      border-color: var(--border-dark);
      box-shadow: var(--shadow-md, 0 3px 8px -2px rgba(10, 14, 35, 0.06));
    }

    /* Subtle left accent border for instant visual recognition */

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
    .icon-box--note { background: var(--primary-50); color: var(--brand-text); border: 1px solid var(--primary-200); }
    .icon-box--call { background: var(--primary-50); color: var(--brand-text); border: 1px solid var(--primary-200); }
    .icon-box--task { background: var(--primary-50); color: var(--brand-text); border: 1px solid var(--primary-200); }
    .icon-box--meeting { background: var(--primary-50); color: var(--brand-text); border: 1px solid var(--primary-200); }
    .icon-box--email { background: var(--primary-50); color: var(--brand-text); border: 1px solid var(--primary-200); }

    .activity-subject-text {
      margin: 0;
      font-size: 10.5px;
      font-weight: 650;
      color: var(--text-primary);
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
      background: var(--primary-50);
      color: var(--brand-text);
      border: 1px solid var(--primary-200);
    }
    .direction-sent {
      background: var(--primary-50);
      color: var(--brand-text);
      border-color: var(--primary-200);
    }
    .campaign-badge {
      display: inline-flex; align-items: center; gap: 3px;
      font-size: 9px; font-weight: 700; letter-spacing: 0.02em; padding: 1px 7px; border-radius: 999px; white-space: nowrap;
      color: var(--info); background: var(--info-bg); border: 1px solid var(--info-border);
    }
    .deleted-badge {
      font-size: 9px; font-weight: 700; letter-spacing: 0.02em; padding: 1px 7px; border-radius: 999px; white-space: nowrap;
      color: var(--danger); background: var(--danger-light); border: 1px solid var(--danger-border);
    }
    .direction-received {
      background: var(--primary-50);
      color: var(--brand-text);
      border-color: var(--primary-200);
    }

    .gmail-badge {
      display: inline-flex;
      align-items: center;
      gap: 2px;
      font-size: 8.5px;
      font-weight: 600;
      color: var(--text-secondary);
      background: var(--primary-50);
      border: 1px solid var(--primary-200);
      padding: 1px 4px;
      border-radius: 5px;
      white-space: nowrap;
    }

    .activity-timestamp {
      font-size: 9px;
      color: var(--text-muted);
      white-space: nowrap;
    }
    .activity-author-by {
      color: var(--text-secondary);
      font-weight: 500;
      margin-left: 2px;
    }

    .activity-menu-wrapper {
      position: relative;
    }
    .btn-menu-trigger {
      background: none;
      border: none;
      color: var(--text-muted);
      cursor: pointer;
      font-size: 10px;
      letter-spacing: 1px;
      padding: 1px 3px;
      border-radius: 2px;
      line-height: 1;
      transition: all var(--transition);
    }
    .btn-menu-trigger:hover {
      background: var(--bg-surface-hover);
      color: var(--text-primary);
    }
    .activity-dropdown-menu {
      position: absolute;
      right: 0;
      top: 100%;
      background: var(--bg-surface);
      border: 1px solid var(--border);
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
      color: var(--text-primary);
      border-radius: 5px;
      cursor: pointer;
      text-align: left;
      transition: background var(--transition);
    }
    .menu-action-item:hover {
      background: var(--bg-surface-hover);
    }
    .menu-action-danger {
      color: var(--danger);
    }
    .menu-action-danger:hover {
      background: var(--danger-light);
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
    .chip-call-duration { background: var(--primary-50); color: var(--brand-text); border-color: var(--primary-200); }
    .chip-call-outcome { background: var(--primary-50); color: var(--brand-text); border-color: var(--primary-200); }
    .chip-call-dir { background: var(--bg-surface-subtle); color: var(--brand-text); border-color: var(--primary-200); }
    .chip-task-due { background: var(--warning-bg); color: var(--warning); border-color: var(--warning-border); }
    .chip-task { background: var(--primary-50); color: var(--brand-text); border-color: var(--primary-200); }
    .chip-task-completed { background: var(--primary-50); color: var(--brand-text); border-color: var(--primary-200); }
    .chip-priority-high { background: var(--danger-light); color: var(--danger); border-color: var(--danger-border); }
    .chip-priority-low { background: var(--bg-surface-subtle); color: var(--text-secondary); border-color: var(--primary-200); }
    .chip-meeting-time { background: var(--primary-50); color: var(--brand-text); border-color: var(--primary-200); }
    .chip-neutral { background: var(--border); color: var(--text-secondary); border-color: var(--border-dark); }

    .chip-outcome-scheduled { background: var(--primary-50); color: var(--brand-text); border-color: var(--primary-200); }
    .chip-outcome-completed { background: var(--primary-50); color: var(--brand-text); border-color: var(--primary-200); }
    .chip-outcome-cancelled { background: var(--danger-light); color: var(--danger); border-color: var(--danger-border); }
    .chip-outcome-noshow { background: var(--warning-bg); color: var(--warning); border-color: var(--warning-border); }
    .chip-outcome-rescheduled { background: var(--border); color: var(--text-secondary); border-color: var(--border-dark); }

    /* Call Detail Banner */
    .call-meta-banner {
      background: var(--bg-surface-subtle);
      border: 1px solid var(--primary-200);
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
      color: var(--brand-text);
      font-size: 9px;
    }
    .call-meta-label {
      color: var(--text-muted);
      font-weight: 500;
    }
    .call-meta-val {
      color: var(--brand-text);
      font-weight: 600;
    }

    /* Task Detail Banner */
    .task-meta-banner {
      background: var(--bg-surface-subtle);
      border: 1px solid var(--primary-200);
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
      color: var(--brand-text);
      font-size: 9px;
    }
    .task-meta-label {
      color: var(--text-muted);
      font-weight: 500;
    }
    .task-meta-val {
      color: var(--text-primary);
      font-weight: 600;
    }
    .task-meta-val.status-done {
      color: var(--brand-text);
    }

    /* Email Meta Block */
    .email-meta-block {
      background: var(--bg-surface);
      border: 1px solid var(--primary-200);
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
      color: var(--text-muted);
      min-width: 30px;
    }
    .meta-value {
      color: var(--text-primary);
      font-weight: 500;
    }

    /* Email Body & Actions */
    .email-body-area {
      max-height: 380px;
      overflow: auto;
      margin-top: 3px;
      margin-bottom: 4px;
    }
    .email-actions-footer {
      display: flex;
      align-items: center;
      gap: 4px;
      margin-top: 5px;
      padding-top: 4px;
      border-top: 1px solid var(--border-light);
      flex-wrap: wrap;
    }
    .btn-email-action {
      background: var(--bg-surface);
      border: 1px solid var(--border);
      padding: 2.5px 6px;
      border-radius: var(--radius-sm, 4px);
      font-size: 9.5px;
      font-weight: 550;
      color: var(--text-primary);
      cursor: pointer;
      transition: all var(--transition);
      display: inline-flex;
      align-items: center;
      gap: 3px;
    }
    .btn-email-action:hover {
      background: var(--primary-50);
      color: var(--primary-800);
      border-color: var(--primary-300);
    }

    /* Meeting Specific Styles */
    .meeting-card-details { margin-top: 2px; margin-bottom: 2px; }
    .meeting-description { margin: 2px 0 6px; font-size: 10.5px; line-height: 1.45; color: var(--text-primary); display: -webkit-box; -webkit-line-clamp: 3; -webkit-box-orient: vertical; overflow: hidden; white-space: pre-line; }
    .btn-join-right { margin-left: auto; }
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
      background: var(--gradient-primary);
      color: var(--text-on-primary);
      border-radius: var(--radius-sm, 4px);
      font-size: 9.5px;
      font-weight: 600;
      text-decoration: none;
      transition: background var(--transition);
      box-shadow: 0 1px 2px rgba(4, 40, 77, 0.12);
    }
    .btn-join-meet:hover {
      background: var(--primary-900);
      color: var(--text-on-primary);
    }
    .meeting-location-text {
      font-size: 9.5px;
      color: var(--text-secondary);
      font-weight: 500;
    }
    .btn-meeting-sync, .btn-meeting-cancel {
      font-size: 9px;
      font-weight: 600;
      padding: 2px 5px;
      height: 20px;
      border-radius: var(--radius-sm, 4px);
      cursor: pointer;
      border: 1px solid var(--border);
      background: var(--bg-surface);
      color: var(--text-primary);
      transition: all var(--transition);
    }
    .btn-meeting-cancel { color: var(--danger); border-color: var(--danger-border); }
    .btn-meeting-cancel:hover { background: var(--danger-light); }
    .btn-meeting-sync:hover { background: var(--bg-surface-hover); border-color: var(--border-dark); }
    .btn-meeting-sync:disabled, .btn-meeting-cancel:disabled { opacity: 0.5; cursor: default; }
    .outcome-selector-wrap {
      margin-left: 0;
    }
    .outcome-select-compact {
      font-size: 9px;
      font-weight: 600;
      padding: 1.5px 4px;
      height: 20px;
      border-radius: var(--radius-sm, 4px);
      border: 1px solid var(--border);
      background-color: var(--bg-surface);
      color: var(--text-primary);
      cursor: pointer;
    }

    .meeting-attendees-row {
      display: flex;
      align-items: center;
      gap: 4px;
      flex-wrap: wrap;
      margin-top: 3px;
      padding-top: 3px;
      border-top: 1px dashed var(--border-light);
    }
    .attendees-label {
      font-size: 9px;
      font-weight: 600;
      color: var(--text-muted);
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
      background: var(--primary-50);
      color: var(--brand-text);
      border: 1px solid var(--primary-200);
    }
    .att-chip--contact {
      background: var(--primary-50);
      color: var(--brand-text);
      border: 1px solid var(--primary-200);
    }
    .att-chip--user {
      background: var(--primary-50);
      color: var(--brand-text);
      border: 1px solid var(--primary-200);
    }
    .att-chip--external {
      background: var(--bg-surface-subtle);
      color: var(--text-secondary);
      border: 1px solid var(--border-dark);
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
      color: var(--text-secondary);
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
      color: var(--brand-text);
      font-weight: 600;
      cursor: pointer;
    }

    .associated-chips-footer {
      display: flex;
      align-items: center;
      gap: 4px;
      margin-top: 4px;
      padding-top: 4px;
      border-top: 1px dashed var(--border-light);
      flex-wrap: wrap;
    }
    .assoc-footer-label {
      font-size: 9px;
      color: var(--text-muted);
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
      background: var(--primary-50);
      color: var(--brand-text);
      border: 1px solid var(--primary-200);
      transition: opacity var(--transition);
    }
    .assoc-tag-badge:hover {
      opacity: 0.85;
    }
    .assoc-tag--company { background: var(--primary-50); color: var(--brand-text); }
    .assoc-tag--contact { background: var(--primary-50); color: var(--brand-text); }
    .assoc-tag--deal { background: var(--warning-bg); color: var(--warning); }
  `]
})
export class ActivityItemComponent implements OnInit {
  private activityApi = inject(ActivityApiService);
  busy = signal(false);
  taskStatusOptions(): { value: string; label: string }[] {
    const base = [{ value: 'OPEN', label: 'Open' }, { value: 'IN_PROGRESS', label: 'In progress' }, { value: 'COMPLETED', label: 'Completed' }, { value: 'DEFERRED', label: 'Deferred' }];
    const cur = this.activity.status;
    return cur && !base.some(o => o.value === cur) ? [{ value: cur, label: this.cap(cur) }, ...base] : base;
  }
  callOutcomeOptions(): string[] {
    const base = ['Connected', 'Left voicemail', 'No answer', 'Busy', 'Wrong number'];
    const cur = this.activity.outcome;
    return cur && !base.includes(cur) ? [cur, ...base] : base;
  }
  /** Plain facts at the right end of the footer. */
  footFacts(): string {
    const a = this.activity;
    const parts: string[] = [];
    if (a.activityType === 'TASK') {
      const due = this.getTaskDueDateDisplay();
      if (due) parts.push('Due ' + due);
      if (a.priority && a.priority !== 'NORMAL') parts.push(this.cap(a.priority) + ' priority');
    } else if (a.activityType === 'CALL') {
      if (a.direction) parts.push(a.direction === 'OUTBOUND' ? 'Outbound' : 'Inbound');
      if (a.durationSeconds != null && a.durationSeconds > 0) parts.push(this.formatCallDuration(a.durationSeconds));
    }
    return parts.join(' · ');
  }
  private patch(req: { status?: string; outcome?: string }, apply: () => void) {
    this.busy.set(true);
    this.activityApi.update(this.activity.id, req).subscribe({
      next: () => { apply(); this.busy.set(false); },
      error: (err) => { this.busy.set(false); this.toast.error(err?.error?.error?.message || err?.error?.message || 'Could not update.'); }
    });
  }
  onStatusChange(v: string) { this.patch({ status: v }, () => { this.activity.status = v; }); }
  onCallOutcomeChange(v: string) { this.patch({ outcome: v }, () => { this.activity.outcome = v; }); }

  openPop = signal<'att' | 'assoc' | null>(null);
  togglePop(which: 'att' | 'assoc', event: MouseEvent) { event.stopPropagation(); this.openPop.update(v => (v === which ? null : which)); }
  @HostListener('document:click') closePop() { if (this.openPop()) this.openPop.set(null); }

  initials(name?: string): string {
    const clean = (name || '').replace(/<[^>]+>/g, '').replace(/@.*/, '').trim();
    if (!clean) return '?';
    const parts = clean.split(/[\s._-]+/).filter(Boolean);
    return (parts.length === 1 ? parts[0].charAt(0) : parts[0].charAt(0) + parts[parts.length - 1].charAt(0)).toUpperCase();
  }
  activityTitle(): string {
    const a = this.activity;
    return (a.meeting?.title || a.subject) || ('Logged ' + a.activityType.charAt(0) + a.activityType.slice(1).toLowerCase());
  }
  private cap(v?: string): string { return v ? v.charAt(0).toUpperCase() + v.slice(1).toLowerCase().replace(/_/g, ' ') : ''; }
  /** One quiet line of facts under the title, plain text. */
  metaLine(): string {
    const a = this.activity;
    const parts: string[] = [];
    switch (a.activityType) {
      case 'NOTE':
        if (a.createdByName) parts.push(a.createdByName);
        break;
      case 'CALL':
      case 'TASK':
        if (a.createdByName) parts.push(a.createdByName);
        break;
      case 'MEETING': {
        const m = a.meeting;
        if (m?.startTime) parts.push(this.formatMeetingTime(m.startTime, m.endTime));
        if (this.isMeetingCancelled()) parts.push('Cancelled');
        break;
      }
    }
    return parts.join(' · ');
  }

  readonly fav = inject(FavoritesService);

  /** The meeting's description as plain text (Google Calendar sends HTML), or nothing. */
  meetingDescription(m: { description?: string } | undefined): string {
    const raw = m?.description || '';
    if (!raw) return '';
    const text = raw.replace(/<br\s*\/?>/gi, '\n').replace(/<\/(p|div|li)>/gi, '\n').replace(/<[^>]+>/g, '')
      .replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'")
      .replace(/\n{3,}/g, '\n\n').trim();
    return text;
  }

  attendeesOpen = signal(false);
  assocOpen = signal(false);
  attendeeCount(): number {
    const m = this.activity?.meeting;
    return m ? (m.crmContactAttendees?.length || 0) + (m.crmUserAttendees?.length || 0) + (m.unknownAttendees?.length || 0) : 0;
  }

  @Input({ required: true }) activity!: ActivityResponse;
  /** The record whose timeline this card is shown on. */
  @Input({ required: true }) entityType!: ObjectType;
  @Input({ required: true }) entityId!: string;
  @Input() canEdit = true;
  @Input() canDelete = true;

  @Output() edit = new EventEmitter<ActivityResponse>();
  @Output() delete = new EventEmitter<ActivityResponse>();
  @Output() activityClick = new EventEmitter<ActivityResponse>();
  @Output() reply = new EventEmitter<ReplyContext>();
  @Output() linked = new EventEmitter<void>();

  showLinkDialog = signal(false);

  /** Linking changes the activity: the same people who may edit it. */
  canLink(): boolean {
    return this.canEdit && (!this.isMeeting() || (this.isMeetingHost() && !this.isMeetingCancelled()));
  }

  openLinkDialog(event: MouseEvent): void {
    event.stopPropagation();
    this.openPop.set(null);
    this.showLinkDialog.set(true);
  }

  onLinked(): void {
    this.showLinkDialog.set(false);
    this.linked.emit();
  }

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
    return formatCrmDate(d);
  }

  isTaskCompleted(): boolean {
    if (this.activity.activityType !== 'TASK') return false;
    const status = (this.activity.status || '').toUpperCase();
    return status === 'COMPLETED' || status === 'DONE' || status === 'RESOLVED';
  }

  async onSyncMeeting(meetingId: string) {
    this.meetingBusy.set(true);
    const googleToken = this.authService.getCachedGoogleToken() || undefined;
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
        this.toast.error(err, 'Failed to sync meeting');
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
    const googleToken = this.authService.getCachedGoogleToken() || undefined;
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
        this.toast.error(err, 'Failed to cancel meeting');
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

    // Reply to the other party, decided by address (not by the Sent/Received label).
    const cleanSender = pickReplyAddress(this.activity.emailFrom, this.activity.emailTo, this.authService.user()?.email);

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
      ? formatCrmDateTime(this.activity.activityDate || this.activity.createdAt)
      : '';
    const fromStr = this.activity.emailFrom || '';
    const content = this.activity.bodyHtml || (this.activity.body ? this.activity.body.replace(/\n/g, '<br>') : '');

    let bodyQuote = '';
    if (mode === 'FORWARD') {
      bodyQuote = `<br><div class="gmail_quote">---------- Forwarded message ---------<br>From: ${fromStr}<br>Date: ${dateStr}<br>Subject: ${this.activity.subject || ''}<br>To: ${this.activity.emailTo || ''}<br><br>${content}</div>`;
    } else {
      bodyQuote = `<br><div class="gmail_quote">On ${dateStr}, &lt;${fromStr}&gt; wrote:<br><blockquote style="margin: 0 0 0 0.8ex; border-left: 1px var(--border-dark) solid; padding-left: 1ex; color: var(--text-secondary);">${content}</blockquote></div>`;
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
        this.toast.error(err, 'Failed to update meeting outcome');
      }
    });
  }

  formatActivityDate(dateStr?: string): string {
    if (!dateStr) return '';
    return formatCrmDateTime(dateStr, '');
  }

  getAssocLink(assoc: { toObjectType: string; toRecordId: string }): string[] {
    const type = assoc.toObjectType.toUpperCase();
    if (type === 'COMPANY') return ['/companies', assoc.toRecordId];
    if (type === 'CONTACT') return ['/contacts', assoc.toRecordId];
    if (type === 'DEAL') return ['/deals', assoc.toRecordId];
    return ['/'];
  }
}
