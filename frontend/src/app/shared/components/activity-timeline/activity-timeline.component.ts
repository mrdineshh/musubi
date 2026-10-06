import { Component, Input, OnInit, OnChanges, SimpleChanges, inject, signal, computed } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { ActivityApiService, ActivityResponse, ActivityType } from '../../../core/services/api/activity-api.service';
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
      
      <!-- ─── TOP TABS (Activities / Associations) ────────────────────────── -->
      <div class="center-top-tabs">
        <button 
          type="button" 
          class="center-top-tab" 
          [class.active]="activeMainTab() === 'ACTIVITIES'"
          (click)="activeMainTab.set('ACTIVITIES')">
          Activities
        </button>
      </div>

      <!-- ─── QUICK ACTION BUTTONS BAR ────────────────────────────────────── -->
      <div class="quick-actions-bar" *ngIf="effectiveCanCreate">
        <button type="button" class="quick-action-tile tile-note" (click)="openComposerWithType('NOTE')">
          <div class="quick-action-icon icon-note">
            <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
              <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"></path>
              <polyline points="14 2 14 8 20 8"></polyline>
              <line x1="16" y1="13" x2="8" y2="13"></line>
              <line x1="16" y1="17" x2="8" y2="17"></line>
            </svg>
          </div>
          <span class="quick-action-label">Note</span>
        </button>

        <button type="button" class="quick-action-tile tile-call" (click)="openComposerWithType('CALL')">
          <div class="quick-action-icon icon-call">
            <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
              <path d="M22 16.92v3a2 2 0 0 1-2.18 2 19.79 19.79 0 0 1-8.63-3.07 19.5 19.5 0 0 1-6-6 19.79 19.79 0 0 1-3.07-8.67A2 2 0 0 1 4.11 2h3a2 2 0 0 1 2 1.72 12.84 12.84 0 0 0 .7 2.81 2 2 0 0 1-.45 2.11L8.09 9.91a16 16 0 0 0 6 6l1.27-1.27a2 2 0 0 1 2.11-.45 12.84 12.84 0 0 0 2.81.7A2 2 0 0 1 22 16.92z"></path>
            </svg>
          </div>
          <span class="quick-action-label">Call</span>
        </button>

        <button type="button" class="quick-action-tile tile-task" (click)="openComposerWithType('TASK')">
          <div class="quick-action-icon icon-task">
            <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
              <polyline points="9 11 12 14 22 4"></polyline>
              <path d="M21 12v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11"></path>
            </svg>
          </div>
          <span class="quick-action-label">Task</span>
        </button>

        <button type="button" class="quick-action-tile tile-meeting" (click)="openComposerWithType('MEETING')">
          <div class="quick-action-icon icon-meeting">
            <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
              <rect x="3" y="4" width="18" height="18" rx="2" ry="2"></rect>
              <line x1="16" y1="2" x2="16" y2="6"></line>
              <line x1="8" y1="2" x2="8" y2="6"></line>
              <line x1="3" y1="10" x2="21" y2="10"></line>
            </svg>
          </div>
          <span class="quick-action-label">Meeting</span>
        </button>

        <button type="button" class="quick-action-tile tile-email" (click)="openComposerWithType('EMAIL')">
          <div class="quick-action-icon icon-email">
            <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
              <path d="M4 4h16c1.1 0 2 .9 2 2v12c0 1.1-.9 2-2 2H4c-1.1 0-2-.9-2-2V6c0-1.1.9-2 2-2z"></path>
              <polyline points="22,6 12,13 2,6"></polyline>
            </svg>
          </div>
          <span class="quick-action-label">Email</span>
        </button>
      </div>

      <!-- ─── FILTER TABS ROW ────────────────────────────────────────────── -->
      <div class="filters-and-sort-bar">
        <div class="filter-pills-wrap">
          <button 
            type="button"
            class="filter-pill" 
            [class.active]="selectedTab() === 'ALL'" 
            (click)="setTab('ALL')">
            All ({{ allActivities().length }})
          </button>
          <button 
            type="button"
            class="filter-pill" 
            [class.active]="selectedTab() === 'NOTE'" 
            (click)="setTab('NOTE')">
            Notes ({{ getCountForType('NOTE') }})
          </button>
          <button 
            type="button"
            class="filter-pill" 
            [class.active]="selectedTab() === 'CALL'" 
            (click)="setTab('CALL')">
            Calls ({{ getCountForType('CALL') }})
          </button>
          <button 
            type="button"
            class="filter-pill" 
            [class.active]="selectedTab() === 'TASK'" 
            (click)="setTab('TASK')">
            Tasks ({{ getCountForType('TASK') }})
          </button>
          <button 
            type="button"
            class="filter-pill" 
            [class.active]="selectedTab() === 'MEETING'" 
            (click)="setTab('MEETING')">
            Meetings ({{ getCountForType('MEETING') }})
          </button>
          <button 
            type="button"
            class="filter-pill" 
            [class.active]="selectedTab() === 'EMAIL'" 
            (click)="setTab('EMAIL')">
            Emails ({{ getCountForType('EMAIL') }})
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
        <p class="empty-subtitle">Log notes, calls, tasks, and emails to keep a full timeline of interactions.</p>
        <button *ngIf="effectiveCanCreate" class="btn btn-primary btn-sm" (click)="openComposerWithType('NOTE')" style="margin-top: 8px;">
          Log Activity
        </button>
      </div>

      <!-- ─── CONNECTED TIMELINE LIST ────────────────────────────────────── -->
      <div *ngIf="!loading() && filteredActivities().length > 0" class="connected-timeline-list">

        <ng-container *ngFor="let item of timelineItems()">
          <!-- Email thread conversation box -->
          <crm-email-thread
            *ngIf="item.kind === 'thread'"
            [threadActivities]="item.activities"
            [canReply]="effectiveCanCreate"
            (reply)="openReplyComposer($event)"
            (messageClick)="openDetailModal($event)"
            (threadSynced)="loadActivities()">
          </crm-email-thread>

          <!-- Standalone activity (note, call, task, non-threaded email) -->
          <crm-activity-item
            *ngIf="item.kind === 'activity'"
            [activity]="item.activity"
            [canEdit]="effectiveCanEdit"
            [canDelete]="effectiveCanDelete"
            (activityClick)="openDetailModal($event)"
            (edit)="openEdit($event)"
            (delete)="confirmDelete($event)"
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
      gap: 7px;
    }

    .center-top-tabs {
      display: flex;
      gap: 8px;
      border-bottom: 1.5px solid #e2e8f0;
      padding-bottom: 0;
    }
    .center-top-tab {
      background: none;
      border: none;
      font-size: 11.5px;
      font-weight: 700;
      color: var(--text-muted);
      cursor: pointer;
      padding: 3px 2px;
      position: relative;
      transition: color var(--transition);
    }
    .center-top-tab.active {
      color: var(--primary);
    }
    .center-top-tab.active::after {
      content: '';
      position: absolute;
      bottom: -1.5px;
      left: 0;
      right: 0;
      height: 2px;
      background: var(--primary);
      border-radius: 2px;
    }

    /* ─── Quick Actions Bar ─────────────────────────────────────────────── */
    .quick-actions-bar {
      display: grid;
      grid-template-columns: repeat(5, minmax(0, 1fr));
      gap: 5px;
    }
    .quick-action-tile {
      display: flex;
      align-items: center;
      gap: 5px;
      padding: 4px 7px;
      background: var(--bg-surface);
      border: 1px solid var(--border);
      border-radius: var(--radius-sm);
      cursor: pointer;
      transition: all var(--transition);
      box-shadow: var(--shadow-sm);
      min-width: 0;
    }
    .quick-action-tile:hover {
      border-color: #cbd5e1;
      box-shadow: var(--shadow-md);
      transform: translateY(-1px);
    }
    .quick-action-icon {
      width: 18px;
      height: 18px;
      border-radius: 3px;
      display: flex;
      align-items: center;
      justify-content: center;
      flex-shrink: 0;
      color: #fff;
    }
    .icon-note { background: #2563eb; }
    .icon-call { background: #16a34a; }
    .icon-task { background: #ea580c; }
    .icon-meeting { background: #4f46e5; }
    .icon-email { background: #9333ea; }

    .quick-action-label {
      font-size: 10.5px;
      font-weight: 600;
      color: var(--text-primary);
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
    }

    /* ─── Filter Pills and Sort Bar ─────────────────────────────────────── */
    .filters-and-sort-bar {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 5px;
      flex-wrap: wrap;
      margin-top: 0;
    }
    .filter-pills-wrap {
      display: flex;
      gap: 4px;
      flex-wrap: wrap;
    }
    .filter-pill {
      background: #f1f5f9;
      border: 1px solid transparent;
      padding: 2px 7px;
      font-size: 10px;
      font-weight: 600;
      color: var(--text-secondary);
      cursor: pointer;
      border-radius: 10px;
      transition: all var(--transition);
    }
    .filter-pill:hover {
      background: #e2e8f0;
      color: var(--text-primary);
    }
    .filter-pill.active {
      background: #eff6ff;
      border-color: #bfdbfe;
      color: var(--primary);
      font-weight: 700;
    }

    /* ─── Timeline List ─────────────────────────────────────────────────── */
    .connected-timeline-list {
      display: flex;
      flex-direction: column;
      margin-top: 3px;
    }

    .timeline-end-indicator {
      display: flex;
      flex-direction: column;
      align-items: center;
      text-align: center;
      padding: 10px 0 4px 0;
      position: relative;
    }
    .timeline-end-line {
      width: 100%;
      height: 1px;
      background: #e2e8f0;
      margin-bottom: -8px;
    }
    .timeline-end-content {
      background: #f8fafc;
      padding: 0 8px;
      display: flex;
      flex-direction: column;
      align-items: center;
      z-index: 1;
    }
    .timeline-end-title {
      font-size: 10px;
      font-weight: 700;
      color: var(--text-secondary);
    }
    .timeline-end-subtitle {
      font-size: 9px;
      color: var(--text-muted);
      margin-top: 1px;
    }

    .timeline-empty-state {
      padding: 16px 12px;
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
      width: 28px;
      height: 28px;
      border-radius: 50%;
      background: #e2e8f0;
      color: var(--text-muted);
      display: flex;
      align-items: center;
      justify-content: center;
      margin-bottom: 6px;
    }
    .empty-title {
      font-weight: 600;
      color: var(--text-primary);
      margin-bottom: 2px;
      font-size: 11px;
    }
    .empty-subtitle {
      color: var(--text-muted);
      font-size: 10px;
      max-width: 260px;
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
      .quick-actions-bar {
        grid-template-columns: repeat(2, 1fr);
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

    // Convert thread map entries to thread timeline items
    return items.sort((a, b) => b.sortDate - a.sortDate);
  });

  sortedActivities = computed(() => {
    const list = [...this.filteredActivities()];
    return list.sort((a, b) => {
      const dateA = parseUtcDate(a.activityDate || a.createdAt)?.getTime() || 0;
      const dateB = parseUtcDate(b.activityDate || b.createdAt)?.getTime() || 0;
      return dateB - dateA;
    });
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

    const rawTo = activity.emailDirection === 'RECEIVED'
      ? (activity.emailFrom || '')
      : (activity.emailTo || '');
    const emailTo = this.extractPureEmail(rawTo) || rawTo.trim();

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
    // Add the new reply activity so it appears in the thread immediately
    this.allActivities.set([created, ...this.allActivities()]);
    this.toast.success('Reply sent successfully.');
  }
}
