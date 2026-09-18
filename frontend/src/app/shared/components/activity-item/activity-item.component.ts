import { Component, Input, Output, EventEmitter, signal } from '@angular/core';
import { CommonModule, DatePipe } from '@angular/common';
import { RouterModule } from '@angular/router';
import { ActivityResponse, ActivityType } from '../../../core/services/api/activity-api.service';
import { parseUtcDate } from '../../utils/date.utils';

@Component({
  selector: 'crm-activity-item',
  standalone: true,
  imports: [CommonModule, RouterModule],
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
              {{ activity.subject || ('Logged ' + (activity.activityType | titlecase)) }}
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

            <div class="activity-menu-wrapper" *ngIf="canEdit || canDelete">
              <button type="button" class="btn-menu-trigger" (click)="toggleMenu($event)">•••</button>
              
              <div class="activity-dropdown-menu" *ngIf="showMenu()" (click)="$event.stopPropagation()">
                <button *ngIf="canEdit" type="button" class="menu-action-item" (click)="onEdit()">
                  <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"></path><path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z"></path></svg>
                  Edit
                </button>
                <button *ngIf="canDelete" type="button" class="menu-action-item menu-action-danger" (click)="onDelete()">
                  <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="3 6 5 6 21 6"></polyline><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"></path></svg>
                  Delete
                </button>
              </div>
            </div>
          </div>
        </div>

        <!-- Call / Task / Email Specific Badges -->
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
    .chip-email { background: #f5f3ff; color: #6d28d9; }
    .chip-priority { background: #fef2f2; color: #b91c1c; }
    .chip-neutral { background: #f1f5f9; color: var(--text-secondary); }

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
export class ActivityItemComponent {
  @Input({ required: true }) activity!: ActivityResponse;
  @Input() canEdit = true;
  @Input() canDelete = true;

  @Output() edit = new EventEmitter<ActivityResponse>();
  @Output() delete = new EventEmitter<ActivityResponse>();
  @Output() activityClick = new EventEmitter<ActivityResponse>();

  expanded = signal(false);
  showMenu = signal(false);

  onCardClick(event: MouseEvent) {
    if ((event.target as HTMLElement).closest('.btn-menu-trigger') ||
        (event.target as HTMLElement).closest('.activity-dropdown-menu') ||
        (event.target as HTMLElement).closest('a')) {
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
    this.edit.emit(this.activity);
  }

  onDelete() {
    this.showMenu.set(false);
    this.delete.emit(this.activity);
  }

  isLongBody(): boolean {
    return (this.activity.body?.length || 0) > 180;
  }

  hasSpecificDetails(): boolean {
    return !!(
      (this.activity.activityType === 'CALL' && (this.activity.direction || this.activity.outcome || this.activity.durationSeconds)) ||
      (this.activity.activityType === 'TASK' && (this.activity.status || this.activity.priority)) ||
      (this.activity.activityType === 'EMAIL' && this.activity.emailTo)
    );
  }

  formatDuration(seconds: number): string {
    const mins = Math.round(seconds / 60);
    return `${mins} min${mins === 1 ? '' : 's'}`;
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
