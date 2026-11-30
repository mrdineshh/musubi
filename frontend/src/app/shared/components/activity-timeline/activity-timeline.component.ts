import { Component, Input, OnInit, OnChanges, SimpleChanges, inject, signal, computed } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { FavoritesService } from '../../../core/services/favorites.service';
import { ActivityApiService, ActivityResponse, ActivityType } from '../../../core/services/api/activity-api.service';
import { MeetingResponse } from '../../../core/services/api/meeting-api.service';
import { parseUtcDate } from '../../utils/date.utils';
import { ObjectType } from '../../../core/services/api/association-api.service';
import { ActivityComposerComponent } from '../activity-composer/activity-composer.component';
import { ActivityItemComponent } from '../activity-item/activity-item.component';
import { EmailThreadComponent, ReplyContext } from '../email-thread/email-thread.component';
import { ActivityDetailModalComponent } from '../activity-detail-modal/activity-detail-modal.component';
import { ConfirmationDialogComponent } from '../confirmation-dialog/confirmation-dialog.component';
import { LoadingStateComponent } from '../states/states.component';
import { SelectMenuComponent, SelectMenuOption } from '../select-menu/select-menu.component';
import { DateInputComponent } from '../date-input/date-input.component';
import { ToastService } from '../../../core/services/toast.service';
import { RbacService } from '../../../core/auth/rbac.service';
import { AuthService } from '../../../core/auth/auth.service';
import { pickReplyAddress } from '../../utils/email.utils';
import { LiveUpdatesService, onLiveChanges } from '../../../core/services/live-updates.service';

/** A single item in the rendered timeline: either a standalone activity or an email thread group. */
type TimelineItem =
  | { kind: 'activity'; activity: ActivityResponse; sortDate: number }
  | { kind: 'thread'; gmailThreadId: string; activities: ActivityResponse[]; sortDate: number };

interface TimelineFilter {
  range: 'ANY' | 'TODAY' | '7' | '30' | '90' | 'CUSTOM';
  /** Custom range, as yyyy-mm-dd (inclusive). */
  from: string;
  to: string;
  direction: string;
  outcome: string;
  status: string;
  priority: string;
  meetType: string;
  campaign: '' | 'ONLY' | 'HIDE';
  deleted: '' | 'ONLY' | 'HIDE';
}

const EMPTY_FILTER: TimelineFilter = {
  range: 'ANY', from: '', to: '', direction: '', outcome: '', status: '', priority: '', meetType: '', campaign: '', deleted: ''
};

/** Start and end (epoch ms, local days) of the chosen date range; null for an open end. */
function dateBounds(f: TimelineFilter): [number | null, number | null] {
  const startOfDay = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
  const parseDay = (s: string) => {
    const [y, m, d] = s.slice(0, 10).split('-').map(Number);
    return y && m && d ? new Date(y, m - 1, d) : null;
  };
  switch (f.range) {
    case 'TODAY': return [startOfDay(new Date()), null];
    case '7': case '30': case '90': {
      const d = new Date();
      d.setDate(d.getDate() - (Number(f.range) - 1));
      return [startOfDay(d), null];
    }
    case 'CUSTOM': {
      const from = f.from ? parseDay(f.from) : null;
      const to = f.to ? parseDay(f.to) : null;
      return [from ? from.getTime() : null, to ? startOfDay(to) + 86_400_000 - 1 : null];
    }
    default: return [null, null];
  }
}

/** The user created it, attends or organises the meeting, or is a sender or recipient of the email. */
function involves(a: ActivityResponse, myId: string, myEmail: string): boolean {
  if (myId && a.createdById === myId) return true;
  const m = a.meeting;
  if (m) {
    if (myEmail && (m.organizerEmail || '').toLowerCase() === myEmail) return true;
    if ((m.crmUserAttendees ?? []).some(x => (!!myId && x.crmUserId === myId) || (!!myEmail && (x.email || '').toLowerCase() === myEmail))) return true;
  }
  if (a.activityType === 'EMAIL' && myEmail) {
    const people = [a.emailFrom, a.emailTo, a.emailCc, a.emailBcc].filter(Boolean).join(',').toLowerCase();
    if (people.includes(myEmail)) return true;
  }
  return false;
}

/** Google Meet / in-person / phone / custom, as the meeting form sets it. */
function meetingType(a: ActivityResponse): string {
  const m = a.meeting;
  if (!m) return '';
  return m.locationType || (m.googleMeetUrl ? 'GOOGLE_MEET' : 'PHYSICAL');
}

@Component({
  selector: 'crm-activity-timeline',
  standalone: true,
  imports: [
    CommonModule,
    FormsModule,
    ActivityComposerComponent,
    ActivityItemComponent,
    EmailThreadComponent,
    ActivityDetailModalComponent,
    ConfirmationDialogComponent,
    LoadingStateComponent,
    SelectMenuComponent,
    DateInputComponent
  ],
  template: `
    <div class="workspace-timeline-container">
      
      <!-- ─── TOP CREATION BUTTONS (Note, Call, Task, Meeting, Email) ─── -->
      <div class="activity-creation-bar" *ngIf="effectiveCanCreate">
        <!-- 1. Note Button -->
        <button 
          type="button" 
          class="btn-activity-create btn-activity-create--note" 
          (click)="openComposerWithType('NOTE')">
          <svg class="create-icon" width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2">
            <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"></path>
            <polyline points="14 2 14 8 20 8"></polyline>
            <line x1="16" y1="13" x2="8" y2="13"></line>
            <line x1="16" y1="17" x2="8" y2="17"></line>
          </svg>
          <span class="create-label">Note</span>
        </button>

        <!-- 2. Call Button -->
        <button 
          type="button" 
          class="btn-activity-create btn-activity-create--call" 
          (click)="openComposerWithType('CALL')">
          <svg class="create-icon" width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2">
            <path d="M22 16.92v3a2 2 0 0 1-2.18 2 19.79 19.79 0 0 1-8.63-3.07 19.5 19.5 0 0 1-6-6 19.79 19.79 0 0 1-3.07-8.67A2 2 0 0 1 4.11 2h3a2 2 0 0 1 2 1.72 12.84 12.84 0 0 0 .7 2.81 2 2 0 0 1-.45 2.11L8.09 9.91a16 16 0 0 0 6 6l1.27-1.27a2 2 0 0 1 2.11-.45 12.84 12.84 0 0 0 2.81.7A2 2 0 0 1 22 16.92z"></path>
          </svg>
          <span class="create-label">Call</span>
        </button>

        <!-- 3. Task Button -->
        <button 
          type="button" 
          class="btn-activity-create btn-activity-create--task" 
          (click)="openComposerWithType('TASK')">
          <svg class="create-icon" width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2">
            <polyline points="9 11 12 14 22 4"></polyline>
            <path d="M21 12v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11"></path>
          </svg>
          <span class="create-label">Task</span>
        </button>

        <!-- 4. Meeting Button -->
        <button 
          type="button" 
          class="btn-activity-create btn-activity-create--meeting" 
          (click)="openComposerWithType('MEETING')">
          <svg class="create-icon" width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2">
            <rect x="3" y="4" width="18" height="18" rx="2" ry="2"></rect>
            <line x1="16" y1="2" x2="16" y2="6"></line>
            <line x1="8" y1="2" x2="8" y2="6"></line>
            <line x1="3" y1="10" x2="21" y2="10"></line>
          </svg>
          <span class="create-label">Meeting</span>
        </button>

        <!-- 5. Email Button -->
        <button 
          type="button" 
          class="btn-activity-create btn-activity-create--email" 
          (click)="openComposerWithType('EMAIL')">
          <svg class="create-icon" width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2">
            <path d="M4 4h16c1.1 0 2 .9 2 2v12c0 1.1-.9 2-2 2H4c-1.1 0-2-.9-2-2V6c0-1.1.9-2 2-2z"></path>
            <polyline points="22,6 12,13 2,6"></polyline>
          </svg>
          <span class="create-label">Email</span>
        </button>
      </div>

      <!-- ─── TOP FILTER TABS (All, Notes, Calls, Tasks, Meetings, Emails) ── -->
      <div class="activity-tabs-header">
        <div class="activity-top-nav">
          <!-- All -->
          <button 
            type="button" 
            class="activity-tab-btn" 
            [class.active]="selectedTab() === 'ALL'" 
            (click)="setTab('ALL')">
            <svg class="tab-icon" width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9">
              <path d="M12 2L2 7l10 5 10-5-10-5z"></path>
              <path d="M2 17l10 5 10-5"></path>
              <path d="M2 12l10 5 10-5"></path>
            </svg>
            <span>All</span>
            <span class="tab-badge-count">{{ tabCounts()['ALL'] }}</span>
          </button>
          
          <!-- Notes -->
          <button 
            type="button" 
            class="activity-tab-btn" 
            [class.active]="selectedTab() === 'NOTE'" 
            (click)="setTab('NOTE')">
            <svg class="tab-icon" width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9">
              <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"></path>
              <polyline points="14 2 14 8 20 8"></polyline>
              <line x1="16" y1="13" x2="8" y2="13"></line>
              <line x1="16" y1="17" x2="8" y2="17"></line>
            </svg>
            <span>Notes</span>
            <span class="tab-badge-count" *ngIf="isFiltering() || tabCounts()['NOTE'] > 0">{{ tabCounts()['NOTE'] }}</span>
          </button>

          <!-- Calls -->
          <button 
            type="button" 
            class="activity-tab-btn" 
            [class.active]="selectedTab() === 'CALL'" 
            (click)="setTab('CALL')">
            <svg class="tab-icon" width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9">
              <path d="M22 16.92v3a2 2 0 0 1-2.18 2 19.79 19.79 0 0 1-8.63-3.07 19.5 19.5 0 0 1-6-6 19.79 19.79 0 0 1-3.07-8.67A2 2 0 0 1 4.11 2h3a2 2 0 0 1 2 1.72 12.84 12.84 0 0 0 .7 2.81 2 2 0 0 1-.45 2.11L8.09 9.91a16 16 0 0 0 6 6l1.27-1.27a2 2 0 0 1 2.11-.45 12.84 12.84 0 0 0 2.81.7A2 2 0 0 1 22 16.92z"></path>
            </svg>
            <span>Calls</span>
            <span class="tab-badge-count" *ngIf="isFiltering() || tabCounts()['CALL'] > 0">{{ tabCounts()['CALL'] }}</span>
          </button>

          <!-- Tasks -->
          <button 
            type="button" 
            class="activity-tab-btn" 
            [class.active]="selectedTab() === 'TASK'" 
            (click)="setTab('TASK')">
            <svg class="tab-icon" width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9">
              <polyline points="9 11 12 14 22 4"></polyline>
              <path d="M21 12v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11"></path>
            </svg>
            <span>Tasks</span>
            <span class="tab-badge-count" *ngIf="isFiltering() || tabCounts()['TASK'] > 0">{{ tabCounts()['TASK'] }}</span>
          </button>

          <!-- Meetings -->
          <button 
            type="button" 
            class="activity-tab-btn" 
            [class.active]="selectedTab() === 'MEETING'" 
            (click)="setTab('MEETING')">
            <svg class="tab-icon" width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9">
              <rect x="3" y="4" width="18" height="18" rx="2" ry="2"></rect>
              <line x1="16" y1="2" x2="16" y2="6"></line>
              <line x1="8" y1="2" x2="8" y2="6"></line>
              <line x1="3" y1="10" x2="21" y2="10"></line>
            </svg>
            <span>Meetings</span>
            <span class="tab-badge-count" *ngIf="isFiltering() || tabCounts()['MEETING'] > 0">{{ tabCounts()['MEETING'] }}</span>
          </button>

          <!-- Emails -->
          <button 
            type="button" 
            class="activity-tab-btn" 
            [class.active]="selectedTab() === 'EMAIL'" 
            (click)="setTab('EMAIL')">
            <svg class="tab-icon" width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9">
              <path d="M4 4h16c1.1 0 2 .9 2 2v12c0 1.1-.9 2-2 2H4c-1.1 0-2-.9-2-2V6c0-1.1.9-2 2-2z"></path>
              <polyline points="22,6 12,13 2,6"></polyline>
            </svg>
            <span>Emails</span>
            <span class="tab-badge-count" *ngIf="isFiltering() || tabCounts()['EMAIL'] > 0">{{ tabCounts()['EMAIL'] }}</span>
          </button>
        </div>

        <div class="tl-tools">
          <button type="button" class="tl-chip" [class.on]="favOnly()" (click)="favOnly.set(!favOnly())"
                  [attr.aria-pressed]="favOnly()" title="Only the activities you starred">
            <span>{{ favOnly() ? '★' : '☆' }}</span>
            <span>Favourites</span>
          </button>
          <button type="button" class="tl-chip" [class.on]="mineOnly()" (click)="mineOnly.set(!mineOnly())"
                  [attr.aria-pressed]="mineOnly()" title="Only activities you created or take part in (attendee, sender or recipient)">
            <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2"/><circle cx="12" cy="7" r="4"/></svg>
            <span>Mine</span>
          </button>
          <button type="button" class="tl-chip" [class.on]="activeFilterCount() > 0" [class.open]="showFilters()"
                  (click)="showFilters.set(!showFilters())" [attr.aria-expanded]="showFilters()" title="Filter this list">
            <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 5h18l-7 8.5V19l-4 2v-7.5L3 5z"/></svg>
            <span>Filter</span>
            <span class="tl-count" *ngIf="activeFilterCount() > 0">{{ activeFilterCount() }}</span>
          </button>
        </div>
      </div>

      <!-- ─── FILTERS FOR THE SELECTED TAB ───────────────────────────────── -->
      @if (showFilters()) {
        @let f = currentFilter();
        <div class="tl-filters">
          <div class="tl-field">
            <span class="tl-label">{{ selectedTab() === 'TASK' ? 'Due date' : 'Date' }}</span>
            <app-select-menu class="tl-select" [ngModel]="f.range" (ngModelChange)="setFilter('range', $event)" [options]="rangeOptions" [searchable]="false"></app-select-menu>
          </div>
          @if (f.range === 'CUSTOM') {
            <div class="tl-field">
              <span class="tl-label">From</span>
              <crm-date-input class="tl-date" [ngModel]="f.from" (ngModelChange)="setFilter('from', $event || '')" [max]="f.to || null" ariaLabel="From date"></crm-date-input>
            </div>
            <div class="tl-field">
              <span class="tl-label">To</span>
              <crm-date-input class="tl-date" [ngModel]="f.to" (ngModelChange)="setFilter('to', $event || '')" [min]="f.from || null" ariaLabel="To date"></crm-date-input>
            </div>
          }
          @switch (selectedTab()) {
            @case ('CALL') {
              <div class="tl-field">
                <span class="tl-label">Direction</span>
                <app-select-menu class="tl-select" [ngModel]="f.direction" (ngModelChange)="setFilter('direction', $event)" [options]="directionOptions" [searchable]="false"></app-select-menu>
              </div>
              <div class="tl-field">
                <span class="tl-label">Outcome</span>
                <app-select-menu class="tl-select" [ngModel]="f.outcome" (ngModelChange)="setFilter('outcome', $event)" [options]="outcomeOptions" [searchable]="false"></app-select-menu>
              </div>
            }
            @case ('TASK') {
              <div class="tl-field">
                <span class="tl-label">Status</span>
                <app-select-menu class="tl-select" [ngModel]="f.status" (ngModelChange)="setFilter('status', $event)" [options]="statusOptions" [searchable]="false"></app-select-menu>
              </div>
              <div class="tl-field">
                <span class="tl-label">Priority</span>
                <app-select-menu class="tl-select" [ngModel]="f.priority" (ngModelChange)="setFilter('priority', $event)" [options]="priorityOptions" [searchable]="false"></app-select-menu>
              </div>
            }
            @case ('MEETING') {
              <div class="tl-field">
                <span class="tl-label">Type</span>
                <app-select-menu class="tl-select" [ngModel]="f.meetType" (ngModelChange)="setFilter('meetType', $event)" [options]="meetTypeOptions" [searchable]="false"></app-select-menu>
              </div>
            }
            @case ('EMAIL') {
              <div class="tl-field">
                <span class="tl-label">Campaign emails</span>
                <app-select-menu class="tl-select" [ngModel]="f.campaign" (ngModelChange)="setFilter('campaign', $event)" [options]="campaignOptions" [searchable]="false"></app-select-menu>
              </div>
              <div class="tl-field">
                <span class="tl-label">Deleted in Gmail</span>
                <app-select-menu class="tl-select" [ngModel]="f.deleted" (ngModelChange)="setFilter('deleted', $event)" [options]="deletedOptions" [searchable]="false"></app-select-menu>
              </div>
            }
          }
          @if (activeFilterCount() > 0) {
            <button type="button" class="tl-clear" (click)="clearFilters()">Clear</button>
          }
        </div>
      }

      <!-- ─── DOCKED / MODAL: Activity Composer (Add Mode) ──────────────── -->
      <!-- Docked email mode (no backdrop) -->
      <crm-activity-composer 
        *ngIf="showComposer() && composerDefaultType() === 'EMAIL'"
        [entityType]="entityType" 
        [entityId]="entityId"
        [entityDisplayName]="entityDisplayName"
        [defaultType]="'EMAIL'"
        [isDockedMode]="true"
        (saved)="onActivityCreated($event)"
        (cancelled)="closeComposer()">
      </crm-activity-composer>

      <!-- Standard modal mode (Note / Call / Task / Meeting with backdrop) -->
      <div *ngIf="showComposer() && composerDefaultType() !== 'EMAIL'" class="modal-backdrop" (click)="closeComposer()">
        <div class="modal-box activity-composer-modal" (click)="$event.stopPropagation()">
          <crm-activity-composer 
            [entityType]="entityType" 
            [entityId]="entityId"
            [entityDisplayName]="entityDisplayName"
            [defaultType]="composerDefaultType()"
            (saved)="onActivityCreated($event)"
            (cancelled)="closeComposer()"
            (deleted)="onActivityDeleted($event)">
          </crm-activity-composer>
        </div>
      </div>

      <!-- ─── DOCKED / MODAL: Activity Composer (Edit Mode) ───────────────── -->
      <!-- Edit email in docked mode -->
      <crm-activity-composer 
        *ngIf="activityToEdit() && activityToEdit()?.activityType === 'EMAIL'"
        [entityType]="entityType" 
        [entityId]="entityId"
        [entityDisplayName]="entityDisplayName"
        [editActivity]="activityToEdit()!"
        [isDockedMode]="true"
        (saved)="onActivityUpdated($event)"
        (cancelled)="closeEdit()"
        (deleted)="onActivityDeleted($event)">
      </crm-activity-composer>

      <!-- Edit non-email in standard modal -->
      <div *ngIf="activityToEdit() && activityToEdit()?.activityType !== 'EMAIL'" class="modal-backdrop" (click)="closeEdit()">
        <div class="modal-box activity-composer-modal" (click)="$event.stopPropagation()">
          <crm-activity-composer 
            [entityType]="entityType" 
            [entityId]="entityId"
            [entityDisplayName]="entityDisplayName"
            [editActivity]="activityToEdit()!"
            (saved)="onActivityUpdated($event)"
            (cancelled)="closeEdit()"
            (deleted)="onActivityDeleted($event)">
          </crm-activity-composer>
        </div>
      </div>

      <!-- ─── LOADING STATE ──────────────────────────────────────────────── -->
      <div *ngIf="loading()" style="padding: 24px 0;">
        <crm-loading-state></crm-loading-state>
      </div>

      <!-- ─── EMPTY STATE ────────────────────────────────────────────────── -->
      <div 
        *ngIf="!loading() && filteredActivities().length === 0" 
        class="timeline-empty-state">
        <div class="empty-icon">
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="10"></circle><line x1="12" y1="8" x2="12" y2="12"></line><line x1="12" y1="16" x2="12.01" y2="16"></line></svg>
        </div>
        @if (isFiltering()) {
          <p class="empty-title">No {{ selectedTab() === 'ALL' ? 'activities' : selectedTab().toLowerCase() + 's' }} match {{ activeFilterCount() === 0 ? (favOnly() ? 'Favourites' : 'Mine') : 'these filters' }}</p>
          <button type="button" class="tl-clear" (click)="clearFilters(); mineOnly.set(false); favOnly.set(false)">Show everything</button>
        } @else {
          <p class="empty-title">No {{ selectedTab() === 'ALL' ? 'activities' : selectedTab().toLowerCase() + 's' }} logged yet</p>
          <p class="empty-subtitle">Use the buttons above to log notes, record calls, create tasks, schedule meetings, or send emails.</p>
        }
      </div>

      <!-- ─── CONNECTED TIMELINE LIST ────────────────────────────────────── -->
      <div *ngIf="!loading() && filteredActivities().length > 0" class="connected-timeline-list">
        
        <!-- Render timeline items -->
        <ng-container *ngFor="let item of timelineItems(); trackBy: trackItem">
          
          <!-- Case A: Email Thread Group -->
          <crm-email-thread
            *ngIf="item.kind === 'thread'"
            [threadActivities]="item.activities"
            [entityType]="entityType"
            [entityId]="entityId"
            [canReply]="effectiveCanCreate"
            (messageClick)="openDetailModal($event)"
            (threadSynced)="loadActivities()"
            (reply)="openReplyComposer($event)">
          </crm-email-thread>

          <!-- Case B: Standalone Activity (NOTE, CALL, TASK, MEETING, or single EMAIL) -->
          <crm-activity-item
            *ngIf="item.kind === 'activity'"
            [activity]="item.activity"
            [entityType]="entityType"
            [entityId]="entityId"
            (linked)="loadActivities()"
            [canEdit]="effectiveCanEdit"
            [canDelete]="effectiveCanDelete"
            (edit)="openEdit($event)"
            (delete)="confirmDelete($event)"
            (activityClick)="openDetailModal($event)"
            (reply)="openReplyComposer($event)">
          </crm-activity-item>

        </ng-container>

        <!-- Timeline End Footer Indicator -->
        <div class="timeline-end-indicator">
          <div class="timeline-end-line"></div>
          <div class="timeline-end-content">
            <span class="timeline-end-title">No more activities</span>
            <span class="timeline-end-subtitle">You've reached the end of the timeline</span>
          </div>
        </div>
      </div>

      <!-- ─── DELETE CONFIRMATION DIALOG ─────────────────────────────────── -->
      <crm-confirmation-dialog
        *ngIf="activityToDelete()"
        title="Delete Activity"
        [message]="'Are you sure you want to delete this ' + activityToDelete()?.activityType?.toLowerCase() + ' activity? This action cannot be undone.'"
        confirmText="Delete"
        confirmTheme="danger"
        [loading]="deleting()"
        (confirm)="executeDelete()"
        (cancel)="cancelDelete()">
      </crm-confirmation-dialog>

      <!-- ─── FLOATING MODAL: Activity / Email Detail View ────────────────── -->
      <crm-activity-detail-modal
        *ngIf="selectedActivityForDetail()"
        [activity]="selectedActivityForDetail()!"
        [canEdit]="effectiveCanEdit"
        (close)="closeDetailModal()"
        (reply)="onReplyFromDetail($event)"
        (edit)="onEditFromDetail($event)">
      </crm-activity-detail-modal>

      <!-- ─── REPLY COMPOSER (DOCKED POPUP) ──────────────────────────────── -->
      <crm-activity-composer
        *ngIf="replyContext()"
        [entityType]="entityType" 
        [entityId]="entityId"
        [entityDisplayName]="entityDisplayName"
        [defaultType]="'EMAIL'"
        [replyContext]="replyContext()!"
        [isDockedMode]="true"
        (saved)="onReplySent($event)"
        (cancelled)="closeReplyComposer()">
      </crm-activity-composer>
    </div>
  `,
  styles: [`
    .workspace-timeline-container {
      display: flex;
      flex-direction: column;
      gap: 8px;
    }

    /* ─── Activity Tabs Header ─────────────────────────────────────────── */
    .activity-tabs-header {
      display: flex;
      align-items: center;
      justify-content: space-between;
      border-bottom: 1.5px solid var(--border);
      padding-bottom: 0;
      margin-bottom: 5px;
      gap: 4px;
      flex-wrap: nowrap;
      overflow-x: auto;
      scrollbar-width: none;
      -ms-overflow-style: none;
    }

    .activity-tabs-header::-webkit-scrollbar {
      display: none;
    }

    /* Mine / Filter: same height and type size as the tabs beside them. */
    .tl-tools { display: flex; align-items: center; gap: 4px; flex-shrink: 0; padding-bottom: 2px; }
    .tl-chip {
      display: inline-flex; align-items: center; gap: 3.5px; height: 20px; padding: 0 7px; box-sizing: border-box;
      font: inherit; font-size: 9.5px; font-weight: 600; white-space: nowrap; cursor: pointer;
      color: var(--text-secondary); background: var(--bg-surface); border: 1px solid var(--border); border-radius: 999px;
      transition: background .15s ease, border-color .15s ease, color .15s ease;
    }
    .tl-chip:hover { border-color: var(--primary); color: var(--text-primary); }
    .tl-chip.open { border-color: var(--primary); }
    .tl-chip.on { color: var(--brand-text); border-color: var(--primary); background: var(--primary-subtle, var(--bg-surface-subtle)); }
    .tl-chip:focus-visible { outline: 2px solid var(--primary); outline-offset: 1px; }
    .tl-count {
      min-width: 13px; height: 13px; padding: 0 3px; box-sizing: border-box; border-radius: 999px;
      display: inline-flex; align-items: center; justify-content: center;
      font-size: 8px; font-weight: 700; color: var(--text-on-primary); background: var(--primary);
    }
    .tl-filters {
      display: flex; flex-wrap: wrap; align-items: flex-end; gap: 6px 8px; padding: 7px 8px; margin: -2px 0 2px;
      background: var(--bg-surface); border: 1px solid var(--border); border-radius: 6.5px; box-shadow: 0 1px 2px rgba(10, 14, 35, 0.03);
      animation: tl-in .14s ease;
    }
    @keyframes tl-in { from { opacity: 0; transform: translateY(-3px); } }
    .tl-field { display: flex; flex-direction: column; gap: 2.5px; min-width: 0; }
    .tl-label { font-size: 8px; font-weight: 700; letter-spacing: .04em; text-transform: uppercase; color: var(--text-muted); }
    .tl-select { width: 128px; }
    .tl-date { width: 118px; }
    .tl-clear {
      height: 25.5px; padding: 0 6px; border: 0; background: none; cursor: pointer; font: inherit; font-size: 9.5px; font-weight: 600;
      color: var(--brand-text); border-radius: 5px;
    }
    .tl-clear:hover { background: var(--bg-surface-hover); }
    .timeline-empty-state .tl-clear { height: auto; padding: 3px 6px; margin-top: 2px; }
    .activity-top-nav {
      display: flex;
      align-items: center;
      gap: 2px;
      flex-wrap: nowrap;
      flex-shrink: 0;
    }

    .activity-tab-btn {
      display: inline-flex;
      align-items: center;
      gap: 3.5px;
      padding: 3px 6.5px;
      border: none;
      background: none;
      font-size: 10px;
      font-weight: 550;
      color: var(--text-secondary);
      cursor: pointer;
      border-bottom: 2px solid transparent;
      margin-bottom: -1.5px;
      transition: all var(--transition, 0.16s ease);
      border-radius: var(--radius-sm, 4px) var(--radius-sm, 4px) 0 0;
      white-space: nowrap;
    }

    .activity-tab-btn:hover {
      color: var(--primary-900);
      background: var(--primary-50);
    }

    .activity-tab-btn.active {
      color: var(--primary-900);
      font-weight: 650;
      border-bottom-color: var(--primary-700);
    }

    .tab-icon {
      color: currentColor;
      opacity: 0.85;
      flex-shrink: 0;
      width: 11px;
      height: 11px;
    }

    .tab-badge-count {
      background: var(--primary-50);
      color: var(--brand-text);
      font-size: 8.5px;
      font-weight: 650;
      padding: 0 3px;
      border-radius: 9999px;
      border: 1px solid var(--primary-200);
    }

    /* ─── Top Activity Creation Bar (5 Buttons) ────────────────────────── */
    .activity-creation-bar {
      display: grid;
      grid-template-columns: repeat(5, minmax(0, 1fr));
      gap: 8px;
      margin-bottom: 2px;
      padding-top: 2px;
      width: 100%;
    }

    .btn-activity-create {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      gap: 6px;
      height: 30px;
      padding: 0 8px;
      background: var(--bg-surface);
      border: 1px solid var(--border);
      border-radius: var(--radius-sm, 4px);
      font-size: 10.5px;
      font-weight: 600;
      color: var(--text-primary);
      cursor: pointer;
      box-shadow: 0 1px 2px rgba(10, 14, 35, 0.03);
      transition: all var(--transition, 0.16s ease);
      white-space: nowrap;
      user-select: none;
    }

    .btn-activity-create:hover {
      background: var(--primary-50);
      border-color: var(--primary-700);
      color: var(--primary-900);
      box-shadow: 0 1px 3px rgba(10, 14, 35, 0.08);
      transform: translateY(-0.5px);
    }

    .btn-activity-create--note:hover { background: var(--primary-50); border-color: var(--primary); color: var(--text-heading); }
    .btn-activity-create--call:hover { background: var(--primary-50); border-color: var(--primary); color: var(--brand-text); }
    .btn-activity-create--task:hover { background: var(--primary-50); border-color: var(--primary); color: var(--brand-text); }
    .btn-activity-create--meeting:hover { background: var(--primary-50); border-color: var(--primary); color: var(--brand-text); }
    .btn-activity-create--email:hover { background: var(--primary-50); border-color: var(--primary); color: var(--brand-text); }

    .btn-activity-create:active {
      transform: translateY(0.5px);
      box-shadow: none;
    }

    .btn-activity-create:focus-visible {
      outline: 2px solid var(--primary-700);
      outline-offset: 1px;
    }

    .btn-activity-create .create-icon {
      color: var(--primary-700);
      flex-shrink: 0;
      transition: color var(--transition, 0.16s ease);
    }

    .btn-activity-create--call .create-icon { color: var(--brand-text); }
    .btn-activity-create--task .create-icon { color: var(--brand-text); }
    .btn-activity-create--meeting .create-icon { color: var(--brand-text); }
    .btn-activity-create--email .create-icon { color: var(--brand-text); }

    .btn-activity-create .create-label {
      font-size: 10.5px;
      font-weight: 600;
      line-height: 1;
    }

    /* ─── Timeline List ─────────────────────────────────────────────────── */
    .connected-timeline-list {
      display: flex;
      flex-direction: column;
      margin-top: 2px;
      /* The page column hides what overflows on the left, which shaved the rings of the timeline icons. */
      padding: 4px 0 0 6px;
    }

    .timeline-end-indicator {
      display: flex;
      flex-direction: column;
      align-items: center;
      text-align: center;
      padding: 6px 0 2px 0;
      position: relative;
    }
    .timeline-end-line {
      width: 100%;
      height: 1px;
      background: var(--border);
      margin-bottom: -6px;
    }
    .timeline-end-content {
      background: var(--bg-surface-subtle);
      padding: 0 6px;
      display: flex;
      flex-direction: column;
      align-items: center;
      z-index: 1;
    }
    .timeline-end-title {
      font-size: 9px;
      font-weight: 700;
      color: var(--text-secondary);
    }
    .timeline-end-subtitle {
      font-size: 8px;
      color: var(--text-muted);
      margin-top: 1px;
    }

    .timeline-empty-state {
      padding: 12px 10px;
      text-align: center;
      background: var(--bg-surface-subtle);
      border: 1px dashed var(--border);
      border-radius: var(--radius-md);
      display: flex;
      flex-direction: column;
      align-items: center;
      justify-content: center;
    }
    .empty-icon {
      width: 22px;
      height: 22px;
      border-radius: 50%;
      background: var(--border);
      color: var(--text-muted);
      display: flex;
      align-items: center;
      justify-content: center;
      margin-bottom: 4px;
    }
    .empty-title {
      font-weight: 600;
      color: var(--text-primary);
      margin-bottom: 2px;
      font-size: 10px;
    }
    .empty-subtitle {
      color: var(--text-muted);
      font-size: 9px;
      max-width: 240px;
    }

    /* Shrinks to the composer (760px) so the backdrop centres it; the global modal box is a column, which left-aligned it. */
    .activity-composer-modal {
      max-width: min(960px, 95vw);
      width: auto;
      align-items: center;
      max-height: 94vh;
      border-radius: 16px;
      overflow: hidden;
      padding: 0;
      background: transparent;
      border: none;
      box-shadow: 0 25px 60px -15px rgba(10, 14, 35, 0.25);
      display: flex;
      justify-content: center;
    }

    @media (max-width: 768px) {
      .activity-creation-bar {
        grid-template-columns: repeat(auto-fit, minmax(65px, 1fr));
        gap: 4px;
      }
      .btn-activity-create {
        height: 25px;
        padding: 0 4px;
        gap: 4px;
        font-size: 9.5px;
      }
      .btn-activity-create .create-label {
        font-size: 9.5px;
      }
    }
  `]
})
export class ActivityTimelineComponent implements OnInit, OnChanges {
  @Input({ required: true }) entityType!: ObjectType;
  @Input({ required: true }) entityId!: string;
  @Input() entityDisplayName?: string;

  private api = inject(ActivityApiService);
  private toast = inject(ToastService);
  private rbac = inject(RbacService);
  private authService = inject(AuthService);

  activeMainTab = signal<'ACTIVITIES' | 'ASSOCIATIONS'>('ACTIVITIES');
  allActivities = signal<ActivityResponse[]>([]);
  selectedTab = signal<string>('ALL');
  loading = signal(false);
  showComposer = signal(false);
  composerDefaultType = signal<ActivityType>('NOTE');
  activityToEdit = signal<ActivityResponse | null>(null);
  activityToDelete = signal<ActivityResponse | null>(null);
  replyContext = signal<ReplyContext | null>(null);
  selectedActivityForDetail = signal<ActivityResponse | null>(null);
  deleting = signal(false);

  @Input() canCreate = true;
  @Input() canEdit = true;
  @Input() canDelete = true;

  get effectiveCanCreate(): boolean {
    return this.canCreate && this.rbac.can('activity.create');
  }

  get effectiveCanEdit(): boolean {
    return this.canEdit && this.rbac.can('activity.edit');
  }

  get effectiveCanDelete(): boolean {
    return this.canDelete && this.rbac.can('activity.delete');
  }

  // ─── Filters ───────────────────────────────────────────────────────────
  /** Only what the signed-in user created or takes part in. */
  mineOnly = signal(false);
  /** Only starred activities (a thread counts when any of its messages is starred). */
  favOnly = signal(false);
  private favs = inject(FavoritesService);
  showFilters = signal(false);
  /** Each tab keeps its own filters. */
  private filters = signal<Record<string, TimelineFilter>>({});
  currentFilter = computed<TimelineFilter>(() => this.filters()[this.selectedTab()] ?? EMPTY_FILTER);
  activeFilterCount = computed(() => {
    const f = this.currentFilter();
    return (f.range !== 'ANY' ? 1 : 0) + [f.direction, f.outcome, f.status, f.priority, f.meetType, f.campaign, f.deleted].filter(Boolean).length;
  });
  isFiltering = computed(() => this.mineOnly() || this.favOnly() || this.activeFilterCount() > 0);

  readonly rangeOptions: SelectMenuOption[] = [
    { value: 'ANY', label: 'Any time' }, { value: 'TODAY', label: 'Today' }, { value: '7', label: 'Last 7 days' },
    { value: '30', label: 'Last 30 days' }, { value: '90', label: 'Last 90 days' }, { value: 'CUSTOM', label: 'Custom range' }];
  readonly directionOptions: SelectMenuOption[] = [
    { value: '', label: 'Any direction' }, { value: 'OUTBOUND', label: 'Outbound' }, { value: 'INBOUND', label: 'Inbound' }];
  /** The outcomes the call form offers. */
  readonly outcomeOptions: SelectMenuOption[] = [{ value: '', label: 'Any outcome' },
    ...['Connected', 'Left voicemail', 'No answer', 'Busy', 'Wrong number'].map(o => ({ value: o, label: o }))];
  readonly statusOptions: SelectMenuOption[] = [{ value: '', label: 'Any status' },
    { value: 'OPEN', label: 'Open' }, { value: 'IN_PROGRESS', label: 'In progress' }, { value: 'COMPLETED', label: 'Completed' }, { value: 'DEFERRED', label: 'Deferred' }];
  readonly priorityOptions: SelectMenuOption[] = [{ value: '', label: 'Any priority' },
    { value: 'HIGH', label: 'High' }, { value: 'MEDIUM', label: 'Medium' }, { value: 'LOW', label: 'Low' }];
  readonly meetTypeOptions: SelectMenuOption[] = [{ value: '', label: 'Any type' },
    { value: 'GOOGLE_MEET', label: 'Google Meet' }, { value: 'PHYSICAL', label: 'In-person' }, { value: 'PHONE', label: 'Phone' }, { value: 'OTHER', label: 'Custom' }];
  readonly campaignOptions: SelectMenuOption[] = [
    { value: '', label: 'Show all' }, { value: 'ONLY', label: 'Campaign only' }, { value: 'HIDE', label: 'Hide campaign' }];
  readonly deletedOptions: SelectMenuOption[] = [
    { value: '', label: 'Show all' }, { value: 'ONLY', label: 'Deleted only' }, { value: 'HIDE', label: 'Hide deleted' }];

  setFilter<K extends keyof TimelineFilter>(key: K, value: TimelineFilter[K]): void {
    const tab = this.selectedTab();
    this.filters.update(all => ({ ...all, [tab]: { ...(all[tab] ?? EMPTY_FILTER), [key]: value } }));
  }

  clearFilters(): void {
    const tab = this.selectedTab();
    this.filters.update(all => ({ ...all, [tab]: EMPTY_FILTER }));
  }

  /** One tab's activities after its own filters and "Mine". */
  private applyFilters(tab: string): ActivityResponse[] {
    const list = this.allActivities();
    const f = this.filters()[tab] ?? EMPTY_FILTER;
    const mine = this.mineOnly();
    const onlyFav = this.favOnly();
    const starred = this.favs.all();
    const starredThreads = new Set(list.filter(a => a.gmailThreadId && starred.has(a.id)).map(a => a.gmailThreadId!));
    const byType = tab === 'ALL' ? list : list.filter(a => a.activityType === tab);
    if (!mine && !onlyFav && f === EMPTY_FILTER) return byType;

    const me = this.rbac.profile();
    const myId = me?.id ?? '';
    const myEmail = (me?.email || this.authService.user()?.email || '').toLowerCase();
    const [from, to] = dateBounds(f);
    // A reply to a campaign email carries no marker itself: its thread decides.
    const campaignThreads = new Set(list.filter(a => a.campaignId && a.gmailThreadId).map(a => a.gmailThreadId!));
    const isCampaign = (a: ActivityResponse) => !!a.campaignId || (!!a.gmailThreadId && campaignThreads.has(a.gmailThreadId));

    return byType.filter(a => {
      if (mine && !involves(a, myId, myEmail)) return false;
      if (onlyFav && !starred.has(a.id) && !(a.gmailThreadId && starredThreads.has(a.gmailThreadId))) return false;
      if (from !== null || to !== null) {
        const t = parseUtcDate(a.meeting?.startTime || a.activityDate || a.createdAt)?.getTime() ?? 0;
        if (from !== null && t < from) return false;
        if (to !== null && t > to) return false;
      }
      if (f.direction && (a.direction || '').toUpperCase() !== f.direction) return false;
      if (f.outcome && (a.outcome || '') !== f.outcome) return false;
      if (f.status && (a.status || '').toUpperCase() !== f.status) return false;
      if (f.priority && (a.priority || '').toUpperCase() !== f.priority) return false;
      if (f.meetType && meetingType(a) !== f.meetType) return false;
      if (f.campaign === 'ONLY' && !isCampaign(a)) return false;
      if (f.campaign === 'HIDE' && isCampaign(a)) return false;
      if (f.deleted === 'ONLY' && !a.deletedInGmail) return false;
      if (f.deleted === 'HIDE' && a.deletedInGmail) return false;
      return true;
    });
  }

  filteredActivities = computed(() => this.applyFilters(this.selectedTab()));

  /** The number on each tab: what that tab would show with its own filters (and Mine) applied. */
  tabCounts = computed<Record<string, number>>(() => {
    const out: Record<string, number> = {};
    for (const t of ['ALL', 'NOTE', 'CALL', 'TASK', 'MEETING', 'EMAIL']) out[t] = this.applyFilters(t).length;
    return out;
  });

  /**
   * Groups EMAIL activities that share a gmailThreadId into thread groups.
   * All other activities remain as standalone items.
   * The final list is sorted by most-recent-date DESC.
   */
  timelineItems = computed((): TimelineItem[] => {
    const activities = this.filteredActivities();
    const threadMap = new Map<string, ActivityResponse[]>();
    const items: TimelineItem[] = [];

    for (const a of activities) {
      if (a.activityType === 'EMAIL' && a.gmailThreadId) {
        const bucket = threadMap.get(a.gmailThreadId) ?? [];
        bucket.push(a);
        threadMap.set(a.gmailThreadId, bucket);
      } else {
        const sortDate = parseUtcDate(a.activityDate || a.createdAt)?.getTime() || 0;
        items.push({ kind: 'activity', activity: a, sortDate });
      }
    }

    // Convert thread map entries to thread timeline items
    for (const [gmailThreadId, msgs] of threadMap) {
      const latestDate = Math.max(...msgs.map(m =>
        parseUtcDate(m.activityDate || m.createdAt)?.getTime() || 0));
      items.push({ kind: 'thread', gmailThreadId, activities: msgs, sortDate: latestDate });
    }

    return items.sort((a, b) => b.sortDate - a.sortDate);
  });

  private live = inject(LiveUpdatesService);

  constructor() {
    // New notes, calls, meetings and emails (including ones the system logs from Gmail) appear without a refresh.
    onLiveChanges(
      this.live.watch(c => c.kind === 'ACTIVITY' && c.type === this.entityType && c.recordId === this.entityId),
      () => this.loadActivities(true));
  }

  /** Keeps each card (and an expanded email thread) in place when the list is reloaded. */
  trackItem(_: number, item: TimelineItem): string {
    return item.kind === 'thread' ? 'thread:' + item.gmailThreadId : 'activity:' + item.activity.id;
  }

  ngOnInit() {
    this.loadActivities();
  }

  ngOnChanges(changes: SimpleChanges) {
    if (changes['entityId'] && !changes['entityId'].firstChange) {
      this.loadActivities();
    }
  }

  /** @param quiet reload in the background (live update): no spinner, no error toast */
  loadActivities(quiet = false) {
    if (!this.entityId) return;
    if (quiet && this.loading()) return;
    if (!quiet) this.loading.set(true);

    this.api.getActivities(this.entityType, this.entityId).subscribe({
      next: (res) => {
        this.allActivities.set(res.data || []);
        this.loading.set(false);
      },
      error: (err) => {
        this.loading.set(false);
        if (!quiet) this.toast.error(err, 'Failed to load activity timeline.');
      }
    });
  }

  setTab(tab: string) {
    this.selectedTab.set(tab);
  }

  openComposerWithType(type: ActivityType) {
    this.composerDefaultType.set(type);
    this.showComposer.set(true);
  }

  closeComposer() {
    this.showComposer.set(false);
  }

  openEdit(activity: ActivityResponse) {
    if (activity.activityType === 'MEETING') {
      const m = activity.meeting as MeetingResponse | undefined;
      if (m?.status === 'CANCELLED' || m?.outcome === 'CANCELLED') {
        this.toast.error('Cancelled meetings cannot be edited.');
        return;
      }
    }
    this.activityToEdit.set(activity);
  }

  closeEdit() {
    this.activityToEdit.set(null);
  }

  confirmDelete(activity: ActivityResponse) {
    this.activityToDelete.set(activity);
  }

  cancelDelete() {
    this.activityToDelete.set(null);
  }

  executeDelete() {
    const act = this.activityToDelete();
    if (!act) return;

    this.deleting.set(true);
    this.api.delete(act.id).subscribe({
      next: () => {
        this.deleting.set(false);
        this.allActivities.set(this.allActivities().filter(a => a.id !== act.id));
        this.activityToDelete.set(null);
        this.toast.success('Activity deleted successfully.');
      },
      error: (err) => {
        this.deleting.set(false);
        this.toast.error(err, 'Failed to delete activity.');
      }
    });
  }

  onActivityCreated(created: ActivityResponse) {
    this.showComposer.set(false);
    this.allActivities.set([created, ...this.allActivities()]);
    this.toast.success('Activity logged successfully.');
  }

  onActivityUpdated(updated: ActivityResponse) {
    this.activityToEdit.set(null);
    this.allActivities.set(this.allActivities().map(a => a.id === updated.id ? updated : a));
    this.toast.success('Activity updated successfully.');
    if (updated.gmailThreadId) {
      this.loadActivities();
    }
  }

  onActivityDeleted(id: string) {
    this.activityToEdit.set(null);
    this.allActivities.set(this.allActivities().filter(a => a.id !== id));
  }

  openReplyComposer(context: ReplyContext) {
    this.replyContext.set(context);
  }

  closeReplyComposer() {
    this.replyContext.set(null);
  }

  openDetailModal(activity: ActivityResponse) {
    if (activity.activityType === 'NOTE' || activity.activityType === 'CALL' || activity.activityType === 'MEETING' || activity.activityType === 'TASK') {
      this.openEdit(activity);
      return;
    }
    this.selectedActivityForDetail.set(activity);
  }

  closeDetailModal() {
    this.selectedActivityForDetail.set(null);
  }

  onReplyFromDetail(activity: ActivityResponse) {
    this.closeDetailModal();
    if (!activity.gmailThreadId) return;

    // Reply to the other party, decided by address (not by the Sent/Received label).
    const emailTo = pickReplyAddress(activity.emailFrom, activity.emailTo, this.authService.user()?.email);

    let s = (activity.subject || '').trim();
    if (s.includes('Imported via Store in CRM') || s.toLowerCase() === 'email' || s.includes('(No text content)')) {
      s = '';
    }
    const subj = s.startsWith('Re: ') ? s : (s ? `Re: ${s}` : '');

    const participants = new Set<string>();
    const cleanTo = emailTo.toLowerCase();

    if (activity.emailFrom) {
      const email = this.extractPureEmail(activity.emailFrom);
      if (email && email !== cleanTo) participants.add(email);
    }
    if (activity.emailTo) {
      activity.emailTo.split(',').forEach(e => {
        const email = this.extractPureEmail(e);
        if (email && email !== cleanTo) participants.add(email);
      });
    }
    if (activity.emailCc) {
      activity.emailCc.split(',').forEach(e => {
        const email = this.extractPureEmail(e);
        if (email && email !== cleanTo) participants.add(email);
      });
    }

    // Collect thread associations
    const threadAssocs: { objectType: any; recordId: string; name: string; isThreadLocked?: boolean }[] = [];
    const seenAssocKeys = new Set<string>();
    const threadMsgs = this.allActivities().filter(a => a.gmailThreadId === activity.gmailThreadId);
    for (const m of (threadMsgs.length > 0 ? threadMsgs : [activity])) {
      if (m.associations) {
        for (const a of m.associations) {
          const key = `${a.toObjectType}:${a.toRecordId}`;
          if (!seenAssocKeys.has(key)) {
            seenAssocKeys.add(key);
            threadAssocs.push({
              objectType: a.toObjectType,
              recordId: a.toRecordId,
              name: a.targetDisplayName || `${a.toObjectType}`,
              isThreadLocked: true
            });
          }
        }
      }
    }

    this.openReplyComposer({
      gmailThreadId: activity.gmailThreadId,
      replyToGmailMessageId: activity.gmailMessageId || '',
      emailTo,
      emailCc: Array.from(participants).join(', '),
      subject: subj,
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

  onEditFromDetail(activity: ActivityResponse) {
    this.closeDetailModal();
    this.openEdit(activity);
  }

  onReplySent(created: ActivityResponse) {
    this.replyContext.set(null);
    this.allActivities.set([created, ...this.allActivities()]);
    this.toast.success('Reply sent successfully.');
  }
}
