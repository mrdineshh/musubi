import { Component, Input, Output, EventEmitter, signal, computed, inject } from '@angular/core';
import { CommonModule } from '@angular/common';
import { RouterModule } from '@angular/router';
import { DomSanitizer, SafeHtml } from '@angular/platform-browser';
import { ActivityResponse } from '../../../core/services/api/activity-api.service';
import { ObjectType } from '../../../core/services/api/association-api.service';
import { CommunicationApiService } from '../../../core/services/api/communication-api.service';
import { AuthService } from '../../../core/auth/auth.service';
import { ToastService } from '../../../core/services/toast.service';
import { parseUtcDate } from '../../utils/date.utils';
import { EmailHtmlRendererComponent } from '../email-html-renderer/email-html-renderer.component';

export interface ReplyContext {
  gmailThreadId: string;
  replyToGmailMessageId: string;
  emailTo: string;
  emailCc?: string;
  subject: string;
  bodyQuote?: string;
  replyMode?: 'REPLY' | 'REPLY_ALL' | 'FORWARD';
  threadAssociations?: {
    objectType: ObjectType;
    recordId: string;
    name: string;
    isThreadLocked?: boolean;
  }[];
}

@Component({
  selector: 'crm-email-thread',
  standalone: true,
  imports: [CommonModule, RouterModule, EmailHtmlRendererComponent],
  template: `
    <div class="timeline-entry">
      <!-- Connected Timeline Node (Purple Circle on vertical spine) -->
      <div class="timeline-node node-email">
        <svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2">
          <path d="M4 4h16c1.1 0 2 .9 2 2v12c0 1.1-.9 2-2 2H4c-1.1 0-2-.9-2-2V6c0-1.1.9-2 2-2z"></path>
          <polyline points="22,6 12,13 2,6"></polyline>
        </svg>
      </div>

      <!-- Activity Email Card -->
      <div class="activity-card-body email-card-body" (click)="onCardClick($event)">
        
        <!-- Thread Main Header Row -->
        <div class="email-header-row">
          <div class="email-header-left">
            <div class="email-icon-badge">
              <svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                <path d="M4 4h16c1.1 0 2 .9 2 2v12c0 1.1-.9 2-2 2H4c-1.1 0-2-.9-2-2V6c0-1.1.9-2 2-2z"></path>
                <polyline points="22,6 12,13 2,6"></polyline>
              </svg>
            </div>
            <h4 class="email-subject-title">{{ subject() }}</h4>
            <button
              *ngIf="sortedMessages().length > 1"
              type="button"
              class="thread-count-pill"
              (click)="toggleAllHistory($event)"
              title="Toggle all earlier messages">
              {{ sortedMessages().length }} messages {{ allHistoryExpanded() ? '▲' : '▼' }}
            </button>
          </div>

          <div class="email-header-right">
            <!-- Sent / Received Direction Pill (Latest) -->
            <span
              class="direction-badge"
              [class.direction-sent]="latestMsg()?.emailDirection === 'SENT'"
              [class.direction-received]="latestMsg()?.emailDirection === 'RECEIVED'">
              {{ latestMsg()?.emailDirection === 'SENT' ? 'Sent' : 'Received' }}
            </span>

            <!-- Gmail Pill -->
            <button
              *ngIf="gmailThreadId()"
              type="button"
              class="gmail-badge"
              (click)="openInGmail($event)"
              title="Open thread in Gmail">
              <svg width="9" height="9" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                <path d="M4 4h16c1.1 0 2 .9 2 2v12c0 1.1-.9 2-2 2H4c-1.1 0-2-.9-2-2V6c0-1.1.9-2 2-2z"></path>
                <polyline points="22,6 12,13 2,6"></polyline>
              </svg>
              Gmail
            </button>

            <!-- Timestamp -->
            <span class="email-time-text">{{ formatDate(latestMsg()?.activityDate || latestMsg()?.createdAt) }}</span>

            <!-- Three Dots Action Menu -->
            <div class="email-menu-wrapper">
              <button type="button" class="btn-menu-trigger" (click)="toggleMenu($event)" title="More options">•••</button>
              
              <div class="email-dropdown-menu" *ngIf="showMenu()" (click)="$event.stopPropagation()">
                <button *ngIf="gmailThreadId()" type="button" class="menu-action-item" [disabled]="syncing()" (click)="syncThread($event)">
                  <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" [class.spin]="syncing()">
                    <path d="M21.5 2v6h-6M2.5 22v-6h6M2 11.5a10 10 0 0 1 18.8-4.3M22 12.5a10 10 0 0 1-18.8 4.2"/>
                  </svg>
                  {{ syncing() ? 'Syncing...' : 'Sync with Gmail' }}
                </button>
                <button *ngIf="gmailThreadId()" type="button" class="menu-action-item" (click)="openInGmail($event)">
                  <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                    <path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6"></path>
                    <polyline points="15 3 21 3 21 9"></polyline>
                    <line x1="10" y1="14" x2="21" y2="3"></line>
                  </svg>
                  Open in Gmail
                </button>
                <button type="button" class="menu-action-item" (click)="onMessageClick(latestMsg()); showMenu.set(false);">
                  <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                    <circle cx="12" cy="12" r="10"></circle>
                    <line x1="12" y1="16" x2="12" y2="12"></line>
                    <line x1="12" y1="8" x2="12.01" y2="8"></line>
                  </svg>
                  View details
                </button>
              </div>
            </div>
          </div>
        </div>

        <!-- ─── THREAD MESSAGES LIST ──────────────────────────────────────── -->
        <div class="thread-messages-list">
          <div
            *ngFor="let msg of sortedMessages(); let i = index; let last = last"
            class="thread-message-card"
            [class.thread-message-latest]="last"
            [class.thread-message-earlier]="!last">

            <!-- Earlier message collapsed preview row -->
            <div
              *ngIf="!last && !isMsgExpanded(msg.id)"
              class="earlier-msg-collapsed-bar"
              (click)="toggleMsgExpanded(msg.id, $event)">
              <div class="earlier-msg-left">
                <span class="earlier-sender-avatar">{{ getInitials(getSenderDisplay(msg)) }}</span>
                <span class="earlier-sender-name">{{ getSenderDisplay(msg) }}</span>
                <span
                  class="direction-badge"
                  [class.direction-sent]="msg.emailDirection === 'SENT'"
                  [class.direction-received]="msg.emailDirection === 'RECEIVED'">
                  {{ msg.emailDirection === 'SENT' ? 'Sent' : 'Received' }}
                </span>
                <span class="earlier-snippet">{{ truncate(msg.body || 'No content preview', 80) }}</span>
              </div>
              <div class="earlier-msg-right">
                <span class="earlier-date">{{ formatDate(msg.activityDate || msg.createdAt) }}</span>
                <span class="earlier-expand-btn">▼</span>
              </div>
            </div>

            <!-- Full Message View (Shown if last message OR expanded earlier message) -->
            <div *ngIf="last || isMsgExpanded(msg.id)" class="full-message-content">

              <!-- Sub-header for earlier messages or multi-message threads -->
              <div class="message-item-header" *ngIf="sortedMessages().length > 1">
                <div class="msg-header-sender">
                  <span class="earlier-sender-avatar">{{ getInitials(getSenderDisplay(msg)) }}</span>
                  <div class="sender-info-text">
                    <span class="sender-name-bold">{{ getSenderDisplay(msg) }}</span>
                    <span class="message-date-sub">{{ formatDate(msg.activityDate || msg.createdAt) }}</span>
                  </div>
                  <span
                    class="direction-badge"
                    [class.direction-sent]="msg.emailDirection === 'SENT'"
                    [class.direction-received]="msg.emailDirection === 'RECEIVED'">
                    {{ msg.emailDirection === 'SENT' ? 'Sent' : 'Received' }}
                  </span>
                </div>
                <button
                  *ngIf="!last"
                  type="button"
                  class="btn-collapse-msg"
                  (click)="toggleMsgExpanded(msg.id, $event)"
                  title="Collapse message">
                  ▲
                </button>
              </div>

              <!-- Meta Block (From, To, Cc) -->
              <div class="email-meta-block">
                <div class="meta-row meta-from" *ngIf="msg.emailFrom">
                  <span class="meta-label">From:</span>
                  <span class="meta-value">{{ getSenderFullDisplay(msg) }}</span>
                </div>
                <div class="meta-row meta-to" *ngIf="msg.emailTo">
                  <span class="meta-label">To:</span>
                  <span class="meta-value">{{ getRecipientFullDisplay(msg) }}</span>
                </div>
                <div class="meta-row meta-cc" *ngIf="msg.emailCc">
                  <span class="meta-label">Cc:</span>
                  <span class="meta-value">{{ msg.emailCc }}</span>
                </div>
              </div>

              <!-- Email HTML / Rich Body Content -->
              <div class="email-body-content">
                <crm-email-html-renderer
                  [htmlContent]="msg.bodyHtml"
                  [fallbackText]="msg.body"
                  [attachmentMetadata]="msg.attachmentMetadata"
                  [gmailMessageId]="msg.gmailMessageId">
                </crm-email-html-renderer>
              </div>

              <!-- Action Buttons for this message -->
              <div class="email-actions-footer" *ngIf="canReply">
                <button type="button" class="btn-email-action" (click)="onReplyToMessage(msg, 'REPLY')" title="Reply to sender">
                  ↩ Reply
                </button>
                <button type="button" class="btn-email-action" (click)="onReplyToMessage(msg, 'REPLY_ALL')" title="Reply to all">
                  ⇇ Reply All
                </button>
                <button type="button" class="btn-email-action" (click)="onReplyToMessage(msg, 'FORWARD')" title="Forward email">
                  ↪ Forward
                </button>
                <button type="button" class="btn-email-view-details" (click)="onMessageClick(msg)">
                  View details
                </button>
              </div>

            </div>

            <div class="thread-divider" *ngIf="!last"></div>
          </div>
        </div>

        <!-- Associated Records Footer Chips -->
        <div class="associated-chips-footer" *ngIf="latestMsg()?.associations && (latestMsg()?.associations)!.length > 0">
          <span class="assoc-footer-label">Associated with:</span>
          <div class="assoc-badges-wrap">
            <a 
              *ngFor="let assoc of latestMsg()?.associations" 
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
      gap: 7px;
      position: relative;
      padding-bottom: 9px;
    }
    .timeline-entry:last-child {
      padding-bottom: 3px;
    }

    /* Vertical line connecting nodes */
    .timeline-entry::before {
      content: '';
      position: absolute;
      left: 10px;
      top: 22px;
      bottom: 0;
      width: 1.5px;
      background: #e2e8f0;
    }
    .timeline-entry:last-child::before {
      display: none;
    }

    .timeline-node {
      width: 22px;
      height: 22px;
      border-radius: 50%;
      display: flex;
      align-items: center;
      justify-content: center;
      flex-shrink: 0;
      z-index: 1;
      box-shadow: 0 0 0 2px var(--bg-surface, #fff);
      color: #fff;
    }
    .node-email {
      background: #8b5cf6; /* Purple email node */
    }

    /* Card Container */
    .email-card-body {
      flex: 1;
      min-width: 0;
      background: #ffffff;
      border: 1px solid var(--border, #e2e8f0);
      border-radius: var(--radius-sm, 6px);
      padding: 8px 10px 10px;
      box-shadow: var(--shadow-sm, 0 1px 2px rgba(0,0,0,0.05));
      transition: all var(--transition, 0.15s ease);
    }
    .email-card-body:hover {
      border-color: #cbd5e1;
      box-shadow: var(--shadow-md, 0 4px 6px -1px rgba(0,0,0,0.1));
    }

    /* Header Row */
    .email-header-row {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 6px;
      flex-wrap: wrap;
      margin-bottom: 6px;
    }
    .email-header-left {
      display: flex;
      align-items: center;
      gap: 6px;
      min-width: 0;
      flex: 1;
    }
    .email-icon-badge {
      width: 18px;
      height: 18px;
      background: #ede9fe;
      color: #7c3aed;
      border-radius: 4px;
      display: flex;
      align-items: center;
      justify-content: center;
      flex-shrink: 0;
    }
    .email-subject-title {
      margin: 0;
      font-size: 11.5px;
      font-weight: 700;
      color: #1e293b;
      line-height: 1.3;
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
    }
    .thread-count-pill {
      font-size: 9.5px;
      font-weight: 600;
      background: #ede9fe;
      color: #7c3aed;
      border: 1px solid #ddd6fe;
      padding: 1px 6px;
      border-radius: 10px;
      cursor: pointer;
      user-select: none;
      white-space: nowrap;
      transition: all 0.15s ease;
    }
    .thread-count-pill:hover {
      background: #ddd6fe;
      color: #6d28d9;
    }

    .email-header-right {
      display: flex;
      align-items: center;
      gap: 4px;
      flex-shrink: 0;
    }

    /* Badges */
    .direction-badge {
      font-size: 9.5px;
      font-weight: 600;
      padding: 1px 5px;
      border-radius: 8px;
      white-space: nowrap;
    }
    .direction-sent {
      background: #f3e8ff;
      color: #7c3aed;
    }
    .direction-received {
      background: #e0f2fe;
      color: #0369a1;
    }

    .gmail-badge {
      display: inline-flex;
      align-items: center;
      gap: 2px;
      font-size: 9px;
      font-weight: 600;
      color: #ea4335;
      background: #fef2f2;
      border: 1px solid #fecaca;
      padding: 1px 4px;
      border-radius: 8px;
      cursor: pointer;
      transition: all 0.15s ease;
    }
    .gmail-badge:hover {
      background: #fee2e2;
      border-color: #fca5a5;
    }

    .email-time-text {
      font-size: 10px;
      color: #64748b;
      white-space: nowrap;
    }

    /* Menu trigger */
    .email-menu-wrapper {
      position: relative;
    }
    .btn-menu-trigger {
      background: none;
      border: none;
      color: #94a3b8;
      cursor: pointer;
      font-size: 10px;
      letter-spacing: 1px;
      padding: 1px 3px;
      border-radius: 3px;
      line-height: 1;
    }
    .btn-menu-trigger:hover {
      background: #f1f5f9;
      color: #334155;
    }
    .email-dropdown-menu {
      position: absolute;
      right: 0;
      top: 100%;
      background: #ffffff;
      border: 1px solid #e2e8f0;
      border-radius: 4px;
      box-shadow: 0 3px 8px rgba(0,0,0,0.1);
      z-index: 20;
      min-width: 110px;
      padding: 3px;
      display: flex;
      flex-direction: column;
    }
    .menu-action-item {
      display: flex;
      align-items: center;
      gap: 4px;
      width: 100%;
      padding: 4px 6px;
      border: none;
      background: none;
      font-size: 10px;
      color: #334155;
      border-radius: 3px;
      cursor: pointer;
      text-align: left;
    }
    .menu-action-item:hover:not(:disabled) {
      background: #f1f5f9;
    }
    .menu-action-item:disabled {
      opacity: 0.6;
      cursor: wait;
    }
    .spin {
      animation: spin 1s linear infinite;
    }
    @keyframes spin {
      100% { transform: rotate(360deg); }
    }

    /* Messages List */
    .thread-messages-list {
      display: flex;
      flex-direction: column;
      gap: 7px;
    }
    .thread-message-card {
      display: flex;
      flex-direction: column;
    }
    .thread-divider {
      height: 1px;
      background: #e2e8f0;
      margin: 8px 0 4px;
    }

    /* Earlier message collapsed row */
    .earlier-msg-collapsed-bar {
      display: flex;
      align-items: center;
      justify-content: space-between;
      padding: 5px 8px;
      background: #f8fafc;
      border: 1px solid #e2e8f0;
      border-radius: 4px;
      cursor: pointer;
      user-select: none;
      transition: background 0.15s ease;
    }
    .earlier-msg-collapsed-bar:hover {
      background: #f1f5f9;
      border-color: #cbd5e1;
    }
    .earlier-msg-left {
      display: flex;
      align-items: center;
      gap: 6px;
      min-width: 0;
      flex: 1;
    }
    .earlier-sender-avatar {
      width: 18px;
      height: 18px;
      border-radius: 50%;
      background: #ede9fe;
      color: #7c3aed;
      display: flex;
      align-items: center;
      justify-content: center;
      font-size: 9px;
      font-weight: 700;
      flex-shrink: 0;
    }
    .earlier-sender-name {
      font-size: 10.5px;
      font-weight: 600;
      color: #1e293b;
      white-space: nowrap;
    }
    .earlier-snippet {
      font-size: 10px;
      color: #64748b;
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
      max-width: 300px;
    }
    .earlier-msg-right {
      display: flex;
      align-items: center;
      gap: 6px;
      flex-shrink: 0;
    }
    .earlier-date {
      font-size: 9.5px;
      color: #94a3b8;
    }
    .earlier-expand-btn {
      font-size: 8px;
      color: #64748b;
    }

    /* Full message view */
    .full-message-content {
      display: flex;
      flex-direction: column;
    }
    .message-item-header {
      display: flex;
      align-items: center;
      justify-content: space-between;
      margin-bottom: 4px;
      padding-bottom: 3px;
    }
    .msg-header-sender {
      display: flex;
      align-items: center;
      gap: 6px;
    }
    .sender-info-text {
      display: flex;
      align-items: baseline;
      gap: 4px;
    }
    .sender-name-bold {
      font-size: 11px;
      font-weight: 600;
      color: #1e293b;
    }
    .message-date-sub {
      font-size: 9.5px;
      color: #94a3b8;
    }
    .btn-collapse-msg {
      background: none;
      border: none;
      color: #94a3b8;
      cursor: pointer;
      font-size: 9px;
      padding: 1px 4px;
      border-radius: 3px;
    }
    .btn-collapse-msg:hover {
      background: #f1f5f9;
      color: #334155;
    }

    /* Meta block (From, To, Cc) */
    .email-meta-block {
      background: #f8fafc;
      border: 1px solid #eef2f6;
      border-radius: 4px;
      padding: 4px 7px;
      margin-bottom: 6px;
      display: flex;
      flex-direction: column;
      gap: 2px;
    }
    .meta-row {
      display: flex;
      align-items: baseline;
      gap: 4px;
      font-size: 10px;
      line-height: 1.35;
      word-break: break-word;
    }
    .meta-label {
      font-weight: 600;
      color: #64748b;
      min-width: 30px;
    }
    .meta-value {
      color: #334155;
      font-weight: 500;
    }

    /* Email Body */
    .email-body-content {
      margin-bottom: 6px;
    }

    /* Action Footer Buttons */
    .email-actions-footer {
      display: flex;
      align-items: center;
      gap: 5px;
      margin-top: 6px;
      padding-top: 5px;
      border-top: 1px dashed #e2e8f0;
      flex-wrap: wrap;
    }
    .btn-email-action {
      background: #f8fafc;
      border: 1px solid #cbd5e1;
      padding: 3px 7px;
      border-radius: 4px;
      font-size: 10px;
      font-weight: 500;
      color: #334155;
      cursor: pointer;
      transition: all 0.15s ease;
      display: inline-flex;
      align-items: center;
      gap: 3px;
    }
    .btn-email-action:hover {
      background: #ede9fe;
      color: #7c3aed;
      border-color: #c4b5fd;
    }
    .btn-email-view-details {
      background: transparent;
      border: none;
      font-size: 10px;
      color: #7c3aed;
      cursor: pointer;
      margin-left: auto;
      padding: 3px 5px;
    }
    .btn-email-view-details:hover {
      text-decoration: underline;
    }

    /* Associated Records */
    .associated-chips-footer {
      display: flex;
      align-items: center;
      gap: 4px;
      margin-top: 5px;
      padding-top: 4px;
      border-top: 1px dashed #e2e8f0;
      flex-wrap: wrap;
    }
    .assoc-footer-label {
      font-size: 9.5px;
      color: #64748b;
      font-weight: 500;
    }
    .assoc-badges-wrap {
      display: flex;
      flex-wrap: wrap;
      gap: 3px;
    }
    .assoc-tag-badge {
      display: inline-flex;
      align-items: center;
      padding: 1px 4px;
      border-radius: 8px;
      font-size: 9px;
      font-weight: 600;
      text-decoration: none;
      transition: opacity 0.15s ease;
    }
    .assoc-tag-badge:hover {
      opacity: 0.85;
    }
    .assoc-tag--company { background: #dbeafe; color: #1e40af; }
    .assoc-tag--contact { background: #fce7f3; color: #9d174d; }
    .assoc-tag--deal { background: #dcfce7; color: #166534; }
  `]
})
export class EmailThreadComponent {
  private sanitizer = inject(DomSanitizer);
  private communicationApi = inject(CommunicationApiService);
  private toast = inject(ToastService);
  private authService = inject(AuthService);

  /** All EMAIL activities that share the same gmailThreadId, sorted desc by date. */
  @Input({ required: true }) threadActivities: ActivityResponse[] = [];
  /** Whether the current user can reply (has activity.create permission). */
  @Input() canReply = true;

  @Output() reply = new EventEmitter<ReplyContext>();
  @Output() messageClick = new EventEmitter<ActivityResponse>();
  @Output() threadSynced = new EventEmitter<void>();

  showMenu = signal(false);
  expandedMsgIds = signal<Set<string>>(new Set());
  allHistoryExpanded = signal(false);
  syncing = signal(false);

  toggleMenu(event: MouseEvent) {
    event.stopPropagation();
    this.showMenu.update(v => !v);
  }

  toggleMsgExpanded(id: string, event: MouseEvent) {
    event.stopPropagation();
    this.expandedMsgIds.update(set => {
      const next = new Set(set);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  toggleAllHistory(event: MouseEvent) {
    event.stopPropagation();
    const newState = !this.allHistoryExpanded();
    this.allHistoryExpanded.set(newState);
    if (newState) {
      const allIds = new Set(this.sortedMessages().map(m => m.id));
      this.expandedMsgIds.set(allIds);
    } else {
      this.expandedMsgIds.set(new Set());
    }
  }

  isMsgExpanded(id: string): boolean {
    return this.expandedMsgIds().has(id);
  }

  sortedMessages = computed(() =>
    [...this.threadActivities].sort((a, b) => {
      const timeA = parseUtcDate(a.activityDate || a.createdAt)?.getTime() || 0;
      const timeB = parseUtcDate(b.activityDate || b.createdAt)?.getTime() || 0;
      return timeA - timeB;
    })
  );

  latestMsg = computed((): ActivityResponse | undefined => {
    const msgs = this.sortedMessages();
    return msgs[msgs.length - 1] || this.threadActivities[0];
  });

  subject = computed(() => {
    const first = this.threadActivities[0];
    return first?.subject || '(No subject)';
  });

  gmailThreadId = computed(() => {
    const first = this.threadActivities.find(a => !!a.gmailThreadId);
    return first?.gmailThreadId || '';
  });

  openInGmail(event: MouseEvent) {
    event.stopPropagation();
    const id = this.gmailThreadId();
    if (id) {
      window.open(`https://mail.google.com/mail/u/0/#inbox/${id}`, '_blank', 'noopener,noreferrer');
    }
  }

  async syncThread(event: MouseEvent) {
    event.stopPropagation();
    const threadId = this.gmailThreadId();
    if (!threadId || this.syncing()) return;

    this.syncing.set(true);

    let googleAccessToken: string | undefined;
    try {
      googleAccessToken = await this.authService.getGmailAccessToken();
    } catch (e) {
      console.debug('Optional Google token prompt skipped/failed:', e);
    }

    this.communicationApi.syncThread(threadId, googleAccessToken).subscribe({
      next: (res) => {
        this.syncing.set(false);
        this.showMenu.set(false);
        this.toast.success(res.data?.message || 'Thread synchronized with Gmail');
        this.threadSynced.emit();
      },
      error: (err) => {
        this.syncing.set(false);
        this.showMenu.set(false);
        this.toast.error(err.error?.message || err.error?.error?.message || 'Failed to sync thread');
      }
    });
  }

  onCardClick(event: MouseEvent) {
    if ((event.target as HTMLElement).closest('.btn-menu-trigger') ||
        (event.target as HTMLElement).closest('.email-dropdown-menu') ||
        (event.target as HTMLElement).closest('.btn-email-action') ||
        (event.target as HTMLElement).closest('.earlier-msg-collapsed-bar') ||
        (event.target as HTMLElement).closest('.btn-collapse-msg') ||
        (event.target as HTMLElement).closest('a') ||
        (event.target as HTMLElement).closest('button')) {
      return;
    }
    const msg = this.latestMsg();
    if (msg) {
      this.messageClick.emit(msg);
    }
  }

  onMessageClick(msg?: ActivityResponse) {
    if (msg) {
      this.messageClick.emit(msg);
    }
  }

  onReplyToMessage(msg: ActivityResponse | undefined, mode: 'REPLY' | 'REPLY_ALL' | 'FORWARD') {
    if (!msg) return;
    const msgs = this.sortedMessages();
    const targetMsg = msg;

    let emailTo = '';
    let emailCc = '';
    let subject = this.subject();

    const rawSender = targetMsg.emailDirection === 'RECEIVED' ? (targetMsg.emailFrom || '') : (targetMsg.emailTo || '');
    const cleanSender = this.extractPureEmail(rawSender) || rawSender.trim();

    if (mode === 'REPLY') {
      emailTo = cleanSender;
      if (!subject.toLowerCase().startsWith('re:')) subject = `Re: ${subject}`;
    } else if (mode === 'REPLY_ALL') {
      emailTo = cleanSender;
      const participants = new Set<string>();
      const cleanTo = emailTo.toLowerCase();

      for (const m of msgs) {
        if (m.emailFrom) {
          const em = this.extractPureEmail(m.emailFrom);
          if (em && em !== cleanTo) participants.add(em);
        }
        if (m.emailTo) {
          m.emailTo.split(',').forEach(e => {
            const em = this.extractPureEmail(e);
            if (em && em !== cleanTo) participants.add(em);
          });
        }
        if (m.emailCc) {
          m.emailCc.split(',').forEach(e => {
            const em = this.extractPureEmail(e);
            if (em && em !== cleanTo) participants.add(em);
          });
        }
      }
      emailCc = Array.from(participants).join(', ');
      if (!subject.toLowerCase().startsWith('re:')) subject = `Re: ${subject}`;
    } else if (mode === 'FORWARD') {
      emailTo = '';
      if (!subject.toLowerCase().startsWith('fwd:')) subject = `Fwd: ${subject}`;
    }

    // Extract unified associations
    const threadAssocs: { objectType: ObjectType; recordId: string; name: string; isThreadLocked?: boolean }[] = [];
    const seenAssocKeys = new Set<string>();
    for (const m of this.threadActivities) {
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

    let bodyQuote = '';
    const dateStr = (targetMsg.activityDate || targetMsg.createdAt)
      ? new Date(targetMsg.activityDate || targetMsg.createdAt).toLocaleString()
      : '';
    const fromStr = targetMsg.emailFrom || '';
    const content = targetMsg.bodyHtml || (targetMsg.body ? targetMsg.body.replace(/\n/g, '<br>') : '');

    if (mode === 'FORWARD') {
      bodyQuote = `<br><div class="gmail_quote">---------- Forwarded message ---------<br>From: ${fromStr}<br>Date: ${dateStr}<br>Subject: ${targetMsg.subject || ''}<br>To: ${targetMsg.emailTo || ''}<br><br>${content}</div>`;
    } else {
      bodyQuote = `<br><div class="gmail_quote">On ${dateStr}, &lt;${fromStr}&gt; wrote:<br><blockquote style="margin: 0 0 0 0.8ex; border-left: 1px #ccc solid; padding-left: 1ex; color: #555;">${content}</blockquote></div>`;
    }

    this.reply.emit({
      gmailThreadId: targetMsg.gmailThreadId || '',
      replyToGmailMessageId: targetMsg.gmailMessageId || '',
      emailTo,
      emailCc,
      subject,
      bodyQuote,
      replyMode: mode,
      threadAssociations: threadAssocs
    });
  }

  getInitials(name: string): string {
    if (!name) return 'U';
    const clean = name.replace(/<[^>]+>/g, '').trim();
    const parts = clean.split(/\s+/);
    if (parts.length === 1) return parts[0].charAt(0).toUpperCase();
    return (parts[0].charAt(0) + parts[parts.length - 1].charAt(0)).toUpperCase();
  }

  getSenderDisplay(msg?: ActivityResponse): string {
    if (!msg) return '';
    if (msg.emailFrom) {
      const email = this.extractPureEmail(msg.emailFrom);
      if (email) return email;
      return msg.emailFrom;
    }
    if (msg.createdByName) return msg.createdByName;
    return msg.emailDirection === 'SENT' ? 'You' : 'Sender';
  }

  getSenderFullDisplay(msg?: ActivityResponse): string {
    if (!msg) return '';
    return msg.emailFrom || msg.createdByName || 'me';
  }

  getRecipientDisplay(msg?: ActivityResponse): string {
    if (!msg) return '';
    if (msg.emailTo) {
      const email = this.extractPureEmail(msg.emailTo);
      if (email) return email;
      return msg.emailTo;
    }
    return msg.emailDirection === 'SENT' ? 'Recipient' : 'You';
  }

  getRecipientFullDisplay(msg?: ActivityResponse): string {
    if (!msg) return '';
    return msg.emailTo || 'Recipient';
  }

  truncate(text: string, len: number): string {
    if (!text) return '';
    const clean = text.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
    return clean.length > len ? clean.substring(0, len) + '...' : clean;
  }

  private extractPureEmail(str: string): string | null {
    if (!str) return null;
    const angleMatch = str.match(/<([^>]+)>/);
    const candidate = angleMatch ? angleMatch[1].trim() : str.trim();
    const match = candidate.match(/[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/);
    return match ? match[0].toLowerCase() : null;
  }

  formatDate(dateStr?: string): string {
    if (!dateStr) return '';
    const d = parseUtcDate(dateStr);
    if (!d) return '';
    return d.toLocaleString('en-US', {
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
