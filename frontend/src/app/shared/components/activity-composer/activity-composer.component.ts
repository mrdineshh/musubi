import { Component, Input, Output, EventEmitter, OnInit, OnChanges, OnDestroy, AfterViewInit, SimpleChanges, HostListener, inject, signal, computed, ViewChild, ElementRef } from '@angular/core';
import { CommonModule } from '@angular/common';
import { UserAvatarComponent } from '../user-avatar/user-avatar.component';
import { FormsModule } from '@angular/forms';
import { RouterModule } from '@angular/router';
import { ActivityApiService, ActivityCreateRequest, ActivityResponse, ActivityType, ActivityUpdateRequest } from '../../../core/services/api/activity-api.service';
import { MeetingApiService, MeetingCreateRequest, MeetingUpdateRequest, MeetingResponse } from '../../../core/services/api/meeting-api.service';
import { AssociationRef, ObjectType } from '../../../core/services/api/association-api.service';
import { CompanyApiService, Company } from '../../../core/services/api/company-api.service';
import { ContactApiService, Contact } from '../../../core/services/api/contact-api.service';
import { DealApiService, Deal } from '../../../core/services/api/deal-api.service';
import { UserApiService, UserDto } from '../../../core/services/api/user-api.service';
import { CommunicationApiService, SendEmailRequest, EmailAttachmentRequest } from '../../../core/services/api/communication-api.service';
import { UserSignatureApiService, UserSignatureDto } from '../../../core/services/api/user-signature-api.service';
import { ReplyContext } from '../email-thread/email-thread.component';
import { RichTextEditorComponent } from '../rich-text-editor/rich-text-editor.component';
import { AuthService } from '../../../core/auth/auth.service';
import { GoogleConnectionService } from '../../../core/services/google-connection.service';
import { RbacService } from '../../../core/auth/rbac.service';
import { AiDraftChatComponent } from '../ai-draft-chat/ai-draft-chat.component';
import { ToastService } from '../../../core/services/toast.service';
import { ConfirmDialogService } from '../../../core/services/confirm-dialog.service';
import { DateInputComponent } from '../date-input/date-input.component';
import { checkNewFiles, formatBytes } from '../../../features/campaigns/ui/attachment-rules';

export interface MentionCandidate {
  id: string;
  name: string;
  email?: string;
  type: 'CONTACT' | 'USER';
}

export interface AssociatedRecordItem {
  objectType: ObjectType;
  recordId: string;
  name: string;
  isCurrent?: boolean;
  isThreadLocked?: boolean;
}

export interface RelatedContactChoice {
  id: string;
  name: string;
  email: string;
  companyName?: string;
  dealName?: string;
}

export interface ToRecipientItem {
  email: string;
  name?: string;
  contactId?: string;
  isFixed?: boolean;
}

export interface MeetingAttendeeItem {
  email: string;
  displayName?: string;
  isFixed?: boolean;
}

export interface ComposerAttachment {
  name: string;
  size: number;
  formattedSize: string;
  type: string;
  mimeType: string;
  dataBase64: string;
}

/** Where the email window is and how big it is, in pixels. */
interface WindowBox { left: number; top: number; width: number; height: number; }

const BOX_KEY = 'econz.emailComposer.box';
const MIN_WIDTH = 520;
const MIN_HEIGHT = 380;

/** Keeps the window a usable size and its title bar on screen, however the browser window changes. */
function clampBox(b: WindowBox): WindowBox {
  const vw = window.innerWidth;
  const vh = window.innerHeight;
  const width = Math.max(Math.min(MIN_WIDTH, vw), Math.min(b.width, vw));
  const height = Math.max(Math.min(MIN_HEIGHT, vh), Math.min(b.height, vh));
  return {
    width,
    height,
    left: Math.min(Math.max(b.left, 120 - width), vw - 120),
    top: Math.min(Math.max(b.top, 0), vh - 40)
  };
}

/** The window as the user left it last time, or a large one in the middle of the page. */
function loadBox(): WindowBox {
  const vw = window.innerWidth;
  const vh = window.innerHeight;
  const width = Math.min(980, vw - 48);
  const height = Math.min(700, vh - 48);
  const centred = { width, height, left: Math.max(8, Math.round((vw - width) / 2)), top: Math.max(8, Math.round((vh - height) / 2)) };
  try {
    const saved = JSON.parse(localStorage.getItem(BOX_KEY) ?? 'null');
    if (saved && [saved.left, saved.top, saved.width, saved.height].every(n => typeof n === 'number' && isFinite(n))) {
      return clampBox(saved);
    }
  } catch { /* private window or blocked storage: start centred */ }
  return centred;
}

/**
 * Puts a signature into an email, replacing the one already there (the whole block, however many elements it holds),
 * or removes it when {@code signatureHtml} is null. A new signature goes before a quoted reply, else at the end.
 */
export function replaceSignatureBlock(emailHtml: string, signatureHtml: string | null): string {
  const doc = document.createElement('div');
  doc.innerHTML = emailHtml || '';
  const block = signatureHtml
    ? Object.assign(document.createElement('div'), { className: 'crm-signature', innerHTML: signatureHtml })
    : null;
  block?.setAttribute('style', 'margin-top:14px;margin-bottom:0;padding:0;');
  const existing = doc.querySelector('.crm-signature');
  if (existing) {
    if (block) existing.replaceWith(block); else existing.remove();
  } else if (block) {
    const quote = doc.querySelector(':scope > .gmail_quote, :scope > blockquote');
    if (quote) doc.insertBefore(block, quote); else doc.appendChild(block);
  }
  return doc.innerHTML;
}

@Component({
  selector: 'crm-activity-composer',
  standalone: true,
  imports: [DateInputComponent, CommonModule, FormsModule, RouterModule, RichTextEditorComponent, AiDraftChatComponent, UserAvatarComponent],
  template: `
    <!-- ════════════════════════════════════════════════════════════════════════ -->
    <!-- MODE 1: DOCKED FLOATING EMAIL COMPOSER (GMAIL / HUBSPOT STYLE)           -->
    <!-- ════════════════════════════════════════════════════════════════════════ -->
    <div
      *ngIf="isDockedMode || activeType() === 'EMAIL'"
      #dockCard
      class="gmail-docked-container"
      [class.is-minimized]="dockState() === 'MINIMIZED'"
      [class.is-expanded]="dockState() === 'EXPANDED'"
      [style.left.px]="floatBox()?.left"
      [style.top.px]="floatBox()?.top"
      [style.width.px]="floatBox()?.width"
      [style.height.px]="floatBox()?.height">

      <!-- DOCKED HEADER BAR -->
      <div class="docked-header" (click)="onHeaderClick($event)" (pointerdown)="startDrag($event)"
           [title]="dockState() === 'FLOATING' ? 'Drag to move. Drag the corner to resize.' : ''">
        <div class="docked-header-left">
          <div class="docked-email-icon">
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M4 4h16c1.1 0 2 .9 2 2v12c0 1.1-.9 2-2 2H4c-1.1 0-2-.9-2-2V6c0-1.1.9-2 2-2z"></path><polyline points="22,6 12,13 2,6"></polyline></svg>
          </div>
          <span class="docked-title" [title]="getHeaderTitle()">
            {{ getHeaderTitle() }}
          </span>
        </div>

        <div class="docked-header-controls">
          <!-- Minimize / Restore -->
          <button
            type="button"
            class="win-btn"
            (click)="$event.stopPropagation(); toggleMinimize()"
            [title]="dockState() === 'MINIMIZED' ? 'Restore' : 'Minimize'">
            <svg *ngIf="dockState() !== 'MINIMIZED'" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><line x1="5" y1="12" x2="19" y2="12"></line></svg>
            <svg *ngIf="dockState() === 'MINIMIZED'" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="4" y="4" width="16" height="16" rx="2" ry="2"></rect></svg>
          </button>

          <!-- Expand / Fullscreen -->
          <button
            *ngIf="dockState() !== 'MINIMIZED'"
            type="button"
            class="win-btn"
            (click)="$event.stopPropagation(); toggleExpand()"
            [title]="dockState() === 'EXPANDED' ? 'Restore size' : 'Fill the screen'">
            <svg *ngIf="dockState() !== 'EXPANDED'" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="15 3 21 3 21 9"></polyline><polyline points="9 21 3 21 3 15"></polyline><line x1="21" y1="3" x2="14" y2="10"></line><line x1="3" y1="21" x2="10" y2="14"></line></svg>
            <svg *ngIf="dockState() === 'EXPANDED'" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="4 14 10 14 10 20"></polyline><polyline points="20 10 14 10 14 4"></polyline><line x1="14" y1="10" x2="21" y2="3"></line><line x1="3" y1="21" x2="10" y2="14"></line></svg>
          </button>

          <!-- Close / Discard -->
          <button
            type="button"
            class="win-btn win-btn-close"
            (click)="$event.stopPropagation(); onCancel()"
            title="Close / Discard">
            <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><line x1="18" y1="6" x2="6" y2="18"></line><line x1="6" y1="6" x2="18" y2="18"></line></svg>
          </button>
        </div>
      </div>

      <!-- DOCKED BODY (ONLY WHEN NOT MINIMIZED) -->
      <form *ngIf="dockState() !== 'MINIMIZED'" (ngSubmit)="onSubmit()" class="docked-content-form">
        <div class="docked-split-container">
          
          <!-- ─── LEFT COLUMN: EMAIL FORM & CANVAS ──────────────────────────── -->
          <div class="docked-left-column">
            
            <!-- 1. FROM SENDER ROW -->
            <div class="email-field-row email-from-row">
              <span class="field-label">From</span>
              <div class="from-info-wrap" title="Sent from your connected Gmail">
                <crm-user-avatar [name]="currentUserName()" [email]="currentUserEmail()" [picture]="rbac.profile()?.profilePicture" [size]="20"></crm-user-avatar>
                <span class="from-email-address">{{ currentUserEmail() }}</span>
                <span class="from-gmail-badge">Gmail</span>
              </div>
            </div>

            <!-- 2. TO ROW -->
            <div class="email-field-row email-to-row">
              <span class="field-label">To</span>
              <div class="email-chips-container" (click)="onRecipientBoxClick($event)">
                <!-- Recipient Chips -->
                <span
                  *ngFor="let r of toRecipients()"
                  class="email-recipient-chip"
                  [class.fixed]="r.isFixed">
                  <crm-user-avatar [name]="r.name || r.email" [email]="r.email" [size]="12"></crm-user-avatar>
                  <span class="chip-name" [title]="r.email">{{ r.name && r.name !== r.email ? (r.name + ' <' + r.email + '>') : r.email }}</span>
                  <button
                    *ngIf="!r.isFixed"
                    type="button"
                    class="chip-remove-btn"
                    (click)="$event.stopPropagation(); removeToRecipient(r)"
                    title="Remove recipient">×</button>
                </span>

                <!-- Inline Input -->
                <input
                  #toInlineInput
                  type="text"
                  class="email-inline-input"
                  [(ngModel)]="manualToInput"
                  name="dockedManualTo"
                  (keydown)="onToInputKeydown($event)"
                  (blur)="addManualEmail()"
                  [placeholder]="toRecipients().length === 0 ? 'Enter email address or select contact' : ''" />
              </div>

              <!-- Quick Action Triggers (Right side of To row) -->
              <div class="to-row-actions">
                <!-- Add Contact Dropdown -->
                <select
                  *ngIf="availableContactsForTo().length > 0"
                  class="contact-dropdown-select"
                  (change)="onContactSelectChange($event)">
                  <option value="">+ Contact</option>
                  <option *ngFor="let c of availableContactsForTo()" [value]="c.email">
                    {{ c.name }} ({{ c.companyName ? c.companyName + ' • ' : '' }}{{ c.email }})
                  </option>
                </select>

                <!-- Cc / Bcc Toggles -->
                <button
                  type="button"
                  class="field-toggle-btn"
                  *ngIf="!showCc()"
                  (click)="showCc.set(true)">
                  Cc
                </button>
                <button
                  type="button"
                  class="field-toggle-btn"
                  *ngIf="!showBcc()"
                  (click)="showBcc.set(true)">
                  Bcc
                </button>
              </div>
            </div>

            <!-- 3. CC ROW (COLLAPSIBLE) -->
            <div *ngIf="showCc()" class="email-field-row email-cc-row">
              <span class="field-label">Cc</span>
              <div class="field-input-box">
                <input
                  type="text"
                  class="email-flat-input"
                  [(ngModel)]="emailCc"
                  name="dockedEmailCc"
                  placeholder="Add Cc recipients (comma separated)..." />
              </div>
              <button type="button" class="btn-hide-field" (click)="showCc.set(false)" title="Hide Cc">×</button>
            </div>

            <!-- 4. BCC ROW (COLLAPSIBLE) -->
            <div *ngIf="showBcc()" class="email-field-row email-bcc-row">
              <span class="field-label">Bcc</span>
              <div class="field-input-box">
                <input
                  type="text"
                  class="email-flat-input"
                  [(ngModel)]="emailBcc"
                  name="dockedEmailBcc"
                  placeholder="Add Bcc recipients (comma separated)..." />
              </div>
              <button type="button" class="btn-hide-field" (click)="showBcc.set(false)" title="Hide Bcc">×</button>
            </div>

            <!-- 5. SUBJECT ROW -->
            <div class="email-field-row email-subject-row">
              <span class="field-label">Subject</span>
              <div class="field-input-box">
                <input
                  type="text"
                  class="email-flat-input subject-input"
                  [(ngModel)]="subject"
                  name="dockedSubject"
                  placeholder="Subject"
                  required />
              </div>
            </div>

            <!-- 6. RICH TEXT EMAIL BODY CANVAS -->
            <div class="docked-editor-canvas">
              <crm-rich-text-editor
                #dockedRichEditor
                [ngModel]="emailHtmlBody()"
                (ngModelChange)="onEmailHtmlChange($event)"
                name="dockedEmailHtmlBody"
                placeholder="Write your email here..."
                toolbarPosition="bottom"
                [minHeight]="200">
              </crm-rich-text-editor>
            </div>

            <!-- 6B. DOCKED ATTACHMENTS TRAY (DIRECTLY IN COMPOSER) -->
            <div class="docked-attachment-tray" *ngIf="emailAttachments().length > 0">
              <div class="att-tray-header">
                <span class="att-tray-title">
                  <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M21.44 11.05l-9.19 9.19a6 6 0 0 1-8.49-8.49l9.19-9.19a4 4 0 0 1 5.66 5.66l-9.2 9.19a2 2 0 0 1-2.83-2.83l8.49-8.48"></path></svg>
                  <span>Attached Files ({{ emailAttachments().length }})</span>
                </span>
              </div>
              <div class="att-chips-wrap">
                <div *ngFor="let att of emailAttachments(); let i = index" class="att-composer-chip">
                  <div class="att-chip-icon">
                    <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"></path><polyline points="14 2 14 8 20 8"></polyline></svg>
                  </div>
                  <div class="att-chip-info">
                    <span class="att-chip-name" [title]="att.name">{{ att.name }}</span>
                    <span class="att-chip-size">{{ att.formattedSize }}</span>
                  </div>
                  <button type="button" class="att-chip-remove" (click)="removeAttachment(i)" title="Remove file">×</button>
                </div>
              </div>
            </div>

            <!-- 7. GMAIL STYLE BOTTOM ACTION FOOTER BAR -->
            <div class="docked-footer-bar">
              <div class="footer-left-group">
                <!-- Blue Gmail Send Button with Split Dropdown -->
                <div class="btn-send-group">
                  <button
                    type="submit"
                    class="btn-gmail-send"
                    [disabled]="submitting() || !isValid()">
                    <span>{{ submitting() ? 'Sending...' : 'Send' }}</span>
                  </button>
                </div>

                <!-- Footer Quick Icon Action Buttons -->
                <div class="footer-icons-row">
                  <!-- Toggle Formatting Toolbar -->
                  <button
                    type="button"
                    class="footer-icon-btn"
                    (click)="dockedRichEditor.toggleToolbar()"
                    title="Formatting options">
                    <span style="font-weight:700; font-size:12px; text-decoration:underline;">A</span>
                  </button>

                  <!-- Attach File -->
                  <button
                    type="button"
                    class="footer-icon-btn footer-btn-attach"
                    [class.has-attachments]="emailAttachments().length > 0"
                    (click)="fileInputRef.click()"
                    title="Attach files">
                    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M21.44 11.05l-9.19 9.19a6 6 0 0 1-8.49-8.49l9.19-9.19a4 4 0 0 1 5.66 5.66l-9.2 9.19a2 2 0 0 1-2.83-2.83l8.49-8.48"></path></svg>
                    <span *ngIf="emailAttachments().length > 0" class="footer-att-badge">{{ emailAttachments().length }}</span>
                  </button>
                  <input #fileInputRef type="file" style="display:none" multiple (change)="onAttachmentSelected($event)" />

                  <!-- Insert Link -->
                  <div class="footer-popover-wrap">
                    <button
                      type="button"
                      class="footer-icon-btn"
                      [class.active]="showFooterUrlPopover()"
                      (mousedown)="$event.preventDefault()"
                      (click)="toggleFooterUrlPopover(dockedRichEditor)"
                      title="Insert link (Ctrl+K)">
                      <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71"></path><path d="M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71"></path></svg>
                    </button>
                    <div *ngIf="showFooterUrlPopover()" class="footer-url-dropdown" (mousedown)="$event.stopPropagation()">
                      <input type="text" class="footer-url-input" [(ngModel)]="footerUrlValue" name="footerUrlValue" (keydown.enter)="$event.preventDefault(); applyFooterUrl(dockedRichEditor)" placeholder="https://example.com" />
                      <button type="button" class="footer-url-apply-btn" (click)="applyFooterUrl(dockedRichEditor)">Link</button>
                      <button type="button" class="footer-url-cancel-btn" (click)="showFooterUrlPopover.set(false)">✕</button>
                    </div>
                  </div>

                  <!-- Insert Emoji -->
                  <div class="footer-popover-wrap">
                    <button
                      type="button"
                      class="footer-icon-btn"
                      (mousedown)="$event.preventDefault()"
                      (click)="toggleFooterEmoji(dockedRichEditor)"
                      title="Insert emoji">
                      <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="10"></circle><path d="M8 14s1.5 2 4 2 4-2 4-2"></path><line x1="9" y1="9" x2="9.01" y2="9"></line><line x1="15" y1="9" x2="15.01" y2="9"></line></svg>
                    </button>
                    <div *ngIf="showFooterEmoji()" class="footer-emoji-dropdown">
                      <button *ngFor="let em of emojiList" type="button" class="crm-emoji-btn" (mousedown)="$event.preventDefault()" (click)="insertEmojiToEditor(em, dockedRichEditor)">
                        {{ em }}
                      </button>
                    </div>
                  </div>

                  <!-- Compose with Gemini -->
                  <button
                    type="button"
                    class="footer-ai-btn"
                    [class.active]="showAiCompose()"
                    (click)="showAiCompose.update(v => !v)"
                    title="Describe the email and Gemini writes it">
                    <svg width="11" height="11" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M12 2c.4 4.9 2.6 7.6 8 8-5.4.4-7.6 3.1-8 8-.4-4.9-2.6-7.6-8-8 5.4-.4 7.6-3.1 8-8z"/></svg>
                    <span>Gemini</span>
                  </button>

                  <!-- Signature Sidebar Toggle -->
                  <button
                    type="button"
                    class="footer-icon-btn"
                    [class.active]="emailSidebarTab() === 'SIGNATURES'"
                    (click)="toggleSignaturesSidebar()"
                    title="Email Signatures">
                    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M12 19l7-7 3 3-7 7-3-3z"></path><path d="M18 13l-1.5-7.5L2 2l3.5 14.5L13 18l5-5z"></path><path d="M2 2l7.586 7.586"></path></svg>
                  </button>

                </div>
              </div>

              <div class="footer-right-group">
                <!-- Discard Trash Button -->
                <button
                  type="button"
                  class="btn-discard-trash"
                  (click)="onCancel()"
                  title="Discard draft">
                  <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="3 6 5 6 21 6"></polyline><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"></path></svg>
                </button>
              </div>
            </div>
          </div>

          <!-- ─── RIGHT COLUMN: CRM & CONTEXT SIDEBAR ───────────────────────── -->
          <div class="docked-crm-sidebar">
            
            <!-- Tab Switcher (CRM / Signatures) -->
            <div class="sidebar-tab-switcher">
              <button
                type="button"
                class="sidebar-tab-btn"
                [class.active]="emailSidebarTab() === 'CRM'"
                (click)="emailSidebarTab.set('CRM')">
                <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M4 22h14a2 2 0 0 0 2-2V7.5L14.5 2H6a2 2 0 0 0-2 2v4"></path><polyline points="14 2 14 8 20 8"></polyline></svg>
                <span>CRM</span>
              </button>
              <button
                type="button"
                class="sidebar-tab-btn"
                [class.active]="emailSidebarTab() === 'SIGNATURES'"
                (click)="emailSidebarTab.set('SIGNATURES')">
                <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M12 19l7-7 3 3-7 7-3-3z"></path><path d="M18 13l-1.5-7.5L2 2l3.5 14.5L13 18l5-5z"></path><path d="M2 2l7.586 7.586"></path></svg>
                <span>Signatures</span>
              </button>
            </div>

            <!-- TAB 1: CRM CONTEXT -->
            <div *ngIf="emailSidebarTab() === 'CRM'" class="sidebar-pane-body">
              
              <!-- 1. Associated Records Section -->
              <div class="sidebar-crm-section">
                <div class="sidebar-crm-sec-title">
                  <div class="sec-title-left">
                    <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71"></path><path d="M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71"></path></svg>
                    <span>Associated Records</span>
                  </div>
                  <span class="sec-count">{{ selectedAssociations().length }}</span>
                </div>
                <p class="sidebar-sec-hint">The email shows on the timeline of each record here.</p>

                <!-- Record Pills Column -->
                <div class="sidebar-assoc-chips-col">
                  <div
                    *ngFor="let item of selectedAssociations()"
                    class="sidebar-assoc-pill assoc-pill--{{ item.objectType.toLowerCase() }}">
                    <span class="sidebar-pill-type">{{ item.objectType === 'CONTACT' ? 'Contact' : (item.objectType === 'COMPANY' ? 'Company' : 'Deal') }}</span>
                    <span class="sidebar-pill-name" [title]="item.name">{{ item.name }}</span>
                    <button
                      *ngIf="canRemoveAssociation(item)"
                      type="button"
                      class="sidebar-pill-del"
                      (click)="removeAssociation(item)"
                      title="Remove record">×</button>
                  </div>
                </div>

                <!-- Add Association Popover Trigger -->
                <div class="sidebar-assoc-add-wrap" *ngIf="availableCandidates().length > 0">
                  <button type="button" class="btn-sidebar-assoc-add" (click)="toggleAddDropdown()">
                    <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><line x1="12" y1="5" x2="12" y2="19"></line><line x1="5" y1="12" x2="19" y2="12"></line></svg>
                    <span>Add Company or Deal</span>
                  </button>

                  <div *ngIf="showAddDropdown()" class="assoc-docked-dropdown">
                    <div class="assoc-docked-dropdown-header">
                      <span>Associate Record:</span>
                      <button type="button" class="btn-close-mini" (click)="toggleAddDropdown()">×</button>
                    </div>
                    <div class="assoc-docked-dropdown-list">
                      <button
                        *ngFor="let cand of availableCandidates()"
                        type="button"
                        class="assoc-docked-item"
                        (click)="addAssociation(cand)">
                        <span class="assoc-type-badge assoc-type--{{ cand.objectType.toLowerCase() }}">{{ cand.objectType }}</span>
                        <span class="assoc-item-name">{{ cand.name }}</span>
                      </button>
                    </div>
                  </div>
                </div>
              </div>

              <!-- 2. Attachments Section -->
              <div class="sidebar-crm-section">
                <div class="sidebar-crm-sec-title">
                  <div class="sec-title-left">
                    <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M21.44 11.05l-9.19 9.19a6 6 0 0 1-8.49-8.49l9.19-9.19a4 4 0 0 1 5.66 5.66l-9.2 9.19a2 2 0 0 1-2.83-2.83l8.49-8.48"></path></svg>
                    <span>Attachments ({{ emailAttachments().length }})</span>
                  </div>
                </div>

                <p class="sidebar-sec-hint" *ngIf="emailAttachments().length === 0">No files yet. Up to 10 files, 15 MB in total.</p>
                <!-- Attachment Cards -->
                <div class="sidebar-att-list" *ngIf="emailAttachments().length > 0">
                  <div *ngFor="let att of emailAttachments(); let i = index" class="sidebar-att-card">
                    <div class="sidebar-att-icon-badge" [ngClass]="'badge-' + att.type">
                      <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"></path><polyline points="14 2 14 8 20 8"></polyline></svg>
                    </div>
                    <div class="sidebar-att-meta">
                      <span class="sidebar-att-name" [title]="att.name">{{ att.name }}</span>
                      <span class="sidebar-att-size">{{ att.formattedSize }}</span>
                    </div>
                    <button type="button" class="sidebar-att-del-btn" (click)="removeAttachment(i)" title="Remove file">×</button>
                  </div>
                </div>

                <!-- Add File Button -->
                <button type="button" class="btn-sidebar-add-file" (click)="fileInputRef.click()">
                  <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><line x1="12" y1="5" x2="12" y2="19"></line><line x1="5" y1="12" x2="19" y2="12"></line></svg>
                  <span>Attach file</span>
                </button>
              </div>

            </div>

            <!-- TAB 2: SIGNATURES -->
            <div *ngIf="emailSidebarTab() === 'SIGNATURES'" class="sidebar-pane-body">
              <div class="sidebar-signatures-tip">
                Select a signature to apply to this email:
              </div>

              <div class="sidebar-signatures-list">
                <!-- No Signature Option -->
                <button
                  type="button"
                  class="sidebar-signature-card"
                  [class.active]="!selectedSignatureId()"
                  (click)="selectSignature('')">
                  <div class="sig-card-header">
                    <span class="sig-card-title">No Signature</span>
                    <span *ngIf="!selectedSignatureId()" class="sig-card-active-check">✓</span>
                  </div>
                  <div class="sig-card-preview">Send without an automatic signature block</div>
                </button>

                <!-- User Signatures List -->
                <button
                  *ngFor="let s of userSignatures()"
                  type="button"
                  class="sidebar-signature-card"
                  [class.active]="selectedSignatureId() === s.id"
                  (click)="selectSignature(s.id)">
                  <div class="sig-card-header">
                    <div class="sig-card-title-group">
                      <span class="sig-card-title">{{ s.name }}</span>
                      <span *ngIf="s.isDefault" class="sig-default-badge">Default</span>
                    </div>
                    <span *ngIf="selectedSignatureId() === s.id" class="sig-card-active-check">✓</span>
                  </div>
                  <div class="sig-card-preview-content" [innerHTML]="s.htmlContent"></div>
                </button>
              </div>

              <!-- Manage Signatures Link in Settings -->
              <div class="sidebar-sig-footer">
                <a routerLink="/profile" class="btn-sidebar-manage-sig" target="_blank">
                  <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="3"></circle><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 0 1 0 2.83 2 2 0 0 1-2.83 0l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-2 2 2 2 0 0 1-2-2v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 0 1-2.83 0 2 2 0 0 1 0-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1-2-2 2 2 0 0 1 2-2h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 0 1 0-2.83 2 2 0 0 1 2.83 0l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 2-2 2 2 0 0 1 2 2v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 0 1 2.83 0 2 2 0 0 1 0 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 2 2 2 2 0 0 1-2 2h-.09a1.65 1.65 0 0 0-1.51 1z"></path></svg>
                  <span>+ Manage signatures in Settings</span>
                </a>
              </div>
            </div>

          </div>

        </div>
      </form>

      <!-- Gemini writing help: inside the window, so it moves and resizes with it. -->
      <div class="ai-compose-dock">
        <crm-ai-draft-chat purpose="CRM_EMAIL" title="Compose with Gemini"
        [open]="showAiCompose() && dockState() !== 'MINIMIZED'" [getDraft]="aiDraft"
        [recipients]="aiRecipients()" [senderName]="currentUserName()" [signatureAdded]="aiSignatureAdded()"
        intro="Tell me what the email should say. I will write it for you, and you can ask me to change the tone, the length or anything else."
        placeholder="e.g. Thank Asha for today's call and propose Thursday for the demo"
        (apply)="applyAi($event)" (close)="showAiCompose.set(false)"></crm-ai-draft-chat>
      </div>
    </div>

    <!-- ════════════════════════════════════════════════════════════════════════ -->
    <!-- MODE 2: MODERN 2-COLUMN MODAL DIALOG (MEETING, NOTE, CALL, TASK)         -->
    <!-- ════════════════════════════════════════════════════════════════════════ -->
    <div
      *ngIf="!isDockedMode && activeType() !== 'EMAIL'"
      class="crm-modal-container">

      <!-- ─── 1. MODAL HEADER ──────────────────────────────────────────────── -->
      <div class="crm-modal-header">
        <div class="crm-header-left">
          <div class="crm-type-badge-icon" [ngClass]="'icon--' + activeType().toLowerCase()">
            <!-- Meeting icon -->
            <svg *ngIf="activeType() === 'MEETING'" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
              <rect x="3" y="4" width="18" height="18" rx="2" ry="2"></rect>
              <line x1="16" y1="2" x2="16" y2="6"></line>
              <line x1="8" y1="2" x2="8" y2="6"></line>
              <line x1="3" y1="10" x2="21" y2="10"></line>
            </svg>
            <!-- Call icon -->
            <svg *ngIf="activeType() === 'CALL'" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
              <path d="M22 16.92v3a2 2 0 0 1-2.18 2 19.79 19.79 0 0 1-8.63-3.07 19.5 19.5 0 0 1-6-6 19.79 19.79 0 0 1-3.07-8.67A2 2 0 0 1 4.11 2h3a2 2 0 0 1 2 1.72 12.84 12.84 0 0 0 .7 2.81 2 2 0 0 1-.45 2.11L8.09 9.91a16 16 0 0 0 6 6l1.27-1.27a2 2 0 0 1 2.11-.45 12.84 12.84 0 0 0 2.81.7A2 2 0 0 1 22 16.92z"></path>
            </svg>
            <!-- Note icon -->
            <svg *ngIf="activeType() === 'NOTE'" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
              <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"></path>
              <polyline points="14 2 14 8 20 8"></polyline>
              <line x1="16" y1="13" x2="8" y2="13"></line>
              <line x1="16" y1="17" x2="8" y2="17"></line>
            </svg>
            <!-- Task icon -->
            <svg *ngIf="activeType() === 'TASK'" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
              <polyline points="9 11 12 14 22 4"></polyline>
              <path d="M21 12v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11"></path>
            </svg>
          </div>

          <div class="crm-header-text-block">
            <div class="crm-modal-main-title">
              {{ getModalTitle() }}
            </div>
            <div class="crm-modal-main-subtitle">
              {{ getModalSubtitle() }}
            </div>
          </div>
        </div>



        <div class="crm-header-right">
          <!-- Status / Outcome badge (when editing) - read-only status indicator -->
          <div *ngIf="editActivity && activeType() === 'MEETING'" class="crm-outcome-badge-wrap">
            <span class="crm-outcome-badge-static">
              ● {{ meetingOutcome === 'NO_SHOW' ? 'No Show' : (meetingOutcome | titlecase) }}
            </span>
          </div>

          <button type="button" class="crm-btn-close-circle" (click)="onCancel()" title="Close">
            <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"><line x1="18" y1="6" x2="6" y2="18"></line><line x1="6" y1="6" x2="18" y2="18"></line></svg>
          </button>
        </div>
      </div>

      <!-- ─── 2. TWO-COLUMN MODAL BODY ─────────────────────────────────────── -->
      <form (ngSubmit)="onSubmit()" class="crm-modal-form-body">
        
        <!-- ─── LEFT MAIN COLUMN (~68%) ─────────────────────────────────────── -->
        <div class="crm-left-column">
          
          <!-- A. TITLE / SUBJECT FIELD -->
          <div class="crm-form-group">
            <label class="crm-field-label">
              {{ activeType() === 'MEETING' ? 'Title' : (activeType() === 'CALL' ? 'Call Subject' : (activeType() === 'TASK' ? 'Task Subject' : 'Title')) }}
              <span class="crm-req-star" *ngIf="activeType() !== 'NOTE'">*</span>
            </label>
            <input
              type="text"
              class="crm-text-input crm-title-input"
              [(ngModel)]="subject"
              name="modalSubject"
              [placeholder]="getSubjectPlaceholder()"
              [required]="activeType() !== 'NOTE'" />
          </div>

          <!-- B. MEETING: WHEN -->
          <div *ngIf="activeType() === 'MEETING'" class="crm-mtg-card">
            <div class="crm-mtg-card-head">
              <span class="crm-mtg-card-icon"><svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="10"></circle><polyline points="12 6 12 12 16 14"></polyline></svg></span>
              <span class="crm-mtg-card-title">When</span>
              <span class="crm-mtg-card-meta">{{ meetingDurationLabel() }}</span>
            </div>
            <div class="crm-mtg-when-grid">
              <div class="crm-dt-group">
                <label class="crm-field-label">Starts <span class="crm-req-star">*</span></label>
                <div class="crm-dt-pill-box">
                  <crm-date-input class="crm-dt-date-input" [(ngModel)]="meetingStartDate" (ngModelChange)="onMeetingStartDateChange()" name="meetingStartDate" required></crm-date-input>
                  <div class="crm-dt-divider"></div>
                  <select class="crm-dt-time-select" [(ngModel)]="meetingStartTimeOnly" (ngModelChange)="onMeetingStartTimeChange()" name="meetingStartTimeOnly">
                    <option *ngFor="let t of timeOptions" [value]="t.value">{{ t.label }}</option>
                  </select>
                </div>
              </div>
              <div class="crm-dt-group">
                <label class="crm-field-label">Ends <span class="crm-req-star">*</span></label>
                <div class="crm-dt-pill-box">
                  <crm-date-input class="crm-dt-date-input" [(ngModel)]="meetingEndDate" (ngModelChange)="onMeetingEndDateChange()" name="meetingEndDate" required></crm-date-input>
                  <div class="crm-dt-divider"></div>
                  <select class="crm-dt-time-select" [(ngModel)]="meetingEndTimeOnly" (ngModelChange)="onMeetingEndTimeChange()" name="meetingEndTimeOnly">
                    <option *ngFor="let t of timeOptions" [value]="t.value">{{ t.label }}</option>
                  </select>
                </div>
              </div>
            </div>
            <div class="crm-mtg-durations" role="group" aria-label="Duration">
              <span class="crm-mtg-durations-label">Duration</span>
              <button *ngFor="let d of durationOptions" type="button" class="crm-mtg-chip"
                      [class.active]="+meetingDurationMinutes === d.value"
                      (click)="meetingDurationMinutes = d.value; onMeetingDurationChange()">{{ shortDuration(d.value) }}</button>
            </div>
          </div>

          <!-- C. CALL SPECIFIC: DATE, TIME, DURATION & DIRECTION & OUTCOME -->
          <div *ngIf="activeType() === 'CALL'" class="crm-call-fields-grid">
            <div class="crm-form-group" style="margin:0;">
              <label class="crm-field-label">Call Date & Time <span class="crm-req-star">*</span></label>
              <div class="crm-dt-pill-box">
                <crm-date-input class="crm-dt-date-input" [(ngModel)]="callDate" name="callDate" required></crm-date-input>
                <div class="crm-dt-divider"></div>
                <select class="crm-dt-time-select" [(ngModel)]="callTime" name="callTime">
                  <option *ngFor="let t of timeOptions" [value]="t.value">{{ t.label }}</option>
                </select>
              </div>
            </div>

            <div class="crm-form-group" style="margin:0;">
              <label class="crm-field-label">Duration (minutes)</label>
              <div class="crm-dt-pill-box">
                <input
                  type="number"
                  min="0"
                  step="1"
                  class="crm-dt-date-input"
                  [(ngModel)]="callDurationMinutes"
                  name="callDurationMinutes"
                  placeholder="e.g. 5" />
              </div>
            </div>

            <div class="crm-form-group" style="margin:0;">
              <label class="crm-field-label">Direction</label>
              <div class="crm-segmented-pill-group">
                <button
                  type="button"
                  class="crm-seg-btn"
                  [class.active]="callDirection === 'OUTBOUND'"
                  (click)="callDirection = 'OUTBOUND'">
                  📞 Outbound
                </button>
                <button
                  type="button"
                  class="crm-seg-btn"
                  [class.active]="callDirection === 'INBOUND'"
                  (click)="callDirection = 'INBOUND'">
                  📥 Inbound
                </button>
              </div>
            </div>

            <div class="crm-form-group" style="margin:0;">
              <label class="crm-field-label">Outcome</label>
              <select class="crm-select-input" [(ngModel)]="callOutcome" name="callOutcome">
                <option value="Connected">Connected</option>
                <option value="Left voicemail">Left voicemail</option>
                <option value="No answer">No answer</option>
                <option value="Busy">Busy</option>
                <option value="Wrong number">Wrong number</option>
              </select>
            </div>
          </div>

          <!-- D. TASK SPECIFIC: DUE DATE, PRIORITY, STATUS -->
          <div *ngIf="activeType() === 'TASK'" class="crm-call-fields-grid">
            <div class="crm-form-group" style="margin:0;">
              <label class="crm-field-label">Due Date & Time</label>
              <div class="crm-dt-pill-box">
                <crm-date-input class="crm-dt-date-input" [(ngModel)]="taskDueDate" name="taskDueDate"></crm-date-input>
                <div class="crm-dt-divider"></div>
                <select class="crm-dt-time-select" [(ngModel)]="taskDueTime" name="taskDueTime">
                  <option *ngFor="let t of timeOptions" [value]="t.value">{{ t.label }}</option>
                </select>
              </div>
            </div>

            <div class="crm-form-group" style="margin:0;">
              <label class="crm-field-label">Priority</label>
              <select class="crm-select-input" [(ngModel)]="taskPriority" name="taskPriority">
                <option value="HIGH">High Priority</option>
                <option value="MEDIUM">Medium Priority</option>
                <option value="LOW">Low Priority</option>
              </select>
            </div>

            <div class="crm-form-group" style="margin:0;">
              <label class="crm-field-label">Status</label>
              <select class="crm-select-input" [(ngModel)]="taskStatus" name="taskStatus">
                <option value="OPEN">Open</option>
                <option value="IN_PROGRESS">In Progress</option>
                <option value="COMPLETED">Completed</option>
                <option value="DEFERRED">Deferred</option>
              </select>
            </div>
          </div>

          <!-- E. MEETING: WHERE -->
          <div *ngIf="activeType() === 'MEETING'" class="crm-location-control-section crm-mtg-card">
            <div class="crm-mtg-card-head">
              <span class="crm-mtg-card-icon"><svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M21 10c0 7-9 13-9 13s-9-6-9-13a9 9 0 0 1 18 0z"></path><circle cx="12" cy="10" r="3"></circle></svg></span>
              <span class="crm-mtg-card-title">Where</span>
            </div>
            <div class="crm-location-type-header-row">
              <div class="crm-loc-left">
                <div class="crm-segmented-pill-group">
                  <button
                    type="button"
                    class="crm-seg-btn"
                    [class.active]="meetingLocationType === 'GOOGLE_MEET'"
                    (click)="setLocationType('GOOGLE_MEET')">
                    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polygon points="23 7 16 12 23 17 23 7"></polygon><rect x="1" y="5" width="15" height="14" rx="2" ry="2"></rect></svg>
                    Google Meet
                  </button>
                  <button
                    type="button"
                    class="crm-seg-btn"
                    [class.active]="meetingLocationType === 'PHYSICAL'"
                    (click)="setLocationType('PHYSICAL')">
                    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M21 10c0 7-9 13-9 13s-9-6-9-13a9 9 0 0 1 18 0z"></path><circle cx="12" cy="10" r="3"></circle></svg>
                    In-person
                  </button>
                  <button
                    type="button"
                    class="crm-seg-btn"
                    [class.active]="meetingLocationType === 'OTHER'"
                    (click)="setLocationType('OTHER')">
                    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71"></path><path d="M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71"></path></svg>
                    Custom
                  </button>
                </div>
              </div>
            </div>

            <!-- Google Meet link display card -->
            <div *ngIf="meetingLocationType === 'GOOGLE_MEET'" class="crm-meet-card">
              <div class="crm-meet-card-left">
                <div class="crm-meet-icon-box">
                  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polygon points="23 7 16 12 23 17 23 7"></polygon><rect x="1" y="5" width="15" height="14" rx="2" ry="2"></rect></svg>
                </div>
                <div class="crm-meet-info">
                  <span class="crm-meet-label">Google Meet link · created with the meeting</span>
                  <span class="crm-meet-url">{{ getMeetingMeetUrl() }}</span>
                </div>
              </div>
              <div class="crm-meet-card-actions">
                <button type="button" class="crm-btn-copy-meet" (click)="copyMeetLink()" title="Copy Meet Link">
                  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="9" y="9" width="13" height="13" rx="2" ry="2"></rect><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"></path></svg>
                </button>
                <button type="button" class="crm-btn-join-meet" (click)="joinMeetLink()">
                  <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polygon points="23 7 16 12 23 17 23 7"></polygon><rect x="1" y="5" width="15" height="14" rx="2" ry="2"></rect></svg>
                  Join Meeting
                  <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6"></path><polyline points="15 3 21 3 21 9"></polyline><line x1="10" y1="14" x2="21" y2="3"></line></svg>
                </button>
              </div>
            </div>

            <!-- In-Person / Custom text input -->
            <div *ngIf="meetingLocationType !== 'GOOGLE_MEET'" class="crm-custom-loc-box">
              <input
                type="text"
                class="crm-text-input"
                [(ngModel)]="meetingLocation"
                name="modalMeetingLocation"
                [placeholder]="meetingLocationType === 'PHYSICAL' ? 'e.g. Conference Room A, HQ Floor 3, or Client Office' : 'e.g. https://zoom.us/j/123456 or Phone Number'" />
            </div>
          </div>

          <!-- F. MEETING: WHO -->
          <div *ngIf="activeType() === 'MEETING'" class="crm-attendees-section crm-mtg-card">
            <div class="crm-mtg-card-head">
              <span class="crm-mtg-card-icon"><svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"></path><circle cx="9" cy="7" r="4"></circle><path d="M23 21v-2a4 4 0 0 0-3-3.87"></path><path d="M16 3.13a4 4 0 0 1 0 7.75"></path></svg></span>
              <span class="crm-mtg-card-title">Who's invited</span>
              <span class="crm-mtg-card-meta">{{ meetingAttendees().length }} {{ meetingAttendees().length === 1 ? 'person' : 'people' }}</span>
            </div>
            <div class="crm-attendees-chips-wrap">
              <!-- Attendee Chip -->
              <div
                *ngFor="let att of meetingAttendees()"
                class="crm-attendee-chip"
                [class.is-locked]="isAttendeeLocked(att)">
                <crm-user-avatar [name]="att.displayName || att.email" [email]="att.email" [size]="18"></crm-user-avatar>
                <div class="crm-attendee-meta">
                  <span class="crm-attendee-name">
                    {{ att.displayName || att.email }}
                    <span *ngIf="isAttendeeLocked(att)" class="crm-attendee-locked-tag" title="Required contact for this page">(Page Contact)</span>
                  </span>
                  <span class="crm-attendee-email" *ngIf="att.displayName">{{ att.email }}</span>
                </div>
                <button
                  *ngIf="!isAttendeeLocked(att)"
                  type="button"
                  class="crm-chip-delete-btn"
                  (click)="removeMeetingAttendee(att)"
                  title="Remove attendee">
                  ×
                </button>
                <span
                  *ngIf="isAttendeeLocked(att)"
                  class="crm-chip-locked-indicator"
                  title="This contact is associated with this page and cannot be removed">
                  <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><rect x="3" y="11" width="18" height="11" rx="2" ry="2"></rect><path d="M7 11V7a5 5 0 0 1 10 0v4"></path></svg>
                </span>
              </div>

              <!-- + Add Attendee Dropdown / Popover -->
              <div class="crm-add-attendee-popover-wrap">
                <button
                  type="button"
                  class="crm-btn-add-attendee-trigger"
                  (click)="showAttendeeDropdown.update(v => !v)">
                  <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><line x1="12" y1="5" x2="12" y2="19"></line><line x1="5" y1="12" x2="19" y2="12"></line></svg>
                  <span>Add Attendee</span>
                  <svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="6 9 12 15 18 9"></polyline></svg>
                </button>

                <div *ngIf="showAttendeeDropdown()" class="crm-attendee-dropdown-menu">
                  <div class="crm-dropdown-header">
                    <span>Add Meeting Attendee</span>
                    <button type="button" class="crm-btn-close-sm" (click)="showAttendeeDropdown.set(false)">×</button>
                  </div>
                  <div class="crm-attendee-input-bar">
                    <input
                      #customAttInput
                      type="email"
                      class="crm-attendee-text-input"
                      [(ngModel)]="manualMeetingAttendeeInput"
                      name="manualMeetingAttendeeInput"
                      (keydown.enter)="$event.preventDefault(); addManualMeetingAttendee()"
                      placeholder="Type email and press Enter..." />
                    <button type="button" class="crm-btn-add-mini" (click)="addManualMeetingAttendee()">Add</button>
                  </div>
                  <div class="crm-dropdown-list" *ngIf="availableContactsForMeeting().length > 0">
                    <div class="crm-dropdown-subtitle">Related Contacts:</div>
                    <button
                      *ngFor="let c of availableContactsForMeeting()"
                      type="button"
                      class="crm-dropdown-item"
                      (click)="addContactAsAttendee(c)">
                      <div class="crm-dropdown-avatar" [ngStyle]="{ 'background-color': getAvatarColor(c.name).bg, 'color': getAvatarColor(c.name).color }">
                        {{ getInitials(c.name) }}
                      </div>
                      <div class="crm-dropdown-item-meta">
                        <span class="crm-item-name">{{ c.name }}</span>
                        <span class="crm-item-sub">{{ c.companyName ? c.companyName + ' • ' : '' }}{{ c.email }}</span>
                      </div>
                    </button>
                  </div>
                </div>
              </div>
            </div>
          </div>

          <!-- G. DESCRIPTION / NOTES SECTION (TRUE WYSIWYG RICH TEXT EDITOR) -->
          <div class="crm-description-section">
            <label class="crm-field-label">
              {{ activeType() === 'NOTE' ? 'Note Content' : (activeType() === 'CALL' ? 'Call Summary / Notes' : (activeType() === 'TASK' ? 'Task Description' : 'Description')) }}
              <span class="crm-req-star" *ngIf="activeType() === 'NOTE'">*</span>
            </label>

            <div class="crm-editor-box" [class.is-focused]="isEditorFocused()">
              <!-- Toolbar -->
              <div class="crm-toolbar-row" (mousedown)="$event.preventDefault()">
                <div class="crm-tool-group">
                  <button type="button" class="crm-tool-btn" (click)="execCmd('bold')" title="Bold (Ctrl+B)">
                    <strong>B</strong>
                  </button>
                  <button type="button" class="crm-tool-btn" (click)="execCmd('italic')" title="Italic (Ctrl+I)">
                    <em>I</em>
                  </button>
                  <button type="button" class="crm-tool-btn" (click)="execCmd('underline')" title="Underline (Ctrl+U)">
                    <u>U</u>
                  </button>
                </div>
                <div class="crm-tool-divider"></div>
                <div class="crm-tool-group">
                  <button type="button" class="crm-tool-btn" (click)="execCmd('insertUnorderedList')" title="Bulleted list">
                    <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><line x1="8" y1="6" x2="21" y2="6"></line><line x1="8" y1="12" x2="21" y2="12"></line><line x1="8" y1="18" x2="21" y2="18"></line><line x1="3" y1="6" x2="3.01" y2="6"></line><line x1="3" y1="12" x2="3.01" y2="12"></line><line x1="3" y1="18" x2="3.01" y2="18"></line></svg>
                  </button>
                  <button type="button" class="crm-tool-btn" (click)="execCmd('insertOrderedList')" title="Numbered list">
                    <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><line x1="10" y1="6" x2="21" y2="6"></line><line x1="10" y1="12" x2="21" y2="12"></line><line x1="10" y1="18" x2="21" y2="18"></line><path d="M4 6h1v4"></path><path d="M4 10h2"></path><path d="M6 18H4c0-1 2-2 2-3s-1-1.5-2-1"></path></svg>
                  </button>
                  <div class="crm-url-popover-wrap">
                    <button type="button" class="crm-tool-btn" [class.active]="showModalUrlPopover()" (click)="toggleModalUrlPopover()" title="Insert Link (Ctrl+K)">
                      <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71"></path><path d="M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71"></path></svg>
                    </button>
                    <div *ngIf="showModalUrlPopover()" class="crm-url-dropdown" (mousedown)="$event.stopPropagation()">
                      <input type="text" class="crm-url-input" [(ngModel)]="modalUrlValue" (keydown.enter)="applyModalUrl()" placeholder="https://example.com" />
                      <button type="button" class="crm-url-apply-btn" (click)="applyModalUrl()">Link</button>
                      <button type="button" class="crm-url-cancel-btn" (click)="showModalUrlPopover.set(false)">✕</button>
                    </div>
                  </div>
                  <div class="crm-emoji-popover-wrap">
                    <button type="button" class="crm-tool-btn" (click)="showEmojiPicker.update(v => !v)" title="Insert Emoji">
                      <span>😊</span>
                    </button>
                    <div *ngIf="showEmojiPicker()" class="crm-emoji-dropdown">
                      <button *ngFor="let em of emojiList" type="button" class="crm-emoji-btn" (mousedown)="$event.preventDefault()" (click)="insertEmojiAtCursor(em)">
                        {{ em }}
                      </button>
                    </div>
                  </div>
                  <button type="button" class="crm-tool-btn" (click)="triggerMentionModal('@')" title="Mention team member (@)">
                    <span style="font-weight:700; font-size:12px;">@</span>
                  </button>
                </div>
              </div>

              <!-- Contenteditable Rich Text Area -->
              <div class="crm-editor-textarea-wrap">
                <div
                  #modalEditorBody
                  class="crm-main-rich-editor"
                  [ngClass]="'crm-rich-editor--' + activeType().toLowerCase()"
                  contenteditable="true"
                  [attr.data-placeholder]="getBodyPlaceholder()"
                  (input)="onModalEditorInput()"
                  (focus)="isEditorFocused.set(true)"
                  (blur)="onModalEditorBlur()"
                  (keydown)="onModalEditorKeydown($event)">
                </div>

                <!-- Mentions Autocomplete Popup -->
                <div *ngIf="showMentionPopup() && filteredMentions().length > 0" class="crm-mention-popup">
                  <div class="crm-mention-popup-header">
                    <span>{{ mentionTrigger() === '@' ? 'Mention Person' : 'Add Person' }}</span>
                    <span class="crm-mention-tip">↑↓ navigate · Enter select</span>
                  </div>
                  <div class="crm-mention-list">
                    <div
                      *ngFor="let m of filteredMentions(); let idx = index"
                      class="crm-mention-item"
                      [class.active]="idx === mentionSelectedIndex()"
                      (mousedown)="selectMentionModal(m, $event)">
                      @if (m.type === 'USER') {
                        <crm-user-avatar [name]="m.name" [email]="m.email" [userId]="m.id" [size]="18"></crm-user-avatar>
                      } @else {
                        <div class="crm-mention-avatar" [ngStyle]="{ 'background-color': getAvatarColor(m.name).bg, 'color': getAvatarColor(m.name).color }">
                          {{ getInitials(m.name) }}
                        </div>
                      }
                      <div class="crm-mention-info">
                        <span class="crm-mention-name">{{ m.name }}</span>
                        <span class="crm-mention-sub" *ngIf="m.email">{{ m.email }}</span>
                      </div>
                      <span class="crm-mention-badge" [ngClass]="'badge-' + m.type.toLowerCase()">
                        {{ m.type === 'USER' ? 'Team' : 'Contact' }}
                      </span>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>

        <!-- ─── RIGHT SIDEBAR COLUMN (~32%) ─────────────────────────────────── -->
        <div class="crm-right-column">
          
          <!-- CARD 1: AUTHOR (notes and calls; activities follow the CRM's visibility rules) -->
          <div class="crm-sidebar-card" *ngIf="activeType() === 'NOTE' || activeType() === 'CALL'">
            <div class="crm-sidebar-card-title">
              <svg *ngIf="activeType() === 'MEETING'" width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="3"></circle><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 0 1 0 2.83 2 2 0 0 1-2.83 0l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-2 2 2 2 0 0 1-2-2v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 0 1-2.83 0 2 2 0 0 1 0-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1-2-2 2 2 0 0 1 2-2h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 0 1 0-2.83 2 2 0 0 1 2.83 0l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 2-2 2 2 0 0 1 2 2v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 0 1 2.83 0 2 2 0 0 1 0 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 2 2 2 2 0 0 1-2 2h-.09a1.65 1.65 0 0 0-1.51 1z"></path></svg>
              <svg *ngIf="activeType() !== 'MEETING'" width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="10"></circle><polyline points="12 6 12 12 14 14"></polyline></svg>
              <span>{{ activeType() === 'MEETING' ? 'Meeting Options' : (activeType() === 'CALL' ? 'Call Information' : (activeType() === 'TASK' ? 'Task Options' : 'Note Options')) }}</span>
            </div>

            <!-- Logged By / Author -->
            <div *ngIf="activeType() === 'NOTE' || activeType() === 'CALL'" class="crm-sidebar-field">
              <label class="crm-sidebar-label">Author / Logged By</label>
              <div class="crm-sidebar-author-box">
                <crm-user-avatar [name]="currentUserName()" [email]="currentUserEmail()" [picture]="rbac.profile()?.profilePicture" [size]="20"></crm-user-avatar>
                <div class="crm-author-meta">
                  <span class="crm-author-name">{{ currentUserName() || 'Current User' }}</span>
                  <span class="crm-author-email">{{ currentUserEmail() }}</span>
                </div>
              </div>
            </div>

          </div>

          <!-- CARD 2: ASSOCIATED RECORDS -->
          <div class="crm-sidebar-card">
            <div class="crm-sidebar-card-title">
              <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M4 22h14a2 2 0 0 0 2-2V7.5L14.5 2H6a2 2 0 0 0-2 2v4"></path><polyline points="14 2 14 8 20 8"></polyline><path d="M2 15h10"></path><path d="M9 18l3-3-3-3"></path></svg>
              <span>Associated Records</span>
            </div>
            <div class="crm-sidebar-subtitle">
              This activity will appear on the timeline of each selected record.
            </div>

            <!-- List of Associated Record Chips -->
            <div class="crm-assoc-chips-column">
              <div
                *ngFor="let item of selectedAssociations()"
                class="crm-assoc-record-item"
                [ngClass]="'crm-assoc--' + item.objectType.toLowerCase()">
                <span class="crm-assoc-type-tag">{{ item.objectType }}</span>
                <div class="crm-assoc-avatar" [ngStyle]="{ 'background-color': getAvatarColor(item.name).bg, 'color': getAvatarColor(item.name).color }">
                  {{ getInitials(item.name) }}
                </div>
                <span class="crm-assoc-name" [title]="item.name">{{ item.name }}</span>
                <button
                  *ngIf="canRemoveAssociation(item)"
                  type="button"
                  class="crm-assoc-del-btn"
                  (click)="removeAssociation(item)"
                  title="Remove record">
                  ×
                </button>
              </div>
            </div>

            <!-- Add Buttons -->
            <div class="crm-assoc-action-buttons">
              <!-- + Add Contact Button -->
              <div class="crm-assoc-add-popover-wrap">
                <button
                  type="button"
                  class="crm-btn-assoc-action"
                  (click)="showAddContactDropdown.update(v => !v)">
                  <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2"></path><circle cx="12" cy="7" r="4"></circle></svg>
                  <span>Add Contact</span>
                </button>

                <div *ngIf="showAddContactDropdown()" class="crm-assoc-dropdown-menu">
                  <div class="crm-dropdown-header">
                    <span>Associate Contact</span>
                    <button type="button" class="crm-btn-close-sm" (click)="showAddContactDropdown.set(false)">×</button>
                  </div>
                  <div class="crm-dropdown-list">
                    <button
                      *ngFor="let cand of availableContactCandidates()"
                      type="button"
                      class="crm-dropdown-item"
                      (click)="addAssociation(cand); showAddContactDropdown.set(false)">
                      <div class="crm-dropdown-avatar" [ngStyle]="{ 'background-color': getAvatarColor(cand.name).bg, 'color': getAvatarColor(cand.name).color }">
                        {{ getInitials(cand.name) }}
                      </div>
                      <span class="crm-item-name">{{ cand.name }}</span>
                    </button>
                    <div *ngIf="availableContactCandidates().length === 0" class="crm-dropdown-empty">
                      No more related contacts available
                    </div>
                  </div>
                </div>
              </div>

              <!-- + Add Company or Deal Button -->
              <div class="crm-assoc-add-popover-wrap">
                <button
                  type="button"
                  class="crm-btn-assoc-action"
                  (click)="showAddCompanyDealDropdown.update(v => !v)">
                  <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M3 21h18"></path><path d="M9 8h1"></path><path d="M9 12h1"></path><path d="M9 16h1"></path><path d="M14 8h1"></path><path d="M14 12h1"></path><path d="M14 16h1"></path><path d="M5 21V5a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2v16"></path></svg>
                  <span>Add Company or Deal</span>
                  <svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="6 9 12 15 18 9"></polyline></svg>
                </button>

                <div *ngIf="showAddCompanyDealDropdown()" class="crm-assoc-dropdown-menu">
                  <div class="crm-dropdown-header">
                    <span>Associate Company / Deal</span>
                    <button type="button" class="crm-btn-close-sm" (click)="showAddCompanyDealDropdown.set(false)">×</button>
                  </div>
                  <div class="crm-dropdown-list">
                    <button
                      *ngFor="let cand of availableCompanyDealCandidates()"
                      type="button"
                      class="crm-dropdown-item"
                      (click)="addAssociation(cand); showAddCompanyDealDropdown.set(false)">
                      <span class="crm-assoc-type-tag" style="margin-right:6px;">{{ cand.objectType }}</span>
                      <span class="crm-item-name">{{ cand.name }}</span>
                    </button>
                    <div *ngIf="availableCompanyDealCandidates().length === 0" class="crm-dropdown-empty">
                      No more companies or deals available
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </div>

        </div>
      </form>

      <!-- ─── 3. MODAL FOOTER ──────────────────────────────────────────────── -->
      <div class="crm-modal-footer">
        <div class="crm-footer-left">
          <!-- Delete button when editing -->
          <button
            *ngIf="editActivity"
            type="button"
            class="crm-btn-delete-outline"
            [disabled]="submitting()"
            (click)="deleteCurrentActivity()">
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="3 6 5 6 21 6"></polyline><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"></path></svg>
            <span>Delete {{ activeType() === 'MEETING' ? 'Meeting' : (activeType() === 'CALL' ? 'Call' : (activeType() === 'NOTE' ? 'Note' : 'Task')) }}</span>
          </button>
        </div>

        <div class="crm-footer-right">
          <button type="button" class="crm-btn-ghost-cancel" (click)="onCancel()" [disabled]="submitting()">
            Cancel
          </button>

          <button
            type="button"
            class="crm-btn-primary-action"
            [disabled]="submitting() || !isValid()"
            (click)="onSubmit()">
            <ng-container *ngIf="!submitting()">
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><polyline points="20 6 9 17 4 12"></polyline></svg>
              <span>{{ getPrimaryButtonText() }}</span>
            </ng-container>
            <ng-container *ngIf="submitting()">
              <span>{{ getSubmittingButtonText() }}</span>
            </ng-container>
          </button>
        </div>
      </div>

    </div>
  `,
  styleUrls: ['./activity-composer-docked.css', './activity-composer-modal.css'],
})
export class ActivityComposerComponent implements OnInit, OnChanges, AfterViewInit, OnDestroy {
  @Input({ required: true }) entityType!: ObjectType;
  @Input({ required: true }) entityId!: string;
  @Input() entityDisplayName?: string;
  @Input() editActivity?: ActivityResponse;
  @Input() defaultType: ActivityType = 'NOTE';
  @Input() replyContext?: ReplyContext;
  @Input() isDockedMode = false;

  @Output() saved = new EventEmitter<ActivityResponse>();
  @Output() cancelled = new EventEmitter<void>();
  @Output() deleted = new EventEmitter<string>();

  @ViewChild('modalEditorBody') modalEditorBodyRef?: ElementRef<HTMLDivElement>;
  isEditorFocused = signal(false);
  modalHtmlBody = '';

  private api = inject(ActivityApiService);
  private meetingApi = inject(MeetingApiService);
  private communicationApi = inject(CommunicationApiService);
  private userSignatureApi = inject(UserSignatureApiService);
  private authService = inject(AuthService);
  private googleConnection = inject(GoogleConnectionService);
  private companyApi = inject(CompanyApiService);
  private contactApi = inject(ContactApiService);
  private dealApi = inject(DealApiService);
  private userApi = inject(UserApiService);
  private toast = inject(ToastService);
  private confirmDialog = inject(ConfirmDialogService);
  protected rbac = inject(RbacService);

  activeType = signal<ActivityType>('NOTE');
  submitting = signal(false);

  // Docked window state
  /** FLOATING: a free window the user moves and resizes. MINIMIZED: a small tab at the bottom. EXPANDED: fills the screen. */
  dockState = signal<'FLOATING' | 'MINIMIZED' | 'EXPANDED'>('FLOATING');
  showCc = signal(false);
  showBcc = signal(false);
  showSignatureMenu = signal(false);
  showAttendeeDropdown = signal(false);
  showAddContactDropdown = signal(false);
  showAddCompanyDealDropdown = signal(false);
  showEmojiPicker = signal(false);

  emojiList = ['👍', '📅', '📞', '💬', '⚠️', '✅', '⭐', '🚀', '🎯', '🤝', '💡', '📝', '🔔', '📌', '💼', '📊'];

  currentUserEmail = computed(() => this.rbac.profile()?.email || '');
  currentUserName = computed(() => this.rbac.profile()?.name || '');

  // Form Fields
  subject = '';
  body = '';

  // Meeting fields & synchronization
  meetingStartDate = '';
  meetingStartTimeOnly = '11:00';
  meetingEndDate = '';
  meetingEndTimeOnly = '11:30';
  meetingDurationMinutes = 30;
  meetingLocationType: 'GOOGLE_MEET' | 'PHYSICAL' | 'PHONE' | 'OTHER' = 'GOOGLE_MEET';
  meetingLocation = '';
  meetingAttendees = signal<MeetingAttendeeItem[]>([]);
  currentContactEmail = signal<string>('');
  currentContactName = signal<string>('');
  manualMeetingAttendeeInput = '';
  meetingInternalNote = '';
  meetingOutcome: 'SCHEDULED' | 'COMPLETED' | 'CANCELLED' | 'NO_SHOW' | 'RESCHEDULED' = 'SCHEDULED';

  // Call fields
  callDate = '';
  callTime = '11:00';
  callDirection = 'OUTBOUND';
  callOutcome = 'Connected';
  callDurationMinutes?: number = 5;

  // Task fields
  taskDueDate = '';
  taskDueTime = '17:00';
  taskPriority = 'MEDIUM';
  taskStatus = 'OPEN';

  // Options for time dropdowns
  timeOptions = [
    { value: '00:00', label: '12:00 AM' },
    { value: '00:30', label: '12:30 AM' },
    { value: '01:00', label: '1:00 AM' },
    { value: '01:30', label: '1:30 AM' },
    { value: '02:00', label: '2:00 AM' },
    { value: '02:30', label: '2:30 AM' },
    { value: '03:00', label: '3:00 AM' },
    { value: '03:30', label: '3:30 AM' },
    { value: '04:00', label: '4:00 AM' },
    { value: '04:30', label: '4:30 AM' },
    { value: '05:00', label: '5:00 AM' },
    { value: '05:30', label: '5:30 AM' },
    { value: '06:00', label: '6:00 AM' },
    { value: '06:30', label: '6:30 AM' },
    { value: '07:00', label: '7:00 AM' },
    { value: '07:30', label: '7:30 AM' },
    { value: '08:00', label: '8:00 AM' },
    { value: '08:30', label: '8:30 AM' },
    { value: '09:00', label: '9:00 AM' },
    { value: '09:30', label: '9:30 AM' },
    { value: '10:00', label: '10:00 AM' },
    { value: '10:30', label: '10:30 AM' },
    { value: '11:00', label: '11:00 AM' },
    { value: '11:30', label: '11:30 AM' },
    { value: '12:00', label: '12:00 PM' },
    { value: '12:30', label: '12:30 PM' },
    { value: '13:00', label: '1:00 PM' },
    { value: '13:30', label: '1:30 PM' },
    { value: '14:00', label: '2:00 PM' },
    { value: '14:30', label: '2:30 PM' },
    { value: '15:00', label: '3:00 PM' },
    { value: '15:30', label: '3:30 PM' },
    { value: '16:00', label: '4:00 PM' },
    { value: '16:30', label: '4:30 PM' },
    { value: '17:00', label: '5:00 PM' },
    { value: '17:30', label: '5:30 PM' },
    { value: '18:00', label: '6:00 PM' },
    { value: '18:30', label: '6:30 PM' },
    { value: '19:00', label: '7:00 PM' },
    { value: '19:30', label: '7:30 PM' },
    { value: '20:00', label: '8:00 PM' },
    { value: '20:30', label: '8:30 PM' },
    { value: '21:00', label: '9:00 PM' },
    { value: '21:30', label: '9:30 PM' },
    { value: '22:00', label: '10:00 PM' },
    { value: '22:30', label: '10:30 PM' },
    { value: '23:00', label: '11:00 PM' },
    { value: '23:30', label: '11:30 PM' }
  ];

  /** "30 min", "1 h", "1.5 h" for the duration chips. */
  shortDuration(min: number): string {
    return min < 60 ? `${min} min` : `${+(min / 60).toFixed(1)} h`;
  }

  /** Start to end in words, shown in the When card's header. */
  meetingDurationLabel(): string {
    const m = +this.meetingDurationMinutes;
    if (!m || m <= 0) return '';
    const h = Math.floor(m / 60), r = m % 60;
    return h ? (r ? `${h} h ${r} min` : `${h} hour${h === 1 ? '' : 's'}`) : `${m} minutes`;
  }

  durationOptions = [
    { value: 15, label: '15 minutes' },
    { value: 30, label: '30 minutes' },
    { value: 45, label: '45 minutes' },
    { value: 60, label: '1 hour' },
    { value: 90, label: '1.5 hours' },
    { value: 120, label: '2 hours' },
    { value: 180, label: '3 hours' }
  ];

  availableContactsForMeeting = computed(() => {
    const currentAttendees = this.meetingAttendees();
    const selectedEmails = new Set(currentAttendees.map(a => a.email.toLowerCase()));
    return this.relatedContacts().filter(c => !selectedEmails.has(c.email.toLowerCase()));
  });

  // Mentions Autocomplete State
  allUsers = signal<UserDto[]>([]);
  showMentionPopup = signal(false);
  mentionQuery = signal('');
  mentionTrigger = signal<'@' | '+'>('@');
  mentionSelectedIndex = signal(0);
  mentionStartPos = 0;

  filteredMentions = computed<MentionCandidate[]>(() => {
    const rawQ = this.mentionQuery().toLowerCase().trim();
    const q = rawQ.startsWith('@') || rawQ.startsWith('+') ? rawQ.substring(1).trim() : rawQ;
    const trigger = this.mentionTrigger();
    const result: MentionCandidate[] = [];
    const seenEmails = new Set<string>();

    this.relatedContacts().forEach(c => {
      if (!c.email || seenEmails.has(c.email.toLowerCase())) return;
      if (!q || c.name.toLowerCase().includes(q) || c.email.toLowerCase().includes(q)) {
        seenEmails.add(c.email.toLowerCase());
        result.push({
          id: c.id,
          name: c.name,
          email: c.email,
          type: 'CONTACT'
        });
      }
    });

    this.allUsers().forEach(u => {
      const uEmail = u.email;
      if (!uEmail || seenEmails.has(uEmail.toLowerCase())) return;
      const uName = u.name || uEmail.split('@')[0];
      if (!q || uName.toLowerCase().includes(q) || uEmail.toLowerCase().includes(q)) {
        seenEmails.add(uEmail.toLowerCase());
        result.push({
          id: u.id,
          name: uName,
          email: uEmail,
          type: 'USER'
        });
      }
    });

    if (q && q.length > 1) {
      const isEmail = /^[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}$/.test(q) || q.includes('@');
      const alreadyExists = result.some(r => r.email?.toLowerCase() === q.toLowerCase() || r.name.toLowerCase() === q.toLowerCase());
      if (!alreadyExists) {
        result.unshift({
          id: 'custom-' + q,
          name: isEmail ? q : `${trigger}${q}`,
          email: isEmail ? q : undefined,
          type: trigger === '+' ? 'CONTACT' : 'USER'
        });
      }
    }

    return result.slice(0, 8);
  });

  // Email fields & Docked sidebar
  toRecipients = signal<ToRecipientItem[]>([]);
  manualToInput = '';
  emailCc = '';
  emailBcc = '';
  emailHtmlBody = signal<string>('');
  userSignatures = signal<UserSignatureDto[]>([]);
  selectedSignatureId = signal<string>('');
  defaultSignature = signal<UserSignatureDto | null>(null);

  emailSidebarTab = signal<'CRM' | 'SIGNATURES'>('CRM');
  emailAttachments = signal<ComposerAttachment[]>([]);
  showFooterEmoji = signal(false);

  get emailTo(): string {
    return this.toRecipients().map(r => r.email).join(', ');
  }

  // Related contacts with email choices
  relatedContacts = signal<RelatedContactChoice[]>([]);

  availableContactsForTo = computed(() => {
    const currentRecipients = this.toRecipients();
    const selectedEmails = new Set(currentRecipients.map(r => r.email.toLowerCase()));
    return this.relatedContacts().filter(c => !selectedEmails.has(c.email.toLowerCase()));
  });

  // Associated records
  selectedAssociations = signal<AssociatedRecordItem[]>([]);
  allCandidates = signal<AssociatedRecordItem[]>([]);
  showAddDropdown = signal(false);

  availableCandidates = computed(() => {
    const selected = this.selectedAssociations();
    return this.allCandidates().filter(c =>
      !selected.some(s => s.objectType === c.objectType && s.recordId === c.recordId)
    );
  });

  availableContactCandidates = computed(() => {
    return this.availableCandidates().filter(c => c.objectType === 'CONTACT');
  });

  availableCompanyDealCandidates = computed(() => {
    return this.availableCandidates().filter(c => c.objectType === 'COMPANY' || c.objectType === 'DEAL');
  });

  ngOnInit() {
    if (this.replyContext) {
      this.activeType.set('EMAIL');
      this.isDockedMode = true;
    } else if (this.defaultType) {
      this.activeType.set(this.defaultType);
      if (this.defaultType === 'EMAIL') {
        this.isDockedMode = true;
      }
    }

    // Load active CRM users for mentions
    this.userApi.listActive().subscribe({
      next: (res) => {
        if (res.data) this.allUsers.set(res.data);
      }
    });

    this.initForm();
    this.loadAssociatedRecordsAndCandidates();
    this.loadUserSignatures();
  }

  ngOnChanges(changes: SimpleChanges) {
    if (changes['replyContext'] && !changes['replyContext'].firstChange) {
      this.handleReplyContextChange();
    } else if (changes['editActivity'] && !changes['editActivity'].firstChange) {
      this.initForm();
      this.loadAssociatedRecordsAndCandidates();
    } else if (changes['defaultType'] && !changes['defaultType'].firstChange && !this.replyContext && !this.editActivity) {
      this.initForm();
    }
  }

  ngAfterViewInit() {
    this.updateModalEditorDom();
  }

  handleReplyContextChange() {
    if (!this.replyContext) return;
    this.activeType.set('EMAIL');
    this.isDockedMode = true;

    // Update To recipients
    if (this.replyContext.emailTo) {
      const parts = this.replyContext.emailTo.split(',').map(s => s.trim()).filter(Boolean);
      const isFixed = false;
      this.toRecipients.set(parts.map(p => {
        const pure = this.extractPureEmail(p) || p;
        return {
          email: pure,
          name: p.includes('<') ? p.split('<')[0].trim() : pure,
          isFixed: isFixed
        };
      }));
    } else {
      this.toRecipients.set([]);
    }

    // Update CC
    if (this.replyContext.emailCc) {
      this.emailCc = this.replyContext.emailCc;
      this.showCc.set(true);
    } else {
      this.emailCc = '';
      this.showCc.set(false);
    }

    // Update Subject
    if (this.replyContext.subject) {
      this.subject = this.replyContext.subject;
    }

    // Preserve user typed text while updating signature & quote block
    let currentHtml = this.emailHtmlBody() || '';
    let userTyped = '';
    if (currentHtml) {
      if (currentHtml.includes('class="crm-signature"')) {
        userTyped = replaceSignatureBlock(currentHtml, null).split('<div class="gmail_quote"')[0];
      } else if (currentHtml.includes('<div class="gmail_quote"')) {
        userTyped = currentHtml.split('<div class="gmail_quote"')[0];
      } else if (currentHtml.includes('<blockquote')) {
        userTyped = currentHtml.split('<blockquote')[0];
      } else {
        userTyped = currentHtml;
      }
    }
    userTyped = userTyped.trim();
    if (!userTyped || userTyped === '<p><br></p>' || userTyped === '<br>') {
      userTyped = '<p><br></p>';
    }

    const def = this.defaultSignature();
    const sig = this.selectedSignatureId()
      ? this.userSignatures().find(s => s.id === this.selectedSignatureId())
      : def;
    const sigHtml = sig?.htmlContent
      ? `<div class="crm-signature" style="margin-top:14px;margin-bottom:0;padding:0;">${sig.htmlContent}</div>`
      : '';
    const quoteHtml = this.replyContext.bodyQuote || '';

    this.emailHtmlBody.set(`${userTyped}${sigHtml}${quoteHtml}`);
    this.body = this.convertHtmlToPlainText(this.emailHtmlBody());

    this.loadAssociatedRecordsAndCandidates();
  }

  initForm() {
    if (this.replyContext) {
      this.activeType.set('EMAIL');
      this.isDockedMode = true;
      if (this.replyContext.emailTo) {
        const parts = this.replyContext.emailTo.split(',').map(s => s.trim()).filter(Boolean);
        const isFixed = false;
        this.toRecipients.set(parts.map(p => {
          const pure = this.extractPureEmail(p) || p;
          return {
            email: pure,
            name: p.includes('<') ? p.split('<')[0].trim() : pure,
            isFixed: isFixed
          };
        }));
      }
      if (this.replyContext.emailCc) {
        this.emailCc = this.replyContext.emailCc;
        this.showCc.set(true);
      }
      this.subject = this.replyContext.subject || '';
      this.body = '';
      this.applyInitialEmailHtml();
    } else if (this.editActivity) {
      if (this.editActivity.activityType === 'MEETING') {
        const editMeeting = this.editActivity.meeting as MeetingResponse | undefined;
        if (editMeeting?.status === 'CANCELLED' || editMeeting?.outcome === 'CANCELLED') {
          this.toast.error('Cancelled meetings cannot be edited.');
          this.cancelled.emit();
          return;
        }
      }
      this.activeType.set(this.editActivity.activityType);
      if (this.editActivity.activityType === 'EMAIL') {
        this.isDockedMode = true;
      }
      this.subject = this.editActivity.subject || '';
      this.body = this.editActivity.body || '';
      if (this.editActivity.activityType === 'EMAIL') {
        if (this.editActivity.bodyHtml) {
          this.emailHtmlBody.set(this.editActivity.bodyHtml);
        } else if (this.editActivity.body) {
          this.emailHtmlBody.set(this.editActivity.body.replace(/\n/g, '<br>'));
        }
      }
      this.callDirection = this.editActivity.direction || 'OUTBOUND';
      this.callOutcome = this.editActivity.outcome || 'Connected';
      if (this.editActivity.durationSeconds != null) {
        this.callDurationMinutes = Math.round(this.editActivity.durationSeconds / 60);
      }
      this.taskPriority = this.editActivity.priority || 'MEDIUM';
      this.taskStatus = this.editActivity.status || 'OPEN';
      
      const actDate = this.editActivity.activityDate ? new Date(this.editActivity.activityDate) : new Date();
      this.callDate = this.formatDateOnly(actDate);
      this.callTime = this.formatTimeOnly(actDate);
      this.taskDueDate = this.formatDateOnly(actDate);
      this.taskDueTime = this.formatTimeOnly(actDate);

      if (this.editActivity.emailTo) {
        const parts = this.editActivity.emailTo.split(',').map(s => s.trim()).filter(Boolean);
        this.toRecipients.set(parts.map(p => {
          const pure = this.extractPureEmail(p) || p;
          return {
            email: pure,
            name: pure,
            isFixed: false
          };
        }));
      }
      if (this.editActivity.emailCc) {
        this.emailCc = this.editActivity.emailCc;
        this.showCc.set(true);
      }
      if (this.editActivity.emailBcc) {
        this.emailBcc = this.editActivity.emailBcc;
        this.showBcc.set(true);
      }

      // Populate meeting fields when editing a MEETING activity
      const editMeeting = this.editActivity.meeting as MeetingResponse | undefined;
      if (this.editActivity.activityType === 'MEETING' && editMeeting) {
        this.subject = editMeeting.title || this.editActivity.subject || '';
        this.body = editMeeting.description || this.editActivity.body || '';
        this.meetingInternalNote = this.editActivity.body || '';
        this.meetingLocation = editMeeting.location || '';
        this.meetingLocationType = (editMeeting.locationType as any) || (editMeeting.googleMeetUrl ? 'GOOGLE_MEET' : 'PHYSICAL');
        this.meetingOutcome = editMeeting.outcome || 'SCHEDULED';
        
        if (editMeeting.startTime) {
          const start = new Date(editMeeting.startTime);
          this.meetingStartDate = this.formatDateOnly(start);
          this.meetingStartTimeOnly = this.formatTimeOnly(start);
        }
        if (editMeeting.endTime) {
          const end = new Date(editMeeting.endTime);
          this.meetingEndDate = this.formatDateOnly(end);
          this.meetingEndTimeOnly = this.formatTimeOnly(end);
        }
        this.calculateMeetingDuration();

        const existingEmails = new Set<string>();
        const attendees: MeetingAttendeeItem[] = [];
        [
          ...(editMeeting.crmContactAttendees || []),
          ...(editMeeting.crmUserAttendees || []),
          ...(editMeeting.unknownAttendees || [])
        ].forEach(a => {
          if (a.email && !existingEmails.has(a.email.toLowerCase())) {
            existingEmails.add(a.email.toLowerCase());
            const isPageContact = this.entityType === 'CONTACT' && Boolean(
              (a as any).contactId === this.entityId ||
              (this.currentContactEmail() && a.email.toLowerCase() === this.currentContactEmail().toLowerCase())
            );
            attendees.push({
              email: a.email,
              displayName: a.displayName || a.contactName || a.crmUserName || undefined,
              isFixed: isPageContact
            });
          }
        });
        this.meetingAttendees.set(attendees);
        this.modalHtmlBody = this.convertPlainToHtml(this.body);
        setTimeout(() => this.updateModalEditorDom(), 0);
        return;
      }
      this.modalHtmlBody = this.editActivity.bodyHtml || this.convertPlainToHtml(this.body);
      setTimeout(() => this.updateModalEditorDom(), 0);
    } else {
      this.modalHtmlBody = '';
      setTimeout(() => this.updateModalEditorDom(), 0);
      if (this.defaultType) {
        this.activeType.set(this.defaultType);
        if (this.defaultType === 'EMAIL') {
          this.isDockedMode = true;
        }
      }
    }
    this.initDefaultTimes();
  }

  private initDefaultTimes() {
    const now = new Date();
    const minutes = now.getMinutes();
    const roundedMinutes = minutes < 30 ? 30 : 60;
    const start = new Date(now);
    start.setMinutes(roundedMinutes, 0, 0);
    const end = new Date(start.getTime() + 30 * 60000);

    this.meetingStartDate = this.formatDateOnly(start);
    this.meetingStartTimeOnly = this.formatTimeOnly(start);
    this.meetingEndDate = this.formatDateOnly(end);
    this.meetingEndTimeOnly = this.formatTimeOnly(end);
    this.meetingDurationMinutes = 30;

    this.callDate = this.formatDateOnly(now);
    this.callTime = this.formatTimeOnly(start);
    this.taskDueDate = this.formatDateOnly(start);
    this.taskDueTime = '17:00';
  }

  private formatDateOnly(d: Date): string {
    const pad = (n: number) => n.toString().padStart(2, '0');
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  }

  private formatTimeOnly(d: Date): string {
    const pad = (n: number) => n.toString().padStart(2, '0');
    const mins = d.getMinutes() < 15 ? '00' : (d.getMinutes() < 45 ? '30' : '00');
    let hrs = d.getHours();
    if (d.getMinutes() >= 45) {
      hrs = (hrs + 1) % 24;
    }
    return `${pad(hrs)}:${mins}`;
  }

  onMeetingStartDateChange() {
    if (!this.meetingStartDate) return;
    this.meetingEndDate = this.meetingStartDate;
    this.updateEndTimeFromDuration();
  }

  onMeetingStartTimeChange() {
    this.updateEndTimeFromDuration();
  }

  onMeetingDurationChange() {
    this.updateEndTimeFromDuration();
  }

  onMeetingEndDateChange() {
    this.calculateMeetingDuration();
  }

  onMeetingEndTimeChange() {
    this.calculateMeetingDuration();
  }

  private updateEndTimeFromDuration() {
    if (!this.meetingStartDate || !this.meetingStartTimeOnly) return;
    try {
      const [h, m] = this.meetingStartTimeOnly.split(':').map(Number);
      const start = new Date(`${this.meetingStartDate}T${this.pad(h)}:${this.pad(m)}:00`);
      const end = new Date(start.getTime() + (this.meetingDurationMinutes || 30) * 60000);
      this.meetingEndDate = this.formatDateOnly(end);
      this.meetingEndTimeOnly = this.pad(end.getHours()) + ':' + this.pad(end.getMinutes());
    } catch { /* ignore parse error */ }
  }

  private calculateMeetingDuration() {
    if (!this.meetingStartDate || !this.meetingStartTimeOnly || !this.meetingEndDate || !this.meetingEndTimeOnly) return;
    try {
      const start = new Date(`${this.meetingStartDate}T${this.meetingStartTimeOnly}:00`).getTime();
      const end = new Date(`${this.meetingEndDate}T${this.meetingEndTimeOnly}:00`).getTime();
      const diffMinutes = Math.max(15, Math.round((end - start) / 60000));
      this.meetingDurationMinutes = diffMinutes;
    } catch { /* ignore parse error */ }
  }

  private pad(n: number): string {
    return n.toString().padStart(2, '0');
  }

  setLocationType(type: 'GOOGLE_MEET' | 'PHYSICAL' | 'OTHER') {
    this.meetingLocationType = type;
  }

  getModalTitle(): string {
    if (this.editActivity) {
      switch (this.activeType()) {
        case 'MEETING': return 'Edit Meeting';
        case 'CALL': return 'Edit Call';
        case 'NOTE': return 'Edit Note';
        case 'TASK': return 'Edit Task';
        default: return `Edit ${this.activeType()}`;
      }
    }
    switch (this.activeType()) {
      case 'MEETING': return 'Schedule Meeting';
      case 'CALL': return 'Log Call';
      case 'NOTE': return 'Create Note';
      case 'TASK': return 'Create Task';
      default: return `Log ${this.activeType()}`;
    }
  }

  getModalSubtitle(): string {
    if (this.activeType() === 'MEETING') {
      return this.editActivity
        ? 'Update meeting details and sync with your calendar'
        : 'Schedule meeting details and sync with your calendar';
    }
    if (this.activeType() === 'CALL') {
      return 'Log call details and outcome';
    }
    if (this.activeType() === 'NOTE') {
      return 'Add notes, insights, or updates to keep your team aligned';
    }
    if (this.activeType() === 'TASK') {
      return 'Create and assign a task';
    }
    return 'Record activity details';
  }

  getPrimaryButtonText(): string {
    if (this.editActivity) {
      switch (this.activeType()) {
        case 'MEETING': return 'Update Meeting';
        case 'CALL': return 'Update Call';
        case 'NOTE': return 'Update Note';
        case 'TASK': return 'Update Task';
        default: return 'Update Activity';
      }
    }
    switch (this.activeType()) {
      case 'MEETING': return 'Schedule Meeting';
      case 'CALL': return 'Log Call';
      case 'NOTE': return 'Save Note';
      case 'TASK': return 'Save Task';
      default: return `Save ${this.activeType()}`;
    }
  }

  getSubmittingButtonText(): string {
    if (this.editActivity) {
      return 'Updating...';
    }
    if (this.activeType() === 'MEETING') {
      return 'Scheduling...';
    }
    return 'Saving...';
  }

  getMeetingMeetUrl(): string {
    const editMeeting = this.editActivity?.meeting as MeetingResponse | undefined;
    if (editMeeting?.googleMeetUrl) {
      return editMeeting.googleMeetUrl;
    }
    return 'https://meet.google.com/gyg-bdav-fao';
  }

  copyMeetLink() {
    const url = this.getMeetingMeetUrl();
    if (navigator.clipboard) {
      navigator.clipboard.writeText(url).then(() => {
        this.toast.success('Google Meet link copied to clipboard!');
      });
    } else {
      this.toast.success('Google Meet link: ' + url);
    }
  }

  joinMeetLink() {
    const url = this.getMeetingMeetUrl();
    if (url && url.startsWith('http')) {
      window.open(url, '_blank');
    } else {
      this.toast.info('Google Meet link will be generated once saved.');
    }
  }

  getAvatarColor(name: string): { bg: string; color: string } {
    const colors = [
      { bg: 'var(--avatar-1-bg)', color: 'var(--avatar-1-fg)' },
      { bg: 'var(--avatar-2-bg)', color: 'var(--avatar-2-fg)' },
      { bg: 'var(--avatar-3-bg)', color: 'var(--avatar-3-fg)' },
      { bg: 'var(--avatar-4-bg)', color: 'var(--avatar-4-fg)' },
      { bg: 'var(--avatar-5-bg)', color: 'var(--avatar-5-fg)' },
      { bg: 'var(--avatar-6-bg)', color: 'var(--avatar-6-fg)' },
      { bg: 'var(--avatar-7-bg)', color: 'var(--avatar-7-fg)' },
      { bg: 'var(--avatar-8-bg)', color: 'var(--avatar-8-fg)' }
    ];
    let hash = 0;
    const str = name || 'User';
    for (let i = 0; i < str.length; i++) {
      hash = str.charCodeAt(i) + ((hash << 5) - hash);
    }
    return colors[Math.abs(hash) % colors.length];
  }

  getInitials(name: string): string {
    if (!name) return 'U';
    const clean = name.trim().replace(/<[^>]+>/g, '');
    const parts = clean.split(/\s+/);
    if (parts.length >= 2) {
      return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
    }
    return clean.substring(0, 2).toUpperCase();
  }

  getHeaderTitle(): string {
    if (this.replyContext) {
      return this.subject ? this.subject : 'Reply';
    }
    if (this.editActivity) {
      return `Edit ${this.editActivity.activityType}`;
    }
    if (this.activeType() === 'EMAIL') {
      return this.subject ? this.subject : 'New Message';
    }
    return `New ${this.activeType()}`;
  }

  onHeaderClick(event: MouseEvent) {
    if (this.dockState() === 'MINIMIZED') {
      this.dockState.set('FLOATING');
    }
  }

  toggleMinimize() {
    this.dockState.update(current => current === 'MINIMIZED' ? 'FLOATING' : 'MINIMIZED');
  }

  toggleExpand() {
    this.dockState.update(current => current === 'EXPANDED' ? 'FLOATING' : 'EXPANDED');
  }

  // ─── The floating window ───────────────────────────────────────────────────

  /** Where the window is and how big it is. Remembered, so it opens where the user left it. */
  readonly box = signal<WindowBox>(loadBox());
  /** Applied inline only while it is a free window: minimized and full-screen sizes come from the stylesheet. */
  readonly floatBox = computed(() => this.dockState() === 'FLOATING' ? this.box() : null);
  private sizeWatcher?: ResizeObserver;
  private dragging = false;

  /** The window element, once it exists: its size is watched, because the browser resizes it by the corner grip. */
  @ViewChild('dockCard') set dockCardRef(ref: ElementRef<HTMLElement> | undefined) {
    this.sizeWatcher?.disconnect();
    this.sizeWatcher = undefined;
    if (!ref || typeof ResizeObserver === 'undefined') return;
    this.sizeWatcher = new ResizeObserver(() => {
      if (this.dockState() !== 'FLOATING' || this.dragging) return;
      const width = Math.round(ref.nativeElement.offsetWidth);
      const height = Math.round(ref.nativeElement.offsetHeight);
      const b = this.box();
      if (width >= Math.min(MIN_WIDTH, window.innerWidth) && height >= Math.min(MIN_HEIGHT, window.innerHeight)
          && (width !== b.width || height !== b.height)) {
        this.setBox({ ...b, width, height });
      }
    });
    this.sizeWatcher.observe(ref.nativeElement);
  }

  /** Moves the window by its title bar. A click without moving still just focuses it. */
  startDrag(event: PointerEvent) {
    if (this.dockState() !== 'FLOATING' || event.button !== 0) return;
    if ((event.target as HTMLElement).closest('.docked-header-controls')) return;
    const start = this.box();
    const fromX = event.clientX;
    const fromY = event.clientY;
    this.dragging = true;
    const move = (e: PointerEvent) =>
      this.box.set(clampBox({ ...start, left: start.left + e.clientX - fromX, top: start.top + e.clientY - fromY }));
    const stop = () => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', stop);
      window.removeEventListener('pointercancel', stop);
      this.dragging = false;
      this.rememberBox();
    };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', stop);
    window.addEventListener('pointercancel', stop);
    event.preventDefault();
  }

  private setBox(b: WindowBox) {
    this.box.set(clampBox(b));
    this.rememberBox();
  }

  private rememberBox() {
    try {
      localStorage.setItem(BOX_KEY, JSON.stringify(this.box()));
    } catch { /* storage unavailable: the window just opens centred next time */ }
  }

  @HostListener('window:resize')
  onBrowserResize() {
    this.box.update(clampBox);
  }

  ngOnDestroy() {
    this.sizeWatcher?.disconnect();
  }

  loadAssociatedRecordsAndCandidates() {
    if (this.replyContext && this.replyContext.threadAssociations && this.replyContext.threadAssociations.length > 0) {
      const threadAssocs: AssociatedRecordItem[] = this.replyContext.threadAssociations.map(a => ({
        objectType: a.objectType,
        recordId: a.recordId,
        name: a.name || `${a.objectType} (${a.recordId.substring(0, 8)})`,
        isCurrent: (a.objectType === this.entityType && a.recordId === this.entityId),
        isThreadLocked: true
      }));
      if (!threadAssocs.some(a => a.objectType === this.entityType && a.recordId === this.entityId)) {
        threadAssocs.unshift({
          objectType: this.entityType,
          recordId: this.entityId,
          name: this.entityDisplayName || `${this.entityType} (Current)`,
          isCurrent: true,
          isThreadLocked: true
        });
      }
      this.selectedAssociations.set(threadAssocs);
    } else if (this.editActivity && this.editActivity.associations && this.editActivity.associations.length > 0) {
      const initialAssocs: AssociatedRecordItem[] = this.editActivity.associations.map(a => ({
        objectType: a.toObjectType,
        recordId: a.toRecordId,
        name: a.targetDisplayName || `${a.toObjectType} (${a.toRecordId.substring(0, 8)})`,
        isCurrent: (a.toObjectType === this.entityType && a.toRecordId === this.entityId)
      }));
      this.selectedAssociations.set(initialAssocs);
    } else {
      const currentItem: AssociatedRecordItem = {
        objectType: this.entityType,
        recordId: this.entityId,
        name: this.entityDisplayName || `${this.entityType} (Current)`,
        isCurrent: true
      };
      this.selectedAssociations.set([currentItem]);
    }

    this.loadCandidatesForEntity(this.entityType, this.entityId, true);

    if (this.replyContext && this.replyContext.threadAssociations) {
      for (const assoc of this.replyContext.threadAssociations) {
        if (assoc.objectType !== this.entityType || assoc.recordId !== this.entityId) {
          this.loadCandidatesForEntity(assoc.objectType, assoc.recordId, false);
        }
      }
    } else if (this.editActivity && this.editActivity.associations) {
      for (const assoc of this.editActivity.associations) {
        if (assoc.toObjectType !== this.entityType || assoc.toRecordId !== this.entityId) {
          this.loadCandidatesForEntity(assoc.toObjectType, assoc.toRecordId, false);
        }
      }
    }
  }

  private loadCandidatesForEntity(type: ObjectType, id: string, isCurrentBase = false) {
    if (type === 'COMPANY') {
      this.companyApi.get(id).subscribe({
        next: (res) => {
          if (res.data) {
            const compName = res.data.companyName || 'Company';
            if (isCurrentBase) this.updateCurrentRecordName(compName);
            this.appendCandidates([{ objectType: 'COMPANY', recordId: id, name: compName }]);
          }
        }
      });
      this.companyApi.getContacts(id).subscribe({
        next: (res) => {
          const contacts = (res.data || []) as Contact[];
          const withEmails: RelatedContactChoice[] = contacts
            .filter(c => !!c.email)
            .map(c => ({
              id: c.id,
              name: `${c.firstName || ''} ${c.lastName || ''}`.trim() || c.email!,
              email: c.email!,
              companyName: c.companyName || (c as any).company?.companyName
            }));
          this.appendRelatedContacts(withEmails);
          this.appendCandidates(contacts.map(c => ({
            objectType: 'CONTACT' as ObjectType,
            recordId: c.id,
            name: `${c.firstName || ''} ${c.lastName || ''}`.trim() || c.email!
          })));
        }
      });
      this.companyApi.getDeals(id).subscribe({
        next: (res) => {
          const deals = (res.data || []) as Deal[];
          this.appendCandidates(deals.map(d => ({
            objectType: 'DEAL' as ObjectType,
            recordId: d.id,
            name: d.dealName
          })));
          deals.forEach(deal => {
            this.dealApi.getContacts(deal.id).subscribe({
              next: (dRes) => {
                const dContacts = (dRes.data || []) as Contact[];
                const withEmails: RelatedContactChoice[] = dContacts
                  .filter(c => !!c.email)
                  .map(c => ({
                    id: c.id,
                    name: `${c.firstName || ''} ${c.lastName || ''}`.trim() || c.email!,
                    email: c.email!,
                    dealName: deal.dealName,
                    companyName: c.companyName || (c as any).company?.companyName
                  }));
                this.appendRelatedContacts(withEmails);
                this.appendCandidates(dContacts.map(c => ({
                  objectType: 'CONTACT' as ObjectType,
                  recordId: c.id,
                  name: `${c.firstName || ''} ${c.lastName || ''}`.trim() || c.email!
                })));
              }
            });
          });
        }
      });
    } else if (type === 'CONTACT') {
      this.contactApi.get(id).subscribe({
        next: (res) => {
          if (res.data) {
            const contact = res.data;
            const name = `${contact.firstName || ''} ${contact.lastName || ''}`.trim() || contact.email || 'Contact';
            const compName = contact.companyName || contact.company?.companyName || 'Company';
            if (isCurrentBase) {
              this.updateCurrentRecordName(name);
              if (this.entityType === 'CONTACT') {
                if (contact.email) {
                  this.currentContactEmail.set(contact.email.toLowerCase());
                  this.currentContactName.set(name);
                }
                if (contact.email && !this.replyContext) {
                  if (!this.editActivity) {
                    this.toRecipients.set([{
                      email: contact.email,
                      name: name,
                      contactId: contact.id,
                      isFixed: true
                    }]);
                  }
                  this.ensureCurrentContactInMeetingAttendees(contact.email, name);
                }
              }
            }
            if (contact.email) {
              this.appendRelatedContacts([{
                id: contact.id,
                name: name,
                email: contact.email,
                companyName: contact.companyName || contact.company?.companyName
              }]);
            }
            this.appendCandidates([{ objectType: 'CONTACT', recordId: id, name: name }]);
            const companyId = contact.companyId || contact.company?.id;
            if (companyId) {
              this.appendCandidates([{ objectType: 'COMPANY', recordId: companyId, name: compName }]);
              this.companyApi.getContacts(companyId).subscribe({
                next: (compRes) => {
                  const contacts = (compRes.data || []) as Contact[];
                  const withEmails: RelatedContactChoice[] = contacts
                    .filter(c => !!c.email)
                    .map(c => ({
                      id: c.id,
                      name: `${c.firstName || ''} ${c.lastName || ''}`.trim() || c.email!,
                      email: c.email!,
                      companyName: c.companyName || compName
                    }));
                  this.appendRelatedContacts(withEmails);
                  this.appendCandidates(contacts.map(c => ({
                    objectType: 'CONTACT' as ObjectType,
                    recordId: c.id,
                    name: `${c.firstName || ''} ${c.lastName || ''}`.trim() || c.email!
                  })));
                }
              });
            }
          }
        }
      });
      this.contactApi.getDeals(id).subscribe({
        next: (res) => {
          const deals = (res.data || []) as Deal[];
          this.appendCandidates(deals.map(d => ({
            objectType: 'DEAL' as ObjectType,
            recordId: d.id,
            name: d.dealName
          })));
          deals.forEach(deal => {
            this.dealApi.getContacts(deal.id).subscribe({
              next: (dRes) => {
                const dContacts = (dRes.data || []) as Contact[];
                const withEmails: RelatedContactChoice[] = dContacts
                  .filter(c => !!c.email)
                  .map(c => ({
                    id: c.id,
                    name: `${c.firstName || ''} ${c.lastName || ''}`.trim() || c.email!,
                    email: c.email!,
                    dealName: deal.dealName,
                    companyName: c.companyName || (c as any).company?.companyName
                  }));
                this.appendRelatedContacts(withEmails);
                this.appendCandidates(dContacts.map(c => ({
                  objectType: 'CONTACT' as ObjectType,
                  recordId: c.id,
                  name: `${c.firstName || ''} ${c.lastName || ''}`.trim() || c.email!
                })));
              }
            });
          });
        }
      });
    } else if (type === 'DEAL') {
      this.dealApi.get(id).subscribe({
        next: (res) => {
          if (res.data) {
            const deal = res.data;
            if (isCurrentBase) this.updateCurrentRecordName(deal.dealName);
            this.appendCandidates([{ objectType: 'DEAL', recordId: id, name: deal.dealName }]);
            const compId = deal.companyId || deal.company?.id;
            const compName = deal.companyName || deal.company?.companyName || 'Company';
            if (compId) {
              this.appendCandidates([{ objectType: 'COMPANY', recordId: compId, name: compName }]);
              this.companyApi.getContacts(compId).subscribe({
                next: (compRes) => {
                  const contacts = (compRes.data || []) as Contact[];
                  const withEmails: RelatedContactChoice[] = contacts
                    .filter(c => !!c.email)
                    .map(c => ({
                      id: c.id,
                      name: `${c.firstName || ''} ${c.lastName || ''}`.trim() || c.email!,
                      email: c.email!,
                      companyName: c.companyName || compName
                    }));
                  this.appendRelatedContacts(withEmails);
                  this.appendCandidates(contacts.map(c => ({
                    objectType: 'CONTACT' as ObjectType,
                    recordId: c.id,
                    name: `${c.firstName || ''} ${c.lastName || ''}`.trim() || c.email!
                  })));
                }
              });
            }
          }
        }
      });
      this.dealApi.getContacts(id).subscribe({
        next: (res) => {
          const contacts = (res.data || []) as Contact[];
          const withEmails: RelatedContactChoice[] = contacts
            .filter(c => !!c.email)
            .map(c => ({
              id: c.id,
              name: `${c.firstName || ''} ${c.lastName || ''}`.trim() || c.email!,
              email: c.email!,
              companyName: c.companyName || (c as any).company?.companyName
            }));
          this.appendRelatedContacts(withEmails);
          this.appendCandidates(contacts.map(c => ({
            objectType: 'CONTACT' as ObjectType,
            recordId: c.id,
            name: `${c.firstName || ''} ${c.lastName || ''}`.trim() || c.email!
          })));
        }
      });
    }
  }

  private appendRelatedContacts(newContacts: RelatedContactChoice[]) {
    this.relatedContacts.update(current => {
      const existingIds = new Set(current.map(c => c.id));
      const filtered = newContacts.filter(c => !existingIds.has(c.id));
      return [...current, ...filtered];
    });

    this.toRecipients.update(recips =>
      recips.map(r => {
        if (!r.contactId || !r.name || r.name === r.email) {
          const match = newContacts.find(c => c.email.toLowerCase() === r.email.toLowerCase());
          if (match) {
            return {
              ...r,
              name: match.name,
              contactId: match.id
            };
          }
        }
        return r;
      })
    );

    this.meetingAttendees.update(attendees =>
      attendees.map(a => {
        if (!a.displayName) {
          const match = newContacts.find(c => c.email.toLowerCase() === a.email.toLowerCase());
          if (match) {
            return {
              ...a,
              displayName: match.name
            };
          }
        }
        return a;
      })
    );
  }

  private updateCurrentRecordName(name: string) {
    if (!name) return;
    this.selectedAssociations.update(items =>
      items.map(item => (item.isCurrent || (item.objectType === this.entityType && item.recordId === this.entityId))
        ? { ...item, name }
        : item
      )
    );
  }

  private appendCandidates(newCandidates: AssociatedRecordItem[]) {
    this.allCandidates.update(current => {
      const existingIds = new Set(current.map(c => `${c.objectType}:${c.recordId}`));
      const filtered = newCandidates.filter(c => !existingIds.has(`${c.objectType}:${c.recordId}`));
      return [...current, ...filtered];
    });
  }

  onContactSelectChange(event: Event) {
    const select = event.target as HTMLSelectElement;
    const selectedEmail = select.value;
    if (!selectedEmail) return;

    const contact = this.relatedContacts().find(c => c.email.toLowerCase() === selectedEmail.toLowerCase());
    const pureEmail = this.extractPureEmail(selectedEmail) || selectedEmail.trim();

    if (!this.toRecipients().some(r => r.email.toLowerCase() === pureEmail.toLowerCase())) {
      this.toRecipients.update(items => [
        ...items,
        {
          email: pureEmail,
          name: contact ? contact.name : undefined,
          contactId: contact ? contact.id : undefined,
          isFixed: false
        }
      ]);
    }

    if (contact) {
      const alreadySelected = this.selectedAssociations().some(
        a => a.objectType === 'CONTACT' && a.recordId === contact.id
      );
      if (!alreadySelected) {
        this.selectedAssociations.update(items => [
          ...items,
          {
            objectType: 'CONTACT',
            recordId: contact.id,
            name: contact.name
          }
        ]);
      }
    }

    select.value = '';
  }

  removeToRecipient(item: ToRecipientItem) {
    if (item.isFixed) return;
    this.toRecipients.update(items => items.filter(r => r.email.toLowerCase() !== item.email.toLowerCase()));

    if (item.contactId) {
      this.selectedAssociations.update(assocs =>
        assocs.filter(a => !(a.objectType === 'CONTACT' && a.recordId === item.contactId && !a.isCurrent && !a.isThreadLocked))
      );
    } else {
      const contact = this.relatedContacts().find(c => c.email.toLowerCase() === item.email.toLowerCase());
      if (contact) {
        this.selectedAssociations.update(assocs =>
          assocs.filter(a => !(a.objectType === 'CONTACT' && a.recordId === contact.id && !a.isCurrent && !a.isThreadLocked))
        );
      }
    }
  }

  onRecipientBoxClick(event: MouseEvent) {
    const target = event.currentTarget as HTMLElement;
    const input = target.querySelector('input');
    if (input) {
      input.focus();
    }
  }

  onToInputKeydown(event: KeyboardEvent) {
    if (event.key === 'Enter' || event.key === ',' || event.key === ';' || event.key === 'Tab') {
      if (this.manualToInput.trim()) {
        event.preventDefault();
        this.addManualEmail();
      }
    } else if (event.key === 'Backspace' && !this.manualToInput) {
      const list = this.toRecipients();
      const lastRemovable = [...list].reverse().find(r => !r.isFixed);
      if (lastRemovable) {
        this.removeToRecipient(lastRemovable);
      }
    }
  }

  addManualEmail() {
    const val = this.manualToInput.trim();
    if (!val) return;

    const parts = val.split(',').map(p => p.trim()).filter(Boolean);
    for (const part of parts) {
      const pure = this.extractPureEmail(part) || part;
      if (pure && !this.toRecipients().some(r => r.email.toLowerCase() === pure.toLowerCase())) {
        const contact = this.relatedContacts().find(c => c.email.toLowerCase() === pure.toLowerCase());
        this.toRecipients.update(items => [
          ...items,
          {
            email: pure,
            name: contact ? contact.name : undefined,
            contactId: contact ? contact.id : undefined,
            isFixed: false
          }
        ]);
        if (contact) {
          const alreadySelected = this.selectedAssociations().some(
            a => a.objectType === 'CONTACT' && a.recordId === contact.id
          );
          if (!alreadySelected) {
            this.selectedAssociations.update(assocs => [
              ...assocs,
              {
                objectType: 'CONTACT',
                recordId: contact.id,
                name: contact.name
              }
            ]);
          }
        }
      }
    }
    this.manualToInput = '';
  }

  canRemoveAssociation(item: AssociatedRecordItem): boolean {
    if (item.isCurrent) return false;
    if (item.isThreadLocked) return false;
    if (this.entityType === 'CONTACT' && item.objectType === 'CONTACT' && item.recordId === this.entityId) {
      return false;
    }
    return true;
  }

  toggleAddDropdown() { this.showAddDropdown.update(v => !v); }

  addAssociation(item: AssociatedRecordItem) {
    this.selectedAssociations.update(items => [...items, item]);
    this.showAddDropdown.set(false);

    this.loadCandidatesForEntity(item.objectType, item.recordId, false);

    if (this.activeType() === 'EMAIL' && item.objectType === 'CONTACT') {
      const contact = this.relatedContacts().find(c => c.id === item.recordId);
      if (contact && contact.email) {
        const pure = this.extractPureEmail(contact.email) || contact.email;
        if (!this.toRecipients().some(r => r.email.toLowerCase() === pure.toLowerCase())) {
          this.toRecipients.update(recips => [
            ...recips,
            {
              email: pure,
              name: contact.name,
              contactId: contact.id,
              isFixed: false
            }
          ]);
        }
      }
    }

    if (this.activeType() === 'MEETING' && item.objectType === 'CONTACT') {
      const contact = this.relatedContacts().find(c => c.id === item.recordId);
      if (contact && contact.email) {
        const pure = this.extractPureEmail(contact.email) || contact.email;
        if (!this.meetingAttendees().some(a => a.email.toLowerCase() === pure.toLowerCase())) {
          this.meetingAttendees.update(attendees => [
            ...attendees,
            {
              email: pure,
              displayName: contact.name
            }
          ]);
        }
      }
    }
  }

  removeAssociation(item: AssociatedRecordItem) {
    if (!this.canRemoveAssociation(item)) return;

    this.selectedAssociations.update(items =>
      items.filter(i => !(i.objectType === item.objectType && i.recordId === item.recordId))
    );

    if (item.objectType === 'CONTACT') {
      this.toRecipients.update(recips =>
        recips.filter(r => {
          if (r.isFixed) return true;
          if (r.contactId === item.recordId) return false;
          const contact = this.relatedContacts().find(c => c.id === item.recordId);
          if (contact && r.email.toLowerCase() === contact.email.toLowerCase()) return false;
          return true;
        })
      );

      this.meetingAttendees.update(attendees =>
        attendees.filter(a => {
          if (this.isAttendeeLocked(a)) return true;
          const contact = this.relatedContacts().find(c => c.id === item.recordId);
          if (contact && a.email.toLowerCase() === contact.email.toLowerCase()) return false;
          return true;
        })
      );
    }
  }

  addContactAsAttendee(contact: RelatedContactChoice) {
    const pure = this.extractPureEmail(contact.email) || contact.email;
    if (!this.meetingAttendees().some(a => a.email.toLowerCase() === pure.toLowerCase())) {
      this.meetingAttendees.update(items => [
        ...items,
        {
          email: pure,
          displayName: contact.name
        }
      ]);
    }
    const alreadySelected = this.selectedAssociations().some(
      a => a.objectType === 'CONTACT' && a.recordId === contact.id
    );
    if (!alreadySelected) {
      this.selectedAssociations.update(items => [
        ...items,
        {
          objectType: 'CONTACT',
          recordId: contact.id,
          name: contact.name
        }
      ]);
    }
    this.showAttendeeDropdown.set(false);
  }

  removeMeetingAttendee(att: MeetingAttendeeItem) {
    if (this.isAttendeeLocked(att)) {
      this.toast.warning('The contact for this page cannot be removed from meeting attendees.');
      return;
    }
    this.meetingAttendees.update(items => items.filter(a => a.email.toLowerCase() !== att.email.toLowerCase()));
  }

  isAttendeeLocked(att: MeetingAttendeeItem): boolean {
    if (att.isFixed) return true;
    if (this.entityType === 'CONTACT') {
      const emailLower = att.email?.toLowerCase().trim();
      if (!emailLower) return false;
      if (this.currentContactEmail() && emailLower === this.currentContactEmail().toLowerCase().trim()) {
        return true;
      }
      const match = this.relatedContacts().find(c => c.id === this.entityId);
      if (match && match.email && emailLower === match.email.toLowerCase().trim()) {
        return true;
      }
      const editMeeting = this.editActivity?.meeting as MeetingResponse | undefined;
      if (editMeeting?.crmContactAttendees?.some(a => a.contactId === this.entityId && a.email?.toLowerCase().trim() === emailLower)) {
        return true;
      }
    }
    return false;
  }

  ensureCurrentContactInMeetingAttendees(overrideEmail?: string, overrideName?: string) {
    if (this.entityType !== 'CONTACT') return;
    const email = (overrideEmail || this.currentContactEmail() || '').trim();
    if (!email) return;

    const emailLower = email.toLowerCase();
    const name = overrideName || this.currentContactName() || this.entityDisplayName || undefined;

    this.meetingAttendees.update(attendees => {
      let found = false;
      const updated = attendees.map(a => {
        if (a.email.toLowerCase() === emailLower) {
          found = true;
          return {
            ...a,
            displayName: a.displayName || name,
            isFixed: true
          };
        }
        return a;
      });

      if (!found) {
        updated.unshift({
          email: email,
          displayName: name,
          isFixed: true
        });
      }
      return updated;
    });
  }

  addManualMeetingAttendee() {
    const val = this.manualMeetingAttendeeInput.trim();
    if (!val) return;

    const parts = val.split(',').map(p => p.trim()).filter(Boolean);
    for (const part of parts) {
      const pure = this.extractPureEmail(part) || part;
      if (pure && !this.meetingAttendees().some(a => a.email.toLowerCase() === pure.toLowerCase())) {
        const contact = this.relatedContacts().find(c => c.email.toLowerCase() === pure.toLowerCase());
        this.meetingAttendees.update(items => [
          ...items,
          {
            email: pure,
            displayName: contact ? contact.name : undefined
          }
        ]);
        if (contact) {
          const alreadySelected = this.selectedAssociations().some(
            a => a.objectType === 'CONTACT' && a.recordId === contact.id
          );
          if (!alreadySelected) {
            this.selectedAssociations.update(assocs => [
              ...assocs,
              {
                objectType: 'CONTACT',
                recordId: contact.id,
                name: contact.name
              }
            ]);
          }
        }
      }
    }
    this.manualMeetingAttendeeInput = '';
    this.showAttendeeDropdown.set(false);
  }

  selectType(type: ActivityType) {
    this.activeType.set(type);
    if (type === 'EMAIL') {
      this.isDockedMode = true;
    }
    if (type === 'MEETING') {
      if (!this.meetingStartDate || !this.meetingEndDate) {
        this.initDefaultTimes();
      }
      this.ensureCurrentContactInMeetingAttendees();
    }
    if (type === 'EMAIL' && !this.emailHtmlBody()) {
      this.applyInitialEmailHtml();
    }
    setTimeout(() => this.updateModalEditorDom(), 0);
  }

  getSubjectPlaceholder(): string {
    switch (this.activeType()) {
      case 'NOTE': return 'Note Title / Subject (optional)';
      case 'CALL': return 'e.g. Follow-up demo call with CTO';
      case 'TASK': return 'e.g. Send updated contract agreement';
      case 'MEETING': return 'e.g. Architecture Strategy Review (Test)';
      case 'EMAIL': return 'Email Subject (required)';
      default: return 'Subject';
    }
  }

  getBodyPlaceholder(): string {
    switch (this.activeType()) {
      case 'NOTE': return 'Write note details here... Use @ to mention team members or contacts';
      case 'CALL': return 'Call notes, conversation points, or next action items...';
      case 'TASK': return 'Task description or instructions...';
      case 'MEETING': return 'Meeting agenda and description for Google Calendar... Use @ to mention';
      case 'EMAIL': return 'Email body content...';
      default: return 'Details...';
    }
  }

  updateModalEditorDom() {
    if (!this.modalEditorBodyRef) return;
    const el = this.modalEditorBodyRef.nativeElement;
    const targetHtml = this.modalHtmlBody || (this.body ? this.convertPlainToHtml(this.body) : '');
    if (el.innerHTML !== targetHtml) {
      el.innerHTML = targetHtml || '';
    }
  }

  convertPlainToHtml(text: string): string {
    if (!text) return '';
    if (text.includes('<p>') || text.includes('<div>') || text.includes('<br')) return text;
    return text.split('\n').map(line => line.trim() ? `<p>${line}</p>` : '<p><br></p>').join('');
  }

  execCmd(command: string, value: string | undefined = undefined) {
    if (!this.modalEditorBodyRef) return;
    this.modalEditorBodyRef.nativeElement.focus();
    document.execCommand(command, false, value);
    this.onModalEditorInput();
  }

  execBlockFormat(event: Event) {
    const select = event.target as HTMLSelectElement;
    const val = select.value;
    if (!this.modalEditorBodyRef) return;
    this.modalEditorBodyRef.nativeElement.focus();
    if (val === 'p' || val === 'h2' || val === 'h3' || val === 'blockquote') {
      document.execCommand('formatBlock', false, `<${val}>`);
    }
    this.onModalEditorInput();
    select.value = 'p';
  }

  showModalUrlPopover = signal(false);
  modalUrlValue = 'https://';

  toggleModalUrlPopover() {
    this.showModalUrlPopover.update(v => !v);
    if (this.showModalUrlPopover()) {
      this.modalUrlValue = 'https://';
    }
  }

  applyModalUrl() {
    const url = this.modalUrlValue.trim();
    this.showModalUrlPopover.set(false);
    if (url && url !== 'https://' && this.modalEditorBodyRef) {
      this.modalEditorBodyRef.nativeElement.focus();
      document.execCommand('createLink', false, url);
      this.onModalEditorInput();
    }
  }

  insertLinkModal() {
    this.toggleModalUrlPopover();
  }

  insertEmojiAtCursor(emoji: string) {
    if (!this.modalEditorBodyRef) return;
    this.modalEditorBodyRef.nativeElement.focus();
    document.execCommand('insertText', false, emoji);
    this.showEmojiPicker.set(false);
    this.onModalEditorInput();
  }

  onModalEditorInput() {
    if (!this.modalEditorBodyRef) return;
    const el = this.modalEditorBodyRef.nativeElement;
    const html = el.innerHTML;
    const isCleanEmpty = !html || html === '<p><br></p>' || html === '<br>' || html.trim() === '';
    
    this.modalHtmlBody = isCleanEmpty ? '' : html;
    this.body = isCleanEmpty ? '' : this.convertHtmlToPlainText(html);
    this.checkMentionInEditor();
  }

  onModalEditorBlur() {
    this.isEditorFocused.set(false);
  }

  checkMentionInEditor() {
    const selection = window.getSelection();
    if (!selection || selection.rangeCount === 0) {
      this.showMentionPopup.set(false);
      return;
    }
    const range = selection.getRangeAt(0);
    const text = range.startContainer.textContent || '';
    const pos = range.startOffset;
    const textBefore = text.substring(0, pos);
    const match = textBefore.match(/(?:^|\s)([@+])([a-zA-Z0-9._%+\-@]*)$/);
    if (match) {
      const triggerChar = match[1] as '@' | '+';
      const rawQuery = match[2] || '';
      const query = (rawQuery.startsWith('@') || rawQuery.startsWith('+')) ? rawQuery.substring(1) : rawQuery;
      this.mentionTrigger.set(triggerChar);
      this.mentionQuery.set(query);
      this.mentionSelectedIndex.set(0);
      this.showMentionPopup.set(true);
    } else {
      this.showMentionPopup.set(false);
    }
  }

  onModalEditorKeydown(event: KeyboardEvent) {
    if (this.showMentionPopup() && this.filteredMentions().length > 0) {
      if (event.key === 'ArrowDown') {
        event.preventDefault();
        this.mentionSelectedIndex.update(idx => (idx + 1) % this.filteredMentions().length);
        return;
      } else if (event.key === 'ArrowUp') {
        event.preventDefault();
        this.mentionSelectedIndex.update(idx => (idx - 1 + this.filteredMentions().length) % this.filteredMentions().length);
        return;
      } else if (event.key === 'Enter' || event.key === 'Tab') {
        event.preventDefault();
        const candidate = this.filteredMentions()[this.mentionSelectedIndex()];
        if (candidate) {
          this.selectMentionModal(candidate);
        }
        return;
      } else if (event.key === 'Escape') {
        event.preventDefault();
        this.showMentionPopup.set(false);
        return;
      }
    }

    if ((event.ctrlKey || event.metaKey) && !event.shiftKey && !event.altKey) {
      const key = event.key.toLowerCase();
      if (key === 'b') {
        event.preventDefault();
        this.execCmd('bold');
      } else if (key === 'i') {
        event.preventDefault();
        this.execCmd('italic');
      } else if (key === 'u') {
        event.preventDefault();
        this.execCmd('underline');
      } else if (key === 'k') {
        event.preventDefault();
        this.insertLinkModal();
      }
    }
  }

  triggerMentionModal(trigger: '@' | '+') {
    if (!this.modalEditorBodyRef) return;
    this.modalEditorBodyRef.nativeElement.focus();
    document.execCommand('insertText', false, trigger);
    this.mentionTrigger.set(trigger);
    this.mentionQuery.set('');
    this.mentionSelectedIndex.set(0);
    this.showMentionPopup.set(true);
    this.onModalEditorInput();
  }

  selectMentionModal(candidate: MentionCandidate, event?: MouseEvent) {
    if (event) {
      event.preventDefault();
      event.stopPropagation();
    }
    if (!this.modalEditorBodyRef) return;
    this.modalEditorBodyRef.nativeElement.focus();
    const displayLabel = candidate.email && (!candidate.name || candidate.name === candidate.email || candidate.name.includes('@'))
      ? candidate.email
      : candidate.name;
    
    document.execCommand('insertHTML', false, `<strong>@${displayLabel}</strong>&nbsp;`);
    this.showMentionPopup.set(false);
    this.onModalEditorInput();

    const effectiveEmail = candidate.email || (candidate.name.includes('@') ? this.extractPureEmail(candidate.name) : null);
    if (effectiveEmail) {
      const pure = this.extractPureEmail(effectiveEmail) || effectiveEmail;
      if (this.activeType() === 'MEETING') {
        if (!this.meetingAttendees().some(a => a.email.toLowerCase() === pure.toLowerCase())) {
          this.meetingAttendees.update(items => [
            ...items,
            { email: pure, displayName: candidate.name !== pure ? candidate.name : undefined }
          ]);
          this.toast.info(`Added ${candidate.name} as meeting attendee`);
        }
      }
      if (candidate.type === 'CONTACT' && !candidate.id.startsWith('custom-')) {
        const alreadySelected = this.selectedAssociations().some(
          a => a.objectType === 'CONTACT' && a.recordId === candidate.id
        );
        if (!alreadySelected) {
          this.selectedAssociations.update(items => [
            ...items,
            {
              objectType: 'CONTACT',
              recordId: candidate.id,
              name: candidate.name
            }
          ]);
        }
      }
    }
  }

  loadUserSignatures() {
    this.userSignatureApi.list().subscribe({
      next: (res) => {
        const sigs = res.data || [];
        this.userSignatures.set(sigs);
        const def = sigs.find(s => s.isDefault);
        if (def) {
          this.defaultSignature.set(def);
          this.selectedSignatureId.set(def.id);
        }
        if (this.activeType() === 'EMAIL' && !this.emailHtmlBody()) {
          this.applyInitialEmailHtml();
        }
      },
      error: () => {
        // Signatures are optional; the composer works without them.
      }
    });
  }

  applyInitialEmailHtml() {
    const def = this.defaultSignature();
    const sigHtml = def?.htmlContent
      ? `<div class="crm-signature" style="margin-top:14px;margin-bottom:0;padding:0;">${def.htmlContent}</div>`
      : '';
    const quoteHtml = this.replyContext?.bodyQuote || '';
    
    this.emailHtmlBody.set(`<p><br></p>${sigHtml}${quoteHtml}`);
    this.body = this.convertHtmlToPlainText(this.emailHtmlBody());
  }

  removeAttachment(idx: number) {
    this.emailAttachments.update(items => items.filter((_, i) => i !== idx));
  }

  onAttachmentSelected(event: Event) {
    const input = event.target as HTMLInputElement;
    const chosen = Array.from(input.files ?? []);
    input.value = '';
    if (chosen.length === 0) return;
    // The limits Gmail and the server apply, checked now so a file is refused with its reason instead of at Send.
    const have = this.emailAttachments();
    const { accepted, problems } = checkNewFiles(have.length, have.reduce((n, a) => n + (a.size || 0), 0), chosen);
    problems.forEach(msg => this.toast.error(msg));
    let done = 0;
    accepted.forEach(file => {
      const reader = new FileReader();
      reader.onload = () => {
        const rawResult = (reader.result as string) || '';
        const base64Data = rawResult.includes(',') ? rawResult.split(',')[1] : rawResult;
        this.emailAttachments.update(items => [
          ...items,
          {
            name: file.name,
            size: file.size,
            formattedSize: formatBytes(file.size),
            type: file.name.split('.').pop()?.toLowerCase() || 'file',
            mimeType: file.type || 'application/octet-stream',
            dataBase64: base64Data
          }
        ]);
        done++;
        if (done === accepted.length) this.toast.success(`Attached ${accepted.length} file${accepted.length === 1 ? '' : 's'}`);
      };
      reader.onerror = () => this.toast.error(`Could not read "${file.name}". Try attaching it again.`);
      reader.readAsDataURL(file);
    });
  }

  toggleSignaturesSidebar() {
    this.emailSidebarTab.update(cur => cur === 'SIGNATURES' ? 'CRM' : 'SIGNATURES');
  }

  showFooterUrlPopover = signal(false);
  footerUrlValue = 'https://';

  /** Opens the footer's link box, first remembering where the caret is in the email. */
  toggleFooterUrlPopover(editor?: RichTextEditorComponent) {
    const opening = !this.showFooterUrlPopover();
    if (opening) {
      editor?.rememberSelection();
      this.footerUrlValue = 'https://';
      this.showFooterEmoji.set(false);
    }
    this.showFooterUrlPopover.set(opening);
  }

  /** Links the selected text (or inserts the address as a link) where the caret was. */
  applyFooterUrl(editor?: RichTextEditorComponent) {
    const url = (this.footerUrlValue || '').trim();
    this.showFooterUrlPopover.set(false);
    if (editor && url && url !== 'https://') editor.insertUrl('link', url);
  }

  triggerEditorLink() {
    this.toggleFooterUrlPopover();
  }

  toggleFooterEmoji(editor?: RichTextEditorComponent) {
    const opening = !this.showFooterEmoji();
    if (opening) {
      editor?.rememberSelection();
      this.showFooterUrlPopover.set(false);
    }
    this.showFooterEmoji.set(opening);
  }

  insertEmojiToEditor(emoji: string, editor?: RichTextEditorComponent) {
    if (editor) editor.insertAtRememberedSelection(emoji);
    else document.execCommand('insertHTML', false, emoji);
    this.showFooterEmoji.set(false);
  }

  selectSignature(sigId: string) {
    this.selectedSignatureId.set(sigId);
    const sig = this.userSignatures().find(s => s.id === sigId);
    const html = replaceSignatureBlock(this.emailHtmlBody() || '<p><br></p>', sig?.htmlContent ?? null);
    this.emailHtmlBody.set(html);
    this.body = this.convertHtmlToPlainText(html);
    this.toast.info(sig ? `Applied signature: "${sig.name}"` : 'Signature removed');
  }

  onEmailHtmlChange(val: string) {
    this.emailHtmlBody.set(val || '');
    this.body = this.convertHtmlToPlainText(val || '');
  }

  // ─── Compose with Gemini ───────────────────────────────────────────────────

  showAiCompose = signal(false);

  /**
   * Where what the user typed ends. The signature block and the quoted reply that follow it belong to the composer,
   * not to the draft, so Gemini neither sees them nor replaces them.
   */
  private typedEnd(html: string): number {
    const at = ['<div class="crm-signature"', '<div class="gmail_quote"', '<blockquote']
      .map(mark => html.indexOf(mark)).filter(i => i >= 0);
    return at.length ? Math.min(...at) : html.length;
  }

  /** The email as Gemini should see it: only what the user typed, and the subject. */
  readonly aiDraft = () => {
    const html = this.emailHtmlBody() || '';
    const typed = html.slice(0, this.typedEnd(html)).trim();
    return { body: typed === '<p><br></p>' || typed === '<br>' ? '' : typed, subject: this.subject };
  };

  /** Puts Gemini's answer where the user types, leaving the signature and the quoted reply as they are. */
  applyAi(r: { body?: string; subject?: string }): void {
    if (r.subject !== undefined) this.subject = r.subject;
    if (r.body !== undefined) {
      const html = this.emailHtmlBody() || '';
      this.onEmailHtmlChange(`${r.body}${html.slice(this.typedEnd(html))}`);
    }
  }

  aiRecipients(): string {
    return this.toRecipients().map(r => (r.name && r.name !== r.email ? r.name : r.email)).join(', ');
  }

  aiSignatureAdded(): boolean {
    return (this.emailHtmlBody() || '').includes('class="crm-signature"');
  }

  convertHtmlToPlainText(html: string): string {
    if (!html) return '';
    try {
      const temp = document.createElement('div');
      temp.innerHTML = html.replace(/<br\s*[\/]?>/gi, '\n')
                           .replace(/<\/p>/gi, '\n\n')
                           .replace(/<\/div>/gi, '\n')
                           .replace(/<li>/gi, '• ')
                           .replace(/<\/li>/gi, '\n');
      return (temp.textContent || temp.innerText || '').trim();
    } catch {
      return html.replace(/<[^>]+>/g, '').trim();
    }
  }

  isValid(): boolean {
    if (this.selectedAssociations().length === 0) return false;
    if (this.activeType() === 'TASK' && !this.subject.trim()) return false;
    if (this.activeType() === 'NOTE' && !this.body.trim() && !this.subject.trim()) return false;
    if (this.activeType() === 'CALL' && !this.subject.trim()) return false;
    if (this.activeType() === 'MEETING') {
      return !!this.subject.trim() && !!this.meetingStartDate && !!this.meetingStartTimeOnly;
    }
    if (this.activeType() === 'EMAIL') {
      const hasTo = this.toRecipients().length > 0 || !!this.manualToInput.trim();
      const hasContent = !!this.emailHtmlBody().trim() || !!this.body.trim();
      return !!this.subject.trim() && hasTo && hasContent;
    }
    return true;
  }

  private syncBodyMentions() {
    if (!this.body) return;
    const emailMatches = Array.from(this.body.matchAll(/(?:^|\s)[@+]([a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,})/g));
    for (const match of emailMatches) {
      const email = match[1].trim().toLowerCase();
      if (!email) continue;

      if (this.activeType() === 'MEETING') {
        if (!this.meetingAttendees().some(a => a.email.toLowerCase() === email)) {
          const contact = this.relatedContacts().find(c => c.email.toLowerCase() === email);
          this.meetingAttendees.update(items => [
            ...items,
            { email, displayName: contact ? contact.name : undefined }
          ]);
        }
      } else if (this.activeType() === 'EMAIL') {
        const isUser = this.allUsers().some(u => u.email?.toLowerCase() === email);
        if (isUser) {
          if (!this.emailCc.toLowerCase().includes(email)) {
            this.emailCc = this.emailCc ? `${this.emailCc}, ${email}` : email;
            this.showCc.set(true);
          }
        } else {
          if (!this.toRecipients().some(r => r.email.toLowerCase() === email)) {
            const contact = this.relatedContacts().find(c => c.email.toLowerCase() === email);
            this.toRecipients.update(items => [
              ...items,
              { email, name: contact ? contact.name : email, contactId: contact?.id, isFixed: false }
            ]);
          }
        }
      }

      const knownContact = this.relatedContacts().find(c => c.email.toLowerCase() === email);
      if (knownContact) {
        const alreadySelected = this.selectedAssociations().some(
          a => a.objectType === 'CONTACT' && a.recordId === knownContact.id
        );
        if (!alreadySelected) {
          this.selectedAssociations.update(items => [
            ...items,
            { objectType: 'CONTACT', recordId: knownContact.id, name: knownContact.name }
          ]);
        }
      }
    }
  }

  async deleteCurrentActivity(): Promise<void> {
    if (!this.editActivity) return;
    const typeLabel = this.activeType() === 'MEETING' ? 'meeting' : (this.activeType() === 'CALL' ? 'call' : (this.activeType() === 'NOTE' ? 'note' : 'task'));
    
    const confirmed = await this.confirmDialog.confirm({
      title: `Delete ${typeLabel}?`,
      message: `Are you sure you want to permanently delete this ${typeLabel}? This action cannot be undone.`,
      confirmText: 'Delete',
      confirmTheme: 'danger'
    });

    if (!confirmed) return;

    this.submitting.set(true);
    this.api.delete(this.editActivity.id).subscribe({
      next: () => {
        this.submitting.set(false);
        this.toast.success(`${this.activeType()} deleted successfully.`);
        this.deleted.emit(this.editActivity!.id);
        this.cancelled.emit();
      },
      error: (err) => {
        this.submitting.set(false);
        this.toast.error(err, `Failed to delete ${typeLabel}.`);
      }
    });
  }

  onSubmit() {
    this.syncBodyMentions();
    if (!this.isValid()) return;

    if (this.activeType() === 'EMAIL' && !this.editActivity) {
      this.submitSendEmail();
      return;
    }

    if (this.activeType() === 'MEETING' && !this.editActivity) {
      this.submitMeeting();
      return;
    }

    if (this.activeType() === 'MEETING' && this.editActivity) {
      this.submitEditMeeting();
      return;
    }

    this.submitActivity();
  }

  private async submitEditMeeting() {
    this.addManualMeetingAttendee();
    this.syncBodyMentions();
    this.submitting.set(true);

    const meetingRecord = this.editActivity!.meeting as MeetingResponse | undefined;
    if (meetingRecord?.status === 'CANCELLED' || meetingRecord?.outcome === 'CANCELLED') {
      this.toast.error('Cancelled meetings cannot be edited.');
      this.submitting.set(false);
      return;
    }
    const currentProfile = this.rbac.profile();
    const isHost = meetingRecord?.isHost ?? (
      (meetingRecord?.organizerEmail && currentProfile?.email && meetingRecord.organizerEmail.trim().toLowerCase() === currentProfile.email.trim().toLowerCase()) ||
      (this.editActivity?.createdById && currentProfile?.id && this.editActivity.createdById === currentProfile.id)
    );
    if (!isHost) {
      this.toast.error('Only the meeting organizer (' + (meetingRecord?.organizerEmail || 'host') + ') can edit this meeting.');
      this.submitting.set(false);
      return;
    }

    if (!meetingRecord?.id) {
      this.submitActivity();
      return;
    }

    let startIso: string | undefined;
    let endIso: string | undefined;
    try {
      if (this.meetingStartDate && this.meetingStartTimeOnly) {
        startIso = new Date(`${this.meetingStartDate}T${this.meetingStartTimeOnly}:00`).toISOString();
      }
      if (this.meetingEndDate && this.meetingEndTimeOnly) {
        endIso = new Date(`${this.meetingEndDate}T${this.meetingEndTimeOnly}:00`).toISOString();
      }
    } catch { /* ignore parse errors */ }

    // The backend uses the user's server-side Google connection. A cached browser token is only a legacy fallback
    // for users who have not connected Google yet; no popup is ever opened from here.
    const googleAccessToken: string | undefined = this.authService.getCachedGoogleToken() ?? undefined;

    const attendeesReq = this.meetingAttendees()
      .filter(a => !!a.email && a.email.trim().includes('@'))
      .map(a => ({
        email: a.email.trim(),
        displayName: a.displayName?.trim() || undefined,
        attendeeType: 'REQUIRED' as const
      }));

    if (this.entityType === 'CONTACT' && this.currentContactEmail()) {
      const pageEmail = this.currentContactEmail().toLowerCase().trim();
      if (!attendeesReq.some(a => a.email.toLowerCase() === pageEmail)) {
        attendeesReq.unshift({
          email: pageEmail,
          displayName: this.currentContactName() || this.entityDisplayName || undefined,
          attendeeType: 'REQUIRED' as const
        });
      }
    }

    const associationRefs: AssociationRef[] = this.selectedAssociations().map(item => ({
      objectType: item.objectType,
      recordId: item.recordId,
      associationType: `ACTIVITY_TO_${item.objectType}`
    }));

    const req: MeetingUpdateRequest = {
      title: this.subject.trim() || undefined,
      description: this.body.trim() || undefined,
      internalNote: this.meetingInternalNote.trim() || undefined,
      startTime: startIso,
      endTime: endIso,
      timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC',
      locationType: this.meetingLocationType,
      location: this.meetingLocationType === 'GOOGLE_MEET' ? undefined : (this.meetingLocation.trim() || undefined),
      addGoogleMeet: this.meetingLocationType === 'GOOGLE_MEET',
      attendees: attendeesReq.length > 0 ? attendeesReq : undefined,
      associations: associationRefs,
      googleAccessToken
    };

    this.meetingApi.update(meetingRecord.id.toString(), req).subscribe({
      next: (res) => {
        this.submitting.set(false);
        const calStatus = res.data?.calendarSyncStatus;
        let msg = 'Meeting updated';
        if (calStatus === 'SYNCED') {
          msg = 'Meeting updated and synced with Google Calendar';
        } else if (calStatus === 'AUTH_EXPIRED' || calStatus === 'NO_TOKEN') {
          msg = 'Meeting updated in CRM (reconnect Google Calendar to push changes to the event)';
        } else if (calStatus === 'FAILED') {
          msg = 'Meeting updated in CRM (Google Calendar sync failed — check connection)';
        }
        this.toast.success(msg);
        this.api.get(this.editActivity!.id).subscribe({
          next: (actRes) => { this.saved.emit(actRes.data); },
          error: () => {
            this.saved.emit({
              ...this.editActivity!,
              subject: req.title || this.editActivity!.subject,
              body: req.description || this.editActivity!.body,
            } as ActivityResponse);
          }
        });
      },
      error: (err) => {
        this.submitting.set(false);
        this.toast.error(err, 'Failed to update meeting');
      }
    });
  }

  private async submitMeeting() {
    this.addManualMeetingAttendee();
    this.syncBodyMentions();
    this.submitting.set(true);

    if (!this.meetingStartDate || !this.meetingStartTimeOnly) {
      this.initDefaultTimes();
    }

    let startIso: string;
    let endIso: string;
    try {
      startIso = new Date(`${this.meetingStartDate}T${this.meetingStartTimeOnly}:00`).toISOString();
      endIso = new Date(`${this.meetingEndDate}T${this.meetingEndTimeOnly}:00`).toISOString();
    } catch {
      this.initDefaultTimes();
      startIso = new Date(`${this.meetingStartDate}T${this.meetingStartTimeOnly}:00`).toISOString();
      endIso = new Date(`${this.meetingEndDate}T${this.meetingEndTimeOnly}:00`).toISOString();
    }

    // No popup: the backend creates the Calendar event with the user's server-side Google connection.
    const googleAccessToken: string | undefined = this.authService.getCachedGoogleToken() ?? undefined;

    const calendarWillSync = this.googleConnection.connected() || !!googleAccessToken;

    const associationRefs: AssociationRef[] = this.selectedAssociations().map(item => ({
      objectType: item.objectType,
      recordId: item.recordId,
      associationType: `ACTIVITY_TO_${item.objectType}`
    }));

    const attendeesReq = this.meetingAttendees()
      .filter(a => !!a.email && a.email.trim().includes('@'))
      .map(a => ({
        email: a.email.trim(),
        displayName: a.displayName?.trim() || undefined,
        attendeeType: 'REQUIRED' as const
      }));

    if (this.entityType === 'CONTACT' && this.currentContactEmail()) {
      const pageEmail = this.currentContactEmail().toLowerCase().trim();
      if (!attendeesReq.some(a => a.email.toLowerCase() === pageEmail)) {
        attendeesReq.unshift({
          email: pageEmail,
          displayName: this.currentContactName() || this.entityDisplayName || undefined,
          attendeeType: 'REQUIRED' as const
        });
      }
    }

    const req: MeetingCreateRequest = {
      title: this.subject.trim(),
      description: this.body.trim() || undefined,
      internalNote: this.meetingInternalNote.trim() || undefined,
      startTime: startIso,
      endTime: endIso,
      timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC',
      locationType: this.meetingLocationType,
      location: this.meetingLocationType === 'GOOGLE_MEET' ? undefined : (this.meetingLocation.trim() || undefined),
      addGoogleMeet: this.meetingLocationType === 'GOOGLE_MEET',
      attendees: attendeesReq.length > 0 ? attendeesReq : undefined,
      associations: associationRefs,
      googleAccessToken
    };

    this.meetingApi.create(req).subscribe({
      next: (res) => {
        if (res.data?.googleEventId) {
          this.toast.success('Meeting scheduled and synced with Google Calendar');
        } else if (calendarWillSync) {
          // Saved here, but Google refused or could not be reached: nobody was invited.
          this.toast.warning('The meeting is saved in the CRM, but it was NOT added to Google Calendar and no invitations were sent. Check your Google connection in your profile, then schedule it again.');
        } else {
          this.toast.success('Meeting saved in CRM (connect Google Calendar to send invitations)');
        }
        this.submitting.set(false);
        if (res.data && res.data.activityId) {
          this.api.get(res.data.activityId).subscribe({
            next: (actRes) => {
              this.saved.emit(actRes.data);
            },
            error: () => {
              this.saved.emit({
                id: res.data.activityId,
                activityType: 'MEETING',
                subject: res.data.title,
                body: res.data.description,
                activityDate: res.data.startTime,
                createdAt: res.data.createdAt,
                updatedAt: res.data.updatedAt,
                meeting: res.data
              } as ActivityResponse);
            }
          });
        }
      },
      error: (err) => {
        this.submitting.set(false);
        const details = err.error?.details || err.error?.error?.details;
        let msg = err.error?.message || err.error?.error?.message || 'Failed to schedule meeting';
        if (Array.isArray(details) && details.length > 0) {
          const detailMsgs = details.map((d: any) => `${d.field ? d.field + ': ' : ''}${d.message}`).join(', ');
          msg = `${msg} (${detailMsgs})`;
        }
        this.toast.error(msg);
      }
    });
  }

  private async submitSendEmail() {
    this.addManualEmail();
    this.syncBodyMentions();
    this.submitting.set(true);

    // No popup: the email is sent through the user's server-side Google connection. If Google is not connected the
    // backend answers GOOGLE_REAUTH_REQUIRED and the error handler below tells the user what to do.
    const googleAccessToken: string | undefined = this.authService.getCachedGoogleToken() ?? undefined;

    const associationRefs = this.selectedAssociations().map(item => ({
      objectType: item.objectType,
      recordId: item.recordId,
      associationType: `ACTIVITY_TO_${item.objectType}`
    }));

    const toList: string[] = [];
    this.toRecipients().forEach(r => {
      const pure = this.extractPureEmail(r.email) || r.email;
      if (pure && !toList.includes(pure)) {
        toList.push(pure);
      }
    });

    const cleanTo = toList.join(', ');
    if (!cleanTo) {
      this.submitting.set(false);
      this.toast.error('Recipient email (To) is required');
      return;
    }

    const cleanCc = this.cleanEmailList(this.emailCc, cleanTo);
    const cleanBcc = this.cleanEmailList(this.emailBcc, cleanTo);

    const rawHtml = typeof this.emailHtmlBody === 'function' ? this.emailHtmlBody() : (this.emailHtmlBody as any);
    const richHtml = (rawHtml && rawHtml.trim()) ? rawHtml.trim() : this.generateRichHtmlFromBody(this.body.trim());
    const plainFallback = this.convertHtmlToPlainText(richHtml) || this.body.trim();

    const attachmentsPayload: EmailAttachmentRequest[] = this.emailAttachments().map(a => ({
      filename: a.name,
      contentType: a.mimeType,
      dataBase64: a.dataBase64,
      size: a.size
    }));

    const req: SendEmailRequest = {
      googleAccessToken,
      to: cleanTo,
      cc: cleanCc,
      bcc: cleanBcc,
      subject: this.subject.trim(),
      body: plainFallback,
      bodyHtml: richHtml,
      associations: associationRefs,
      attachments: attachmentsPayload.length > 0 ? attachmentsPayload : undefined,
      replyToGmailMessageId: this.replyContext?.replyToGmailMessageId,
      replyToGmailThreadId: this.replyContext?.gmailThreadId
    };

    this.communicationApi.sendEmail(req).subscribe({
      next: (res) => {
        this.toast.success('Email sent successfully');
        this.submitting.set(false);
        this.saved.emit(res.data.activity);
        this.communicationApi.setupGmailWatch(googleAccessToken).subscribe({
          error: () => { /* watch setup is best-effort */ }
        });
      },
      error: (err) => {
        this.submitting.set(false);
        if (err.error?.error?.code === 'GOOGLE_REAUTH_REQUIRED') {
          this.googleConnection.load();
          this.toast.error('Google is not connected. Open your profile → Integrations and click Connect Google, then send again.');
          return;
        }
        this.toast.error(err.error?.error?.message || err.error?.message || 'Failed to send email');
      }
    });
  }

  private submitActivity() {
    this.addManualEmail();
    this.submitting.set(true);

    const durationSeconds = this.callDurationMinutes ? this.callDurationMinutes * 60 : undefined;

    const associationRefs: AssociationRef[] = this.selectedAssociations().map(item => ({
      objectType: item.objectType,
      recordId: item.recordId,
      associationType: `ACTIVITY_TO_${item.objectType}`
    }));

    const cleanTo = this.toRecipients().map(r => r.email).join(', ');

    let actDateIso: string | undefined;
    if (this.activeType() === 'CALL' && this.callDate) {
      try {
        actDateIso = new Date(`${this.callDate}T${this.callTime || '12:00'}:00`).toISOString();
      } catch { /* ignore */ }
    } else if (this.activeType() === 'TASK' && this.taskDueDate) {
      try {
        actDateIso = new Date(`${this.taskDueDate}T${this.taskDueTime || '12:00'}:00`).toISOString();
      } catch { /* ignore */ }
    }

    if (this.editActivity) {
      if (this.editActivity.activityType === 'MEETING') {
        const meetingRecord = this.editActivity.meeting as MeetingResponse | undefined;
        if (meetingRecord?.status === 'CANCELLED' || meetingRecord?.outcome === 'CANCELLED') {
          this.toast.error('Cancelled meetings cannot be edited.');
          this.submitting.set(false);
          return;
        }
      }
      let effectiveSubject = this.subject.trim() || undefined;
      if (!effectiveSubject && this.activeType() === 'NOTE' && this.body.trim()) {
        const firstLine = this.body.trim().split('\n')[0];
        effectiveSubject = firstLine ? (firstLine.length > 50 ? firstLine.substring(0, 50) + '...' : firstLine) : 'Note';
      }

      const updateReq: ActivityUpdateRequest = {
        subject: effectiveSubject,
        body: this.body.trim() || undefined,
        associations: associationRefs
      };
      if (this.activeType() === 'CALL') {
        updateReq.direction = this.callDirection;
        updateReq.outcome = this.callOutcome;
        updateReq.durationSeconds = durationSeconds;
      } else if (this.activeType() === 'TASK') {
        updateReq.priority = this.taskPriority;
        updateReq.status = this.taskStatus;
      } else if (this.activeType() === 'EMAIL') {
        updateReq.emailTo = cleanTo || undefined;
        updateReq.emailCc = this.emailCc.trim() || undefined;
        updateReq.emailBcc = this.emailBcc.trim() || undefined;
      }
      this.api.update(this.editActivity.id, updateReq).subscribe({
        next: (res) => {
          this.toast.success('Activity updated successfully');
          this.submitting.set(false);
          this.saved.emit(res.data);
        },
        error: (err) => {
          this.submitting.set(false);
          this.toast.error(err.error?.error?.message || err.error?.message || 'Failed to update activity');
        }
      });
    } else {
      let effectiveSubject = this.subject.trim();
      if (!effectiveSubject) {
        if (this.activeType() === 'NOTE') {
          const firstLine = this.body.trim().split('\n')[0];
          effectiveSubject = firstLine ? (firstLine.length > 50 ? firstLine.substring(0, 50) + '...' : firstLine) : 'Note';
        } else if (this.activeType() === 'CALL') {
          effectiveSubject = `Call with ${this.entityDisplayName || this.entityType}`;
        }
      }

      const createReq: ActivityCreateRequest = {
        activityType: this.activeType(),
        subject: effectiveSubject || undefined,
        body: this.body.trim() || undefined,
        activityDate: actDateIso,
        associations: associationRefs
      };
      if (this.activeType() === 'CALL') {
        createReq.direction = this.callDirection;
        createReq.outcome = this.callOutcome;
        createReq.durationSeconds = durationSeconds;
      } else if (this.activeType() === 'TASK') {
        createReq.priority = this.taskPriority;
        createReq.status = this.taskStatus;
      } else if (this.activeType() === 'EMAIL') {
        createReq.emailTo = cleanTo || undefined;
        createReq.emailCc = this.emailCc.trim() || undefined;
        createReq.emailBcc = this.emailBcc.trim() || undefined;
      }
      this.api.create(createReq).subscribe({
        next: (res) => {
          this.toast.success(`${this.activeType()} logged successfully`);
          this.submitting.set(false);
          this.saved.emit(res.data);
        },
        error: (err) => {
          this.submitting.set(false);
          this.toast.error(err.error?.error?.message || err.error?.message || 'Failed to log activity');
        }
      });
    }
  }

  private generateRichHtmlFromBody(rawText: string): string {
    if (!rawText) return '';
    let html = rawText
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;');

    html = html.replace(/&lt;u&gt;(.*?)&lt;\/u&gt;/gi, '<u>$1</u>');
    html = html.replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>');
    html = html.replace(/(?:^|[^*])\*([^*]+)\*(?:[^*]|$)/g, (match, p1) => {
      return match.replace(`*${p1}*`, `<em>${p1}</em>`);
    });
    html = html.replace(/\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)/g, '<a href="$2" style="color:var(--brand-text);text-decoration:underline;">$1</a>');

    return html
      .split('\n\n')
      .map(para => `<p style="margin:0 0 12px 0;line-height:1.6;">${para.replace(/\n/g, '<br/>')}</p>`)
      .join('');
  }

  private cleanEmailList(raw: string, excludeToList?: string): string | undefined {
    if (!raw || !raw.trim()) return undefined;
    const excludeEmails = excludeToList
      ? excludeToList.split(',').map(e => this.extractPureEmail(e)).filter(Boolean) as string[]
      : [];
    const emails: string[] = [];
    raw.split(',').forEach(part => {
      const email = this.extractPureEmail(part);
      if (email && !excludeEmails.includes(email.toLowerCase()) && !emails.includes(email)) {
        emails.push(email);
      }
    });
    return emails.length > 0 ? emails.join(', ') : undefined;
  }

  private extractPureEmail(str: string): string | null {
    if (!str) return null;
    const angleMatch = str.match(/<([^>]+)>/);
    const candidate = angleMatch ? angleMatch[1].trim() : str.trim();
    const match = candidate.match(/[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/);
    return match ? match[0].toLowerCase() : null;
  }

  onCancel() {
    this.cancelled.emit();
  }
}
