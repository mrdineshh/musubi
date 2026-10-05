import { Component, Input, Output, EventEmitter, signal, computed, inject } from '@angular/core';
import { CommonModule } from '@angular/common';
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
  imports: [CommonModule, EmailHtmlRendererComponent],
  template: `
    <div class="email-thread-card">
      <!-- Thread header -->
      <div class="thread-header" (click)="toggleExpanded()">
        <div class="thread-header-left">
          <div class="thread-icon">
            <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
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
          <button *ngIf="gmailThreadId()" type="button" class="btn-sync-thread" [disabled]="syncing()" (click)="syncThread($event)" title="Sync thread with Gmail">
            <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" [class.spin]="syncing()">
              <path d="M21.5 2v6h-6M2.5 22v-6h6M2 11.5a10 10 0 0 1 18.8-4.3M22 12.5a10 10 0 0 1-18.8 4.2"/>
            </svg>
            {{ syncing() ? 'Syncing...' : 'Sync' }}
          </button>
          <button *ngIf="gmailThreadId()" type="button" class="btn-open-gmail" (click)="openInGmail($event)" title="Open thread in Gmail">
            <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
              <path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6"></path>
              <polyline points="15 3 21 3 21 9"></polyline>
              <line x1="10" y1="14" x2="21" y2="3"></line>
            </svg>
            Gmail
          </button>
          <span class="thread-count-badge">{{ messages().length }} {{ messages().length === 1 ? 'message' : 'messages' }}</span>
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
          *ngFor="let msg of sortedMessages(); let i = index; let last = last"
          class="thread-message-item"
          [class.last-message]="last">

          <!-- Message Header Box -->
          <div class="message-box-header" (click)="toggleMessageOpen(msg.id)">
            <div class="message-sender-avatar">
              {{ getInitials(getSenderDisplay(msg)) }}
            </div>

            <div class="message-meta-area">
              <div class="message-meta-top">
                <span class="message-sender-name">{{ getSenderDisplay(msg) }}</span>
                <span class="direction-pill" [class.sent]="msg.emailDirection === 'SENT'" [class.received]="msg.emailDirection === 'RECEIVED'">
                  {{ msg.emailDirection === 'SENT' ? '↗ Sent' : '↙ Received' }}
                </span>
                <span class="message-date-str">{{ formatDate(msg.activityDate || msg.createdAt) }}</span>
              </div>
              <div class="message-recipients-str">
                to {{ getRecipientDisplay(msg) }}
                <span *ngIf="msg.emailCc" class="cc-inline">| cc: {{ msg.emailCc }}</span>
              </div>
            </div>

            <div class="message-expand-btn">
              <svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" [style.transform]="isMessageOpen(msg.id) ? 'rotate(180deg)' : 'none'" style="transition: transform 0.2s;">
                <polyline points="6 9 12 15 18 9"></polyline>
              </svg>
            </div>
          </div>

          <!-- Message Body Content (Expandable or preview) -->
          <div class="message-box-body" *ngIf="isMessageOpen(msg.id) || last">
            <div class="message-subject-line" *ngIf="msg.subject && msg.subject !== subject()">
              <strong>Subject:</strong> {{ msg.subject }}
            </div>

            <!-- Full HTML / text content -->
            <div class="message-body-text">
              <crm-email-html-renderer
                [htmlContent]="msg.bodyHtml"
                [fallbackText]="msg.body"
                [attachmentMetadata]="msg.attachmentMetadata"
                [gmailMessageId]="msg.gmailMessageId">
              </crm-email-html-renderer>
            </div>

            <div class="message-actions-subbar" *ngIf="canReply">
              <button class="btn-sub-reply" (click)="onReplyToMessage(msg, 'REPLY')" title="Reply to sender">
                ↩ Reply
              </button>
              <button class="btn-sub-reply" (click)="onReplyToMessage(msg, 'REPLY_ALL')" title="Reply to all participants">
                ⇇ Reply All
              </button>
              <button class="btn-sub-reply" (click)="onReplyToMessage(msg, 'FORWARD')" title="Forward email">
                ↪ Forward
              </button>
              <button class="btn-sub-link" (click)="onMessageClick(msg)">
                View details
              </button>
            </div>
          </div>

          <!-- Collapsed snippet -->
          <div class="message-collapsed-preview" *ngIf="!isMessageOpen(msg.id) && !last" (click)="toggleMessageOpen(msg.id)">
            {{ truncate(msg.body || 'No content preview', 100) }}
          </div>

          <div class="message-divider" *ngIf="!last"></div>
        </div>

        <!-- Reply bar at bottom of thread -->
        <div class="thread-reply-bar" *ngIf="canReply">
          <div class="thread-actions-group">
            <button class="btn-reply btn-reply-primary" (click)="onReplyClick('REPLY')">
              <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                <polyline points="9 17 4 12 9 7"></polyline>
                <path d="M20 18v-2a4 4 0 0 0-4-4H4"></path>
              </svg>
              Reply
            </button>
            <button class="btn-reply btn-reply-secondary" (click)="onReplyClick('REPLY_ALL')">
              <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                <polyline points="7 17 2 12 7 7"></polyline>
                <polyline points="12 17 7 12 12 7"></polyline>
                <path d="M22 18v-2a4 4 0 0 0-4-4H2"></path>
              </svg>
              Reply All
            </button>
            <button class="btn-reply btn-reply-secondary" (click)="onReplyClick('FORWARD')">
              <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                <polyline points="15 17 20 12 15 7"></polyline>
                <path d="M4 18v-2a4 4 0 0 1 4-4h12"></path>
              </svg>
              Forward
            </button>
          </div>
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
      margin-bottom: 8px;
    }
    .email-thread-card:hover {
      box-shadow: 0 3px 12px rgba(0,0,0,0.06);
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
      width: 32px;
      height: 32px;
      background: #ede9fe;
      color: #7c3aed;
      border-radius: 8px;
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
    .btn-sync-thread {
      display: inline-flex;
      align-items: center;
      gap: 4px;
      font-size: 11px;
      font-weight: 600;
      color: #0284c7;
      background: #f0f9ff;
      border: 1px solid #bae6fd;
      padding: 2px 7px;
      border-radius: 12px;
      cursor: pointer;
      transition: all 0.15s ease;
    }
    .btn-sync-thread:hover:not(:disabled) {
      background: #e0f2fe;
      border-color: #7dd3fc;
    }
    .btn-sync-thread:disabled {
      opacity: 0.6;
      cursor: wait;
    }
    .spin {
      animation: spin 1s linear infinite;
    }
    @keyframes spin {
      100% { transform: rotate(360deg); }
    }
    .btn-open-gmail {
      display: inline-flex;
      align-items: center;
      gap: 4px;
      font-size: 11px;
      font-weight: 600;
      color: #ea4335;
      background: #fef2f2;
      border: 1px solid #fecaca;
      padding: 2px 7px;
      border-radius: 12px;
      cursor: pointer;
      transition: all 0.15s ease;
    }
    .btn-open-gmail:hover {
      background: #fee2e2;
      border-color: #fca5a5;
    }
    .thread-count-badge {
      background: #ede9fe;
      color: #7c3aed;
      font-size: 11px;
      font-weight: 600;
      padding: 2px 8px;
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

    /* Messages Container */
    .thread-messages {
      border-top: 1px solid #f1f5f9;
      padding: 6px 14px 12px;
      background: #fafafa;
    }
    .thread-message-item {
      margin-top: 6px;
      background: #ffffff;
      border: 1px solid #eef2f6;
      border-radius: 8px;
      overflow: hidden;
    }
    .message-box-header {
      display: flex;
      align-items: center;
      gap: 10px;
      padding: 10px 12px;
      cursor: pointer;
      user-select: none;
      transition: background 0.15s;
    }
    .message-box-header:hover {
      background: #f8fafc;
    }
    .message-sender-avatar {
      width: 28px;
      height: 28px;
      border-radius: 50%;
      background: #e0e7ff;
      color: #4338ca;
      display: flex;
      align-items: center;
      justify-content: center;
      font-size: 11px;
      font-weight: 700;
      flex-shrink: 0;
    }
    .message-meta-area {
      flex: 1;
      min-width: 0;
    }
    .message-meta-top {
      display: flex;
      align-items: center;
      gap: 6px;
    }
    .message-sender-name {
      font-size: 12px;
      font-weight: 600;
      color: #1e293b;
    }
    .direction-pill {
      font-size: 10px;
      font-weight: 600;
      padding: 1px 6px;
      border-radius: 10px;
    }
    .direction-pill.sent {
      background: #f3e8ff;
      color: #7c3aed;
    }
    .direction-pill.received {
      background: #e0f2fe;
      color: #0369a1;
    }
    .message-date-str {
      font-size: 11px;
      color: #94a3b8;
      margin-left: auto;
    }
    .message-recipients-str {
      font-size: 11px;
      color: #64748b;
      margin-top: 2px;
    }
    .cc-inline {
      margin-left: 6px;
      color: #94a3b8;
    }
    .message-expand-btn {
      color: #94a3b8;
      padding: 2px;
    }
    .message-box-body {
      padding: 10px 14px 12px;
      border-top: 1px solid #f8fafc;
      font-size: 13px;
      line-height: 1.6;
      color: #334155;
    }
    .message-subject-line {
      font-size: 12px;
      color: #475569;
      margin-bottom: 8px;
    }
    .message-body-text {
      word-break: break-word;
    }
    .message-collapsed-preview {
      padding: 0 14px 8px 48px;
      font-size: 12px;
      color: #94a3b8;
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
      cursor: pointer;
    }
    .message-actions-subbar {
      display: flex;
      align-items: center;
      gap: 6px;
      margin-top: 12px;
      padding-top: 8px;
      border-top: 1px dashed #f1f5f9;
    }
    .btn-sub-reply {
      background: #f8fafc;
      border: 1px solid #e2e8f0;
      padding: 3px 8px;
      border-radius: 4px;
      font-size: 11px;
      font-weight: 500;
      color: #475569;
      cursor: pointer;
      transition: all 0.15s;
    }
    .btn-sub-reply:hover {
      background: #ede9fe;
      color: #7c3aed;
      border-color: #c4b5fd;
    }
    .btn-sub-link {
      background: transparent;
      border: none;
      font-size: 11px;
      color: #8b5cf6;
      cursor: pointer;
      margin-left: auto;
    }
    .btn-sub-link:hover {
      text-decoration: underline;
    }

    /* Reply bar */
    .thread-reply-bar {
      padding-top: 12px;
      margin-top: 6px;
      display: flex;
      justify-content: flex-end;
    }
    .thread-actions-group {
      display: flex;
      align-items: center;
      gap: 8px;
    }
    .btn-reply {
      display: inline-flex;
      align-items: center;
      gap: 5px;
      padding: 6px 14px;
      border-radius: 6px;
      font-size: 12px;
      font-weight: 600;
      cursor: pointer;
      transition: all 0.15s ease;
      border: none;
    }
    .btn-reply-primary {
      background: #7c3aed;
      color: #ffffff;
    }
    .btn-reply-primary:hover {
      background: #6d28d9;
    }
    .btn-reply-secondary:hover {
      background: #f8fafc;
      border-color: #94a3b8;
    }

    /* Mention Tag Chips */
    .mention-tag-link {
      display: inline-flex;
      align-items: center;
      gap: 2px;
      padding: 1px 6px;
      border-radius: 4px;
      font-size: 12px;
      font-weight: 600;
      text-decoration: none !important;
      line-height: 1.4;
      transition: opacity 0.15s;
    }
    .mention-tag-link:hover {
      opacity: 0.85;
    }
    .mention-tag-link.mention-at {
      background: #eff6ff;
      color: #2563eb !important;
      border: 1px solid #bfdbfe;
    }
    .mention-tag-link.mention-plus {
      background: #f0fdf4;
      color: #16a34a !important;
      border: 1px solid #bbf7d0;
    }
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

  expanded = signal(false);
  openMessageIds = signal<Set<string>>(new Set());
  syncing = signal(false);

  toggleExpanded() {
    this.expanded.update(v => !v);
  }

  toggleMessageOpen(id: string) {
    this.openMessageIds.update(set => {
      const next = new Set(set);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  isMessageOpen(id: string): boolean {
    return this.openMessageIds().has(id);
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
        this.toast.success(res.data?.message || 'Thread synchronized with Gmail');
        this.threadSynced.emit();
      },
      error: (err) => {
        this.syncing.set(false);
        this.toast.error(err.error?.message || err.error?.error?.message || 'Failed to sync thread');
      }
    });
  }

  onMessageClick(msg: ActivityResponse) {
    this.messageClick.emit(msg);
  }

  onReplyClick(mode: 'REPLY' | 'REPLY_ALL' | 'FORWARD' = 'REPLY') {
    const msgs = this.sortedMessages();
    const lastMsg = msgs[msgs.length - 1];
    if (!lastMsg) return;
    this.onReplyToMessage(lastMsg, mode);
  }

  onReplyToMessage(msg: ActivityResponse, mode: 'REPLY' | 'REPLY_ALL' | 'FORWARD') {
    const msgs = this.sortedMessages();
    const targetMsg = msg || msgs[msgs.length - 1];
    if (!targetMsg?.gmailThreadId) return;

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
      gmailThreadId: targetMsg.gmailThreadId,
      replyToGmailMessageId: targetMsg.gmailMessageId || '',
      emailTo,
      emailCc,
      subject,
      bodyQuote,
      replyMode: mode,
      threadAssociations: threadAssocs
    });
  }

  sanitizeHtml(content: string): SafeHtml {
    if (!content) return '';

    let formatted = content;
    // Auto-link @mentions or +mentions if plain text
    if (!content.includes('<a ') && !content.includes('class="mention-tag')) {
      // Auto-link @email
      formatted = formatted.replace(/(?:^|\s)@([a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,})/gi, (m, email) => {
        return ` <a href="mailto:${email}" class="mention-tag-link mention-at">@${email}</a>`;
      });
      // Auto-link +email
      formatted = formatted.replace(/(?:^|\s)\+([a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,})/gi, (m, email) => {
        return ` <a href="mailto:${email}" class="mention-tag-link mention-plus">+${email}</a>`;
      });
      // Convert newlines if not already wrapped in paragraphs/divs/breaks
      if (!formatted.includes('<p') && !formatted.includes('<div') && !formatted.includes('<br')) {
        formatted = formatted.replace(/\n/g, '<br/>');
      }
    }

    return this.sanitizer.bypassSecurityTrustHtml(formatted);
  }

  getInitials(name: string): string {
    if (!name) return 'U';
    const clean = name.replace(/<[^>]+>/g, '').trim();
    const parts = clean.split(/\s+/);
    if (parts.length === 1) return parts[0].charAt(0).toUpperCase();
    return (parts[0].charAt(0) + parts[parts.length - 1].charAt(0)).toUpperCase();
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
