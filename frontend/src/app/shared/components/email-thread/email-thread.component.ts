import { Component, Input, Output, EventEmitter, signal, computed, inject } from '@angular/core';
import { CommonModule } from '@angular/common';
import { ActivityResponse } from '../../../core/services/api/activity-api.service';
import { ObjectType } from '../../../core/services/api/association-api.service';
import { parseUtcDate } from '../../utils/date.utils';

export interface ReplyContext {
  gmailThreadId: string;
  replyToGmailMessageId: string;
  emailTo: string;
  emailCc?: string;
  subject: string;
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
  imports: [CommonModule],
  template: `
    <div class="email-thread-card">
      <!-- Thread header -->
      <div class="thread-header" (click)="toggleExpanded()">
        <div class="thread-header-left">
          <div class="thread-icon">
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
              <path d="M4 4h16c1.1 0 2 .9 2 2v12c0 1.1-.9 2-2 2H4c-1.1 0-2-.9-2-2V6c0-1.1.9-2 2-2z"></path>
              <polyline points="22,6 12,13 2,6"></polyline>
            </svg>
          </div>
          <div class="thread-meta">
            <span class="thread-subject">{{ subject() }}</span>
            <span class="thread-participant">{{ participant() }}</span>
          </div>
        </div>
        <div class="thread-header-right">
          <span class="thread-count-badge">{{ messages().length }} messages</span>
          <span class="thread-last-date">{{ lastDate() }}</span>
          <div class="thread-chevron" [class.expanded]="expanded()">
            <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5">
              <polyline points="6 9 12 15 18 9"></polyline>
            </svg>
          </div>
        </div>
      </div>

      <!-- Thread messages (shown when expanded) -->
      <div class="thread-messages" *ngIf="expanded()">
        <div
          *ngFor="let msg of sortedMessages(); let last = last"
          class="thread-message-row"
          [class.last-message]="last"
          (click)="onMessageClick(msg)">

          <!-- Direction badge + sender line -->
          <div class="message-header-row">
            <span class="direction-badge" [class.sent]="msg.emailDirection === 'SENT'" [class.received]="msg.emailDirection === 'RECEIVED'">
              <span *ngIf="msg.emailDirection === 'SENT'">↗ {{ getSenderDisplay(msg) }} → {{ getRecipientDisplay(msg) }}</span>
              <span *ngIf="msg.emailDirection === 'RECEIVED'">↙ {{ getSenderDisplay(msg) }} → {{ getRecipientDisplay(msg) }}</span>
            </span>
            <span class="message-date">{{ formatDate(msg.activityDate || msg.createdAt) }}</span>
          </div>

          <!-- Message subject (only if different from thread subject) -->
          <div class="message-subject" *ngIf="msg.subject && msg.subject !== subject()">
            {{ msg.subject }}
          </div>

          <!-- Message body preview -->
          <div class="message-body-preview" *ngIf="msg.body">
            {{ truncate(msg.body, 120) }}
          </div>

          <!-- Click to view details hint -->
          <div class="message-view-hint">Click to view full details</div>

          <!-- Separator line (not on last) -->
          <div class="message-separator" *ngIf="!last"></div>
        </div>

        <!-- Reply button at bottom of thread -->
        <div class="thread-reply-bar" *ngIf="canReply">
          <button class="btn-reply" (click)="onReplyClick()">
            <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
              <polyline points="9 17 4 12 9 7"></polyline>
              <path d="M20 18v-2a4 4 0 0 0-4-4H4"></path>
            </svg>
            Reply to this thread
          </button>
        </div>
      </div>
    </div>
  `,
  styles: [`
    .email-thread-card {
      background: var(--bg-surface, #fff);
      border: 1.5px solid #e2e8f0;
      border-radius: 10px;
      overflow: hidden;
      transition: box-shadow 0.2s;
      margin-bottom: 2px;
    }
    .email-thread-card:hover {
      box-shadow: 0 2px 10px rgba(0,0,0,0.08);
    }

    .thread-header {
      display: flex;
      align-items: center;
      justify-content: space-between;
      padding: 12px 14px;
      cursor: pointer;
      user-select: none;
      gap: 10px;
    }
    .thread-header:hover {
      background: #f8fafc;
    }
    .thread-header-left {
      display: flex;
      align-items: center;
      gap: 10px;
      min-width: 0;
    }
    .thread-icon {
      width: 30px;
      height: 30px;
      background: #ede9fe;
      color: #7c3aed;
      border-radius: 7px;
      display: flex;
      align-items: center;
      justify-content: center;
      flex-shrink: 0;
    }
    .thread-meta {
      display: flex;
      flex-direction: column;
      min-width: 0;
    }
    .thread-subject {
      font-size: 13px;
      font-weight: 600;
      color: #1e293b;
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
    }
    .thread-participant {
      font-size: 11px;
      color: #64748b;
      margin-top: 1px;
    }
    .thread-header-right {
      display: flex;
      align-items: center;
      gap: 8px;
      flex-shrink: 0;
    }
    .thread-count-badge {
      background: #ede9fe;
      color: #7c3aed;
      font-size: 11px;
      font-weight: 600;
      padding: 2px 7px;
      border-radius: 20px;
      white-space: nowrap;
    }
    .thread-last-date {
      font-size: 11px;
      color: #94a3b8;
      white-space: nowrap;
    }
    .thread-chevron {
      color: #94a3b8;
      transition: transform 0.2s;
    }
    .thread-chevron.expanded {
      transform: rotate(180deg);
    }

    /* Messages */
    .thread-messages {
      border-top: 1px solid #f1f5f9;
      padding: 0 14px 12px;
    }
    .thread-message-row {
      padding: 10px 0 0;
    }
    .message-header-row {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 8px;
      margin-bottom: 4px;
    }
    .direction-badge {
      font-size: 12px;
      font-weight: 600;
      padding: 2px 8px;
      border-radius: 20px;
    }
    .direction-badge.sent {
      background: #f3e8ff;
      color: #7c3aed;
    }
    .direction-badge.received {
      background: #e0f2fe;
      color: #0369a1;
    }
    .message-date {
      font-size: 11px;
      color: #94a3b8;
      white-space: nowrap;
    }
    .message-subject {
      font-size: 12px;
      font-weight: 600;
      color: #475569;
      margin-bottom: 3px;
    }
    .message-body-preview {
      font-size: 12px;
      color: #64748b;
      line-height: 1.5;
    }
    .message-view-hint {
      font-size: 11px;
      color: #8b5cf6;
      font-weight: 500;
      margin-top: 4px;
      opacity: 0.85;
    }
    .thread-message-row:hover .message-view-hint {
      opacity: 1;
      text-decoration: underline;
    }
    .message-separator {
      border-top: 1px dashed #f1f5f9;
      margin-top: 10px;
    }

    /* Reply bar */
    .thread-reply-bar {
      padding-top: 12px;
      margin-top: 4px;
      border-top: 1px solid #f1f5f9;
      display: flex;
      justify-content: flex-end;
    }
    .btn-reply {
      display: flex;
      align-items: center;
      gap: 5px;
      padding: 6px 12px;
      background: #7c3aed;
      color: #fff;
      border: none;
      border-radius: 6px;
      font-size: 12px;
      font-weight: 600;
      cursor: pointer;
      transition: background 0.15s;
    }
    .btn-reply:hover {
      background: #6d28d9;
    }
  `]
})
export class EmailThreadComponent {
  /** All EMAIL activities that share the same gmailThreadId, sorted desc by date. */
  @Input({ required: true }) threadActivities: ActivityResponse[] = [];
  /** Whether the current user can reply (has activity.create permission). */
  @Input() canReply = true;

  @Output() reply = new EventEmitter<ReplyContext>();
  @Output() messageClick = new EventEmitter<ActivityResponse>();

  expanded = signal(false);

  toggleExpanded() {
    this.expanded.update(v => !v);
  }

  messages = computed(() => this.threadActivities);

  sortedMessages = computed(() =>
    [...this.threadActivities].sort((a, b) => {
      const timeA = parseUtcDate(a.activityDate || a.createdAt)?.getTime() || 0;
      const timeB = parseUtcDate(b.activityDate || b.createdAt)?.getTime() || 0;
      return timeA - timeB;
    })
  );

  subject = computed(() => {
    const first = this.threadActivities[0];
    return first?.subject || '(No subject)';
  });

  participant = computed(() => {
    // Find the external participant email
    for (const a of this.threadActivities) {
      if (a.emailDirection === 'SENT' && a.emailTo) return a.emailTo;
      if (a.emailDirection === 'RECEIVED' && a.emailFrom) return a.emailFrom;
    }
    return '';
  });

  lastDate = computed(() => {
    const sorted = [...this.threadActivities].sort((a, b) => {
      const timeA = parseUtcDate(a.activityDate || a.createdAt)?.getTime() || 0;
      const timeB = parseUtcDate(b.activityDate || b.createdAt)?.getTime() || 0;
      return timeB - timeA;
    });
    const last = sorted[0];
    return last ? this.formatDate(last.activityDate || last.createdAt) : '';
  });

  onMessageClick(msg: ActivityResponse) {
    this.messageClick.emit(msg);
  }

  onReplyClick() {
    const msgs = this.sortedMessages();
    const lastMsg = msgs[msgs.length - 1];
    if (!lastMsg?.gmailThreadId) return;

    const rawTo = this.participant() || (lastMsg.emailDirection === 'RECEIVED'
      ? (lastMsg.emailFrom || '')
      : (lastMsg.emailTo || ''));
    const emailTo = this.extractPureEmail(rawTo) || rawTo.trim();

    // Collect other participants for CC (excluding the To address)
    const participants = new Set<string>();
    const cleanTo = emailTo.toLowerCase();

    for (const m of msgs) {
      if (m.emailFrom) {
        const email = this.extractPureEmail(m.emailFrom);
        if (email && email !== cleanTo) {
          participants.add(email);
        }
      }
      if (m.emailTo) {
        m.emailTo.split(',').forEach(e => {
          const email = this.extractPureEmail(e);
          if (email && email !== cleanTo) {
            participants.add(email);
          }
        });
      }
      if (m.emailCc) {
        m.emailCc.split(',').forEach(e => {
          const email = this.extractPureEmail(e);
          if (email && email !== cleanTo) {
            participants.add(email);
          }
        });
      }
    }

    // Extract all unified associations from the thread messages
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

    this.reply.emit({
      gmailThreadId: lastMsg.gmailThreadId,
      replyToGmailMessageId: lastMsg.gmailMessageId || '',
      emailTo,
      emailCc: Array.from(participants).join(', '),
      subject: this.subject(),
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

  formatDate(dateStr: string): string {
    if (!dateStr) return '';
    const d = parseUtcDate(dateStr);
    if (!d) return '';
    return d.toLocaleString('en-US', {
      month: 'short', day: 'numeric',
      hour: 'numeric', minute: '2-digit', hour12: true
    });
  }

  getSenderDisplay(msg: ActivityResponse): string {
    if (msg.emailFrom) {
      const email = this.extractPureEmail(msg.emailFrom);
      if (email) return email;
      return msg.emailFrom;
    }
    if (msg.createdByName) {
      return msg.createdByName;
    }
    return msg.emailDirection === 'SENT' ? 'You' : 'Sender';
  }

  getRecipientDisplay(msg: ActivityResponse): string {
    if (msg.emailTo) {
      const email = this.extractPureEmail(msg.emailTo);
      if (email) return email;
      return msg.emailTo;
    }
    return msg.emailDirection === 'SENT' ? 'Recipient' : 'You';
  }

  truncate(text: string, len: number): string {
    if (!text) return '';
    return text.length > len ? text.substring(0, len) + '…' : text;
  }
}
