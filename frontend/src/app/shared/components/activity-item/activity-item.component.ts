import { Component, Input, Output, EventEmitter, signal } from '@angular/core';
import { CommonModule, DatePipe } from '@angular/common';
import { ActivityResponse, ActivityType } from '../../../core/services/api/activity-api.service';

@Component({
  selector: 'crm-activity-item',
  standalone: true,
  imports: [CommonModule, DatePipe],
  template: `
    <div class="activity-card" [ngClass]="'activity-card--' + activity.activityType.toLowerCase()">
      <!-- Card Left / Icon Header -->
      <div class="activity-icon-container" [ngClass]="'icon-' + activity.activityType.toLowerCase()">
        <!-- NOTE ICON -->
        <svg *ngIf="activity.activityType === 'NOTE'" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
          <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"></path>
          <polyline points="14 2 14 8 20 8"></polyline>
          <line x1="16" y1="13" x2="8" y2="13"></line>
          <line x1="16" y1="17" x2="8" y2="17"></line>
          <polyline points="10 9 9 9 8 9"></polyline>
        </svg>

        <!-- CALL ICON -->
        <svg *ngIf="activity.activityType === 'CALL'" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
          <path d="M22 16.92v3a2 2 0 0 1-2.18 2 19.79 19.79 0 0 1-8.63-3.07 19.5 19.5 0 0 1-6-6 19.79 19.79 0 0 1-3.07-8.67A2 2 0 0 1 4.11 2h3a2 2 0 0 1 2 1.72 12.84 12.84 0 0 0 .7 2.81 2 2 0 0 1-.45 2.11L8.09 9.91a16 16 0 0 0 6 6l1.27-1.27a2 2 0 0 1 2.11-.45 12.84 12.84 0 0 0 2.81.7A2 2 0 0 1 22 16.92z"></path>
        </svg>

        <!-- TASK ICON -->
        <svg *ngIf="activity.activityType === 'TASK'" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
          <polyline points="9 11 12 14 22 4"></polyline>
          <path d="M21 12v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11"></path>
        </svg>

        <!-- EMAIL ICON -->
        <svg *ngIf="activity.activityType === 'EMAIL'" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
          <path d="M4 4h16c1.1 0 2 .9 2 2v12c0 1.1-.9 2-2 2H4c-1.1 0-2-.9-2-2V6c0-1.1.9-2 2-2z"></path>
          <polyline points="22,6 12,13 2,6"></polyline>
        </svg>
      </div>

      <!-- Main Activity Content -->
      <div class="activity-main">
        <div class="activity-header">
          <div class="activity-header-left">
            <span class="activity-type-badge" [ngClass]="'badge-' + activity.activityType.toLowerCase()">
              {{ activity.activityType }}
            </span>
            <span class="activity-subject">{{ activity.subject || ('Logged ' + activity.activityType) }}</span>
          </div>

          <div class="activity-header-right">
            <span class="activity-date" [title]="activity.activityDate | date:'medium'">
              {{ activity.activityDate | date:'MMM d, y, h:mm a' }}
            </span>

            <div class="activity-actions" *ngIf="canEdit || canDelete">
              <button *ngIf="canEdit" class="activity-btn-icon" (click)="onEdit()" title="Edit Activity">
                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"></path><path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z"></path></svg>
              </button>
              <button *ngIf="canDelete" class="activity-btn-icon activity-btn-icon--danger" (click)="onDelete()" title="Delete Activity">
                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="3 6 5 6 21 6"></polyline><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"></path></svg>
              </button>
            </div>
          </div>
        </div>

        <!-- Specific Metadata Badges / Info Row -->
        <div class="activity-meta-row" *ngIf="hasMeta()">
          <!-- CALL METADATA -->
          <ng-container *ngIf="activity.activityType === 'CALL'">
            <span *ngIf="activity.direction" class="meta-tag" [ngClass]="activity.direction === 'OUTBOUND' ? 'tag-outbound' : 'tag-inbound'">
              {{ activity.direction === 'OUTBOUND' ? '↗ Outbound' : '↙ Inbound' }}
            </span>
            <span *ngIf="activity.outcome" class="meta-tag tag-outcome">
              Outcome: <strong>{{ activity.outcome }}</strong>
            </span>
            <span *ngIf="activity.durationSeconds != null && activity.durationSeconds > 0" class="meta-tag tag-duration">
              ⏱ {{ formatDuration(activity.durationSeconds) }}
            </span>
          </ng-container>

          <!-- TASK METADATA -->
          <ng-container *ngIf="activity.activityType === 'TASK'">
            <span *ngIf="activity.status" class="meta-tag" [ngClass]="getTaskStatusClass(activity.status)">
              Status: <strong>{{ activity.status }}</strong>
            </span>
            <span *ngIf="activity.priority" class="meta-tag" [ngClass]="getTaskPriorityClass(activity.priority)">
              Priority: <strong>{{ activity.priority }}</strong>
            </span>
          </ng-container>

          <!-- EMAIL METADATA -->
          <ng-container *ngIf="activity.activityType === 'EMAIL'">
            <span *ngIf="activity.emailFrom" class="meta-tag tag-email-info">
              From: <strong>{{ activity.emailFrom }}</strong>
            </span>
            <span *ngIf="activity.emailTo" class="meta-tag tag-email-info">
              To: <strong>{{ activity.emailTo }}</strong>
            </span>
          </ng-container>
        </div>

        <!-- Activity Body / Notes -->
        <div class="activity-body" *ngIf="activity.body">
          <div [class.body-collapsed]="!expanded() && isLongBody()" class="body-text">
            {{ activity.body }}
          </div>
          <button *ngIf="isLongBody()" class="btn-toggle-expand" (click)="toggleExpanded()">
            {{ expanded() ? 'Show less' : 'Show more...' }}
          </button>
        </div>

        <!-- Card Footer (Author & Associations) -->
        <div class="activity-footer">
          <span class="activity-author" *ngIf="activity.createdByName">
            Logged by <strong>{{ activity.createdByName }}</strong>
          </span>

          <div class="activity-associations" *ngIf="activity.associations && activity.associations.length > 0">
            <span class="assoc-label">Linked to:</span>
            <span *ngFor="let assoc of activity.associations" class="assoc-pill">
              {{ assoc.toObjectType }}: {{ assoc.targetDisplayName || assoc.toRecordId.substring(0, 8) + '...' }}
            </span>
          </div>
        </div>
      </div>
    </div>
  `,
  styles: [`
    .activity-card {
      display: flex;
      gap: 16px;
      padding: 18px;
      background: var(--bg-surface);
      border: 1px solid var(--border);
      border-radius: var(--radius-md);
      transition: box-shadow var(--transition), border-color var(--transition);
      position: relative;
    }
    .activity-card:hover {
      box-shadow: var(--shadow-sm);
      border-color: #cbd5e1;
    }

    .activity-icon-container {
      width: 38px;
      height: 38px;
      border-radius: 50%;
      display: flex;
      align-items: center;
      justify-content: center;
      flex-shrink: 0;
    }
    .icon-note { background: #fef3c7; color: #d97706; }
    .icon-call { background: #dbeafe; color: #2563eb; }
    .icon-task { background: #d1fae5; color: #059669; }
    .icon-email { background: #ede9fe; color: #7c3aed; }

    .activity-main {
      flex: 1;
      min-width: 0;
      display: flex;
      flex-direction: column;
      gap: 8px;
    }

    .activity-header {
      display: flex;
      align-items: flex-start;
      justify-content: space-between;
      gap: 12px;
    }
    .activity-header-left {
      display: flex;
      align-items: center;
      gap: 8px;
      flex-wrap: wrap;
    }
    .activity-type-badge {
      font-size: 11px;
      font-weight: 700;
      letter-spacing: 0.04em;
      padding: 2px 8px;
      border-radius: 4px;
      text-transform: uppercase;
    }
    .badge-note { background: #fef3c7; color: #b45309; }
    .badge-call { background: #eff6ff; color: #1d4ed8; }
    .badge-task { background: #ecfdf5; color: #047857; }
    .badge-email { background: #f5f3ff; color: #6d28d9; }

    .activity-subject {
      font-weight: 600;
      color: var(--text-primary);
      font-size: 14px;
    }

    .activity-header-right {
      display: flex;
      align-items: center;
      gap: 12px;
      flex-shrink: 0;
    }
    .activity-date {
      font-size: 12px;
      color: var(--text-muted);
      white-space: nowrap;
    }

    .activity-actions {
      display: flex;
      gap: 4px;
    }
    .activity-btn-icon {
      background: none;
      border: none;
      padding: 4px;
      color: var(--text-muted);
      cursor: pointer;
      border-radius: 4px;
      display: flex;
      align-items: center;
      justify-content: center;
      transition: color var(--transition), background var(--transition);
    }
    .activity-btn-icon:hover {
      color: var(--text-primary);
      background: var(--bg-surface-hover);
    }
    .activity-btn-icon--danger:hover {
      color: var(--danger);
      background: var(--danger-light);
    }

    .activity-meta-row {
      display: flex;
      flex-wrap: wrap;
      gap: 8px;
      align-items: center;
    }
    .meta-tag {
      font-size: 12px;
      padding: 2px 8px;
      border-radius: 4px;
      background: #f1f5f9;
      color: var(--text-secondary);
    }
    .tag-outbound { background: #eff6ff; color: #1d4ed8; }
    .tag-inbound { background: #f0fdf4; color: #15803d; }
    .tag-outcome { background: #f8fafc; border: 1px solid var(--border); }
    .tag-duration { background: #fefce8; color: #a16207; }
    .tag-email-info { background: #faf5ff; color: #6b21a8; font-size: 11px; }

    .status-open { background: #eff6ff; color: #1d4ed8; }
    .status-completed { background: #ecfdf5; color: #047857; }
    .status-deferred { background: #fef2f2; color: #b91c1c; }
    .priority-high { background: #fef2f2; color: #b91c1c; font-weight: 600; }
    .priority-medium { background: #fffbeb; color: #b45309; }
    .priority-low { background: #f0fdf4; color: #15803d; }

    .activity-body {
      margin-top: 4px;
    }
    .body-text {
      font-size: 13px;
      color: var(--text-secondary);
      line-height: 1.5;
      white-space: pre-wrap;
    }
    .body-collapsed {
      max-height: 48px;
      overflow: hidden;
      display: -webkit-box;
      -webkit-line-clamp: 2;
      -webkit-box-orient: vertical;
    }
    .btn-toggle-expand {
      background: none;
      border: none;
      color: var(--primary);
      font-size: 12px;
      font-weight: 500;
      padding: 2px 0;
      cursor: pointer;
      margin-top: 2px;
    }

    .activity-footer {
      display: flex;
      align-items: center;
      justify-content: space-between;
      flex-wrap: wrap;
      gap: 12px;
      margin-top: 6px;
      padding-top: 8px;
      border-top: 1px dashed var(--border-light);
      font-size: 11px;
      color: var(--text-muted);
    }
    .activity-associations {
      display: flex;
      align-items: center;
      gap: 6px;
      flex-wrap: wrap;
    }
    .assoc-label {
      font-size: 11px;
      color: var(--text-muted);
    }
    .assoc-pill {
      background: #f1f5f9;
      padding: 1px 6px;
      border-radius: 4px;
      font-size: 11px;
      color: var(--text-secondary);
    }
  `]
})
export class ActivityItemComponent {
  @Input({ required: true }) activity!: ActivityResponse;
  @Input() canEdit = true;
  @Input() canDelete = true;

  @Output() edit = new EventEmitter<ActivityResponse>();
  @Output() delete = new EventEmitter<ActivityResponse>();

  expanded = signal(false);

  toggleExpanded() {
    this.expanded.update(v => !v);
  }

  isLongBody(): boolean {
    return !!(this.activity.body && this.activity.body.length > 120);
  }

  hasMeta(): boolean {
    const a = this.activity;
    return !!(
      a.direction || a.outcome || a.durationSeconds ||
      a.status || a.priority || a.emailFrom || a.emailTo
    );
  }

  formatDuration(seconds: number): string {
    const mins = Math.floor(seconds / 60);
    const secs = seconds % 60;
    if (mins > 0 && secs > 0) return `${mins}m ${secs}s`;
    if (mins > 0) return `${mins} min`;
    return `${secs} sec`;
  }

  getTaskStatusClass(status?: string): string {
    switch (status?.toUpperCase()) {
      case 'COMPLETED': return 'status-completed';
      case 'DEFERRED': return 'status-deferred';
      case 'OPEN':
      case 'IN_PROGRESS':
      default: return 'status-open';
    }
  }

  getTaskPriorityClass(priority?: string): string {
    switch (priority?.toUpperCase()) {
      case 'HIGH': return 'priority-high';
      case 'MEDIUM': return 'priority-medium';
      case 'LOW': return 'priority-low';
      default: return '';
    }
  }

  onEdit() {
    this.edit.emit(this.activity);
  }

  onDelete() {
    this.delete.emit(this.activity);
  }
}
