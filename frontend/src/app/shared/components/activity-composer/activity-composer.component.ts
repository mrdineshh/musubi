import { Component, Input, Output, EventEmitter, OnInit, OnChanges, OnDestroy, AfterViewInit, SimpleChanges, HostListener, inject, signal, computed, ViewChild, ElementRef } from '@angular/core';
import { CommonModule } from '@angular/common';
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

@Component({
  selector: 'crm-activity-composer',
  standalone: true,
  imports: [DateInputComponent, CommonModule, FormsModule, RouterModule, RichTextEditorComponent, AiDraftChatComponent],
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
                <span class="from-avatar">{{ (currentUserName() || currentUserEmail() || '?').charAt(0).toUpperCase() }}</span>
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
                  <span class="chip-avatar">{{ (r.name || r.email).charAt(0).toUpperCase() }}</span>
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
                  <button
                    type="button"
                    class="btn-send-dropdown-trigger"
                    (click)="showSendScheduleMenu.update(v => !v)"
                    title="Send options">
                    <svg width="9" height="9" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><polyline points="6 9 12 15 18 9"></polyline></svg>
                  </button>

                  <div *ngIf="showSendScheduleMenu()" class="send-schedule-popover">
                    <button type="button" class="schedule-popover-item" (click)="scheduleSend('TOMORROW_MORNING')">
                      <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="10"></circle><polyline points="12 6 12 12 14 14"></polyline></svg>
                      <span>Tomorrow morning (8:00 AM)</span>
                    </button>
                    <button type="button" class="schedule-popover-item" (click)="scheduleSend('TOMORROW_AFTERNOON')">
                      <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="10"></circle><polyline points="12 6 12 12 14 14"></polyline></svg>
                      <span>Tomorrow afternoon (1:00 PM)</span>
                    </button>
                    <button type="button" class="schedule-popover-item" (click)="scheduleSend('MONDAY_MORNING')">
                      <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="3" y="4" width="18" height="18" rx="2" ry="2"></rect><line x1="16" y1="2" x2="16" y2="6"></line><line x1="8" y1="2" x2="8" y2="6"></line><line x1="3" y1="10" x2="21" y2="10"></line></svg>
                      <span>Monday morning (8:00 AM)</span>
                    </button>
                  </div>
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
                      (click)="toggleFooterUrlPopover()"
                      title="Insert link (Ctrl+K)">
                      <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71"></path><path d="M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71"></path></svg>
                    </button>
                    <div *ngIf="showFooterUrlPopover()" class="footer-url-dropdown" (mousedown)="$event.stopPropagation()">
                      <input type="text" class="footer-url-input" [(ngModel)]="footerUrlValue" (keydown.enter)="applyFooterUrl()" placeholder="https://example.com" />
                      <button type="button" class="footer-url-apply-btn" (click)="applyFooterUrl()">Link</button>
                      <button type="button" class="footer-url-cancel-btn" (click)="showFooterUrlPopover.set(false)">✕</button>
                    </div>
                  </div>

                  <!-- Insert Emoji -->
                  <div class="footer-popover-wrap">
                    <button
                      type="button"
                      class="footer-icon-btn"
                      (click)="showFooterEmoji.update(v => !v)"
                      title="Insert emoji">
                      <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="10"></circle><path d="M8 14s1.5 2 4 2 4-2 4-2"></path><line x1="9" y1="9" x2="9.01" y2="9"></line><line x1="15" y1="9" x2="15.01" y2="9"></line></svg>
                    </button>
                    <div *ngIf="showFooterEmoji()" class="footer-emoji-dropdown">
                      <button *ngFor="let em of emojiList" type="button" class="crm-emoji-btn" (click)="insertEmojiToEditor(em)">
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

                  <!-- Confidential Mode -->
                  <button
                    type="button"
                    class="footer-icon-btn"
                    [class.active]="isConfidentialMode()"
                    (click)="isConfidentialMode.update(v => !v)"
                    title="Confidential mode">
                    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="3" y="11" width="18" height="11" rx="2" ry="2"></rect><path d="M7 11V7a5 5 0 0 1 10 0v4"></path></svg>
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
                <div class="crm-attendee-avatar" [ngStyle]="{ 'background-color': getAvatarColor(att.displayName || att.email).bg, 'color': getAvatarColor(att.displayName || att.email).color }">
                  {{ getInitials(att.displayName || att.email) }}
                </div>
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
                      <div class="crm-mention-avatar" [ngStyle]="{ 'background-color': getAvatarColor(m.name).bg, 'color': getAvatarColor(m.name).color }">
                        {{ getInitials(m.name) }}
                      </div>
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
                <div class="crm-author-avatar" [ngStyle]="{ 'background-color': getAvatarColor(currentUserName() || currentUserEmail()).bg, 'color': getAvatarColor(currentUserName() || currentUserEmail()).color }">
                  {{ getInitials(currentUserName() || currentUserEmail()) }}
                </div>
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
  styles: [`
    /* ════════════════════════════════════════════════════════════════════════ */
    /* DOCKED FLOATING WINDOW STYLES (GMAIL / HUBSPOT STYLE)                    */
    /* ════════════════════════════════════════════════════════════════════════ */
    /* A floating window: large to begin with, moved by its title bar, resized by its bottom-right corner. Its
       position and size are set inline from the saved box; these are the starting values. */
    .gmail-docked-container {
      position: fixed;
      top: 24px;
      left: 24px;
      width: 980px;
      height: 700px;
      min-width: min(520px, 100vw);
      min-height: min(380px, 100vh);
      max-width: 100vw;
      max-height: 100vh;
      resize: both;
      background: #ffffff;
      border-radius: var(--radius-lg, 11px);
      box-shadow: 0 18px 50px rgba(0, 31, 62, 0.3), 0 3px 10px rgba(0, 31, 62, 0.12);
      border: 1px solid var(--border-dark, #c9cfd6);
      display: flex;
      flex-direction: column;
      z-index: 1050;
      overflow: hidden;
      font-family: inherit;
    }

    .gmail-docked-container.is-minimized {
      top: auto !important;
      left: auto !important;
      right: 16px;
      bottom: 0;
      height: 25px !important;
      width: 220px !important;
      min-width: 0;
      min-height: 0;
      resize: none;
      border-radius: 7px 7px 0 0;
      border-bottom: none;
      cursor: pointer;
      box-shadow: 0 4px 12px rgba(0, 31, 62, 0.12);
    }

    .gmail-docked-container.is-expanded {
      top: 12px !important;
      left: 12px !important;
      width: calc(100vw - 24px) !important;
      height: calc(100vh - 24px) !important;
      resize: none;
    }

    .gmail-docked-container .docked-header { cursor: move; }
    .gmail-docked-container.is-minimized .docked-header { cursor: pointer; }
    .gmail-docked-container.is-expanded .docked-header { cursor: default; }
    /* Room for the resize grip in the bottom-right corner. */
    .gmail-docked-container .docked-footer-bar { padding-right: 20px; }

    .ai-compose-dock {
      position: absolute;
      left: 12px;
      bottom: 40px;
      z-index: 20;
      width: min(400px, calc(100% - 24px));
      height: min(500px, calc(100% - 96px));
      display: flex;
      align-items: flex-end;
      pointer-events: none;
      --ai-bubble-h: 100%;
      --ai-bubble-w: 100%;
    }
    .ai-compose-dock > * { pointer-events: auto; }

    .docked-header {
      height: 25px;
      background: var(--color-brand-header, #0b3a6b);
      color: #ffffff;
      padding: 0 8px;
      display: flex;
      align-items: center;
      justify-content: space-between;
      user-select: none;
      flex-shrink: 0;
      border-radius: 7px 7px 0 0;
    }
    .gmail-docked-container.is-minimized .docked-header {
      border-radius: 7px 7px 0 0;
    }

    .docked-header-left {
      display: flex;
      align-items: center;
      gap: 5px;
      min-width: 0;
      flex: 1;
    }
    .docked-email-icon {
      display: flex;
      align-items: center;
      color: rgba(255, 255, 255, 0.85);
    }
    .docked-title {
      font-size: 11px;
      font-weight: 600;
      color: #ffffff;
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
    }

    .docked-header-controls {
      display: flex;
      align-items: center;
      gap: 2px;
    }
    .win-btn {
      width: 18px;
      height: 18px;
      background: transparent;
      border: none;
      color: rgba(255, 255, 255, 0.82);
      border-radius: 2px;
      display: flex;
      align-items: center;
      justify-content: center;
      cursor: pointer;
      transition: all 0.15s ease;
    }
    .win-btn:hover {
      background: rgba(255, 255, 255, 0.18);
      color: #ffffff;
    }
    .win-btn-close:hover {
      background: #dc2626 !important;
      color: #ffffff !important;
    }

    .docked-content-form {
      display: flex;
      flex-direction: column;
      flex: 1;
      min-height: 0;
      background: #ffffff;
      overflow: hidden;
    }

    .docked-split-container {
      display: flex;
      flex: 1;
      min-height: 0;
      width: 100%;
      height: 100%;
      overflow: hidden;
    }

    /* Left Pane */
    .docked-left-column {
      display: flex;
      flex-direction: column;
      flex: 1;
      min-width: 0;
      min-height: 0;
      background: #ffffff;
    }

    .email-field-row {
      display: flex;
      align-items: center;
      min-height: 23px;
      padding: 1.5px 8px;
      border-bottom: 1px solid var(--border-light, #edeff2);
      background: #ffffff;
      gap: 5px;
      flex-shrink: 0;
    }
    .email-field-row:hover { background: #f1f8fc; }

    .field-label {
      width: 36px;
      font-size: 9.5px;
      font-weight: 600;
      color: var(--text-label, #14304f);
      flex-shrink: 0;
      user-select: none;
    }

    .from-info-wrap {
      display: flex;
      align-items: center;
      gap: 3px;
      font-size: 9.5px;
      color: var(--text-primary, #0a2342);
      font-weight: 500;
      cursor: pointer;
    }
    .from-email-address { font-weight: 500; color: var(--text-primary, #0a2342); }

    .email-chips-container {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: 3px;
      flex: 1;
      min-height: 20px;
      cursor: text;
    }
    .email-recipient-chip {
      display: inline-flex;
      align-items: center;
      gap: 2.5px;
      padding: 1px 5px;
      background: #eef6fb;
      border: 1px solid #c7d2de;
      border-radius: 10px;
      font-size: 9px;
      color: #062e57;
      font-weight: 500;
      max-width: 220px;
    }
    .email-recipient-chip.fixed {
      background: #f4f5f6;
      border-color: #d1d7de;
      color: #2d3845;
    }
    .chip-avatar {
      width: 12px;
      height: 12px;
      border-radius: 50%;
      background: var(--color-brand-primary, #104b7f);
      color: #ffffff;
      font-size: 7.5px;
      font-weight: 700;
      display: flex;
      align-items: center;
      justify-content: center;
      flex-shrink: 0;
    }
    .chip-name {
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }
    .chip-remove-btn {
      background: none;
      border: none;
      color: var(--text-muted, #77828e);
      cursor: pointer;
      font-size: 11px;
      line-height: 1;
      padding: 0 3px;
      display: flex;
      align-items: center;
      justify-content: center;
      border-radius: 50%;
      width: 14px;
      height: 14px;
      margin-left: 2px;
      transition: color 0.15s ease, background 0.15s ease;
    }
    .chip-remove-btn:hover {
      color: #ef4444;
      background: rgba(239, 68, 68, 0.12);
    }

    .email-inline-input {
      flex: 1;
      min-width: 90px;
      border: none;
      outline: none;
      background: transparent;
      font-size: 9.5px;
      color: var(--text-primary, #0a2342);
      padding: 1px 0;
    }

    .to-row-actions {
      display: flex;
      align-items: center;
      gap: 4px;
      flex-shrink: 0;
    }
    .contact-dropdown-select {
      font-size: 9.5px;
      padding: 1.5px 6px;
      border: 1px solid #c7d2de;
      border-radius: 6px;
      background: #eef6fb;
      color: #104b7f;
      font-weight: 600;
      cursor: pointer;
      outline: none;
      max-width: 130px;
      transition: border-color 0.15s ease, box-shadow 0.15s ease;
    }
    .contact-dropdown-select:hover {
      border-color: #104b7f;
    }
    .contact-dropdown-select:focus {
      border-color: #104b7f;
      box-shadow: 0 0 0 2px rgba(16, 75, 127, 0.14);
    }
    .field-toggle-btn {
      background: none;
      border: none;
      font-size: 10px;
      font-weight: 600;
      color: var(--text-secondary, #334155);
      cursor: pointer;
      padding: 1px 4px;
      border-radius: 5px;
    }
    .field-toggle-btn:hover { color: var(--text-primary, #0a2342); background: #eef6fb; }

    .field-input-box {
      flex: 1;
      display: flex;
      align-items: center;
    }
    .email-flat-input {
      width: 100%;
      border: none;
      outline: none;
      background: transparent;
      font-size: 10.5px;
      color: var(--text-primary, #0a2342);
      padding: 1.5px 0;
    }
    .email-flat-input.subject-input { font-weight: 600; font-size: 11px; color: var(--text-primary, #0a2342); }
    .btn-hide-field {
      background: none;
      border: none;
      color: var(--text-muted, #77828e);
      cursor: pointer;
      font-size: 13px;
      line-height: 1;
      padding: 0 3px;
    }
    .btn-hide-field:hover { color: #ef4444; }

    .docked-editor-canvas {
      flex: 1;
      min-height: 0;
      display: flex;
      flex-direction: column;
      overflow-y: auto;
    }
    /* The editor's own element must stretch too, or in a tall window the typing area stops short and the rest is dead space. */
    .docked-editor-canvas crm-rich-text-editor {
      display: flex;
      flex-direction: column;
      flex: 1;
      min-height: 0;
    }
    .docked-editor-canvas ::ng-deep .rich-editor-wrapper {
      border: none !important;
      border-radius: 0 !important;
      flex: 1;
      display: flex;
      flex-direction: column;
    }
    .docked-editor-canvas ::ng-deep .rich-editor-content {
      flex: 1;
      min-height: 150px !important;
      padding: 12px 16px;
      font-size: 13px;
    }

    /* Docked Attachment Tray */
    .docked-attachment-tray {
      padding: 4px 10px;
      background: #f9fafb;
      border-top: 1px solid var(--border, #e2e5e8);
      display: flex;
      flex-direction: column;
      gap: 4px;
      max-height: 90px;
      overflow-y: auto;
      flex-shrink: 0;
    }
    .att-tray-header {
      display: flex;
      align-items: center;
      justify-content: space-between;
    }
    .att-tray-title {
      display: inline-flex;
      align-items: center;
      gap: 4px;
      font-size: 10px;
      font-weight: 600;
      color: var(--text-secondary, #47515d);
    }
    .att-chips-wrap {
      display: flex;
      flex-wrap: wrap;
      gap: 5px;
    }
    .att-composer-chip {
      display: inline-flex;
      align-items: center;
      gap: 5px;
      background: #ffffff;
      border: 1px solid #e1eff8;
      border-radius: 6px;
      padding: 2px 6px;
      max-width: 260px;
      box-shadow: 0 1px 2px rgba(0, 31, 62, 0.04);
      transition: all 0.12s ease;
    }
    .att-composer-chip:hover {
      border-color: #b5d8ee;
      box-shadow: 0 2px 4px rgba(0, 31, 62, 0.06);
    }
    .att-chip-icon {
      display: flex;
      align-items: center;
      color: #104b7f;
    }
    .att-chip-info {
      display: flex;
      flex-direction: column;
      min-width: 0;
      line-height: 1.2;
    }
    .att-chip-name {
      font-size: 10.5px;
      font-weight: 500;
      color: var(--text-primary, #001f3e);
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
      max-width: 170px;
    }
    .att-chip-size {
      font-size: 9px;
      color: var(--text-muted, #77828e);
    }
    .att-chip-remove {
      background: none;
      border: none;
      color: var(--text-muted, #77828e);
      cursor: pointer;
      font-size: 13px;
      line-height: 1;
      padding: 0 2px;
      display: flex;
      align-items: center;
    }
    .att-chip-remove:hover {
      color: #ef4444;
    }

    .footer-btn-attach {
      position: relative;
    }
    .footer-btn-attach.has-attachments {
      color: #104b7f;
      background: #eef6fb;
      border-color: #c7d2de;
    }
    .footer-att-badge {
      position: absolute;
      top: -4px;
      right: -4px;
      background: #104b7f;
      color: #ffffff;
      font-size: 8px;
      font-weight: 700;
      padding: 0 3px;
      min-width: 12px;
      height: 12px;
      border-radius: 6px;
      display: flex;
      align-items: center;
      justify-content: center;
      line-height: 1;
      border: 1px solid #ffffff;
    }

    .docked-footer-bar {
      height: 30px;
      padding: 0 6px;
      background: #f9fafb;
      border-top: 1px solid var(--border, #e2e5e8);
      display: flex;
      align-items: center;
      justify-content: space-between;
      flex-shrink: 0;
    }
    .footer-left-group { display: flex; align-items: center; gap: 3px; }
    
    .btn-send-group {
      display: inline-flex;
      align-items: stretch;
      border-radius: 8px;
      overflow: hidden;
      background: var(--color-brand-primary, #104b7f);
      position: relative;
    }
    .btn-gmail-send {
      display: inline-flex;
      align-items: center;
      padding: 0 12px;
      height: 26px;
      background: var(--color-brand-primary, #104b7f);
      color: #ffffff;
      border: none;
      font-size: 10.5px;
      font-weight: 600;
      cursor: pointer;
      transition: background 0.15s ease;
    }
    .btn-gmail-send:hover:not(:disabled) { background: var(--color-brand-dark, #062e57); }
    .btn-gmail-send:disabled { opacity: 0.6; cursor: not-allowed; }
    
    .btn-send-dropdown-trigger {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      padding: 0 4px;
      background: var(--color-brand-dark, #062e57);
      color: #ffffff;
      border: none;
      border-left: 1px solid rgba(255, 255, 255, 0.2);
      cursor: pointer;
      transition: background 0.15s ease;
    }
    .btn-send-dropdown-trigger:hover { background: #001932; }

    .send-schedule-popover {
      position: absolute;
      bottom: 100%;
      left: 0;
      margin-bottom: 5px;
      width: 190px;
      background: #ffffff;
      border: 1px solid var(--border, #e2e5e8);
      border-radius: 6px;
      box-shadow: 0 8px 24px rgba(0, 31, 62, 0.12);
      z-index: 100;
      padding: 3px 0;
    }
    .schedule-popover-item {
      width: 100%;
      display: flex;
      align-items: center;
      gap: 5px;
      padding: 4px 8px;
      background: none;
      border: none;
      font-size: 9.5px;
      color: var(--text-secondary, #47515d);
      text-align: left;
      cursor: pointer;
    }
    .schedule-popover-item:hover { background: #eef6fb; color: #062e57; }

    .footer-icons-row {
      display: flex;
      align-items: center;
      gap: 2px;
      margin-left: 3px;
    }
    .footer-icon-btn {
      width: 19px;
      height: 19px;
      display: inline-flex;
      align-items: center;
      justify-content: center;
      background: transparent;
      border: 1px solid transparent;
      border-radius: 5px;
      color: var(--text-muted, #77828e);
      cursor: pointer;
      transition: all 0.12s ease;
      padding: 0;
    }
    .footer-icon-btn:hover {
      background: #ffffff;
      border-color: #e1eff8;
      color: var(--text-primary, #001f3e);
    }
    .footer-icon-btn.active {
      background: #eef6fb;
      color: #104b7f;
      border-color: #c7d2de;
    }

    .footer-ai-btn {
      display: inline-flex; align-items: center; gap: 4px; height: 19px; padding: 0 8px; margin: 0 2px;
      border: 0; border-radius: 999px; color: #fff; font: inherit; font-size: 10px; font-weight: 700; cursor: pointer;
      background: linear-gradient(135deg, #2f6fed, #7c4dff 60%, #19b6a6);
      transition: filter 0.12s ease, box-shadow 0.12s ease;
    }
    .footer-ai-btn:hover { filter: brightness(1.08); }
    .footer-ai-btn.active { box-shadow: 0 0 0 2px rgba(124, 77, 255, 0.3); }
    .footer-popover-wrap { position: relative; }
    .footer-emoji-dropdown {
      position: absolute;
      bottom: 100%;
      left: 0;
      margin-bottom: 6px;
      background: #ffffff;
      border: 1px solid var(--border, #e2e5e8);
      border-radius: 8px;
      box-shadow: 0 8px 24px rgba(0, 31, 62, 0.14);
      padding: 5px;
      display: grid;
      grid-template-columns: repeat(4, 26px);
      gap: 3px;
      z-index: 100;
    }
    .footer-url-dropdown {
      position: absolute;
      bottom: 100%;
      left: 0;
      margin-bottom: 6px;
      background: #ffffff;
      border: 1px solid #cbd5e1;
      border-radius: 8px;
      box-shadow: 0 8px 24px rgba(15, 23, 42, 0.15);
      padding: 6px 8px;
      display: flex;
      align-items: center;
      gap: 6px;
      z-index: 120;
      width: 260px;
    }
    .footer-url-input {
      flex: 1;
      height: 24px;
      padding: 0 6px;
      font-size: 11px;
      border: 1px solid #cbd5e1;
      border-radius: 6px;
      outline: none;
    }
    .footer-url-input:focus {
      border-color: #104b7f;
      box-shadow: 0 0 0 2px rgba(16, 75, 127, 0.15);
    }
    .footer-url-apply-btn {
      height: 24px;
      padding: 0 8px;
      background: #104b7f;
      color: #ffffff;
      border: none;
      border-radius: 6px;
      font-size: 10px;
      font-weight: 600;
      cursor: pointer;
    }
    .footer-url-cancel-btn {
      height: 24px;
      padding: 0 5px;
      background: transparent;
      color: #94a3b8;
      border: none;
      font-size: 11px;
      cursor: pointer;
    }

    .sig-popover-menu {
      position: absolute;
      bottom: 100%;
      left: 0;
      margin-bottom: 6px;
      width: 230px;
      background: #ffffff;
      border: 1px solid var(--border, #e2e5e8);
      border-radius: 7px;
      box-shadow: 0 10px 25px rgba(0, 31, 62, 0.14);
      z-index: 100;
      padding: 4px 0;
    }
    .sig-popover-header {
      padding: 4px 8px;
      font-size: 9.5px;
      font-weight: 700;
      color: var(--text-muted, #77828e);
      text-transform: uppercase;
      border-bottom: 1px solid var(--border-light, #edeff2);
    }
    .sig-popover-item {
      width: 100%;
      display: flex;
      align-items: center;
      gap: 6px;
      padding: 4px 8px;
      background: none;
      border: none;
      text-align: left;
      font-size: 10px;
      cursor: pointer;
    }
    .sig-popover-item:hover { background: #eef6fb; }
    .sig-popover-item.active { background: #eef6fb; font-weight: 600; color: #104b7f; }
    .sig-check-mark { width: 12px; font-weight: bold; color: #104b7f; }
    .sig-details-box { display: flex; align-items: center; gap: 4px; }
    .sig-title-text { font-weight: 500; }
    .sig-default-badge {
      font-size: 8.5px;
      padding: 1px 4px;
      border-radius: 5px;
      background: #edf5fb;
      color: #0f4679;
      font-weight: 600;
    }
    .sig-popover-divider { height: 1px; background: var(--border, #e2e5e8); margin: 3px 0; }
    .sig-manage-link {
      display: flex;
      align-items: center;
      gap: 4px;
      padding: 4px 8px;
      font-size: 9.5px;
      color: #104b7f;
      text-decoration: none;
      font-weight: 500;
    }
    .sig-manage-link:hover { background: #eef6fb; }

    .btn-discard-trash {
      width: 24px;
      height: 24px;
      background: transparent;
      border: none;
      color: var(--text-muted, #77828e);
      border-radius: 5px;
      display: flex;
      align-items: center;
      justify-content: center;
      cursor: pointer;
    }
    .btn-discard-trash:hover { background: #fee2e2; color: #ef4444; }

    /* Right Sidebar */
    .docked-crm-sidebar {
      width: 240px;
      flex-shrink: 0;
      background: #fafafb;
      border-left: 1px solid var(--border, #e2e5e8);
      display: flex;
      flex-direction: column;
      overflow: hidden;
    }

    .sidebar-tab-switcher {
      display: flex;
      padding: 4px 6px;
      gap: 3px;
      border-bottom: 1px solid var(--border, #e2e5e8);
      background: #f7f8f9;
      flex-shrink: 0;
    }
    .sidebar-tab-btn {
      flex: 1;
      display: inline-flex;
      align-items: center;
      justify-content: center;
      gap: 4px;
      padding: 3px 6px;
      border-radius: 5px;
      border: 1px solid transparent;
      background: transparent;
      font-size: 10px;
      font-weight: 500;
      color: var(--text-muted, #77828e);
      cursor: pointer;
      transition: all 0.15s ease;
    }
    .sidebar-tab-btn:hover { color: var(--text-primary, #001f3e); }
    .sidebar-tab-btn.active {
      background: #ffffff;
      color: var(--color-brand-primary, #104b7f);
      font-weight: 600;
      border-color: #e1eff8;
      box-shadow: 0 1px 2px rgba(0, 31, 62, 0.04);
    }

    .sidebar-pane-body {
      flex: 1;
      overflow-y: auto;
      padding: 8px;
      display: flex;
      flex-direction: column;
      gap: 10px;
    }

    .sidebar-crm-section {
      display: flex;
      flex-direction: column;
      gap: 5px;
    }
    .sidebar-crm-sec-title {
      display: flex;
      align-items: center;
      justify-content: space-between;
      font-size: 10.5px;
      font-weight: 700;
      color: var(--text-primary, #001f3e);
    }
    .sec-title-left {
      display: flex;
      align-items: center;
      gap: 4px;
    }
    .sec-info-tag {
      color: var(--text-muted, #77828e);
      font-size: 10.5px;
      cursor: help;
    }

    .sidebar-assoc-chips-col {
      display: flex;
      flex-direction: column;
      gap: 4px;
    }
    .sidebar-assoc-pill {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 5px;
      padding: 2.5px 5px;
      border-radius: 5px;
      font-size: 10px;
      border: 1px solid var(--border, #e2e5e8);
      background: #ffffff;
    }
    .sidebar-assoc-pill.assoc-pill--contact { border-color: #fed7aa; background: #fff7ed; color: #9a3412; }
    .sidebar-assoc-pill.assoc-pill--company { border-color: #c8e1f0; background: #edf5fa; color: #1d658f; }
    .sidebar-assoc-pill.assoc-pill--deal { border-color: #ddecf7; background: #eef6fb; color: #0d4173; }

    .sidebar-pill-type {
      font-size: 8px;
      font-weight: 700;
      text-transform: uppercase;
      padding: 1px 3px;
      border-radius: 2px;
      background: rgba(0, 0, 0, 0.05);
    }
    .sidebar-pill-name {
      flex: 1;
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
      font-weight: 600;
    }
    .sidebar-pill-del {
      background: none;
      border: none;
      font-size: 12px;
      color: var(--text-muted, #77828e);
      cursor: pointer;
      padding: 0 2px;
      line-height: 1;
    }
    .sidebar-pill-del:hover { color: #ef4444; }

    .sidebar-assoc-add-wrap { position: relative; }
    .btn-sidebar-assoc-add {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      gap: 4px;
      padding: 3px 6px;
      border: 1px dashed #c7d2de;
      border-radius: 5px;
      background: #ffffff;
      color: #104b7f;
      font-size: 10px;
      font-weight: 600;
      cursor: pointer;
      width: 100%;
      transition: all 0.15s ease;
    }
    .btn-sidebar-assoc-add:hover { background: #eef6fb; border-color: #104b7f; }

    .assoc-docked-dropdown {
      position: absolute;
      top: 100%;
      left: 0;
      margin-top: 3px;
      width: 190px;
      background: #ffffff;
      border: 1px solid var(--border, #e2e5e8);
      border-radius: 6px;
      box-shadow: 0 8px 20px rgba(0, 31, 62, 0.12);
      z-index: 100;
      overflow: hidden;
    }
    .assoc-docked-dropdown-header {
      display: flex;
      justify-content: space-between;
      align-items: center;
      padding: 3px 6px;
      background: #f7f8f9;
      font-size: 9px;
      font-weight: 600;
      color: var(--text-secondary, #47515d);
    }
    .btn-close-mini {
      background: none;
      border: none;
      font-size: 11px;
      cursor: pointer;
      color: var(--text-muted, #77828e);
    }
    .assoc-docked-dropdown-list {
      max-height: 120px;
      overflow-y: auto;
      padding: 2px;
    }
    .assoc-docked-item {
      width: 100%;
      display: flex;
      align-items: center;
      gap: 5px;
      padding: 3.5px 5px;
      background: none;
      border: none;
      border-radius: 5px;
      text-align: left;
      font-size: 10px;
      cursor: pointer;
    }
    .assoc-docked-item:hover { background: #eef6fb; }
    .assoc-item-name {
      flex: 1;
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
      font-weight: 500;
      color: var(--text-primary, #001f3e);
    }

    .sidebar-att-list {
      display: flex;
      flex-direction: column;
      gap: 4px;
    }
    .sidebar-att-card {
      display: flex;
      align-items: center;
      gap: 5px;
      padding: 3px 5px;
      background: #ffffff;
      border: 1px solid var(--border, #e2e5e8);
      border-radius: var(--radius-lg, 11px);
    }
    .sidebar-att-icon-badge {
      width: 18px;
      height: 18px;
      border-radius: 5px;
      display: flex;
      align-items: center;
      justify-content: center;
      flex-shrink: 0;
      background: #eef6fb;
      color: #104b7f;
    }
    .sidebar-att-meta {
      display: flex;
      flex-direction: column;
      min-width: 0;
      flex: 1;
    }
    .sidebar-att-name {
      font-size: 9.5px;
      font-weight: 600;
      color: var(--text-primary, #001f3e);
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }
    .sidebar-att-size {
      font-size: 8.5px;
      color: var(--text-muted, #77828e);
    }
    .sidebar-att-del-btn {
      background: none;
      border: none;
      font-size: 11px;
      color: var(--text-muted, #77828e);
      cursor: pointer;
      padding: 0 2px;
    }
    .sidebar-att-del-btn:hover { color: #ef4444; }

    .btn-sidebar-add-file {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      gap: 4px;
      padding: 3.5px 7px;
      border: 1px dashed #c7d2de;
      border-radius: 5px;
      background: #ffffff;
      color: var(--text-secondary, #47515d);
      font-size: 10px;
      font-weight: 500;
      cursor: pointer;
      width: 100%;
      transition: all 0.15s ease;
    }
    .btn-sidebar-add-file:hover { background: #eef6fb; border-color: #104b7f; }

    .sidebar-signatures-tip {
      font-size: 9.5px;
      color: var(--text-muted, #77828e);
      font-weight: 500;
      margin-bottom: 2px;
    }
    .sidebar-signatures-list {
      display: flex;
      flex-direction: column;
      gap: 5px;
    }
    .sidebar-signature-card {
      display: flex;
      flex-direction: column;
      gap: 3px;
      padding: 6px 8px;
      background: #ffffff;
      border: 1px solid var(--border, #e2e5e8);
      border-radius: var(--radius-lg, 11px);
      text-align: left;
      cursor: pointer;
      transition: all 0.15s ease;
      position: relative;
    }
    .sidebar-signature-card:hover {
      background: #f2f8fc;
      border-color: #b5d8ee;
      transform: translateY(-1px);
      box-shadow: 0 2px 4px rgba(0, 31, 62, 0.04);
    }
    .sidebar-signature-card.active {
      background: #eef6fb;
      border-color: #104b7f;
      box-shadow: 0 0 0 1px #104b7f;
    }
    .sig-card-header {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 5px;
    }
    .sig-card-title-group {
      display: flex;
      align-items: center;
      gap: 5px;
      min-width: 0;
    }
    .sig-card-title {
      font-size: 10.5px;
      font-weight: 600;
      color: var(--text-primary, #001f3e);
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
    }
    .sig-default-badge {
      font-size: 8px;
      padding: 1px 3.5px;
      border-radius: 2px;
      background: #edf5fb;
      color: #0f4679;
      font-weight: 600;
    }
    .sig-card-active-check {
      font-size: 11px;
      font-weight: 700;
      color: #104b7f;
      flex-shrink: 0;
    }
    .sig-card-preview {
      font-size: 9px;
      color: var(--text-muted, #77828e);
      line-height: 1.3;
    }
    .sig-card-preview-content {
      font-size: 9px;
      color: var(--text-secondary, #47515d);
      max-height: 48px;
      overflow: hidden;
      text-overflow: ellipsis;
      line-height: 1.3;
      padding: 2.5px 5px;
      background: #f8fafc;
      border-radius: 5px;
      border: 1px solid var(--border-light, #edeff2);
      pointer-events: none;
    }
    .sidebar-sig-footer {
      margin-top: 3px;
      padding-top: 6px;
      border-top: 1px solid var(--border, #e2e5e8);
    }
    .btn-sidebar-manage-sig {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      gap: 4px;
      width: 100%;
      padding: 4px 8px;
      font-size: 9.5px;
      font-weight: 600;
      color: #104b7f;
      background: #ffffff;
      border: 1px dashed #c7d2de;
      border-radius: 6px;
      text-decoration: none;
      transition: all 0.15s ease;
    }
    .btn-sidebar-manage-sig:hover {
      background: #eef6fb;
      border-color: #104b7f;
      color: #062e57;
    }


    /* ════════════════════════════════════════════════════════════════════════ */
    /* MODE 2: MODERN 2-COLUMN MODAL STYLES (MATCHING REFERENCE DESIGN)         */
    /* ════════════════════════════════════════════════════════════════════════ */
    .crm-modal-container {
      background: #ffffff;
      border-radius: 12px;
      border: 1px solid #e2e8f0;
      box-shadow: 0 20px 48px -12px rgba(15, 23, 42, 0.16), 0 0 1px 1px rgba(15, 23, 42, 0.05);
      width: 760px;
      max-width: 95vw;
      max-height: 92vh;
      display: flex;
      flex-direction: column;
      overflow: hidden;
      font-family: inherit;
    }

    /* Header */
    .crm-modal-header {
      padding: 12px 18px;
      display: flex;
      align-items: center;
      justify-content: space-between;
      border-bottom: 1px solid #f1f5f9;
      background: #ffffff;
      gap: 12px;
      flex-shrink: 0;
    }

    .crm-header-left {
      display: flex;
      align-items: center;
      gap: 12px;
      min-width: 0;
    }

    .crm-type-badge-icon {
      width: 32px;
      height: 32px;
      border-radius: 10px;
      display: flex;
      align-items: center;
      justify-content: center;
      flex-shrink: 0;
    }
    .crm-type-badge-icon.icon--meeting { background: #eff7fb; color: #0d4173; }
    .crm-type-badge-icon.icon--call { background: #f0f7fb; color: #114f83; }
    .crm-type-badge-icon.icon--note { background: #fefce8; color: #ca8a04; }
    .crm-type-badge-icon.icon--task { background: #f0f9ff; color: #0284c7; }

    .crm-header-text-block {
      display: flex;
      flex-direction: column;
      gap: 2px;
    }
    .crm-modal-main-title {
      font-size: 14px;
      font-weight: 700;
      color: #001f3e;
      letter-spacing: -0.01em;
    }
    .crm-modal-main-subtitle {
      font-size: 11px;
      color: #64748b;
    }

    /* Tab switcher */
    .crm-header-nav-tabs {
      display: flex;
      align-items: center;
      background: #f1f5f9;
      padding: 2px;
      border-radius: 8px;
      gap: 2px;
    }
    .crm-nav-tab {
      padding: 3px 8px;
      border-radius: 6px;
      border: none;
      background: transparent;
      font-size: 11px;
      font-weight: 500;
      color: #64748b;
      cursor: pointer;
      transition: all 0.15s ease;
    }
    .crm-nav-tab:hover { color: #0a2342; }
    .crm-nav-tab.active {
      background: #ffffff;
      color: #0a2342;
      font-weight: 600;
      box-shadow: 0 1px 2px rgba(0, 0, 0, 0.08);
    }

    .crm-header-right {
      display: flex;
      align-items: center;
      gap: 8px;
    }

    .crm-outcome-badge-static {
      display: inline-flex;
      align-items: center;
      padding: 2px 8px;
      border-radius: 12px;
      font-size: 10px;
      font-weight: 600;
      border: 1px solid #e2e8f0;
      background: #f8fafc;
      color: #334155;
    }

    .crm-btn-close-circle {
      width: 28px;
      height: 28px;
      border-radius: 8px;
      border: none;
      background: transparent;
      color: #64748b;
      display: flex;
      align-items: center;
      justify-content: center;
      cursor: pointer;
      transition: all 0.15s ease;
    }
    .crm-btn-close-circle:hover {
      background: #f1f5f9;
      color: #0a2342;
    }

    /* Modal Form 2-Column Body */
    .crm-modal-form-body {
      display: grid;
      grid-template-columns: 1fr 220px;
      gap: 14px;
      padding: 12px 18px;
      overflow-y: auto;
      flex: 1;
      min-height: 0;
      background: #ffffff;
    }

    /* Meeting form: When / Where / Who cards */
    .crm-mtg-card { background: var(--bg-surface); border: 1px solid var(--border); border-radius: 10px; padding: 10px 12px 12px; display: flex; flex-direction: column; gap: 10px; }
    .crm-mtg-card-head { display: flex; align-items: center; gap: 7px; }
    .crm-mtg-card-icon { width: 22px; height: 22px; border-radius: 6px; display: inline-flex; align-items: center; justify-content: center; background: var(--green-50); color: var(--green-700); border: 1px solid var(--green-100); flex-shrink: 0; }
    .crm-mtg-card-title { font-size: 11px; font-weight: 750; color: var(--text-heading); }
    .crm-mtg-card-meta { margin-left: auto; font-size: 9.5px; font-weight: 650; color: var(--text-muted); }
    .crm-mtg-when-grid { display: grid; grid-template-columns: 1fr 1fr; gap: 10px; }
    .crm-mtg-when-grid .crm-dt-group { min-width: 0; }
    .crm-mtg-when-grid .crm-dt-pill-box { width: 100%; }
    .crm-mtg-durations { display: flex; align-items: center; flex-wrap: wrap; gap: 5px; }
    .crm-mtg-durations-label { font-size: 9.5px; font-weight: 650; color: var(--text-muted); margin-right: 2px; }
    .crm-mtg-chip { height: 22px; padding: 0 9px; border-radius: var(--radius-pill); border: 1px solid var(--border); background: var(--bg-surface); color: var(--text-secondary);
      font-size: 9.5px; font-weight: 650; cursor: pointer; transition: background var(--transition), border-color var(--transition), color var(--transition); }
    .crm-mtg-chip:hover { border-color: var(--green-300); color: var(--primary); }
    .crm-mtg-chip.active { background: var(--primary); border-color: var(--primary); color: #fff; }
    .crm-mtg-card.crm-location-control-section, .crm-mtg-card.crm-attendees-section { margin: 0; }
    @media (max-width: 720px) { .crm-mtg-when-grid { grid-template-columns: 1fr; } }

    .crm-left-column {
      display: flex;
      flex-direction: column;
      gap: 10px;
      min-width: 0;
    }

    .crm-right-column {
      display: flex;
      flex-direction: column;
      gap: 10px;
      min-width: 0;
    }

    /* Generic Form Controls */
    .crm-form-group {
      display: flex;
      flex-direction: column;
      gap: 3px;
    }
    .crm-field-label {
      font-size: 10px;
      font-weight: 600;
      color: #14304f;
      display: flex;
      align-items: center;
      gap: 3px;
    }
    .crm-req-star { color: #ef4444; font-weight: bold; }
    .crm-info-icon { color: #94a3b8; font-size: 9.5px; cursor: help; }

    .crm-text-input {
      width: 100%;
      height: 28px;
      border-radius: 8px;
      border: 1px solid #e2e8f0;
      padding: 0 8px;
      font-size: 11px;
      color: #0a2342;
      outline: none;
      transition: all 0.15s ease;
      box-sizing: border-box;
      background: #ffffff;
    }
    .crm-text-input:focus {
      border-color: #104b7f;
      box-shadow: 0 0 0 2px rgba(16, 75, 127, 0.15);
    }
    .crm-title-input {
      font-size: 11.5px;
      font-weight: 500;
    }

    .crm-select-input {
      width: 100%;
      height: 28px;
      border-radius: 8px;
      border: 1px solid var(--border, #d4d8dc);
      padding: 0 24px 0 8px;
      font-size: 11px;
      color: #0a2342;
      outline: none;
      background-color: #ffffff;
      background-image: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='12' height='12' viewBox='0 0 24 24' fill='none' stroke='%23334155' stroke-width='2' stroke-linecap='round' stroke-linejoin='round'%3E%3Cpolyline points='6 9 12 15 18 9'%3E%3C/polyline%3E%3C/svg%3E");
      background-repeat: no-repeat;
      background-position: right 8px center;
      background-size: 11px 11px;
      appearance: none;
      -webkit-appearance: none;
      -moz-appearance: none;
      cursor: pointer;
      transition: border-color 0.16s ease, box-shadow 0.16s ease;
    }
    .crm-select-input:hover {
      border-color: #9ba6b3;
    }
    .crm-select-input:focus {
      border-color: #104b7f;
      box-shadow: 0 0 0 2px rgba(16, 75, 127, 0.14);
    }

    /* Date / Time / Duration Row */
    .crm-datetime-row {
      display: flex;
      align-items: flex-end;
      gap: 8px;
      flex-wrap: wrap;
    }
    .crm-dt-group {
      display: flex;
      flex-direction: column;
      gap: 3px;
      flex: 1;
      min-width: 140px;
    }
    .crm-dt-group-duration {
      flex: 0 0 95px;
      min-width: 85px;
    }
    .crm-dt-pill-box {
      height: 28px;
      display: flex;
      align-items: center;
      background: #ffffff;
      border: 1px solid var(--border, #d4d8dc);
      border-radius: 8px;
      padding: 0 8px;
      gap: 5px;
      box-sizing: border-box;
      transition: border-color 0.16s ease, box-shadow 0.16s ease;
    }
    .crm-dt-pill-box:hover {
      border-color: #9ba6b3;
    }
    .crm-dt-pill-box:focus-within {
      border-color: #104b7f;
      box-shadow: 0 0 0 2px rgba(16, 75, 127, 0.14);
    }
    .crm-dt-icon {
      color: #64748b;
      flex-shrink: 0;
    }
    .crm-dt-date-input {
      border: none;
      outline: none;
      font-size: 10.5px;
      font-weight: 500;
      color: #0a2342;
      background: transparent;
      flex: 1;
      min-width: 70px;
      cursor: pointer;
    }
    .crm-dt-divider {
      width: 1px;
      height: 14px;
      background: #d4d8dc;
      flex-shrink: 0;
    }
    .crm-dt-time-select {
      border: none;
      outline: none;
      font-size: 10.5px;
      font-weight: 500;
      color: #0a2342;
      background: transparent;
      cursor: pointer;
      padding-right: 2px;
    }
    .crm-dt-arrow {
      height: 28px;
      display: flex;
      align-items: center;
      justify-content: center;
      color: #94a3b8;
      flex-shrink: 0;
    }
    .crm-duration-box {
      padding: 0 6px;
    }
    .crm-duration-select {
      width: 100%;
      font-size: 10.5px;
    }

    /* Call fields grid */
    .crm-call-fields-grid {
      display: grid;
      grid-template-columns: 1fr 1fr;
      gap: 6px;
    }

    /* Segmented Pill Group */
    .crm-segmented-pill-group {
      display: inline-flex;
      align-items: center;
      background: #f8fafc;
      border: 1px solid #e2e8f0;
      border-radius: 7px;
      padding: 2px;
      gap: 2px;
    }
    .crm-seg-btn {
      display: inline-flex;
      align-items: center;
      gap: 4px;
      padding: 3px 8px;
      border-radius: 8px;
      border: none;
      background: transparent;
      font-size: 11px;
      font-weight: 500;
      color: #475569;
      cursor: pointer;
      transition: all 0.15s ease;
      white-space: nowrap;
    }
    .crm-seg-btn:hover { color: #0a2342; }
    .crm-seg-btn.active {
      background: #eff7fb;
      color: #0d4173;
      font-weight: 600;
      box-shadow: 0 1px 2px rgba(0, 0, 0, 0.05);
    }

    /* Location Control Section */
    .crm-location-control-section {
      display: flex;
      flex-direction: column;
      gap: 6px;
    }
    .crm-location-type-header-row {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 10px;
      flex-wrap: wrap;
    }
    .crm-loc-left {
      display: flex;
      flex-direction: column;
      gap: 3px;
    }
    .crm-loc-right {
      display: flex;
      align-items: center;
    }

    .crm-meet-toggle-wrap {
      display: flex;
      align-items: center;
      gap: 6px;
    }
    .crm-toggle-title {
      font-size: 11px;
      font-weight: 600;
      color: #14304f;
    }
    .crm-switch {
      position: relative;
      display: inline-block;
      width: 28px;
      height: 16px;
      flex-shrink: 0;
    }
    .crm-switch input { opacity: 0; width: 0; height: 0; }
    .crm-slider {
      position: absolute;
      cursor: pointer;
      top: 0; left: 0; right: 0; bottom: 0;
      background-color: #104b7f;
      transition: .2s;
    }
    .crm-slider:before {
      position: absolute;
      content: "";
      height: 12px;
      width: 12px;
      left: 13px;
      bottom: 2px;
      background-color: white;
      transition: .2s;
    }
    .crm-slider.round { border-radius: 16px; }
    .crm-slider.round:before { border-radius: 50%; }

    .crm-toggle-text {
      display: flex;
      flex-direction: column;
    }
    .crm-toggle-main {
      font-size: 11px;
      font-weight: 600;
      color: #14304f;
    }
    .crm-toggle-sub {
      font-size: 9.5px;
      color: #64748b;
    }

    /* Google Meet box */
    .crm-meet-card {
      background: #eff6ff;
      border: 1px solid #bfdbfe;
      border-radius: var(--radius-lg, 11px);
      padding: 6px 10px;
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 8px;
    }
    .crm-meet-card-left {
      display: flex;
      align-items: center;
      gap: 8px;
      min-width: 0;
    }
    .crm-meet-icon-box {
      width: 24px;
      height: 24px;
      border-radius: 8px;
      background: #dbeafe;
      color: #2563eb;
      display: flex;
      align-items: center;
      justify-content: center;
      flex-shrink: 0;
    }
    .crm-meet-info {
      display: flex;
      flex-direction: column;
      gap: 1px;
      min-width: 0;
    }
    .crm-meet-label {
      font-size: 9.5px;
      font-weight: 700;
      color: #1d4ed8;
      text-transform: uppercase;
      letter-spacing: 0.02em;
    }
    .crm-meet-url {
      font-size: 11px;
      font-weight: 500;
      color: #14304f;
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
    }

    .crm-meet-card-actions {
      display: flex;
      align-items: center;
      gap: 6px;
      flex-shrink: 0;
    }
    .crm-btn-copy-meet {
      width: 24px;
      height: 24px;
      border-radius: 8px;
      border: 1px solid #bfdbfe;
      background: #ffffff;
      color: #2563eb;
      display: flex;
      align-items: center;
      justify-content: center;
      cursor: pointer;
      transition: all 0.15s ease;
    }
    .crm-btn-copy-meet:hover { background: #dbeafe; }

    .crm-btn-join-meet {
      height: 24px;
      padding: 0 8px;
      border-radius: 8px;
      border: 1px solid #bfdbfe;
      background: #ffffff;
      color: #2563eb;
      font-size: 11px;
      font-weight: 600;
      display: inline-flex;
      align-items: center;
      gap: 4px;
      cursor: pointer;
      transition: all 0.15s ease;
    }
    .crm-btn-join-meet:hover { background: #dbeafe; }

    .crm-custom-loc-box {
      margin-top: 2px;
    }

    /* Attendees Section */
    .crm-attendees-section {
      display: flex;
      flex-direction: column;
      gap: 4px;
    }
    .crm-attendees-chips-wrap {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: 5px;
    }
    .crm-attendee-chip {
      display: inline-flex;
      align-items: center;
      gap: 5px;
      padding: 2px 8px 2px 4px;
      background: #f8fafc;
      border: 1px solid #e2e8f0;
      border-radius: 12px;
      max-width: 220px;
    }
    .crm-attendee-chip.is-locked {
      background: #f0f7ff;
      border-color: #bfdbfe;
    }
    .crm-chip-locked-indicator {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      color: #2563eb;
      padding: 0 2px;
      cursor: not-allowed;
    }
    .crm-attendee-locked-tag {
      font-size: 9px;
      font-weight: 600;
      color: #2563eb;
      margin-left: 2px;
    }
    .crm-attendee-avatar {
      width: 18px;
      height: 18px;
      border-radius: 50%;
      font-size: 8.5px;
      font-weight: 700;
      display: flex;
      align-items: center;
      justify-content: center;
      flex-shrink: 0;
    }
    .crm-attendee-meta {
      display: flex;
      flex-direction: column;
      line-height: 1.2;
      min-width: 0;
    }
    .crm-attendee-name {
      font-size: 10.5px;
      font-weight: 600;
      color: #14304f;
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
    }
    .crm-attendee-email {
      font-size: 9px;
      color: #64748b;
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
    }
    .crm-chip-delete-btn {
      background: none;
      border: none;
      color: #94a3b8;
      cursor: pointer;
      font-size: 12px;
      line-height: 1;
      padding: 0 2px;
      display: flex;
      align-items: center;
    }
    .crm-chip-delete-btn:hover { color: #ef4444; }

    .crm-add-attendee-popover-wrap {
      position: relative;
    }
    .crm-btn-add-attendee-trigger {
      display: inline-flex;
      align-items: center;
      gap: 4px;
      padding: 3px 8px;
      background: #eff6ff;
      border: 1px dashed #93c5fd;
      border-radius: 12px;
      color: #2563eb;
      font-size: 10.5px;
      font-weight: 600;
      cursor: pointer;
      transition: all 0.15s ease;
    }
    .crm-btn-add-attendee-trigger:hover {
      background: #dbeafe;
    }

    .crm-attendee-dropdown-menu {
      position: absolute;
      top: 100%;
      left: 0;
      margin-top: 4px;
      width: 240px;
      background: #ffffff;
      border: 1px solid #cbd5e1;
      border-radius: 8px;
      box-shadow: 0 8px 20px rgba(0, 0, 0, 0.15);
      z-index: 100;
      overflow: hidden;
      display: flex;
      flex-direction: column;
    }
    .crm-dropdown-header {
      padding: 6px 10px;
      background: #f8fafc;
      border-bottom: 1px solid #e2e8f0;
      display: flex;
      align-items: center;
      justify-content: space-between;
      font-size: 10.5px;
      font-weight: 700;
      color: #14304f;
    }
    .crm-btn-close-sm {
      background: none;
      border: none;
      font-size: 12px;
      color: #94a3b8;
      cursor: pointer;
    }
    .crm-attendee-input-bar {
      padding: 6px 10px;
      display: flex;
      align-items: center;
      gap: 5px;
      border-bottom: 1px solid #f1f5f9;
    }
    .crm-attendee-text-input {
      flex: 1;
      height: 25px;
      border-radius: 6px;
      border: 1px solid #e2e8f0;
      padding: 0 6px;
      font-size: 10.5px;
      outline: none;
    }
    .crm-attendee-text-input:focus { border-color: #104b7f; }
    .crm-btn-add-mini {
      height: 25px;
      padding: 0 8px;
      background: #104b7f;
      color: #ffffff;
      border: none;
      border-radius: 6px;
      font-size: 10.5px;
      font-weight: 600;
      cursor: pointer;
    }
    .crm-dropdown-subtitle {
      padding: 4px 10px 2px 10px;
      font-size: 9.5px;
      font-weight: 600;
      color: #64748b;
      text-transform: uppercase;
    }
    .crm-dropdown-list {
      max-height: 150px;
      overflow-y: auto;
      padding: 3px;
    }
    .crm-dropdown-item {
      width: 100%;
      display: flex;
      align-items: center;
      gap: 6px;
      padding: 4px 6px;
      background: none;
      border: none;
      border-radius: 6px;
      text-align: left;
      cursor: pointer;
      transition: background 0.1s ease;
    }
    .crm-dropdown-item:hover { background: #f1f5f9; }
    .crm-dropdown-avatar {
      width: 18px;
      height: 18px;
      border-radius: 50%;
      font-size: 8.5px;
      font-weight: 700;
      display: flex;
      align-items: center;
      justify-content: center;
      flex-shrink: 0;
    }
    .crm-dropdown-item-meta {
      display: flex;
      flex-direction: column;
      min-width: 0;
    }
    .crm-item-name {
      font-size: 10.5px;
      font-weight: 600;
      color: #14304f;
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
    }
    .crm-item-sub {
      font-size: 9px;
      color: #64748b;
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
    }
    .crm-dropdown-empty {
      padding: 8px;
      text-align: center;
      font-size: 10.5px;
      color: #94a3b8;
    }

    /* Description / Rich Text Box */
    .crm-description-section {
      display: flex;
      flex-direction: column;
      gap: 4px;
    }
    .crm-editor-box {
      border: 1px solid #e2e8f0;
      border-radius: var(--radius-lg, 11px);
      overflow: hidden;
      background: #ffffff;
      transition: border-color 0.15s ease, box-shadow 0.15s ease;
    }
    .crm-editor-box:focus-within, .crm-editor-box.is-focused {
      border-color: #104b7f;
      box-shadow: 0 0 0 2px rgba(16, 75, 127, 0.15);
    }
    .crm-toolbar-row {
      display: flex;
      align-items: center;
      padding: 4px 8px;
      background: #f8fafc;
      border-bottom: 1px solid #e2e8f0;
      gap: 3px;
      flex-wrap: wrap;
    }
    .crm-toolbar-select {
      height: 22px;
      padding: 0 5px;
      border: 1px solid #cbd5e1;
      border-radius: 6px;
      font-size: 10.5px;
      background: #ffffff;
      color: #334155;
      font-weight: 500;
      outline: none;
      cursor: pointer;
    }
    .crm-tool-group {
      display: flex;
      align-items: center;
      gap: 2px;
    }
    .crm-tool-btn {
      width: 22px;
      height: 22px;
      display: flex;
      align-items: center;
      justify-content: center;
      background: transparent;
      border: 1px solid transparent;
      border-radius: 6px;
      color: #475569;
      cursor: pointer;
      font-size: 11px;
      transition: all 0.1s ease;
    }
    .crm-tool-btn:hover {
      background: #e4f0fa;
      color: #0a2342;
    }
    .crm-tool-divider {
      width: 1px;
      height: 12px;
      background: #cbd5e1;
      margin: 0 2px;
    }

    .crm-emoji-popover-wrap,
    .crm-url-popover-wrap {
      position: relative;
    }
    .crm-url-dropdown {
      position: absolute;
      top: 100%;
      left: 0;
      margin-top: 3px;
      background: #ffffff;
      border: 1px solid #cbd5e1;
      border-radius: 8px;
      box-shadow: 0 6px 18px rgba(0, 0, 0, 0.15);
      padding: 5px 8px;
      display: flex;
      align-items: center;
      gap: 6px;
      z-index: 110;
      width: 250px;
    }
    .crm-url-input {
      flex: 1;
      height: 24px;
      padding: 0 6px;
      font-size: 11px;
      border: 1px solid #cbd5e1;
      border-radius: 6px;
      outline: none;
    }
    .crm-url-input:focus {
      border-color: #104b7f;
      box-shadow: 0 0 0 2px rgba(16, 75, 127, 0.15);
    }
    .crm-url-apply-btn {
      height: 24px;
      padding: 0 8px;
      background: #104b7f;
      color: #ffffff;
      border: none;
      border-radius: 6px;
      font-size: 10px;
      font-weight: 600;
      cursor: pointer;
    }
    .crm-url-cancel-btn {
      height: 24px;
      padding: 0 4px;
      background: transparent;
      color: #94a3b8;
      border: none;
      font-size: 11px;
      cursor: pointer;
    }
    .crm-emoji-dropdown {
      position: absolute;
      top: 100%;
      left: 0;
      margin-top: 3px;
      background: #ffffff;
      border: 1px solid #cbd5e1;
      border-radius: 8px;
      box-shadow: 0 6px 18px rgba(0, 0, 0, 0.15);
      padding: 4px;
      display: grid;
      grid-template-columns: repeat(4, 24px);
      gap: 3px;
      z-index: 100;
    }
    .crm-emoji-btn {
      width: 24px;
      height: 24px;
      border: none;
      background: transparent;
      border-radius: 6px;
      font-size: 12px;
      cursor: pointer;
      display: flex;
      align-items: center;
      justify-content: center;
      transition: background 0.1s ease;
    }
    .crm-emoji-btn:hover {
      background: #eff6ff;
    }

    .crm-editor-textarea-wrap {
      position: relative;
      padding: 0;
      background: #ffffff;
    }
    .crm-main-rich-editor {
      width: 100%;
      outline: none;
      font-size: 10.5px;
      font-family: inherit;
      color: #0a2342;
      line-height: 1.45;
      background: #ffffff;
      padding: 8px 10px;
      box-sizing: border-box;
      overflow-y: auto;
      min-height: 75px;
      height: 75px;
      word-break: break-word;
    }
    .crm-main-rich-editor:empty:before {
      content: attr(data-placeholder);
      color: #94a3b8;
      pointer-events: none;
      display: block;
    }
    .crm-main-rich-editor p { margin: 0 0 3px 0; }
    .crm-main-rich-editor p:last-child { margin-bottom: 0; }
    .crm-main-rich-editor h2 { font-size: 11.5px; font-weight: 700; margin: 3px 0 2px 0; color: #0a2342; }
    .crm-main-rich-editor h3 { font-size: 10.5px; font-weight: 600; margin: 2px 0 1px 0; color: #14304f; }
    .crm-main-rich-editor ul, .crm-main-rich-editor ol { margin: 2px 0; padding-left: 14px; }
    .crm-main-rich-editor blockquote { margin: 2px 0; padding-left: 6px; border-left: 2px solid #cbd5e1; color: #64748b; font-style: italic; }
    .crm-main-rich-editor a { color: #0d4173; text-decoration: underline; }
    .crm-main-rich-editor u { text-decoration: underline; }
    .crm-main-rich-editor strong, .crm-main-rich-editor b { font-weight: 700; }
    .crm-main-rich-editor em, .crm-main-rich-editor i { font-style: italic; }

    .crm-rich-editor--note {
      min-height: 130px;
      height: 140px;
    }
    .crm-rich-editor--call {
      min-height: 75px;
      height: 75px;
    }
    .crm-rich-editor--meeting {
      min-height: 75px;
      height: 75px;
    }
    .crm-rich-editor--task {
      min-height: 60px;
      height: 60px;
    }

    /* Mentions popup */
    .crm-mention-popup {
      position: absolute;
      top: 8px;
      left: 10px;
      width: 220px;
      background: #ffffff;
      border: 1px solid #cbd5e1;
      border-radius: 8px;
      box-shadow: 0 8px 20px rgba(0, 0, 0, 0.15);
      z-index: 100;
      overflow: hidden;
    }
    .crm-mention-popup-header {
      padding: 4px 8px;
      background: #f8fafc;
      border-bottom: 1px solid #e2e8f0;
      display: flex;
      justify-content: space-between;
      font-size: 9.5px;
      font-weight: 700;
      color: #475569;
    }
    .crm-mention-tip { font-weight: normal; color: #94a3b8; font-size: 8.5px; }
    .crm-mention-list { max-height: 130px; overflow-y: auto; padding: 2px; }
    .crm-mention-item {
      display: flex;
      align-items: center;
      gap: 5px;
      padding: 4px 6px;
      cursor: pointer;
      border-radius: 6px;
    }
    .crm-mention-item:hover, .crm-mention-item.active { background: #eff6ff; }
    .crm-mention-avatar {
      width: 18px;
      height: 18px;
      border-radius: 50%;
      font-size: 8px;
      font-weight: 700;
      display: flex;
      align-items: center;
      justify-content: center;
      flex-shrink: 0;
    }
    .crm-mention-info { flex: 1; min-width: 0; display: flex; flex-direction: column; }
    .crm-mention-name { font-size: 10.5px; font-weight: 600; color: #14304f; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
    .crm-mention-sub { font-size: 9px; color: #94a3b8; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
    .crm-mention-badge {
      font-size: 8px;
      padding: 1px 3px;
      border-radius: 2px;
      font-weight: 600;
    }
    .badge-user { background: #ede9fe; color: #7c3aed; }
    .badge-contact { background: #dbeafe; color: #2563eb; }

    /* Sidebar Cards */
    .crm-sidebar-card {
      background: #f8fafc;
      border: 1px solid #e2e8f0;
      border-radius: var(--radius-lg, 11px);
      padding: 12px;
      display: flex;
      flex-direction: column;
      gap: 10px;
    }
    .crm-sidebar-card-title {
      font-size: 11.5px;
      font-weight: 700;
      color: #0a2342;
      display: flex;
      align-items: center;
      gap: 5px;
    }
    .crm-sidebar-subtitle {
      font-size: 9.5px;
      color: #64748b;
      line-height: 1.3;
      margin-top: -3px;
    }

    .crm-sidebar-field {
      display: flex;
      flex-direction: column;
      gap: 3px;
    }
    .crm-sidebar-label {
      font-size: 10px;
      font-weight: 600;
      color: #14304f;
    }
    .crm-sidebar-select-wrap {
      height: 28px;
      display: flex;
      align-items: center;
      background: #ffffff;
      border: 1px solid var(--border, #d4d8dc);
      border-radius: 8px;
      padding: 0 8px;
      gap: 4px;
      transition: border-color 0.16s ease, box-shadow 0.16s ease;
    }
    .crm-sidebar-select-wrap:hover {
      border-color: #9ba6b3;
    }
    .crm-sidebar-select-wrap:focus-within {
      border-color: #104b7f;
      box-shadow: 0 0 0 2px rgba(16, 75, 127, 0.14);
    }
    .crm-field-icon {
      color: #64748b;
      flex-shrink: 0;
    }
    .crm-sidebar-select {
      width: 100%;
      border: none;
      outline: none;
      background-color: transparent;
      background-image: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='12' height='12' viewBox='0 0 24 24' fill='none' stroke='%23334155' stroke-width='2' stroke-linecap='round' stroke-linejoin='round'%3E%3Cpolyline points='6 9 12 15 18 9'%3E%3C/polyline%3E%3C/svg%3E");
      background-repeat: no-repeat;
      background-position: right 4px center;
      background-size: 11px 11px;
      appearance: none;
      -webkit-appearance: none;
      -moz-appearance: none;
      padding-right: 18px;
      font-size: 11px;
      font-weight: 500;
      color: #0a2342;
      cursor: pointer;
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
    }

    .crm-sidebar-author-box {
      display: flex;
      align-items: center;
      gap: 6px;
      padding: 5px 8px;
      background: #ffffff;
      border: 1px solid #e2e8f0;
      border-radius: var(--radius-lg, 11px);
    }
    .crm-author-avatar {
      width: 20px;
      height: 20px;
      border-radius: 50%;
      font-size: 8.5px;
      font-weight: 700;
      display: flex;
      align-items: center;
      justify-content: center;
      flex-shrink: 0;
    }
    .crm-author-meta { display: flex; flex-direction: column; min-width: 0; }
    .crm-author-name { font-size: 10.5px; font-weight: 600; color: #0a2342; }
    .crm-author-email { font-size: 9px; color: #64748b; }

    /* Associated Records List & Actions */
    .crm-assoc-chips-column {
      display: flex;
      flex-direction: column;
      gap: 4px;
    }
    .crm-assoc-record-item {
      display: flex;
      align-items: center;
      gap: 6px;
      background: #ffffff;
      border: 1px solid #e2e8f0;
      border-radius: 8px;
      padding: 5px 8px;
    }
    .crm-assoc-type-tag {
      font-size: 8.5px;
      font-weight: 700;
      text-transform: uppercase;
      padding: 1px 4px;
      border-radius: 5px;
      background: #f1f5f9;
      color: #475569;
      flex-shrink: 0;
    }
    .crm-assoc-avatar {
      width: 18px;
      height: 18px;
      border-radius: 50%;
      font-size: 8px;
      font-weight: 700;
      display: flex;
      align-items: center;
      justify-content: center;
      flex-shrink: 0;
    }
    .crm-assoc-name {
      flex: 1;
      font-size: 10.5px;
      font-weight: 600;
      color: #0a2342;
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
    }
    .crm-assoc-del-btn {
      background: none;
      border: none;
      color: #94a3b8;
      cursor: pointer;
      font-size: 12px;
      line-height: 1;
      padding: 0 2px;
      display: flex;
      align-items: center;
    }
    .crm-assoc-del-btn:hover { color: #ef4444; }

    .crm-assoc-action-buttons {
      display: flex;
      flex-direction: column;
      gap: 4px;
      margin-top: 2px;
    }
    .crm-assoc-add-popover-wrap { position: relative; width: 100%; }
    .crm-btn-assoc-action {
      width: 100%;
      height: 28px;
      display: flex;
      align-items: center;
      justify-content: flex-start;
      gap: 5px;
      padding: 0 8px;
      background: #ffffff;
      border: 1px dashed #cbd5e1;
      border-radius: 8px;
      color: #0d4173;
      font-size: 10.5px;
      font-weight: 600;
      cursor: pointer;
      transition: all 0.15s ease;
    }
    .crm-btn-assoc-action:hover {
      background: #f0f7fb;
      border-color: #badbef;
      color: #114f83;
    }
    .crm-assoc-dropdown-menu {
      position: absolute;
      bottom: 100%;
      left: 0;
      margin-bottom: 4px;
      width: 100%;
      background: #ffffff;
      border: 1px solid #cbd5e1;
      border-radius: 8px;
      box-shadow: 0 8px 20px rgba(0, 0, 0, 0.15);
      z-index: 100;
      overflow: hidden;
      display: flex;
      flex-direction: column;
    }

    /* Modal Footer */
    .crm-modal-footer {
      padding: 10px 18px;
      border-top: 1px solid #f1f5f9;
      background: #ffffff;
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 8px;
      flex-shrink: 0;
    }
    .crm-footer-left { display: flex; align-items: center; }
    .crm-footer-right { display: flex; align-items: center; gap: 8px; }

    .crm-btn-delete-outline {
      display: inline-flex;
      align-items: center;
      gap: 4px;
      height: 28px;
      padding: 0 12px;
      background: #ffffff;
      border: 1px solid #fecaca;
      border-radius: 8px;
      color: #ef4444;
      font-size: 10.5px;
      font-weight: 600;
      cursor: pointer;
      transition: all 0.15s ease;
    }
    .crm-btn-delete-outline:hover:not(:disabled) {
      background: #fef2f2;
      border-color: #f87171;
    }
    .crm-btn-delete-outline:disabled { opacity: 0.6; cursor: not-allowed; }

    .crm-btn-ghost-cancel {
      height: 28px;
      padding: 0 14px;
      background: #ffffff;
      border: 1px solid #e2e8f0;
      border-radius: 8px;
      color: #334155;
      font-size: 10.5px;
      font-weight: 600;
      cursor: pointer;
      transition: all 0.15s ease;
    }
    .crm-btn-ghost-cancel:hover:not(:disabled) { background: #f8fafc; color: #0a2342; border-color: #cbd5e1; }

    .crm-btn-primary-action {
      display: inline-flex;
      align-items: center;
      gap: 5px;
      height: 28px;
      padding: 0 16px;
      background: #104b7f;
      border: 1px solid #104b7f;
      border-radius: 8px;
      color: #ffffff;
      font-size: 10.5px;
      font-weight: 600;
      cursor: pointer;
      box-shadow: 0 1px 3px rgba(16, 75, 127, 0.2);
      transition: all 0.15s ease;
    }
    .crm-btn-primary-action:hover:not(:disabled) {
      background: #0b3a6b;
      border-color: #0b3a6b;
    }
    .crm-btn-primary-action:disabled { opacity: 0.6; cursor: not-allowed; }

    @media (max-width: 768px) {
      .crm-modal-form-body {
        grid-template-columns: 1fr;
      }
      .crm-datetime-row {
        flex-direction: column;
        align-items: stretch;
      }
      .crm-dt-arrow { display: none; }
    }
    /* ── Email composer refresh (theme tokens only, so light and dark both work) ── */
    .docked-left-column { background: var(--bg-surface); }
    .email-field-row { min-height: 32px; padding: 3px 12px; gap: 8px; background: var(--bg-surface); border-bottom: 1px solid var(--border-light);
      position: relative; transition: background var(--transition); }
    .email-field-row:hover { background: var(--bg-surface-subtle); }
    .email-field-row::after { content: ''; position: absolute; left: 12px; right: 12px; bottom: -1px; height: 2px; border-radius: 2px;
      background: var(--green-600); transform: scaleX(0); transform-origin: left; transition: transform 0.2s var(--ease-out, ease); }
    .email-field-row:focus-within::after { transform: scaleX(1); }
    .field-label { width: 52px; font-size: 10px; font-weight: 650; color: var(--text-muted); letter-spacing: 0.01em; }
    .from-info-wrap { gap: 7px; cursor: default; font-size: 10.5px; }
    .from-avatar { width: 20px; height: 20px; border-radius: 50%; display: inline-flex; align-items: center; justify-content: center;
      font-size: 9px; font-weight: 800; background: var(--green-50); color: var(--green-800); border: 1px solid var(--green-100); }
    .from-email-address { font-weight: 600; color: var(--text-primary); }
    .from-gmail-badge { font-size: 8.5px; font-weight: 700; color: var(--text-secondary); background: var(--bg-surface-subtle);
      border: 1px solid var(--border-light); border-radius: var(--radius-pill); padding: 1px 7px; }
    .email-flat-input.subject-input { font-weight: 650; font-size: 12px; }
    .docked-crm-sidebar { width: 252px; background: var(--bg-surface-subtle); }
    .sidebar-crm-section { background: var(--bg-surface); border: 1px solid var(--border); border-radius: 10px; padding: 10px; gap: 7px; box-shadow: var(--shadow-xs); }
    .sidebar-crm-sec-title { font-size: 11px; }
    .sec-count { font-size: 9px; font-weight: 700; color: var(--primary); background: var(--green-50); border: 1px solid var(--green-100);
      border-radius: var(--radius-pill); padding: 0 7px; line-height: 16px; }
    .sidebar-sec-hint { margin: -2px 0 0; font-size: 9.5px; color: var(--text-muted); line-height: 1.4; }
    .footer-icons-row { gap: 3px; margin-left: 6px; padding-left: 6px; border-left: 1px solid var(--border-light); }
    .footer-icon-btn { width: 24px; height: 24px; border-radius: 6px; }
    .footer-icon-btn:hover { background: var(--bg-surface-hover); }
  `]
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
  private rbac = inject(RbacService);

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
  showSendScheduleMenu = signal(false);
  showFooterEmoji = signal(false);
  isConfidentialMode = signal(false);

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
      if (currentHtml.includes('<div class="crm-signature"')) {
        userTyped = currentHtml.split('<div class="crm-signature"')[0];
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
      { bg: '#fce7f3', color: '#be185d' },
      { bg: '#f3e8ff', color: '#7e22ce' },
      { bg: '#e0e7ff', color: '#4338ca' },
      { bg: '#dbeafe', color: '#1d4ed8' },
      { bg: '#e5f1f9', color: '#0e4577' },
      { bg: '#ebf4fa', color: '#114f83' },
      { bg: '#fef3c7', color: '#b45309' },
      { bg: '#ffedd5', color: '#c2410c' }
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
    if (input.files && input.files.length > 0) {
      const files = Array.from(input.files);
      let count = 0;
      files.forEach(file => {
        const reader = new FileReader();
        reader.onload = () => {
          const rawResult = (reader.result as string) || '';
          const base64Data = rawResult.includes(',') ? rawResult.split(',')[1] : rawResult;
          const mimeType = file.type || 'application/octet-stream';
          const ext = file.name.split('.').pop()?.toLowerCase() || 'file';
          const sizeStr = file.size > 1048576 
            ? (file.size / 1048576).toFixed(1) + ' MB' 
            : Math.round(file.size / 1024) + ' KB';

          this.emailAttachments.update(items => [
            ...items,
            {
              name: file.name,
              size: file.size,
              formattedSize: sizeStr,
              type: ext,
              mimeType: mimeType,
              dataBase64: base64Data
            }
          ]);
          count++;
          if (count === files.length) {
            this.toast.success(`Attached ${files.length} file(s)`);
          }
        };
        reader.onerror = () => {
          this.toast.error(`Failed to read file: ${file.name}`);
        };
        reader.readAsDataURL(file);
      });
      input.value = '';
    }
  }

  toggleSignaturesSidebar() {
    this.emailSidebarTab.update(cur => cur === 'SIGNATURES' ? 'CRM' : 'SIGNATURES');
  }

  scheduleSend(slot: string) {
    this.showSendScheduleMenu.set(false);
    this.toast.info(`Email scheduled for ${slot === 'TOMORROW_MORNING' ? 'tomorrow morning at 8:00 AM' : 'next business day'}`);
  }

  showFooterUrlPopover = signal(false);
  footerUrlValue = 'https://';

  toggleFooterUrlPopover() {
    this.showFooterUrlPopover.update(v => !v);
    if (this.showFooterUrlPopover()) {
      this.footerUrlValue = 'https://';
    }
  }

  applyFooterUrl() {
    const url = this.footerUrlValue.trim();
    this.showFooterUrlPopover.set(false);
    if (url && url !== 'https://') {
      document.execCommand('createLink', false, url);
    }
  }

  triggerEditorLink() {
    this.toggleFooterUrlPopover();
  }

  insertEmojiToEditor(emoji: string) {
    document.execCommand('insertHTML', false, emoji);
    this.showFooterEmoji.set(false);
  }

  selectSignature(sigId: string) {
    this.selectedSignatureId.set(sigId);
    let currentHtml = this.emailHtmlBody() || '<p><br></p>';
    const sig = this.userSignatures().find(s => s.id === sigId);
    const newSigHtml = sig ? `<div class="crm-signature" style="margin-top:14px;margin-bottom:0;padding:0;">${sig.htmlContent}</div>` : '';

    if (currentHtml.includes('class="crm-signature"')) {
      currentHtml = currentHtml.replace(/<div class="crm-signature"[^>]*>[\s\S]*?<\/div>/i, newSigHtml);
      this.emailHtmlBody.set(currentHtml);
    } else if (newSigHtml) {
      if (currentHtml.includes('class="gmail_quote"')) {
        const parts = currentHtml.split('<div class="gmail_quote"');
        const updated = `${parts[0]}${newSigHtml}<div class="gmail_quote"${parts.slice(1).join('<div class="gmail_quote"')}`;
        this.emailHtmlBody.set(updated);
      } else {
        this.emailHtmlBody.set(`${currentHtml}${newSigHtml}`);
      }
    }
    this.body = this.convertHtmlToPlainText(this.emailHtmlBody());
    if (sig) {
      this.toast.info(`Applied signature: "${sig.name}"`);
    } else {
      this.toast.info('Signature removed');
    }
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
        const successMsg = res.data?.googleEventId
          ? 'Meeting scheduled and synced with Google Calendar'
          : (calendarWillSync
            ? 'Meeting saved — check Google Calendar connection if event is missing'
            : 'Meeting saved in CRM (connect Google Calendar to push events)');
        this.toast.success(successMsg);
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
    html = html.replace(/\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)/g, '<a href="$2" style="color:#2563eb;text-decoration:underline;">$1</a>');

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
