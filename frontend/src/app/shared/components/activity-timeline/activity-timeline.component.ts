import { Component, Input, OnInit, OnChanges, SimpleChanges, inject, signal, computed } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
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
import { ToastService } from '../../../core/services/toast.service';
import { RbacService } from '../../../core/auth/rbac.service';
import { AuthService } from '../../../core/auth/auth.service';
import { pickReplyAddress } from '../../utils/email.utils';
import { NotificationService } from '../../../core/services/notification.service';

/** A single item in the rendered timeline: either a standalone activity or an email thread group. */
type TimelineItem =
  | { kind: 'activity'; activity: ActivityResponse; sortDate: number }
  | { kind: 'thread'; gmailThreadId: string; activities: ActivityResponse[]; sortDate: number };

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
    LoadingStateComponent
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
            <span class="tab-badge-count">{{ allActivities().length }}</span>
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
            <span class="tab-badge-count" *ngIf="getCountForType('NOTE') > 0">{{ getCountForType('NOTE') }}</span>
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
            <span class="tab-badge-count" *ngIf="getCountForType('CALL') > 0">{{ getCountForType('CALL') }}</span>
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
            <span class="tab-badge-count" *ngIf="getCountForType('TASK') > 0">{{ getCountForType('TASK') }}</span>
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
            <span class="tab-badge-count" *ngIf="getCountForType('MEETING') > 0">{{ getCountForType('MEETING') }}</span>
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
            <span class="tab-badge-count" *ngIf="getCountForType('EMAIL') > 0">{{ getCountForType('EMAIL') }}</span>
          </button>
        </div>
      </div>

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
        <p class="empty-title">No {{ selectedTab() === 'ALL' ? 'activities' : selectedTab().toLowerCase() + 's' }} logged yet</p>
        <p class="empty-subtitle">Use the buttons above to log notes, record calls, create tasks, schedule meetings, or send emails.</p>
      </div>

      <!-- ─── CONNECTED TIMELINE LIST ────────────────────────────────────── -->
      <div *ngIf="!loading() && filteredActivities().length > 0" class="connected-timeline-list">
        
        <!-- Render timeline items -->
        <ng-container *ngFor="let item of timelineItems()">
          
          <!-- Case A: Email Thread Group -->
          <crm-email-thread
            *ngIf="item.kind === 'thread'"
            [threadActivities]="item.activities"
            [canReply]="effectiveCanCreate"
            (messageClick)="openDetailModal($event)"
            (threadSynced)="loadActivities()"
            (reply)="openReplyComposer($event)">
          </crm-email-thread>

          <!-- Case B: Standalone Activity (NOTE, CALL, TASK, MEETING, or single EMAIL) -->
          <crm-activity-item
            *ngIf="item.kind === 'activity'"
            [activity]="item.activity"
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
      gap: 6px;
    }

    /* ─── Activity Tabs Header ─────────────────────────────────────────── */
    .activity-tabs-header {
      display: flex;
      align-items: center;
      justify-content: space-between;
      border-bottom: 1.5px solid var(--border, #e2e8e2);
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
      color: var(--text-secondary, #485c50);
      cursor: pointer;
      border-bottom: 2px solid transparent;
      margin-bottom: -1.5px;
      transition: all var(--transition, 0.16s ease);
      border-radius: var(--radius-sm, 4px) var(--radius-sm, 4px) 0 0;
      white-space: nowrap;
    }

    .activity-tab-btn:hover {
      color: var(--green-900, #112e1e);
      background: var(--green-50, #edf6f0);
    }

    .activity-tab-btn.active {
      color: var(--green-900, #112e1e);
      font-weight: 650;
      border-bottom-color: var(--green-700, #1e593a);
    }

    .tab-icon {
      color: currentColor;
      opacity: 0.85;
      flex-shrink: 0;
      width: 11px;
      height: 11px;
    }

    .tab-badge-count {
      background: #edf6f0;
      color: #1e593a;
      font-size: 8.5px;
      font-weight: 650;
      padding: 0 3px;
      border-radius: 9999px;
      border: 1px solid #d4e8db;
    }

    /* ─── Top Activity Creation Bar (5 Buttons) ────────────────────────── */
    .activity-creation-bar {
      display: grid;
      grid-template-columns: repeat(5, minmax(0, 1fr));
      gap: 6px;
      margin-bottom: 2px;
      width: 100%;
    }

    .btn-activity-create {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      gap: 5px;
      height: 27px;
      padding: 0 8px;
      background: var(--bg-surface, #ffffff);
      border: 1px solid var(--border, #e2e8e2);
      border-radius: var(--radius-sm, 4px);
      font-size: 10.5px;
      font-weight: 600;
      color: var(--text-primary, #14251a);
      cursor: pointer;
      box-shadow: 0 1px 2px rgba(18, 38, 26, 0.03);
      transition: all var(--transition, 0.16s ease);
      white-space: nowrap;
      user-select: none;
    }

    .btn-activity-create:hover {
      background: var(--green-50, #edf6f0);
      border-color: var(--green-700, #1e593a);
      color: var(--green-900, #112e1e);
      box-shadow: 0 1px 3px rgba(30, 89, 58, 0.08);
      transform: translateY(-0.5px);
    }

    .btn-activity-create--note:hover { background: #edf6f0; border-color: #1e593a; color: #112e1e; }
    .btn-activity-create--call:hover { background: #e6f6f3; border-color: #0f766e; color: #0b3c37; }
    .btn-activity-create--task:hover { background: #f0f7ea; border-color: #4d7c0f; color: #284407; }
    .btn-activity-create--meeting:hover { background: #edf5ed; border-color: #15803d; color: #0d381b; }
    .btn-activity-create--email:hover { background: #ebf5f8; border-color: #0369a1; color: #0c354f; }

    .btn-activity-create:active {
      transform: translateY(0.5px);
      box-shadow: none;
    }

    .btn-activity-create:focus-visible {
      outline: 2px solid var(--green-700, #1e593a);
      outline-offset: 1px;
    }

    .btn-activity-create .create-icon {
      color: var(--green-700, #1e593a);
      flex-shrink: 0;
      transition: color var(--transition, 0.16s ease);
    }

    .btn-activity-create--call .create-icon { color: #0f766e; }
    .btn-activity-create--task .create-icon { color: #4d7c0f; }
    .btn-activity-create--meeting .create-icon { color: #15803d; }
    .btn-activity-create--email .create-icon { color: #0369a1; }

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
      background: #e2e8f0;
      margin-bottom: -6px;
    }
    .timeline-end-content {
      background: #f8fafc;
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
      background: #f8fafc;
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
      background: #e2e8f0;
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

    .activity-composer-modal {
      max-width: 960px;
      width: 95vw;
      max-height: 94vh;
      border-radius: 16px;
      overflow: hidden;
      padding: 0;
      background: transparent;
      border: none;
      box-shadow: 0 25px 60px -15px rgba(15, 23, 42, 0.25);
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
  private notifService = inject(NotificationService);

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

  filteredActivities = computed(() => {
    const list = this.allActivities();
    const tab = this.selectedTab();
    if (tab === 'ALL') return list;
    return list.filter(a => a.activityType === tab);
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

  ngOnInit() {
    this.loadActivities();
  }

  ngOnChanges(changes: SimpleChanges) {
    if (changes['entityId'] && !changes['entityId'].firstChange) {
      this.loadActivities();
    }
  }

  loadActivities() {
    if (!this.entityId) return;
    this.loading.set(true);

    this.api.getActivities(this.entityType, this.entityId).subscribe({
      next: (res) => {
        this.allActivities.set(res.data || []);
        this.loading.set(false);
      },
      error: (err) => {
        this.loading.set(false);
        this.toast.error('Failed to load activity timeline.');
      }
    });
  }

  getCountForType(type: ActivityType): number {
    return this.allActivities().filter(a => a.activityType === type).length;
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
        this.toast.error(err.error?.message || 'Failed to delete activity.');
      }
    });
  }

  onActivityCreated(created: ActivityResponse) {
    this.showComposer.set(false);
    this.allActivities.set([created, ...this.allActivities()]);
    this.toast.success('Activity logged successfully.');

    // Generate dynamic notification
    const entityLabel = this.entityDisplayName || `${this.entityType}`;
    const mod = this.entityType === 'CONTACT' ? 'CONTACT' : (this.entityType === 'COMPANY' ? 'COMPANY' : (this.entityType === 'DEAL' ? 'DEAL' : 'GENERAL'));

    let title = 'Activity Logged';
    let msg = `New activity recorded on ${entityLabel}`;

    if (created.activityType === 'CALL') {
      title = 'Outbound Call Logged';
      msg = `Call logged with ${entityLabel}`;
    } else if (created.activityType === 'TASK') {
      title = 'Task Created';
      msg = `New task created on ${entityLabel}: ${created.subject || 'Follow up'}`;
    } else if (created.activityType === 'MEETING') {
      title = 'Meeting Scheduled';
      msg = `Meeting scheduled with ${entityLabel}: ${created.meeting?.title || created.subject || 'Meeting'}`;
    } else if (created.activityType === 'NOTE') {
      title = 'Note Added';
      msg = `Note added to ${entityLabel}`;
    } else if (created.activityType === 'EMAIL') {
      title = 'Email Logged';
      msg = `Email recorded with ${entityLabel}`;
    }

    const routeBase = this.entityType === 'CONTACT' ? '/contacts' : (this.entityType === 'COMPANY' ? '/companies' : (this.entityType === 'DEAL' ? '/deals' : '/'));

    this.notifService.addNotification({
      type: created.activityType === 'TASK' ? 'TASK_ASSIGNED' : (created.activityType === 'MEETING' ? 'MEETING_REMINDER' : (created.activityType === 'CALL' ? 'CALL_LOGGED' : 'GENERAL')),
      title,
      message: msg,
      module: mod,
      recordId: this.entityId,
      linkUrl: `${routeBase}/${this.entityId}`,
      priority: created.priority === 'HIGH' ? 'HIGH' : 'NORMAL'
    });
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
