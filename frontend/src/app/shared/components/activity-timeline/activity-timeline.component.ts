import { Component, Input, OnInit, OnChanges, SimpleChanges, inject, signal, computed } from '@angular/core';
import { CommonModule } from '@angular/common';
import { ActivityApiService, ActivityResponse, ActivityType } from '../../../core/services/api/activity-api.service';
import { ObjectType } from '../../../core/services/api/association-api.service';
import { ActivityComposerComponent } from '../activity-composer/activity-composer.component';
import { ActivityItemComponent } from '../activity-item/activity-item.component';
import { ConfirmationDialogComponent } from '../confirmation-dialog/confirmation-dialog.component';
import { LoadingStateComponent } from '../states/states.component';
import { ToastService } from '../../../core/services/toast.service';
import { RbacService } from '../../../core/auth/rbac.service';

@Component({
  selector: 'crm-activity-timeline',
  standalone: true,
  imports: [
    CommonModule,
    ActivityComposerComponent,
    ActivityItemComponent,
    ConfirmationDialogComponent,
    LoadingStateComponent
  ],
  template: `
    <div class="timeline-container">
      <!-- Section Header with Filter Tabs and Log Activity Button -->
      <div class="timeline-header">
        <div class="activity-tabs">
          <button 
            class="activity-tab" 
            [class.active]="selectedTab() === 'ALL'" 
            (click)="setTab('ALL')">
            All ({{ allActivities().length }})
          </button>
          <button 
            class="activity-tab" 
            [class.active]="selectedTab() === 'NOTE'" 
            (click)="setTab('NOTE')">
            Notes ({{ getCountForType('NOTE') }})
          </button>
          <button 
            class="activity-tab" 
            [class.active]="selectedTab() === 'CALL'" 
            (click)="setTab('CALL')">
            Calls ({{ getCountForType('CALL') }})
          </button>
          <button 
            class="activity-tab" 
            [class.active]="selectedTab() === 'TASK'" 
            (click)="setTab('TASK')">
            Tasks ({{ getCountForType('TASK') }})
          </button>
          <button 
            class="activity-tab" 
            [class.active]="selectedTab() === 'EMAIL'" 
            (click)="setTab('EMAIL')">
            Emails ({{ getCountForType('EMAIL') }})
          </button>
        </div>

        <button 
          *ngIf="canCreate" 
          class="btn btn-primary btn-sm" 
          (click)="openComposer()">
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" style="margin-right: 4px;"><line x1="12" y1="5" x2="12" y2="19"></line><line x1="5" y1="12" x2="19" y2="12"></line></svg>
          Log Activity
        </button>
      </div>

      <!-- Activity Composer Floating Modal (Add mode) -->
      <div *ngIf="showComposer()" class="modal-backdrop" (click)="closeComposer()">
        <div class="modal-box activity-composer-modal" (click)="$event.stopPropagation()">
          <crm-activity-composer 
            [entityType]="entityType" 
            [entityId]="entityId"
            [entityDisplayName]="entityDisplayName"
            (saved)="onActivityCreated($event)"
            (cancelled)="closeComposer()">
          </crm-activity-composer>
        </div>
      </div>

      <!-- Activity Composer Floating Modal (Edit mode) -->
      <div *ngIf="activityToEdit()" class="modal-backdrop" (click)="closeEdit()">
        <div class="modal-box activity-composer-modal" (click)="$event.stopPropagation()">
          <crm-activity-composer 
            [entityType]="entityType" 
            [entityId]="entityId"
            [entityDisplayName]="entityDisplayName"
            [editActivity]="activityToEdit()!"
            (saved)="onActivityUpdated($event)"
            (cancelled)="closeEdit()">
          </crm-activity-composer>
        </div>
      </div>

      <!-- Loading State -->
      <div *ngIf="loading()" style="padding: 32px 0;">
        <crm-loading-state></crm-loading-state>
      </div>

      <!-- Empty State -->
      <div 
        *ngIf="!loading() && filteredActivities().length === 0" 
        class="timeline-empty-state">
        <div class="empty-icon">
          <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="10"></circle><line x1="12" y1="8" x2="12" y2="12"></line><line x1="12" y1="16" x2="12.01" y2="16"></line></svg>
        </div>
        <p class="empty-title">No {{ selectedTab() === 'ALL' ? 'activities' : selectedTab().toLowerCase() + 's' }} logged yet</p>
        <p class="empty-subtitle">Log notes, calls, tasks, and emails to keep a full timeline of interactions.</p>
        <button *ngIf="canCreate" class="btn btn-primary btn-sm" (click)="openComposer()" style="margin-top: 12px;">
          Log Activity
        </button>
      </div>

      <!-- Activities List / Timeline -->
      <div *ngIf="!loading() && filteredActivities().length > 0" class="timeline-list">
        <crm-activity-item
          *ngFor="let item of filteredActivities()"
          [activity]="item"
          [canEdit]="canEdit"
          [canDelete]="canDelete"
          (edit)="openEdit($event)"
          (delete)="confirmDelete($event)">
        </crm-activity-item>
      </div>

      <!-- Delete Confirmation Dialog -->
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
    </div>
  `,
  styles: [`
    .activity-composer-modal {
      max-width: 620px;
      width: 100%;
      border-radius: var(--radius-lg);
      overflow: hidden;
      padding: 0;
      background: transparent;
      border: none;
      box-shadow: var(--shadow-lg);
    }

    .timeline-container {
      margin-top: 24px;
      display: flex;
      flex-direction: column;
      gap: 16px;
    }

    .timeline-header {
      display: flex;
      align-items: center;
      justify-content: space-between;
      flex-wrap: wrap;
      gap: 12px;
      border-bottom: 1px solid var(--border);
      padding-bottom: 8px;
    }

    .activity-tabs {
      display: flex;
      gap: 4px;
      flex-wrap: wrap;
    }
    .activity-tab {
      background: none;
      border: none;
      padding: 8px 14px;
      font-size: 13px;
      font-weight: 500;
      color: var(--text-secondary);
      cursor: pointer;
      border-radius: var(--radius-sm);
      transition: all var(--transition);
    }
    .activity-tab:hover {
      background: #f1f5f9;
      color: var(--text-primary);
    }
    .activity-tab.active {
      background: #eff6ff;
      color: var(--primary);
      font-weight: 600;
    }

    .timeline-list {
      display: flex;
      flex-direction: column;
      gap: 12px;
    }

    .timeline-empty-state {
      padding: 40px 24px;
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
      width: 44px;
      height: 44px;
      border-radius: 50%;
      background: #e2e8f0;
      color: var(--text-muted);
      display: flex;
      align-items: center;
      justify-content: center;
      margin-bottom: 12px;
    }
    .empty-title {
      font-weight: 600;
      color: var(--text-primary);
      margin-bottom: 4px;
      font-size: 14px;
    }
    .empty-subtitle {
      color: var(--text-muted);
      font-size: 13px;
      max-width: 360px;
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

  allActivities = signal<ActivityResponse[]>([]);
  selectedTab = signal<string>('ALL');
  loading = signal(false);
  showComposer = signal(false);
  activityToEdit = signal<ActivityResponse | null>(null);
  activityToDelete = signal<ActivityResponse | null>(null);
  deleting = signal(false);

  get canCreate(): boolean {
    return this.rbac.can('activity.create') || this.rbac.isAdmin() || this.rbac.isUser();
  }

  get canEdit(): boolean {
    return this.rbac.can('activity.edit') || this.rbac.isAdmin() || this.rbac.isUser();
  }

  get canDelete(): boolean {
    return this.rbac.can('activity.delete') || this.rbac.isAdmin() || this.rbac.isUser();
  }

  filteredActivities = computed(() => {
    const tab = this.selectedTab();
    const list = this.allActivities();
    if (tab === 'ALL') return list;
    return list.filter(a => a.activityType === tab);
  });

  ngOnInit() {
    this.loadActivities();
  }

  ngOnChanges(changes: SimpleChanges) {
    if ((changes['entityId'] && !changes['entityId'].firstChange) ||
        (changes['entityType'] && !changes['entityType'].firstChange)) {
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
        console.error('Failed to load activities', err);
      }
    });
  }

  setTab(tab: string) {
    this.selectedTab.set(tab);
  }

  getCountForType(type: ActivityType): number {
    return this.allActivities().filter(a => a.activityType === type).length;
  }

  openComposer() {
    this.showComposer.set(true);
  }

  closeComposer() {
    this.showComposer.set(false);
  }

  onActivityCreated(activity: ActivityResponse) {
    this.showComposer.set(false);
    this.allActivities.update(list => [activity, ...list]);
  }

  openEdit(activity: ActivityResponse) {
    this.activityToEdit.set(activity);
  }

  closeEdit() {
    this.activityToEdit.set(null);
  }

  onActivityUpdated(activity: ActivityResponse) {
    this.activityToEdit.set(null);
    this.allActivities.update(list => list.map(a => a.id === activity.id ? activity : a));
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
        this.toast.success('Activity deleted');
        this.deleting.set(false);
        this.activityToDelete.set(null);
        this.allActivities.update(list => list.filter(a => a.id !== act.id));
      },
      error: (err) => {
        this.deleting.set(false);
        this.toast.error(err.error?.error?.message || err.error?.message || 'Failed to delete activity');
      }
    });
  }
}
