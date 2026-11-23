import { Component, Input, Output, EventEmitter, signal, computed, inject } from '@angular/core';
import { CommonModule } from '@angular/common';
import { RouterModule } from '@angular/router';
import { DomSanitizer, SafeHtml } from '@angular/platform-browser';
import { ActivityResponse } from '../../../core/services/api/activity-api.service';
import { ObjectType } from '../../../core/services/api/association-api.service';
import { CommunicationApiService } from '../../../core/services/api/communication-api.service';
import { AuthService } from '../../../core/auth/auth.service';
import { pickReplyAddress } from '../../utils/email.utils';
import { ToastService } from '../../../core/services/toast.service';
import { formatCrmDateTime, parseUtcDate } from '../../utils/date.utils';
import { AddAssociationDialogComponent } from '../associations/add-association-dialog.component';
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
  imports: [CommonModule, RouterModule, EmailHtmlRendererComponent, AddAssociationDialogComponent],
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
            <span *ngIf="campaignMsg() as cm" class="campaign-badge" [title]="'Sent by the campaign ' + (cm.campaignName || '')"><svg width="8" height="8" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M3 11l18-5v12L3 14v-3z"/><path d="M11.6 16.8a3 3 0 1 1-5.8-1.6"/></svg>Campaign</span>
            <span *ngIf="latestMsg()?.deletedInGmail" class="deleted-badge" title="The mailbox owner deleted this email in Gmail. The CRM keeps its copy.">Deleted in Gmail</span>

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
                <span *ngIf="msg.campaignId" class="campaign-badge" [title]="'Sent by the campaign ' + (msg.campaignName || '')"><svg width="8" height="8" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M3 11l18-5v12L3 14v-3z"/><path d="M11.6 16.8a3 3 0 1 1-5.8-1.6"/></svg>Campaign</span>
                <span *ngIf="msg.deletedInGmail" class="deleted-badge" title="Deleted in Gmail; the CRM keeps its copy.">Deleted in Gmail</span>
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
                  <span *ngIf="msg.campaignId" class="campaign-badge" [title]="'Sent by the campaign ' + (msg.campaignName || '')"><svg width="8" height="8" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M3 11l18-5v12L3 14v-3z"/><path d="M11.6 16.8a3 3 0 1 1-5.8-1.6"/></svg>Campaign</span>
                  <span *ngIf="msg.deletedInGmail" class="deleted-badge" title="The mailbox owner deleted this email in Gmail. The CRM keeps its copy.">Deleted in Gmail</span>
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
        <div class="associated-chips-footer"
             *ngIf="canReply || (latestMsg()?.associations && (latestMsg()?.associations)!.length > 0)">
          <span class="assoc-footer-label">Associated with:</span>
          <div class="assoc-badges-wrap">
            <span *ngFor="let assoc of latestMsg()?.associations" class="assoc-chip-wrap">
              <a
                [routerLink]="getAssocLink(assoc)"
                class="assoc-tag-badge"
                [ngClass]="'assoc-tag--' + assoc.toObjectType.toLowerCase()"
                (click)="$event.stopPropagation()">
                {{ assoc.targetDisplayName || assoc.toObjectType }}
              </a>
              <button *ngIf="canReply" type="button" class="assoc-remove" title="Unlink from this record"
                      (click)="unlink(assoc, $event)">×</button>
            </span>
            <button *ngIf="canReply && gmailThreadId()" type="button" class="assoc-add-btn"
                    (click)="openLinkDialog($event)">+ Link record</button>
          </div>
        </div>

        <crm-add-association-dialog
          *ngIf="showLinkDialog()"
          fromObjectType="ACTIVITY"
          [fromRecordId]="latestMsg()?.id || ''"
          [emailThreadId]="gmailThreadId()"
          [fromDisplayName]="subject()"
          (saved)="onLinked()"
          (cancel)="showLinkDialog.set(false)">
        </crm-add-association-dialog>

      </div>
    </div>
  `,
  styles: [`
    .timeline-entry {
      display: flex;
      gap: 9px;
      position: relative;
      padding-bottom: 10px;
    }
    .timeline-entry:last-child {
      padding-bottom: 2px;
    }

    /* Vertical line connecting nodes */
    .timeline-entry::before {
      content: '';
      position: absolute;
      left: 9px;
      top: 19px;
      bottom: 0;
      width: 1.5px;
      background: var(--border);
    }
    .timeline-entry:last-child::before {
      display: none;
    }

    .timeline-node {
      width: 18px;
      height: 18px;
      border-radius: 50%;
      display: flex;
      align-items: center;
      justify-content: center;
      flex-shrink: 0;
      z-index: 1;
      box-shadow: 0 0 0 2px var(--bg-surface);
      color: var(--text-on-primary);
    }
    .node-email {
      background: var(--border);
      color: var(--brand-text);
      border: 1px solid var(--primary-200);
    }

    /* Card Container */
    .email-card-body {
      flex: 1;
      min-width: 0;
      background: var(--bg-surface);
      border: 1px solid var(--border);
      border-radius: var(--radius-sm, 4px);
      padding: 6px 9px 8px;
      box-shadow: var(--shadow-sm, 0 1px 2px rgba(10, 14, 35, 0.04));
      transition: all var(--transition, 0.16s ease);
    }
    .email-card-body:hover {
      border-color: var(--border-dark);
      box-shadow: var(--shadow-md, 0 3px 8px -2px rgba(10, 14, 35, 0.06));
    }

    /* Header Row */
    .email-header-row {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 5px;
      flex-wrap: wrap;
      margin-bottom: 4px;
    }
    .email-header-left {
      display: flex;
      align-items: center;
      gap: 5px;
      min-width: 0;
      flex: 1;
    }
    .email-icon-badge {
      width: 16px;
      height: 16px;
      background: var(--primary-50);
      color: var(--brand-text);
      border: 1px solid var(--primary-200);
      border-radius: 5px;
      display: flex;
      align-items: center;
      justify-content: center;
      flex-shrink: 0;
    }
    .email-subject-title {
      margin: 0;
      font-size: 10.5px;
      font-weight: 650;
      color: var(--text-primary);
      line-height: 1.3;
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
    }
    .thread-count-pill {
      font-size: 8.5px;
      font-weight: 600;
      background: var(--primary-50);
      color: var(--brand-text);
      border: 1px solid var(--primary-200);
      padding: 0.5px 5px;
      border-radius: 10px;
      cursor: pointer;
      user-select: none;
      white-space: nowrap;
      transition: all 0.15s ease;
    }
    .thread-count-pill:hover {
      background: var(--bg-surface-hover);
      color: var(--text-heading);
      border-color: var(--border-dark);
    }

    .email-header-right {
      display: flex;
      align-items: center;
      gap: 4px;
      flex-shrink: 0;
    }

    /* Badges */
    .direction-badge {
      font-size: 8.5px;
      font-weight: 600;
      padding: 1px 5px;
      border-radius: 9999px;
      white-space: nowrap;
    }
    .direction-sent {
      background: var(--primary-50);
      color: var(--brand-text);
      border: 1px solid var(--primary-200);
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
      border: 1px solid var(--primary-200);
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
      padding: 0.5px 4.5px;
      border-radius: 6px;
      cursor: pointer;
      transition: all 0.15s ease;
    }
    .gmail-badge:hover {
      background: var(--bg-surface-hover);
      border-color: var(--border-dark);
      color: var(--text-heading);
    }

    .email-time-text {
      font-size: 9px;
      color: var(--text-muted);
      white-space: nowrap;
    }

    /* Menu trigger */
    .email-menu-wrapper {
      position: relative;
    }
    .btn-menu-trigger {
      background: none;
      border: none;
      color: var(--text-muted);
      cursor: pointer;
      font-size: 9px;
      letter-spacing: 1px;
      padding: 1px 3px;
      border-radius: 5px;
      line-height: 1;
    }
    .btn-menu-trigger:hover {
      background: var(--primary-50);
      color: var(--text-primary);
    }
    .email-dropdown-menu {
      position: absolute;
      right: 0;
      top: 100%;
      background: var(--bg-surface);
      border: 1px solid var(--border);
      border-radius: 6px;
      box-shadow: 0 4px 12px rgba(10, 14, 35, 0.08);
      z-index: 20;
      min-width: 110px;
      padding: 2px;
      display: flex;
      flex-direction: column;
    }
    .menu-action-item {
      display: flex;
      align-items: center;
      gap: 4px;
      width: 100%;
      padding: 3.5px 6px;
      border: none;
      background: none;
      font-size: 9.5px;
      color: var(--text-secondary);
      border-radius: 5px;
      cursor: pointer;
      text-align: left;
    }
    .menu-action-item:hover:not(:disabled) {
      background: var(--primary-50);
      color: var(--text-heading);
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
      gap: 5px;
    }
    .thread-message-card {
      display: flex;
      flex-direction: column;
    }
    .thread-divider {
      height: 1px;
      background: var(--bg-surface-subtle);
      margin: 6px 0 3px;
    }

    /* Earlier message collapsed row */
    .earlier-msg-collapsed-bar {
      display: flex;
      align-items: center;
      justify-content: space-between;
      padding: 4px 7px;
      background: var(--bg-surface);
      border: 1px solid var(--border);
      border-radius: 5px;
      cursor: pointer;
      user-select: none;
      transition: background 0.15s ease, border-color 0.15s ease;
    }
    .earlier-msg-collapsed-bar:hover {
      background: var(--primary-50);
      border-color: var(--border-dark);
    }
    .earlier-msg-left {
      display: flex;
      align-items: center;
      gap: 5px;
      min-width: 0;
      flex: 1;
    }
    .earlier-sender-avatar {
      width: 15px;
      height: 15px;
      border-radius: 50%;
      background: var(--primary-50);
      color: var(--brand-text);
      border: 1px solid var(--primary-200);
      display: flex;
      align-items: center;
      justify-content: center;
      font-size: 8px;
      font-weight: 700;
      flex-shrink: 0;
    }
    .earlier-sender-name {
      font-size: 9.5px;
      font-weight: 600;
      color: var(--text-primary);
      white-space: nowrap;
    }
    .earlier-snippet {
      font-size: 9px;
      color: var(--text-muted);
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
      max-width: 260px;
    }
    .earlier-msg-right {
      display: flex;
      align-items: center;
      gap: 5px;
      flex-shrink: 0;
    }
    .earlier-date {
      font-size: 8.5px;
      color: var(--text-muted);
    }
    .earlier-expand-btn {
      font-size: 8px;
      color: var(--text-secondary);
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
      margin-bottom: 3px;
      padding-bottom: 2px;
    }
    .msg-header-sender {
      display: flex;
      align-items: center;
      gap: 5px;
    }
    .sender-info-text {
      display: flex;
      align-items: baseline;
      gap: 3px;
    }
    .sender-name-bold {
      font-size: 10px;
      font-weight: 600;
      color: var(--text-primary);
    }
    .message-date-sub {
      font-size: 8.5px;
      color: var(--text-muted);
    }
    .btn-collapse-msg {
      background: none;
      border: none;
      color: var(--text-muted);
      cursor: pointer;
      font-size: 8px;
      padding: 1px 3px;
      border-radius: 2px;
    }
    .btn-collapse-msg:hover {
      background: var(--primary-50);
      color: var(--text-heading);
    }

    /* Meta block (From, To, Cc) */
    .email-meta-block {
      background: var(--bg-surface-subtle);
      border: 1px solid var(--border);
      border-radius: 5px;
      padding: 3px 6px;
      margin-bottom: 4px;
      display: flex;
      flex-direction: column;
      gap: 1.5px;
    }
    .meta-row {
      display: flex;
      align-items: baseline;
      gap: 3px;
      font-size: 9.5px;
      line-height: 1.3;
      word-break: break-word;
    }
    .meta-label {
      font-weight: 600;
      color: var(--text-muted);
      min-width: 26px;
    }
    .meta-value {
      color: var(--text-primary);
      font-weight: 500;
    }

    /* Email Body */
    .email-body-content {
      margin-bottom: 4px;
    }

    /* Action Footer Buttons */
    .email-actions-footer {
      display: flex;
      align-items: center;
      gap: 4px;
      margin-top: 4px;
      padding-top: 4px;
      border-top: 1px dashed var(--border);
      flex-wrap: wrap;
    }
    .btn-email-action {
      background: var(--bg-surface);
      border: 1px solid var(--primary-200);
      padding: 2px 6px;
      border-radius: 5px;
      font-size: 9px;
      font-weight: 550;
      color: var(--brand-text);
      cursor: pointer;
      transition: all 0.15s ease;
      display: inline-flex;
      align-items: center;
      gap: 3px;
    }
    .btn-email-action:hover {
      background: var(--primary-50);
      color: var(--text-heading);
      border-color: var(--primary);
    }
    .btn-email-view-details {
      background: transparent;
      border: none;
      font-size: 9px;
      color: var(--brand-text);
      font-weight: 550;
      cursor: pointer;
      margin-left: auto;
      padding: 2px 4px;
    }
    .btn-email-view-details:hover {
      color: var(--text-heading);
      text-decoration: underline;
    }

    /* Associated Records */
    .associated-chips-footer {
      display: flex;
      align-items: center;
      gap: 8px;
      margin-top: 8px;
      padding-top: 8px;
      border-top: 1px solid var(--border);
      flex-wrap: wrap;
    }
    .assoc-footer-label {
      font-size: 10.5px;
      color: var(--text-muted);
      font-weight: 600;
      letter-spacing: 0.02em;
    }
    .assoc-badges-wrap {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: 6px;
    }
    /* Chip = [label link][x] sharing one pill border */
    .assoc-chip-wrap {
      display: inline-flex;
      align-items: stretch;
      border-radius: 999px;
      overflow: hidden;
      border: 1px solid transparent;
    }
    .assoc-tag-badge {
      display: inline-flex;
      align-items: center;
      padding: 3px 10px;
      font-size: 10.5px;
      line-height: 1.4;
      font-weight: 600;
      text-decoration: none;
      white-space: nowrap;
      max-width: 200px;
      overflow: hidden;
      text-overflow: ellipsis;
      transition: filter 0.15s ease;
    }
    .assoc-tag-badge:hover { filter: brightness(0.96); text-decoration: underline; }
    .assoc-remove {
      display: inline-flex; align-items: center; justify-content: center;
      width: 20px; border: none; background: transparent; color: inherit;
      opacity: 0.55; font-size: 13px; line-height: 1; cursor: pointer; padding: 0;
      transition: opacity 0.15s ease, background 0.15s ease;
    }
    .assoc-remove:hover { opacity: 1; background: color-mix(in srgb, var(--danger) 12%, transparent); color: var(--danger); }
    .assoc-add-btn {
      border: 1px dashed var(--border); background: transparent; color: var(--text-muted);
      font-size: 10.5px; font-weight: 600; border-radius: 999px; padding: 3px 10px; cursor: pointer;
      transition: all 0.15s ease;
    }
    .assoc-add-btn:hover { background: var(--primary-50); color: var(--brand-text); border-color: var(--primary); }
    .assoc-chip-wrap:has(.assoc-tag--company) { background: var(--primary-50); color: var(--brand-text); border-color: var(--primary-200); }
    .assoc-chip-wrap:has(.assoc-tag--contact) { background: var(--warning-bg); color: var(--warning); border-color: var(--warning-border); }
    .assoc-chip-wrap:has(.assoc-tag--deal) { background: var(--primary-50); color: var(--brand-text); border-color: var(--primary-200); }
    .assoc-tag--company { color: var(--brand-text); }
    .assoc-tag--contact { color: var(--warning); }
    .assoc-tag--deal { color: var(--brand-text); }
  `]
})
export class EmailThreadComponent {
  private sanitizer = inject(DomSanitizer);
  private communicationApi = inject(CommunicationApiService);
  private toast = inject(ToastService);
  private authService = inject(AuthService);

  /**
   * All EMAIL activities that share the same gmailThreadId.
   * Stored in a signal: the computed values below (order, latest message, subject) must refresh when a reply is
   * added to a thread that is already on screen. With a plain field they kept their first value until a page reload.
   */
  private readonly threadActivitiesSignal = signal<ActivityResponse[]>([]);
  @Input({ required: true })
  set threadActivities(value: ActivityResponse[]) { this.threadActivitiesSignal.set(value ?? []); }
  get threadActivities(): ActivityResponse[] { return this.threadActivitiesSignal(); }
  /** Whether the current user can reply (has activity.create permission). */
  @Input() canReply = true;

  @Output() reply = new EventEmitter<ReplyContext>();
  @Output() messageClick = new EventEmitter<ActivityResponse>();
  @Output() threadSynced = new EventEmitter<void>();

  showMenu = signal(false);
  expandedMsgIds = signal<Set<string>>(new Set());
  allHistoryExpanded = signal(false);
  syncing = signal(false);
  showLinkDialog = signal(false);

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

  /** The campaign email in this thread, if a campaign started it (replies to it carry no marker of their own). */
  campaignMsg = computed((): ActivityResponse | undefined => this.sortedMessages().find(m => !!m.campaignId));

  latestMsg = computed((): ActivityResponse | undefined => {
    const msgs = this.sortedMessages();
    return msgs[msgs.length - 1] || this.threadActivities[0];
  });

  subject = computed(() => {
    // Use the chronologically earliest message for the thread subject (most reliable source).
    // threadActivities is not guaranteed to be sorted, so sort by date ascending first.
    const sorted = [...this.threadActivities].sort((a, b) => {
      const timeA = parseUtcDate(a.activityDate || a.createdAt)?.getTime() || 0;
      const timeB = parseUtcDate(b.activityDate || b.createdAt)?.getTime() || 0;
      return timeA - timeB;
    });
    // Find the first non-blank subject across all messages (earliest message wins)
    for (const msg of sorted) {
      if (msg.subject && msg.subject.trim() && msg.subject !== '(No Subject)') {
        return msg.subject;
      }
    }
    return '(No subject)';
  });

  gmailThreadId = computed(() => {
    const first = this.threadActivities.find(a => !!a.gmailThreadId);
    return first?.gmailThreadId || '';
  });

  openLinkDialog(event: MouseEvent) {
    event.stopPropagation();
    this.showLinkDialog.set(true);
  }

  onLinked() {
    this.showLinkDialog.set(false);
    this.threadSynced.emit();
  }

  unlink(assoc: { toObjectType: string; toRecordId: string }, event: MouseEvent) {
    event.stopPropagation();
    event.preventDefault();
    const id = this.gmailThreadId();
    if (!id) return;
    this.communicationApi.removeThreadAssociation(id, assoc.toObjectType, assoc.toRecordId).subscribe({
      next: () => {
        this.toast.success('Unlinked.');
        this.threadSynced.emit();
      },
      error: (err) => this.toast.error(err.error?.error?.message || err.error?.message || 'Could not unlink.')
    });
  }

  openInGmail(event: MouseEvent) {
    event.stopPropagation();
    const id = this.gmailThreadId();
    if (id) {
      window.open(`https://mail.google.com/mail/u/0/#inbox/${id}`, '_blank', 'noopener,noreferrer');
    }
  }

  syncThread(event: MouseEvent) {
    event.stopPropagation();
    const threadId = this.gmailThreadId();
    if (!threadId || this.syncing()) return;

    this.syncing.set(true);

    // The backend uses the user's server-side Google connection; no browser token or popup is involved.
    this.communicationApi.syncThread(threadId).subscribe({
      next: (res) => {
        this.syncing.set(false);
        this.showMenu.set(false);
        const data: any = res.data;
        if (data?.status === 'SKIPPED') {
          this.toast.info?.(data.message || 'This conversation is not in your Gmail mailbox.');
        } else {
          this.toast.success(data?.message || 'Thread synchronized with Gmail');
        }
        this.threadSynced.emit();
      },
      error: (err) => {
        this.syncing.set(false);
        this.showMenu.set(false);
        if (err.error?.error?.code === 'GOOGLE_REAUTH_REQUIRED') {
          this.toast.error('Google is not connected. Open your profile → Integrations and click Connect Google.');
          return;
        }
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

    // Reply to the other party, decided by address (not by the Sent/Received label).
    const cleanSender = pickReplyAddress(targetMsg.emailFrom, targetMsg.emailTo, this.authService.user()?.email);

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
      ? formatCrmDateTime(targetMsg.activityDate || targetMsg.createdAt)
      : '';
    const fromStr = targetMsg.emailFrom || '';
    const content = targetMsg.bodyHtml || (targetMsg.body ? targetMsg.body.replace(/\n/g, '<br>') : '');

    if (mode === 'FORWARD') {
      bodyQuote = `<br><div class="gmail_quote">---------- Forwarded message ---------<br>From: ${fromStr}<br>Date: ${dateStr}<br>Subject: ${targetMsg.subject || ''}<br>To: ${targetMsg.emailTo || ''}<br><br>${content}</div>`;
    } else {
      bodyQuote = `<br><div class="gmail_quote">On ${dateStr}, &lt;${fromStr}&gt; wrote:<br><blockquote style="margin: 0 0 0 0.8ex; border-left: 1px var(--border-dark) solid; padding-left: 1ex; color: var(--text-secondary);">${content}</blockquote></div>`;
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
