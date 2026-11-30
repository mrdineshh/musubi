import { Component, Directive, ElementRef, AfterViewInit, OnDestroy, Input, Output, EventEmitter, signal, computed, inject, HostListener } from '@angular/core';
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
import { FavoritesService } from '../../../core/services/favorites.service';
import { UserAvatarComponent } from '../user-avatar/user-avatar.component';

/** Marks its element with the class "is-clipped" while its content is taller than the box (so the card can offer "Read full mail"). */
@Directive({ selector: '[crmClipFlag]', standalone: true })
export class ClipFlagDirective implements AfterViewInit, OnDestroy {
  private el = inject(ElementRef<HTMLElement>);
  private ro?: ResizeObserver;
  private mo?: MutationObserver;
  private check = () => {
    const e = this.el.nativeElement as HTMLElement;
    e.classList.toggle('is-clipped', e.scrollHeight > e.clientHeight + 2);
  };
  ngAfterViewInit() {
    this.check();
    if (typeof ResizeObserver !== 'undefined') { this.ro = new ResizeObserver(this.check); this.ro.observe(this.el.nativeElement); }
    if (typeof MutationObserver !== 'undefined') { this.mo = new MutationObserver(this.check); this.mo.observe(this.el.nativeElement, { childList: true, subtree: true, attributes: true }); }
    // images load after the first check
    this.el.nativeElement.addEventListener('load', this.check, true);
  }
  ngOnDestroy() { this.ro?.disconnect(); this.mo?.disconnect(); this.el.nativeElement.removeEventListener('load', this.check, true); }
}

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
  imports: [CommonModule, RouterModule, EmailHtmlRendererComponent, AddAssociationDialogComponent, ClipFlagDirective, UserAvatarComponent],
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
          </div>

          <div class="email-header-right">
            <button
              *ngIf="sortedMessages().length > 1"
              type="button"
              class="thread-count-pill"
              (click)="openConversation($event)"
              title="See every message in this conversation">
              Full conversation
            </button>
            <span *ngIf="campaignMsg() as cm" class="campaign-badge" [title]="'Sent by the campaign ' + (cm.campaignName || '')"><svg width="8" height="8" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M3 11l18-5v12L3 14v-3z"/><path d="M11.6 16.8a3 3 0 1 1-5.8-1.6"/></svg>Campaign</span>
            <span *ngIf="latestMsg()?.deletedInGmail" class="deleted-badge" title="The mailbox owner deleted this email in Gmail. The CRM keeps its copy.">Deleted in Gmail</span>
          </div>
        </div>

        <!-- Latest message of the thread -->
        <div class="thread-messages-list" *ngIf="latestMsg() as msg">
          <ng-container *ngTemplateOutlet="messageTpl; context: { $implicit: msg, modal: false }"></ng-container>
        </div>

        <crm-add-association-dialog
          *ngIf="showLinkDialog()"
          [baseType]="entityType"
          [baseId]="entityId"
          [emailThreadId]="gmailThreadId()"
          [linked]="latestMsg()?.associations || []"
          (saved)="onLinked()"
          (cancel)="showLinkDialog.set(false)">
        </crm-add-association-dialog>

      </div>
    </div>

    <!-- One message, laid out like Gmail: avatar, name and address, "to ..." with a details drop-down, time, star, menu -->
    <ng-template #messageTpl let-msg let-modal="modal">
      <div class="thread-message-card gm" [class.in-modal]="modal">
        <div class="gm-head" [class.gm-clickable]="modal" (click)="modal && toggleMsg(msg.id, $event)">
          <crm-user-avatar class="gm-avatar" [name]="senderName(msg)" [email]="senderAddr(msg)" [size]="28"></crm-user-avatar>
          <div class="gm-who">
            <div class="gm-l1"><span class="gm-name">{{ senderName(msg) }}</span><span class="gm-addr" *ngIf="senderAddr(msg)">&lt;{{ senderAddr(msg) }}&gt;</span></div>
            <div class="gm-l2" *ngIf="!modal || isOpen(msg.id); else snippetTpl">
              <span class="gm-to">to {{ recipientsShort(msg) }}</span>
              <button type="button" class="gm-more" title="Show details" (click)="toggleRecipients(msg.id, $event)">{{ recipientsOpen(msg.id) ? '▴' : '▾' }}</button>
            </div>
            <ng-template #snippetTpl><div class="gm-l2 gm-snippet">{{ truncate(msg.body || '', 110) }}</div></ng-template>
          </div>
          <div class="gm-right">
            <ng-container *ngIf="!modal">
            <div class="ac-pop-wrap" *ngIf="canReply || (latestMsg()?.associations?.length || 0) > 0">
                  <button type="button" class="ac-pop-btn" [class.open]="assocOpen()" (click)="assocOpen.set(!assocOpen()); $event.stopPropagation()">Associated <span class="ac-caret">▾</span></button>
                  <div class="ac-pop" *ngIf="assocOpen()" (click)="$event.stopPropagation()">
                    <div class="ac-pop-title">Associated with</div>
                    <div class="assoc-badges-wrap">
                      <span *ngFor="let assoc of latestMsg()?.associations" class="assoc-chip-wrap">
                        <a [routerLink]="getAssocLink(assoc)" class="assoc-tag-badge" [ngClass]="'assoc-tag--' + assoc.toObjectType.toLowerCase()" (click)="$event.stopPropagation()">{{ assoc.targetDisplayName || assoc.toObjectType }}</a>
                        <button *ngIf="canReply" type="button" class="assoc-remove" title="Unlink from this record" (click)="unlink(assoc, $event)">×</button>
                      </span>
                      <button *ngIf="canReply && gmailThreadId()" type="button" class="assoc-add-btn" (click)="openLinkDialog($event)">+ Link record</button>
                    </div>
                  </div>
                </div>
            </ng-container>
            <span class="gm-time">{{ formatDate(msg.activityDate || msg.createdAt) }}</span>
            <button type="button" class="gm-star" [class.on]="fav.isFav(msg.id)" (click)="fav.toggle(msg.id); $event.stopPropagation()" title="Favourite">{{ fav.isFav(msg.id) ? '★' : '☆' }}</button>
            <ng-container *ngIf="!modal">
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
              </div>
            </div>
            </ng-container>
          </div>
        </div>
        <ng-container *ngIf="!modal || isOpen(msg.id)">
          <div class="gm-details" *ngIf="recipientsOpen(msg.id)">
            <div class="meta-row" *ngIf="msg.emailFrom"><span class="meta-label">From:</span><span class="meta-value">{{ getSenderFullDisplay(msg) }}</span></div>
            <div class="meta-row" *ngIf="msg.emailTo"><span class="meta-label">To:</span><span class="meta-value">{{ msg.emailTo }}</span></div>
            <div class="meta-row" *ngIf="msg.emailCc"><span class="meta-label">Cc:</span><span class="meta-value">{{ msg.emailCc }}</span></div>
            <div class="meta-row" *ngIf="msg.emailBcc"><span class="meta-label">Bcc:</span><span class="meta-value">{{ msg.emailBcc }}</span></div>
            <div class="meta-row"><span class="meta-label">Date:</span><span class="meta-value">{{ formatDate(msg.activityDate || msg.createdAt) }}</span></div>
          </div>
          <!-- In the timeline every mail has the same box: the mail as it was written (formatting, signature), clipped
               at the bottom with a fade; "Read full mail" opens all of it. -->
          <div class="gm-card-body" crmClipFlag *ngIf="!modal">
            <crm-email-html-renderer
              [htmlContent]="msg.bodyHtml"
              [fallbackText]="msg.body"
              [attachmentMetadata]="msg.attachmentMetadata"
              [gmailMessageId]="msg.gmailMessageId">
            </crm-email-html-renderer>
          </div>
          <div class="email-body-content body-scroll" *ngIf="modal">
            <crm-email-html-renderer
              [htmlContent]="msg.bodyHtml"
              [fallbackText]="msg.body"
              [attachmentMetadata]="msg.attachmentMetadata"
              [gmailMessageId]="msg.gmailMessageId">
            </crm-email-html-renderer>
          </div>
          <div class="email-actions-footer" *ngIf="canReply || !modal">
            <ng-container *ngIf="canReply">
              <button type="button" class="btn-email-action" (click)="onReplyToMessage(msg, 'REPLY'); closeConversation()" title="Reply to sender">↩ Reply</button>
              <button type="button" class="btn-email-action" (click)="onReplyToMessage(msg, 'REPLY_ALL'); closeConversation()" title="Reply to all">⇇ Reply All</button>
              <button type="button" class="btn-email-action" (click)="onReplyToMessage(msg, 'FORWARD'); closeConversation()" title="Forward email">↪ Forward</button>
            </ng-container>
            <button *ngIf="!modal" type="button" class="btn-read-full" (click)="openFullMail(msg, $event)" title="Open this mail in full">Read full mail</button>
          </div>
        </ng-container>
      </div>
    </ng-template>

    <!-- Full conversation: every message from the first to the last, each with its own scroll -->
    <div class="conv-overlay" *ngIf="showConversation()" (click)="closeConversation()">
      <div class="conv-panel" role="dialog" aria-modal="true" (click)="$event.stopPropagation()">
        <div class="conv-head">
          <div class="conv-title">
            <h3>{{ subject() }}</h3>
            <span class="conv-sub">{{ popupMsgs().length > 1 ? popupMsgs().length + ' messages, oldest first' : 'Full mail' }}</span>
          </div>
          <button type="button" class="conv-close" (click)="closeConversation()" title="Close">×</button>
        </div>
        <div class="conv-body">
          <ng-container *ngFor="let m of popupMsgs()">
            <ng-container *ngTemplateOutlet="messageTpl; context: { $implicit: m, modal: true }"></ng-container>
          </ng-container>
        </div>
      </div>
    </div>
  `,
  styles: [`
    .gm-head { display: flex; align-items: flex-start; gap: 8px; padding: 2px 0 4px; }
    .gm-clickable { cursor: pointer; }
    .gm-avatar { flex: none; }
    .gm-who { flex: 1; min-width: 0; }
    .gm-l1 { display: flex; align-items: baseline; gap: 5px; min-width: 0; }
    .gm-name { font-size: 11px; font-weight: 700; color: var(--text-heading); white-space: nowrap; }
    .gm-addr { font-size: 10px; color: var(--text-muted); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
    .gm-l2 { display: flex; align-items: center; gap: 2px; font-size: 10px; color: var(--text-secondary); min-width: 0; }
    .gm-to { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
    .gm-snippet { color: var(--text-muted); display: block; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
    .gm-more { background: none; border: 0; padding: 0 3px; font-size: 10px; color: var(--text-secondary); cursor: pointer; border-radius: 3px; }
    .gm-more:hover { background: var(--bg-surface-hover); color: var(--text-primary); }
    .gm-right { flex: none; display: flex; align-items: center; gap: 4px; }
    .gm-time { font-size: 10px; color: var(--text-muted); white-space: nowrap; }
    .gm-card-body { position: relative; max-height: 190px; overflow: hidden; margin: 2px 0 6px 36px; }
    .gm-card-body.is-clipped::after { content: ''; position: absolute; left: 0; right: 0; bottom: 0; height: 40px; pointer-events: none; background: linear-gradient(to bottom, transparent, var(--bg-surface)); }
    /* the button exists in every card but shows only when the mail does not fit */
    .btn-read-full { display: none; }
    .gm-card-body.is-clipped ~ .email-actions-footer .btn-read-full { display: inline-block; }
    .gm-preview { margin: 2px 0 6px 36px; font-size: 11px; line-height: 1.5; color: var(--text-primary); }
    .gm-preview-text { display: -webkit-box; -webkit-line-clamp: 3; -webkit-box-orient: vertical; overflow: hidden; min-height: 4.5em; }
    .gm-preview-att { display: block; margin-top: 2px; font-size: 10px; color: var(--text-muted); }
    .btn-read-full { margin-left: auto; background: var(--bg-surface-subtle); border: 1px solid var(--border); border-radius: 6px; padding: 2px 9px; font-size: 10px; font-weight: 700; color: var(--brand-text); cursor: pointer; }
    .btn-read-full:hover { border-color: var(--primary); background: var(--primary-50); }
    .gm-star { background: none; border: 0; padding: 0 3px; font-size: 14px; line-height: 1; color: var(--text-muted); cursor: pointer; }
    .gm-star:hover { color: var(--viz-amber); }
    .gm-star.on { color: var(--viz-amber); }
    .gm-details { margin: 2px 0 6px 36px; padding: 6px 10px; border: 1px solid var(--border); border-radius: 8px; background: var(--bg-surface); box-shadow: var(--shadow-sm); }
    .gm .email-body-content, .gm .email-actions-footer { margin-left: 36px; }
    .thread-message-card.in-modal .gm-head { padding: 0; }
    .ac-pop-wrap { position: relative; }
    .ac-pop-btn { background: var(--bg-surface-subtle); border: 1px solid var(--border); border-radius: 6px; height: 24px; padding: 0 9px; font-size: 10px; font-weight: 600; color: var(--text-secondary); cursor: pointer; display: inline-flex; align-items: center; gap: 5px; }
    .ac-pop-btn:hover, .ac-pop-btn.open { color: var(--brand-text); border-color: var(--border-dark); }
    .ac-caret { font-size: 9px; }
    .ac-pop { position: absolute; right: 0; top: calc(100% + 4px); z-index: 40; min-width: 220px; max-width: 340px; padding: 8px 10px; background: var(--bg-surface); border: 1px solid var(--border); border-radius: 8px; box-shadow: var(--shadow-pop); cursor: default; }
    .ac-pop-title { font-size: 9px; font-weight: 700; letter-spacing: 0.04em; text-transform: uppercase; color: var(--text-muted); margin-bottom: 6px; }
    .assoc-toggle { background: var(--bg-surface-subtle); border: 1px solid var(--border); border-radius: 6px; padding: 2px 8px; font-size: 10px; font-weight: 600; color: var(--text-secondary); cursor: pointer; display: inline-flex; align-items: center; gap: 6px; line-height: 1.5; }
    .assoc-toggle:hover { color: var(--brand-text); border-color: var(--border-dark); }
    .assoc-caret { font-size: 8px; margin-left: 2px; }
    /* the Associated dropdown sits on its own line; its records open underneath, not beside it */
    .associated-chips-footer { flex-direction: column !important; align-items: flex-start !important; gap: 6px; }
    .thread-message-card.in-modal { border: 1px solid var(--border); border-radius: 8px; padding: 8px 10px; margin-bottom: 10px; background: var(--bg-surface); }
    .body-scroll { max-height: calc(min(780px, 100vh - 40px) - 230px); overflow: auto; border-top: 1px solid var(--border-light); margin-top: 4px; }
    .thread-message-card.in-modal { scroll-snap-align: start; }
    /* in the timeline a long email keeps a fixed height and scrolls inside, so one mail never pushes the page down */
    .conv-overlay { position: fixed; inset: 0; z-index: 1300; background: var(--bg-overlay); display: flex; align-items: center; justify-content: center; padding: 20px; }
    .conv-panel { width: min(860px, 100%); height: min(720px, 100%); display: flex; flex-direction: column; background: var(--bg-surface); border: 1px solid var(--border); border-radius: 12px; box-shadow: var(--shadow-pop); overflow: hidden; }
    .conv-head { display: flex; align-items: flex-start; justify-content: space-between; gap: 12px; padding: 12px 16px; border-bottom: 1px solid var(--border); background: var(--bg-surface-subtle); }
    .conv-title h3 { margin: 0; font-size: 13px; color: var(--text-heading); }
    .conv-sub { font-size: 10px; color: var(--text-muted); }
    .conv-close { background: none; border: 0; font-size: 20px; line-height: 1; color: var(--text-secondary); cursor: pointer; }
    .conv-close:hover { color: var(--text-primary); }
    .conv-body { padding: 12px 16px; overflow-y: auto; flex: 1; scroll-snap-type: y proximity; scroll-padding-top: 12px; }

    .timeline-entry {
      display: flex;
      gap: 9px;
      position: relative;
      padding-bottom: 12px;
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
      font-size: 10px;
      font-weight: 700;
      background: var(--primary);
      color: var(--text-on-primary);
      border: 1px solid var(--primary);
      padding: 3px 10px;
      border-radius: 6px;
      cursor: pointer;
      user-select: none;
      white-space: nowrap;
      box-shadow: var(--shadow-xs);
      transition: background 0.15s ease, box-shadow 0.15s ease;
    }
    .thread-count-pill:hover {
      background: var(--primary-hover);
      box-shadow: var(--shadow-sm);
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
    /* Same chips as the other activity cards (see activity-item): small blue pills, deals in amber. */
    .assoc-chip-wrap { display: inline-flex; align-items: center; gap: 2px; }
    .assoc-tag-badge {
      display: inline-flex;
      align-items: center;
      padding: 1px 4.5px;
      border-radius: 9999px;
      font-size: 8.5px;
      font-weight: 600;
      text-decoration: none;
      background: var(--primary-50);
      color: var(--brand-text);
      border: 1px solid var(--primary-200);
      white-space: nowrap;
    }
    .assoc-tag--company, .assoc-tag--contact { background: var(--primary-50); color: var(--brand-text); }
    .assoc-tag--deal { background: var(--warning-bg); color: var(--warning); }
    .assoc-remove {
      display: inline-flex; align-items: center; justify-content: center;
      width: 14px; height: 14px; border: none; border-radius: 50%; background: transparent; color: var(--text-muted);
      font-size: 11px; line-height: 1; cursor: pointer; padding: 0;
    }
    .assoc-remove:hover { background: color-mix(in srgb, var(--danger) 14%, transparent); color: var(--danger); }
    .assoc-add-btn {
      border: 1px dashed var(--border-dark); background: transparent; color: var(--text-muted);
      font-size: 8.5px; font-weight: 600; border-radius: 9999px; padding: 1px 6px; cursor: pointer;
    }
    .assoc-add-btn:hover { background: var(--primary-50); color: var(--brand-text); border-color: var(--primary); }
  `]
})
export class EmailThreadComponent {
  private sanitizer = inject(DomSanitizer);
  private communicationApi = inject(CommunicationApiService);
  private toast = inject(ToastService);
  private authService = inject(AuthService);
  readonly fav = inject(FavoritesService);

  /**
   * All EMAIL activities that share the same gmailThreadId.
   * Stored in a signal: the computed values below (order, latest message, subject) must refresh when a reply is
   * added to a thread that is already on screen. With a plain field they kept their first value until a page reload.
   */
  private readonly threadActivitiesSignal = signal<ActivityResponse[]>([]);
  @Input({ required: true })
  set threadActivities(value: ActivityResponse[]) { this.threadActivitiesSignal.set(value ?? []); }
  get threadActivities(): ActivityResponse[] { return this.threadActivitiesSignal(); }
  /** The record whose timeline this conversation is shown on. */
  @Input({ required: true }) entityType!: ObjectType;
  @Input({ required: true }) entityId!: string;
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
  showConversation = signal(false);

  // ── Gmail-style message header ──
  private toggledMsgs = signal<ReadonlySet<string>>(new Set());
  private openRecipients = signal<ReadonlySet<string>>(new Set());
  /** In the conversation popup the newest message starts open and the older ones closed; a click flips each one. */
  isOpen(id: string): boolean { return this.popupMsgs().length === 1 || ((this.latestMsg()?.id === id) !== this.toggledMsgs().has(id)); }
  toggleMsg(id: string, event: MouseEvent) {
    if ((event.target as HTMLElement).closest('button, a')) return;
    this.toggledMsgs.update(set => { const n = new Set(set); if (!n.delete(id)) n.add(id); return n; });
  }
  recipientsOpen(id: string): boolean { return this.openRecipients().has(id); }
  toggleRecipients(id: string, event: MouseEvent) {
    event.stopPropagation();
    this.openRecipients.update(set => { const n = new Set(set); if (!n.delete(id)) n.add(id); return n; });
  }

  private parseAddrs(list?: string): { name: string; email: string }[] {
    if (!list) return [];
    return (list.match(/("[^"]*"|[^,])+/g) || []).map(p => p.trim()).filter(Boolean).map(p => {
      const m = /^"?([^"<]*?)"?\s*<([^>]+)>$/.exec(p);
      if (m) return { name: m[1].trim(), email: m[2].trim() };
      return { name: '', email: p.replace(/[<>]/g, '').trim() };
    });
  }
  senderName(msg?: ActivityResponse): string {
    const a = this.parseAddrs(msg?.emailFrom)[0];
    if (a) return a.name || a.email.split('@')[0];
    return msg?.createdByName || (msg?.emailDirection === 'SENT' ? 'You' : 'Sender');
  }
  senderAddr(msg?: ActivityResponse): string { return this.parseAddrs(msg?.emailFrom)[0]?.email || ''; }
  /** "Ankit, Adhish, Rajesh, …": the first few people; the arrow next to it shows everyone. */
  recipientsShort(msg?: ActivityResponse): string {
    const me = (this.authService.user()?.email || '').toLowerCase();
    const all = [...this.parseAddrs(msg?.emailTo), ...this.parseAddrs(msg?.emailCc), ...this.parseAddrs(msg?.emailBcc)];
    const names = all.map(a => (a.email.toLowerCase() === me ? 'me' : (a.name || a.email.split('@')[0]).split(/\s+/)[0]));
    if (!names.length) return msg?.emailDirection === 'SENT' ? 'recipient' : 'me';
    return names.slice(0, 3).join(', ') + (names.length > 3 ? ', …' : '');
  }
  assocOpen = signal(false);
  @HostListener('document:click') closeAssoc() { if (this.assocOpen()) this.assocOpen.set(false); }

  /** What the popup lists: the whole thread (Full conversation) or just one mail (Read full mail). */
  popupMsgs = signal<ActivityResponse[]>([]);
  openConversation(event: MouseEvent) { event.stopPropagation(); this.toggledMsgs.set(new Set()); this.popupMsgs.set(this.sortedMessages()); this.showConversation.set(true); }
  openFullMail(msg: ActivityResponse, event: MouseEvent) { event.stopPropagation(); this.toggledMsgs.set(new Set()); this.popupMsgs.set([msg]); this.showConversation.set(true); }

  /** The first sentences of a mail as plain text, without the quoted earlier messages. */
  previewText(msg?: ActivityResponse): string {
    let t = (msg?.body || '').trim();
    if (!t && msg?.bodyHtml) t = msg.bodyHtml.replace(/<(style|script)[\s\S]*?<\/\1>/gi, ' ').replace(/<[^>]+>/g, ' ').replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&');
    t = t.split(/\n?\s*On .{8,200}? wrote:/)[0].replace(/\s+/g, ' ').trim();
    if (t.length > 260) t = t.slice(0, 260).trim() + '…';
    return t || '(no text: open the full mail)';
  }
  attachCount(msg?: ActivityResponse): number {
    try { const a = JSON.parse(msg?.attachmentMetadata || '[]'); return Array.isArray(a) ? a.length : 0; } catch { return 0; }
  }
  closeConversation() { this.showConversation.set(false); }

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
