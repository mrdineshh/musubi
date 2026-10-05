import { Component, Input, Output, EventEmitter, OnInit, inject, signal, computed, ViewChild, ElementRef } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { ActivityApiService, ActivityCreateRequest, ActivityResponse, ActivityType, ActivityUpdateRequest } from '../../../core/services/api/activity-api.service';
import { MeetingApiService, MeetingCreateRequest, MeetingUpdateRequest, MeetingResponse } from '../../../core/services/api/meeting-api.service';
import { AssociationRef, ObjectType } from '../../../core/services/api/association-api.service';
import { CompanyApiService, Company } from '../../../core/services/api/company-api.service';
import { ContactApiService, Contact } from '../../../core/services/api/contact-api.service';
import { DealApiService, Deal } from '../../../core/services/api/deal-api.service';
import { UserApiService, UserDto } from '../../../core/services/api/user-api.service';
import { CommunicationApiService, SendEmailRequest } from '../../../core/services/api/communication-api.service';
import { UserSignatureApiService, UserSignatureDto } from '../../../core/services/api/user-signature-api.service';
import { ReplyContext } from '../email-thread/email-thread.component';
import { RichTextEditorComponent } from '../rich-text-editor/rich-text-editor.component';
import { AuthService } from '../../../core/auth/auth.service';
import { RbacService } from '../../../core/auth/rbac.service';
import { ToastService } from '../../../core/services/toast.service';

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

@Component({
  selector: 'crm-activity-composer',
  standalone: true,
  imports: [CommonModule, FormsModule, RichTextEditorComponent],
  template: `
    <div class="composer-card">
      <div class="composer-header">
        <div class="tab-pills" *ngIf="!editActivity">
          <button
            type="button"
            class="tab-pill tab-pill--note"
            [class.active]="activeType() === 'NOTE'"
            (click)="selectType('NOTE')">
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"></path><polyline points="14 2 14 8 20 8"></polyline><line x1="16" y1="13" x2="8" y2="13"></line><line x1="16" y1="17" x2="8" y2="17"></line></svg>
            Note
          </button>
          <button
            type="button"
            class="tab-pill tab-pill--call"
            [class.active]="activeType() === 'CALL'"
            (click)="selectType('CALL')">
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M22 16.92v3a2 2 0 0 1-2.18 2 19.79 19.79 0 0 1-8.63-3.07 19.5 19.5 0 0 1-6-6 19.79 19.79 0 0 1-3.07-8.67A2 2 0 0 1 4.11 2h3a2 2 0 0 1 2 1.72 12.84 12.84 0 0 0 .7 2.81 2 2 0 0 1-.45 2.11L8.09 9.91a16 16 0 0 0 6 6l1.27-1.27a2 2 0 0 1 2.11-.45 12.84 12.84 0 0 0 2.81.7A2 2 0 0 1 22 16.92z"></path></svg>
            Call
          </button>
          <button
            type="button"
            class="tab-pill tab-pill--task"
            [class.active]="activeType() === 'TASK'"
            (click)="selectType('TASK')">
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="9 11 12 14 22 4"></polyline><path d="M21 12v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11"></path></svg>
            Task
          </button>
          <button
            type="button"
            class="tab-pill tab-pill--meeting"
            [class.active]="activeType() === 'MEETING'"
            (click)="selectType('MEETING')">
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="3" y="4" width="18" height="18" rx="2" ry="2"></rect><line x1="16" y1="2" x2="16" y2="6"></line><line x1="8" y1="2" x2="8" y2="6"></line><line x1="3" y1="10" x2="21" y2="10"></line></svg>
            Meeting
          </button>
          <button
            type="button"
            class="tab-pill tab-pill--email"
            [class.active]="activeType() === 'EMAIL'"
            (click)="selectType('EMAIL')">
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M4 4h16c1.1 0 2 .9 2 2v12c0 1.1-.9 2-2 2H4c-1.1 0-2-.9-2-2V6c0-1.1.9-2 2-2z"></path><polyline points="22,6 12,13 2,6"></polyline></svg>
            Email
          </button>
        </div>

        <h4 *ngIf="editActivity" style="margin:0; font-size:15px; font-weight:600;">
          Edit {{ editActivity.activityType }}
        </h4>

        <button type="button" class="btn-close-composer" (click)="onCancel()" title="Close">×</button>
      </div>

      <form (ngSubmit)="onSubmit()" class="composer-body">

        <!-- SUBJECT ROW -->
        <div class="form-group" style="margin-bottom: 12px;">
          <input
            type="text"
            class="form-control"
            [(ngModel)]="subject"
            name="subject"
            [placeholder]="getSubjectPlaceholder()"
            [required]="activeType() === 'TASK' || activeType() === 'EMAIL' || activeType() === 'MEETING'" />
        </div>

        <!-- CALL SPECIFIC FIELDS -->
        <div *ngIf="activeType() === 'CALL'" class="composer-row" style="margin-bottom: 12px; display: grid; grid-template-columns: 1fr 1fr 1fr; gap: 12px;">
          <div class="form-group" style="margin: 0;">
            <label class="form-label" style="font-size: 12px;">Direction</label>
            <select class="form-control form-control-sm" [(ngModel)]="callDirection" name="callDirection">
              <option value="OUTBOUND">Outbound</option>
              <option value="INBOUND">Inbound</option>
            </select>
          </div>
          <div class="form-group" style="margin: 0;">
            <label class="form-label" style="font-size: 12px;">Outcome</label>
            <select class="form-control form-control-sm" [(ngModel)]="callOutcome" name="callOutcome">
              <option value="Connected">Connected</option>
              <option value="Left voicemail">Left voicemail</option>
              <option value="No answer">No answer</option>
              <option value="Busy">Busy</option>
              <option value="Wrong number">Wrong number</option>
            </select>
          </div>
          <div class="form-group" style="margin: 0;">
            <label class="form-label" style="font-size: 12px;">Duration (minutes)</label>
            <input type="number" min="0" step="1" class="form-control form-control-sm" [(ngModel)]="callDurationMinutes" name="callDurationMinutes" placeholder="e.g. 5" />
          </div>
        </div>

        <!-- TASK SPECIFIC FIELDS -->
        <div *ngIf="activeType() === 'TASK'" class="composer-row" style="margin-bottom: 12px; display: grid; grid-template-columns: 1fr 1fr; gap: 12px;">
          <div class="form-group" style="margin: 0;">
            <label class="form-label" style="font-size: 12px;">Priority</label>
            <select class="form-control form-control-sm" [(ngModel)]="taskPriority" name="taskPriority">
              <option value="HIGH">High</option>
              <option value="MEDIUM">Medium</option>
              <option value="LOW">Low</option>
            </select>
          </div>
          <div class="form-group" style="margin: 0;">
            <label class="form-label" style="font-size: 12px;">Status</label>
            <select class="form-control form-control-sm" [(ngModel)]="taskStatus" name="taskStatus">
              <option value="OPEN">Open</option>
              <option value="IN_PROGRESS">In Progress</option>
              <option value="COMPLETED">Completed</option>
              <option value="DEFERRED">Deferred</option>
            </select>
          </div>
        </div>

        <!-- MEETING SPECIFIC FIELDS -->
        <div *ngIf="activeType() === 'MEETING'" class="meeting-composer-fields" style="margin-bottom: 12px;">
          <div class="send-email-notice" style="background:#eef2ff; border-color:#c7d2fe; color:#3730a3; margin-bottom: 10px;">
            <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="3" y="4" width="18" height="18" rx="2" ry="2"></rect><line x1="16" y1="2" x2="16" y2="6"></line><line x1="8" y1="2" x2="8" y2="6"></line><line x1="3" y1="10" x2="21" y2="10"></line></svg>
            This meeting will be synced with your Google Calendar and invitations will be sent to attendees.
          </div>

          <!-- Date / Time row -->
          <div style="display: grid; grid-template-columns: 1fr 1fr; gap: 10px; margin-bottom: 10px;">
            <div class="form-group" style="margin: 0;">
              <label class="form-label" style="font-size: 12px; margin-bottom: 4px; display: block;">Start Time <span class="required-star">*</span></label>
              <input type="datetime-local" class="form-control form-control-sm" [(ngModel)]="meetingStartTime" name="meetingStartTime" required />
            </div>
            <div class="form-group" style="margin: 0;">
              <label class="form-label" style="font-size: 12px; margin-bottom: 4px; display: block;">End Time <span class="required-star">*</span></label>
              <input type="datetime-local" class="form-control form-control-sm" [(ngModel)]="meetingEndTime" name="meetingEndTime" required />
            </div>
          </div>

          <!-- Location & Google Meet row -->
          <div style="display: grid; grid-template-columns: 1fr 1fr; gap: 10px; margin-bottom: 10px;">
            <div class="form-group" style="margin: 0;">
              <label class="form-label" style="font-size: 12px; margin-bottom: 4px; display: block;">Location Type</label>
              <select class="form-control form-control-sm" [(ngModel)]="meetingLocationType" name="meetingLocationType">
                <option value="GOOGLE_MEET">🎥 Google Meet Video</option>
                <option value="PHYSICAL">🏢 In-Person / Physical</option>
                <option value="PHONE">📞 Phone Call</option>
                <option value="OTHER">🌐 Other</option>
              </select>
            </div>
            <div class="form-group" style="margin: 0;">
              <label class="form-label" style="font-size: 12px; margin-bottom: 4px; display: block;">
                {{ meetingLocationType === 'GOOGLE_MEET' ? 'Google Meet Conference' : (meetingLocationType === 'PHONE' ? 'Phone Number' : 'Location / Room') }}
              </label>
              <div *ngIf="meetingLocationType === 'GOOGLE_MEET'" class="meet-auto-pill">
                <span class="meet-dot"></span>
                <span>Auto-generates Google Meet link</span>
              </div>
              <input
                *ngIf="meetingLocationType !== 'GOOGLE_MEET'"
                type="text"
                class="form-control form-control-sm"
                [(ngModel)]="meetingLocation"
                name="meetingLocation"
                [placeholder]="meetingLocationType === 'PHONE' ? '+1 (555) 000-0000' : 'e.g. Conference Room A or Client Office'" />
            </div>
          </div>

          <!-- Attendees Selector -->
          <div class="form-group" style="margin-bottom: 10px;">
            <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 4px;">
              <label class="form-label" style="font-size: 12px; margin: 0;">Attendees</label>
              <select *ngIf="availableContactsForMeeting().length > 0" class="contact-email-select" (change)="onMeetingContactSelect($event)">
                <option value="">+ Add contact attendee...</option>
                <option *ngFor="let c of availableContactsForMeeting()" [value]="c.email">
                  {{ c.name }} ({{ c.companyName ? c.companyName + ' • ' : (c.dealName ? c.dealName + ' • ' : '') }}{{ c.email }})
                </option>
              </select>
            </div>

            <div class="recipient-input-box" (click)="onMeetingAttendeeBoxClick($event)">
              <div class="recipient-chips-list">
                <span
                  *ngFor="let att of meetingAttendees()"
                  class="recipient-chip">
                  <span class="recipient-chip-text">{{ att.displayName ? (att.displayName + ' <' + att.email + '>') : att.email }}</span>
                  <button
                    type="button"
                    class="recipient-chip-remove"
                    (click)="$event.stopPropagation(); removeMeetingAttendee(att)"
                    title="Remove attendee">×</button>
                </span>
                <input
                  #meetingAttendeeInput
                  type="text"
                  class="recipient-inline-input"
                  [(ngModel)]="manualMeetingAttendeeInput"
                  name="manualMeetingAttendeeInput"
                  (keydown)="onMeetingAttendeeKeydown($event)"
                  (blur)="addManualMeetingAttendee()"
                  [placeholder]="meetingAttendees().length === 0 ? 'Select contact or type email and press Enter' : ''" />
              </div>
            </div>
          </div>
        </div>

        <!-- SEND EMAIL SPECIFIC FIELDS -->
        <div *ngIf="activeType() === 'EMAIL'" class="send-email-fields">
          <div class="send-email-notice">
            <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="10"></circle><line x1="12" y1="8" x2="12" y2="12"></line><line x1="12" y1="16" x2="12.01" y2="16"></line></svg>
            Gmail will send this email from your Google account. You'll be prompted to authorise if needed.
          </div>
          <div style="display: grid; grid-template-columns: 1fr 1fr; gap: 10px; margin-bottom: 10px;">
            <div class="form-group" style="margin: 0;">
              <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 4px;">
                <label class="form-label" style="font-size: 12px; margin: 0;">To <span class="required-star">*</span></label>
                <select *ngIf="availableContactsForTo().length > 0" class="contact-email-select" (change)="onContactSelectChange($event)">
                  <option value="">+ Add contact...</option>
                  <option *ngFor="let c of availableContactsForTo()" [value]="c.email">
                    {{ c.name }} ({{ c.companyName ? c.companyName + ' • ' : (c.dealName ? c.dealName + ' • ' : '') }}{{ c.email }})
                  </option>
                </select>
              </div>

              <!-- Recipient chips & inline input -->
              <div class="recipient-input-box" (click)="onRecipientBoxClick($event)">
                <div class="recipient-chips-list">
                  <span
                    *ngFor="let r of toRecipients()"
                    class="recipient-chip"
                    [class.recipient-chip--fixed]="r.isFixed">
                    <span class="recipient-chip-text">{{ r.name && r.name !== r.email ? (r.name + ' <' + r.email + '>') : r.email }}</span>
                    <button
                      *ngIf="!r.isFixed"
                      type="button"
                      class="recipient-chip-remove"
                      (click)="$event.stopPropagation(); removeToRecipient(r)"
                      title="Remove recipient">×</button>
                  </span>
                  <input
                    #toInlineInput
                    type="text"
                    class="recipient-inline-input"
                    [(ngModel)]="manualToInput"
                    name="sendEmailManualTo"
                    (keydown)="onToInputKeydown($event)"
                    (blur)="addManualEmail()"
                    [placeholder]="toRecipients().length === 0 ? (relatedContacts().length > 0 ? 'Select contact(s) or type email' : 'e.g. user@example.com') : ''" />
                </div>
              </div>
            </div>
            <div class="form-group" style="margin: 0;">
              <label class="form-label" style="font-size: 12px; margin-bottom: 4px; display: block;">CC</label>
              <input type="text" class="form-control form-control-sm" [(ngModel)]="emailCc" name="sendEmailCc" placeholder="cc@example.com, team@example.com" />
            </div>
          </div>
          <div style="display: grid; grid-template-columns: 1fr 1fr; gap: 10px; margin-bottom: 10px;">
            <div class="form-group" style="margin: 0;">
              <label class="form-label" style="font-size: 12px; margin-bottom: 4px; display: block;">BCC</label>
              <input type="text" class="form-control form-control-sm" [(ngModel)]="emailBcc" name="sendEmailBcc" placeholder="bcc@example.com" />
            </div>
          </div>
        </div>

        <!-- EMAIL RICH TEXT COMPOSER (WHEN TYPE IS EMAIL) -->
        <div *ngIf="activeType() === 'EMAIL'" class="form-group email-rich-editor-group" style="margin-bottom: 14px;">
          <crm-rich-text-editor
            [(ngModel)]="emailHtmlBody"
            name="emailHtmlBody"
            placeholder="Compose your email here..."
            [minHeight]="220">
          </crm-rich-text-editor>

          <!-- Signature selector toolbar row -->
          <div class="email-composer-sig-bar" *ngIf="userSignatures().length > 0">
            <div class="sig-bar-left">
              <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                <path d="M12 19l7-7 3 3-7 7-3-3z"></path>
                <path d="M18 13l-1.5-7.5L2 2l3.5 14.5L13 18l5-5z"></path>
                <path d="M2 2l7.586 7.586"></path>
              </svg>
              <span class="sig-bar-label">Signature:</span>
              <select
                class="sig-select"
                [ngModel]="selectedSignatureId()"
                (ngModelChange)="onSignatureSelectChange($event)"
                name="selectedSig">
                <option value="">(No Signature)</option>
                <option *ngFor="let s of userSignatures()" [value]="s.id">
                  {{ s.name }}{{ s.isDefault ? ' (Default)' : '' }}
                </option>
              </select>
            </div>
            <div class="sig-bar-right">
              <span class="sig-tip">Manage in Profile Settings</span>
            </div>
          </div>
        </div>

        <!-- BODY / NOTES TEXTAREA WITH FORMATTING TOOLBAR & MENTION AUTOCOMPLETE (NOTE, CALL, TASK, MEETING) -->
        <div *ngIf="activeType() !== 'EMAIL'" class="form-group" style="margin-bottom: 14px;">
          <div class="composer-body-wrapper">
            <!-- Formatting & Mention Toolbar -->
            <div class="composer-toolbar">
              <div class="toolbar-group">
                <button type="button" class="tool-btn" (click)="applyFormat('bold')" title="Bold (Ctrl+B)">
                  <strong>B</strong>
                </button>
                <button type="button" class="tool-btn" (click)="applyFormat('italic')" title="Italic (Ctrl+I)">
                  <em>I</em>
                </button>
                <button type="button" class="tool-btn" (click)="applyFormat('underline')" title="Underline (Ctrl+U)">
                  <u>U</u>
                </button>
              </div>
              <div class="toolbar-divider"></div>
              <div class="toolbar-group">
                <button type="button" class="tool-btn" (click)="applyFormat('bullet')" title="Bulleted list">
                  <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><line x1="8" y1="6" x2="21" y2="6"></line><line x1="8" y1="12" x2="21" y2="12"></line><line x1="8" y1="18" x2="21" y2="18"></line><line x1="3" y1="6" x2="3.01" y2="6"></line><line x1="3" y1="12" x2="3.01" y2="12"></line><line x1="3" y1="18" x2="3.01" y2="18"></line></svg>
                </button>
                <button type="button" class="tool-btn" (click)="applyFormat('number')" title="Numbered list">
                  <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><line x1="10" y1="6" x2="21" y2="6"></line><line x1="10" y1="12" x2="21" y2="12"></line><line x1="10" y1="18" x2="21" y2="18"></line><path d="M4 6h1v4"></path><path d="M4 10h2"></path><path d="M6 18H4c0-1 2-2 2-3s-1-1.5-2-1"></path></svg>
                </button>
                <button type="button" class="tool-btn" (click)="applyFormat('link')" title="Insert Link (Ctrl+K)">
                  <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71"></path><path d="M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71"></path></svg>
                </button>
              </div>
              <div class="toolbar-divider"></div>
              <div class="toolbar-group">
                <button type="button" class="tool-btn mention-tool-btn" (click)="triggerMention('@')" title="Mention a team member or contact (@)">
                  <span class="mention-sym">@</span> Mention
                </button>
                <button type="button" class="tool-btn contact-tool-btn" (click)="triggerMention('+')" title="Add contact and mention in email (+)">
                  <span class="mention-sym">+</span> Add Contact
                </button>
              </div>
            </div>

            <!-- Textarea Container -->
            <div class="textarea-relative-container">
              <textarea
                #bodyTextarea
                class="form-control composer-textarea"
                rows="4"
                [(ngModel)]="body"
                name="body"
                (input)="onBodyInput($event)"
                (keydown)="onBodyKeydown($event)"
                [placeholder]="getBodyPlaceholder()"></textarea>

              <!-- Mentions Autocomplete Popup -->
              <div *ngIf="showMentionPopup() && filteredMentions().length > 0" class="mention-autocomplete-dropdown">
                <div class="mention-dropdown-header">
                  <span>{{ mentionTrigger() === '@' ? 'Mention Person' : 'Add Recipient' }}</span>
                  <span class="mention-dropdown-tip">↑↓ navigate · Enter select</span>
                </div>
                <div class="mention-dropdown-list">
                  <div
                    *ngFor="let m of filteredMentions(); let idx = index"
                    class="mention-dropdown-item"
                    [class.active]="idx === mentionSelectedIndex()"
                    (mousedown)="selectMention(m, $event)">
                    <div class="mention-avatar" [ngClass]="'avatar-' + m.type.toLowerCase()">
                      {{ m.name.charAt(0).toUpperCase() }}
                    </div>
                    <div class="mention-info">
                      <span class="mention-name">{{ m.name }}</span>
                      <span class="mention-sub" *ngIf="m.email">{{ m.email }}</span>
                    </div>
                    <span class="mention-badge" [ngClass]="'badge-' + m.type.toLowerCase()">
                      {{ m.type === 'USER' ? 'Team' : 'Contact' }}
                    </span>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>

        <!-- ASSOCIATED RECORDS SECTION -->
        <div class="form-group assoc-section" style="margin-bottom: 16px;">
          <div class="assoc-section-header">
            <span class="assoc-title">Associated Records</span>
            <span class="assoc-subtitle">Activity will appear on the timeline of each selected record</span>
          </div>

          <!-- Selected Association Chips -->
          <div class="assoc-chips-container">
            <div
              *ngFor="let item of selectedAssociations()"
              class="assoc-chip"
              [ngClass]="'assoc-chip--' + item.objectType.toLowerCase()">
              <span *ngIf="item.isThreadLocked" class="assoc-chip-lock" title="Thread association (locked)">
                <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><rect x="3" y="11" width="18" height="11" rx="2" ry="2"></rect><path d="M7 11V7a5 5 0 0 1 10 0v4"></path></svg>
              </span>
              <span *ngIf="!item.isThreadLocked" class="assoc-chip-check">✓</span>
              <span class="assoc-chip-type">{{ item.objectType }}</span>
              <span class="assoc-chip-name">{{ item.name }}</span>
              <button
                *ngIf="canRemoveAssociation(item)"
                type="button"
                class="assoc-chip-remove"
                (click)="removeAssociation(item)"
                title="Remove association">
                ×
              </button>
            </div>
          </div>

          <!-- Add Related Record Dropdown Trigger -->
          <div class="add-assoc-container" *ngIf="availableCandidates().length > 0">
            <div *ngIf="!showAddDropdown()">
              <button type="button" class="btn btn-ghost btn-sm add-assoc-trigger-btn" (click)="toggleAddDropdown()">
                <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><line x1="12" y1="5" x2="12" y2="19"></line><line x1="5" y1="12" x2="19" y2="12"></line></svg>
                {{ getAddButtonLabel() }}
              </button>
            </div>

            <!-- Candidate Picker Menu -->
            <div *ngIf="showAddDropdown()" class="assoc-picker-dropdown">
              <div class="assoc-picker-header">
                <span>Select record to associate</span>
                <button type="button" class="btn-close-picker" (click)="toggleAddDropdown()">×</button>
              </div>
              <div class="assoc-picker-list">
                <button
                  *ngFor="let cand of availableCandidates()"
                  type="button"
                  class="assoc-picker-item"
                  (click)="addAssociation(cand)">
                  <span class="assoc-picker-type-badge" [ngClass]="'badge-' + cand.objectType.toLowerCase()">
                    {{ cand.objectType }}
                  </span>
                  <span class="assoc-picker-name">{{ cand.name }}</span>
                  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" class="assoc-picker-plus"><line x1="12" y1="5" x2="12" y2="19"></line><line x1="5" y1="12" x2="19" y2="12"></line></svg>
                </button>
              </div>
            </div>
          </div>
        </div>

        <!-- ACTIONS ROW -->
        <div class="composer-footer">
          <div></div>

          <div style="display: flex; gap: 8px;">
            <button type="button" class="btn btn-ghost btn-sm" (click)="onCancel()" [disabled]="submitting()">
              Cancel
            </button>
            <button
              type="submit"
              class="btn btn-sm"
              [class.btn-primary]="activeType() !== 'EMAIL' && activeType() !== 'MEETING'"
              [class.btn-send-email]="activeType() === 'EMAIL'"
              [class.btn-save-meeting]="activeType() === 'MEETING'"
              [disabled]="submitting() || !isValid()">
              <ng-container *ngIf="!submitting()">
                <ng-container *ngIf="editActivity">Update Activity</ng-container>
                <ng-container *ngIf="!editActivity && activeType() !== 'EMAIL' && activeType() !== 'MEETING'">Save {{ activeType() }}</ng-container>
                <ng-container *ngIf="!editActivity && activeType() === 'MEETING'">
                  <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" style="margin-right:5px;"><rect x="3" y="4" width="18" height="18" rx="2" ry="2"></rect><line x1="16" y1="2" x2="16" y2="6"></line><line x1="8" y1="2" x2="8" y2="6"></line><line x1="3" y1="10" x2="21" y2="10"></line></svg>
                  Schedule Meeting
                </ng-container>
                <ng-container *ngIf="!editActivity && activeType() === 'EMAIL'">
                  <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" style="margin-right:5px;"><line x1="22" y1="2" x2="11" y2="13"></line><polygon points="22 2 15 22 11 13 2 9 22 2"></polygon></svg>
                  Send Email
                </ng-container>
              </ng-container>
              <ng-container *ngIf="submitting()">
                {{ activeType() === 'EMAIL' ? 'Sending...' : (activeType() === 'MEETING' ? 'Scheduling...' : 'Saving...') }}
              </ng-container>
            </button>
          </div>
        </div>
      </form>
    </div>
  `,
  styles: [`
    .composer-card {
      background: var(--bg-surface);
      border: 1px solid var(--border);
      border-radius: var(--radius-lg);
      box-shadow: var(--shadow-lg);
      margin-bottom: 0;
      overflow: visible;
    }
    .composer-header {
      display: flex;
      align-items: center;
      justify-content: space-between;
      padding: 14px 18px;
      background: #f8fafc;
      border-bottom: 1px solid var(--border);
    }
    .tab-pills {
      display: flex;
      gap: 6px;
      align-items: center;
    }
    .tab-pill {
      display: inline-flex;
      align-items: center;
      gap: 6px;
      padding: 6px 12px;
      border-radius: var(--radius-sm);
      border: 1px solid transparent;
      background: transparent;
      font-size: 13px;
      font-weight: 500;
      color: var(--text-secondary);
      cursor: pointer;
      transition: all var(--transition);
    }
    .tab-pill:hover {
      background: #f1f5f9;
      color: var(--text-primary);
    }
    .tab-pill.active {
      background: var(--bg-surface);
      font-weight: 600;
      box-shadow: 0 1px 2px rgba(0,0,0,0.05);
    }
    .tab-pill--note.active {
      color: #2563eb;
      border-color: #bfdbfe;
      background: #eff6ff;
    }
    .tab-pill--call.active {
      color: #16a34a;
      border-color: #bbf7d0;
      background: #f0fdf4;
    }
    .tab-pill--task.active {
      color: #ea580c;
      border-color: #fed7aa;
      background: #fff7ed;
    }
    .tab-pill--meeting.active {
      color: #4f46e5;
      border-color: #c7d2fe;
      background: #eef2ff;
    }
    .tab-pill--email.active {
      color: #7c3aed;
      border-color: #ddd6fe;
      background: #f5f3ff;
    }

    .btn-save-meeting {
      background: linear-gradient(135deg, #4f46e5, #6366f1);
      color: #fff;
      border: none;
      display: inline-flex;
      align-items: center;
    }
    .btn-save-meeting:hover:not(:disabled) {
      background: linear-gradient(135deg, #4338ca, #4f46e5);
    }
    .btn-save-meeting:disabled { opacity: 0.6; cursor: not-allowed; }

    .meet-auto-pill {
      display: flex;
      align-items: center;
      gap: 6px;
      padding: 6px 10px;
      background: #eef2ff;
      border: 1px solid #c7d2fe;
      border-radius: var(--radius-sm);
      font-size: 12px;
      color: #3730a3;
      font-weight: 500;
    }
    .meet-dot {
      width: 7px;
      height: 7px;
      border-radius: 50%;
      background: #4f46e5;
      box-shadow: 0 0 0 2px rgba(79, 70, 229, 0.2);
    }

    .btn-close-composer {
      background: none;
      border: none;
      font-size: 20px;
      line-height: 1;
      color: var(--text-muted);
      cursor: pointer;
      padding: 2px 6px;
      border-radius: var(--radius-sm);
    }
    .btn-close-composer:hover {
      color: var(--text-primary);
      background: #f1f5f9;
    }

    .send-email-notice {
      display: flex;
      align-items: center;
      gap: 6px;
      padding: 7px 10px;
      background: #eff6ff;
      border: 1px solid #bfdbfe;
      border-radius: var(--radius-sm);
      color: #1e40af;
      font-size: 11.5px;
      margin-bottom: 10px;
    }

    .contact-email-select {
      font-size: 11px;
      padding: 2px 6px;
      border: 1px solid #bfdbfe;
      border-radius: 4px;
      background: #eff6ff;
      color: #1e40af;
      font-weight: 500;
      cursor: pointer;
      outline: none;
      max-width: 280px;
    }

    .recipient-input-box {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: 4px;
      min-height: 32px;
      padding: 3px 6px;
      background-color: var(--bg-surface);
      border: 1px solid var(--border);
      border-radius: var(--radius-sm);
      cursor: text;
      transition: border-color var(--transition);
    }
    .recipient-input-box:focus-within {
      border-color: var(--primary);
      box-shadow: 0 0 0 2px rgba(37, 99, 235, 0.1);
    }
    .recipient-chips-list {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: 4px;
      width: 100%;
    }
    .recipient-chip {
      display: inline-flex;
      align-items: center;
      gap: 4px;
      padding: 2px 7px;
      background: #eff6ff;
      border: 1px solid #bfdbfe;
      border-radius: 12px;
      font-size: 11.5px;
      color: #1e40af;
      font-weight: 500;
      max-width: 100%;
    }
    .recipient-chip--fixed {
      background: #f1f5f9;
      border-color: #cbd5e1;
      color: var(--text-primary);
    }
    .recipient-chip-text {
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }
    .recipient-chip-remove {
      background: none;
      border: none;
      color: #3b82f6;
      cursor: pointer;
      font-size: 13px;
      line-height: 1;
      padding: 0 2px;
      border-radius: 50%;
      display: flex;
      align-items: center;
      justify-content: center;
    }
    .recipient-chip-remove:hover {
      color: var(--danger);
      background: rgba(239, 68, 68, 0.1);
    }
    .recipient-inline-input {
      flex: 1;
      min-width: 110px;
      border: none;
      outline: none;
      background: transparent;
      font-size: 12px;
      color: var(--text-primary);
      padding: 2px 4px;
    }

    .required-star {
      color: var(--danger);
    }

    .btn-send-email {
      background: linear-gradient(135deg, #2563eb, #3b82f6);
      color: #fff;
      border: none;
      display: inline-flex;
      align-items: center;
    }
    .btn-send-email:hover:not(:disabled) {
      background: linear-gradient(135deg, #1e40af, #1d4ed8);
    }
    .btn-send-email:disabled { opacity: 0.6; cursor: not-allowed; }

    .composer-body {
      padding: 18px;
      max-height: 80vh;
      overflow-y: auto;
    }

    .form-control-sm {
      padding: 6px 10px;
      font-size: 13px;
    }

    .readonly-input {
      background-color: #f8fafc !important;
      cursor: not-allowed;
      color: var(--text-primary);
    }

    /* Associated Records Section Styles */
    .assoc-section {
      background: #f8fafc;
      border: 1px solid var(--border);
      border-radius: var(--radius-sm);
      padding: 12px 14px;
    }
    .assoc-section-header {
      display: flex;
      align-items: center;
      justify-content: space-between;
      flex-wrap: wrap;
      gap: 8px;
      margin-bottom: 10px;
    }
    .assoc-title {
      font-size: 12px;
      font-weight: 600;
      color: var(--text-primary);
      text-transform: uppercase;
      letter-spacing: 0.03em;
    }
    .assoc-subtitle {
      font-size: 11px;
      color: var(--text-muted);
    }
    .assoc-chips-container {
      display: flex;
      flex-wrap: wrap;
      gap: 8px;
      align-items: center;
      margin-bottom: 10px;
    }
    .assoc-chip {
      display: inline-flex;
      align-items: center;
      gap: 6px;
      padding: 4px 10px;
      background: var(--bg-surface);
      border: 1px solid var(--border);
      border-radius: 20px;
      font-size: 12px;
      box-shadow: 0 1px 2px rgba(0,0,0,0.03);
    }
    .assoc-chip--company { border-color: #bfdbfe; background: #eff6ff; }
    .assoc-chip--contact { border-color: #fed7aa; background: #fff7ed; }
    .assoc-chip--deal { border-color: #bbf7d0; background: #f0fdf4; }

    .assoc-chip-check {
      color: #16a34a;
      font-weight: 700;
      font-size: 12px;
    }
    .assoc-chip-lock {
      display: inline-flex;
      align-items: center;
      color: #64748b;
    }
    .assoc-chip-type {
      font-size: 10px;
      font-weight: 700;
      text-transform: uppercase;
      padding: 1px 5px;
      border-radius: 3px;
      background: rgba(0,0,0,0.06);
      color: var(--text-secondary);
    }
    .assoc-chip-name {
      font-weight: 600;
      color: var(--text-primary);
    }
    .assoc-chip-remove {
      background: none;
      border: none;
      color: var(--text-muted);
      cursor: pointer;
      font-size: 14px;
      line-height: 1;
      padding: 0 2px;
      border-radius: 50%;
      display: flex;
      align-items: center;
      justify-content: center;
    }
    .assoc-chip-remove:hover {
      color: var(--danger);
      background: var(--danger-light);
    }

    .add-assoc-container {
      position: relative;
      margin-top: 4px;
    }
    .add-assoc-trigger-btn {
      color: var(--primary);
      font-size: 12px;
      font-weight: 600;
      padding: 4px 10px;
      border-radius: var(--radius-sm);
      display: inline-flex;
      align-items: center;
      gap: 5px;
      background: #f1f5f9;
      border: 1px dashed var(--border);
    }
    .add-assoc-trigger-btn:hover {
      background: #e2e8f0;
    }

    .assoc-picker-dropdown {
      background: var(--bg-surface);
      border: 1px solid var(--border);
      border-radius: var(--radius-sm);
      box-shadow: var(--shadow-md);
      max-width: 380px;
      width: 100%;
      overflow: hidden;
      margin-top: 6px;
    }
    .assoc-picker-header {
      display: flex;
      align-items: center;
      justify-content: space-between;
      padding: 8px 12px;
      background: #f1f5f9;
      border-bottom: 1px solid var(--border);
      font-size: 12px;
      font-weight: 600;
      color: var(--text-secondary);
    }
    .btn-close-picker {
      background: none;
      border: none;
      font-size: 14px;
      color: var(--text-muted);
      cursor: pointer;
    }
    .assoc-picker-list {
      max-height: 180px;
      overflow-y: auto;
      padding: 4px;
    }
    .assoc-picker-item {
      width: 100%;
      display: flex;
      align-items: center;
      gap: 8px;
      padding: 8px 10px;
      background: none;
      border: none;
      border-radius: 4px;
      text-align: left;
      cursor: pointer;
      transition: background var(--transition);
    }
    .assoc-picker-item:hover {
      background: #f1f5f9;
    }
    .assoc-picker-type-badge {
      font-size: 10px;
      font-weight: 700;
      padding: 2px 6px;
      border-radius: 3px;
      text-transform: uppercase;
    }
    .badge-company { background: #dbeafe; color: #1e40af; }
    .badge-contact { background: #ffedd5; color: #9a3412; }
    .badge-deal { background: #dcfce7; color: #166534; }

    .assoc-picker-name {
      flex: 1;
      font-size: 13px;
      font-weight: 500;
      color: var(--text-primary);
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }
    .assoc-picker-plus {
      color: var(--primary);
      flex-shrink: 0;
    }

    .composer-footer {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 12px;
      padding-top: 14px;
      border-top: 1px solid var(--border-light);
    }

    /* Formatting & Mention Toolbar */
    .composer-toolbar {
      display: flex;
      align-items: center;
      gap: 4px;
      padding: 6px 8px;
      background: #f8fafc;
      border: 1px solid var(--border);
      border-bottom: none;
      border-radius: var(--radius-sm) var(--radius-sm) 0 0;
    }
    .toolbar-group {
      display: flex;
      align-items: center;
      gap: 2px;
    }
    .toolbar-divider {
      width: 1px;
      height: 18px;
      background: #e2e8f0;
      margin: 0 4px;
    }
    .tool-btn {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      gap: 4px;
      padding: 4px 7px;
      background: transparent;
      border: 1px solid transparent;
      border-radius: 4px;
      font-size: 12px;
      color: var(--text-secondary);
      cursor: pointer;
      transition: all 0.15s ease;
    }
    .tool-btn:hover {
      background: #ffffff;
      border-color: #cbd5e1;
      color: var(--text-primary);
      box-shadow: 0 1px 2px rgba(0,0,0,0.05);
    }
    .tool-btn.mention-tool-btn {
      font-size: 11.5px;
      font-weight: 600;
      color: #2563eb;
      background: #eff6ff;
      border-color: #bfdbfe;
    }
    .tool-btn.mention-tool-btn:hover {
      background: #dbeafe;
      border-color: #93c5fd;
    }
    .tool-btn.contact-tool-btn {
      font-size: 11.5px;
      font-weight: 600;
      color: #16a34a;
      background: #f0fdf4;
      border-color: #bbf7d0;
    }
    .tool-btn.contact-tool-btn:hover {
      background: #dcfce7;
      border-color: #86efac;
    }
    .mention-sym {
      font-weight: 700;
      font-size: 13px;
    }

    /* Textarea container */
    .textarea-relative-container {
      position: relative;
    }
    .composer-textarea {
      border-top-left-radius: 0 !important;
      border-top-right-radius: 0 !important;
      min-height: 100px;
    }

    /* Mention Autocomplete Dropdown */
    .mention-autocomplete-dropdown {
      position: absolute;
      bottom: 100%;
      left: 8px;
      margin-bottom: 6px;
      width: 290px;
      background: #ffffff;
      border: 1px solid var(--border);
      border-radius: var(--radius-md);
      box-shadow: 0 10px 25px -5px rgba(0, 0, 0, 0.12), 0 8px 10px -6px rgba(0, 0, 0, 0.08);
      z-index: 100;
      overflow: hidden;
      animation: popoverFadeIn 0.15s ease;
    }
    @keyframes popoverFadeIn {
      from { opacity: 0; transform: translateY(4px); }
      to { opacity: 1; transform: translateY(0); }
    }
    .mention-dropdown-header {
      display: flex;
      justify-content: space-between;
      align-items: center;
      padding: 6px 10px;
      background: #f8fafc;
      border-bottom: 1px solid #f1f5f9;
      font-size: 11px;
      font-weight: 600;
      color: var(--text-secondary);
    }
    .mention-dropdown-tip {
      font-size: 10px;
      color: var(--text-muted);
      font-weight: 400;
    }
    .mention-dropdown-list {
      max-height: 200px;
      overflow-y: auto;
      padding: 4px 0;
    }
    .mention-dropdown-item {
      display: flex;
      align-items: center;
      gap: 8px;
      padding: 6px 10px;
      cursor: pointer;
      transition: background 0.15s;
    }
    .mention-dropdown-item:hover,
    .mention-dropdown-item.active {
      background: #eff6ff;
    }
    .mention-avatar {
      width: 24px;
      height: 24px;
      border-radius: 50%;
      display: flex;
      align-items: center;
      justify-content: center;
      font-size: 11px;
      font-weight: 700;
      flex-shrink: 0;
    }
    .avatar-user {
      background: #ede9fe;
      color: #7c3aed;
    }
    .avatar-contact {
      background: #dbeafe;
      color: #2563eb;
    }
    .mention-info {
      display: flex;
      flex-direction: column;
      flex: 1;
      overflow: hidden;
    }
    .mention-name {
      font-size: 12px;
      font-weight: 600;
      color: var(--text-primary);
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
    }
    .mention-sub {
      font-size: 11px;
      color: var(--text-muted);
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
    }
    .mention-badge {
      font-size: 10px;
      padding: 1px 5px;
      border-radius: 4px;
      font-weight: 600;
      text-transform: uppercase;
      letter-spacing: 0.02em;
    }
    .badge-user {
      background: #ede9fe;
      color: #7c3aed;
    }
    .badge-contact {
      background: #dbeafe;
      color: #2563eb;
    }

    /* Signature Selector Bar */
    .email-composer-sig-bar {
      display: flex;
      align-items: center;
      justify-content: space-between;
      margin-top: 6px;
      padding: 6px 10px;
      background: #f8fafc;
      border: 1px solid #e2e8f0;
      border-radius: 6px;
      font-size: 12px;
    }
    .sig-bar-left {
      display: flex;
      align-items: center;
      gap: 6px;
      color: var(--text-secondary, #475569);
    }
    .sig-bar-label {
      font-weight: 500;
    }
    .sig-select {
      font-size: 12px;
      padding: 3px 8px;
      border: 1px solid #cbd5e1;
      border-radius: 4px;
      background: #ffffff;
      color: var(--text-primary, #1e293b);
      outline: none;
      cursor: pointer;
    }
    .sig-select:focus {
      border-color: #2563eb;
    }
    .sig-bar-right {
      font-size: 11px;
      color: var(--text-muted, #94a3b8);
    }
    .sig-tip {
      font-style: italic;
    }
  `]
})
export class ActivityComposerComponent implements OnInit {
  @Input({ required: true }) entityType!: ObjectType;
  @Input({ required: true }) entityId!: string;
  @Input() entityDisplayName?: string;
  @Input() editActivity?: ActivityResponse;
  @Input() defaultType: ActivityType = 'NOTE';
  @Input() replyContext?: ReplyContext;

  @Output() saved = new EventEmitter<ActivityResponse>();
  @Output() cancelled = new EventEmitter<void>();

  @ViewChild('bodyTextarea') bodyTextareaRef?: ElementRef<HTMLTextAreaElement>;

  private api = inject(ActivityApiService);
  private meetingApi = inject(MeetingApiService);
  private communicationApi = inject(CommunicationApiService);
  private userSignatureApi = inject(UserSignatureApiService);
  private authService = inject(AuthService);
  private companyApi = inject(CompanyApiService);
  private contactApi = inject(ContactApiService);
  private dealApi = inject(DealApiService);
  private userApi = inject(UserApiService);
  private toast = inject(ToastService);
  private rbac = inject(RbacService);

  activeType = signal<ActivityType>('NOTE');
  submitting = signal(false);

  // Form Fields
  subject = '';
  body = '';

  // Meeting fields
  meetingStartTime = '';
  meetingEndTime = '';
  meetingLocationType: 'GOOGLE_MEET' | 'PHYSICAL' | 'PHONE' | 'OTHER' = 'GOOGLE_MEET';
  meetingLocation = '';
  meetingAttendees = signal<{ email: string; displayName?: string }[]>([]);
  manualMeetingAttendeeInput = '';
  meetingInternalNote = '';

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
    // Strip leading @ or + if present in query
    const q = rawQ.startsWith('@') || rawQ.startsWith('+') ? rawQ.substring(1).trim() : rawQ;
    const trigger = this.mentionTrigger();
    const result: MentionCandidate[] = [];
    const seenEmails = new Set<string>();

    // 1. Related & loaded contacts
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

    // 2. CRM Users / Team Members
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

    // 3. Custom / typed email candidate (e.g. @pardhesh@gmail.com or +pardhesh@gmail.com)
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

  // Call fields
  callDirection = 'OUTBOUND';
  callOutcome = 'Connected';
  callDurationMinutes?: number;

  // Task fields
  taskPriority = 'MEDIUM';
  taskStatus = 'OPEN';

  // Email fields
  toRecipients = signal<ToRecipientItem[]>([]);
  manualToInput = '';
  emailCc = '';
  emailBcc = '';
  emailHtmlBody = signal<string>('');
  userSignatures = signal<UserSignatureDto[]>([]);
  selectedSignatureId = signal<string>('');
  defaultSignature = signal<UserSignatureDto | null>(null);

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

  ngOnInit() {
    if (this.replyContext) {
      this.activeType.set('EMAIL');
    } else if (this.defaultType) {
      this.activeType.set(this.defaultType);
    }

    // Load active CRM users for @ mentions
    this.userApi.listActive().subscribe({
      next: (res) => {
        if (res.data) this.allUsers.set(res.data);
      }
    });

    // NOTE: contacts are no longer preloaded globally. Recipient/mention candidates are
    // scoped to the current record context (see loadAssociatedRecordsAndCandidates).

    this.initForm();
    this.loadAssociatedRecordsAndCandidates();
    this.loadUserSignatures();
  }

  initForm() {
    if (this.replyContext) {
      this.activeType.set('EMAIL');
      if (this.replyContext.emailTo) {
        const parts = this.replyContext.emailTo.split(',').map(s => s.trim()).filter(Boolean);
        const isFixed = (this.entityType === 'CONTACT');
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
      }
      this.subject = this.replyContext.subject || '';
      this.body = '';
      this.applyInitialEmailHtml();
    } else if (this.editActivity) {
      this.activeType.set(this.editActivity.activityType);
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
      if (this.editActivity.emailTo) {
        const parts = this.editActivity.emailTo.split(',').map(s => s.trim()).filter(Boolean);
        this.toRecipients.set(parts.map(p => {
          const pure = this.extractPureEmail(p) || p;
          return {
            email: pure,
            name: pure,
            isFixed: (this.entityType === 'CONTACT')
          };
        }));
      }
      this.emailCc = this.editActivity.emailCc || '';
      this.emailBcc = this.editActivity.emailBcc || '';

      // Populate meeting fields when editing a MEETING activity
      const editMeeting = this.editActivity.meeting as MeetingResponse | undefined;
      if (this.editActivity.activityType === 'MEETING' && editMeeting) {
        this.subject = editMeeting.title || this.editActivity.subject || '';
        // Internal note is stored in activity.body; calendar description is in meeting.description
        this.body = editMeeting.description || '';
        this.meetingInternalNote = this.editActivity.body || '';
        this.meetingLocation = editMeeting.location || '';
        this.meetingLocationType = (editMeeting.locationType as any) || 'PHYSICAL';
        // Convert ISO UTC times to local datetime-local format (YYYY-MM-DDTHH:mm)
        if (editMeeting.startTime) {
          const start = new Date(editMeeting.startTime);
          const pad = (n: number) => n.toString().padStart(2, '0');
          this.meetingStartTime = `${start.getFullYear()}-${pad(start.getMonth()+1)}-${pad(start.getDate())}T${pad(start.getHours())}:${pad(start.getMinutes())}`;
        }
        if (editMeeting.endTime) {
          const end = new Date(editMeeting.endTime);
          const pad = (n: number) => n.toString().padStart(2, '0');
          this.meetingEndTime = `${end.getFullYear()}-${pad(end.getMonth()+1)}-${pad(end.getDate())}T${pad(end.getHours())}:${pad(end.getMinutes())}`;
        }
        // Populate attendees: contact + user + external attendees
        const existingEmails = new Set<string>();
        const attendees: { email: string; displayName?: string }[] = [];
        [
          ...(editMeeting.crmContactAttendees || []),
          ...(editMeeting.crmUserAttendees || []),
          ...(editMeeting.unknownAttendees || [])
        ].forEach(a => {
          if (a.email && !existingEmails.has(a.email.toLowerCase())) {
            existingEmails.add(a.email.toLowerCase());
            attendees.push({ email: a.email, displayName: a.displayName || a.contactName || a.crmUserName || undefined });
          }
        });
        this.meetingAttendees.set(attendees);
        // Do NOT call initDefaultMeetingTimes() — times are already set from the meeting
        return;
      }
    } else {
      if (this.defaultType) {
        this.activeType.set(this.defaultType);
      }
    }
    this.initDefaultMeetingTimes();
  }

  private initDefaultMeetingTimes() {
    const now = new Date();
    const minutes = now.getMinutes();
    const roundedMinutes = minutes < 30 ? 30 : 60;
    const start = new Date(now);
    start.setMinutes(roundedMinutes, 0, 0);
    const end = new Date(start.getTime() + 30 * 60000);

    const pad = (n: number) => n.toString().padStart(2, '0');
    const formatDt = (d: Date) =>
      `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;

    this.meetingStartTime = formatDt(start);
    this.meetingEndTime = formatDt(end);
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

    // Load candidates and contacts for current entity context
    this.loadCandidatesForEntity(this.entityType, this.entityId, true);

    // If reply or editing, also load candidates for any other associated entities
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
              if (contact.email && this.entityType === 'CONTACT' && !this.editActivity && !this.replyContext) {
                this.toRecipients.set([{
                  email: contact.email,
                  name: name,
                  contactId: contact.id,
                  isFixed: true
                }]);
                this.meetingAttendees.set([{
                  email: contact.email,
                  displayName: name
                }]);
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

    // Enrich existing toRecipients if they match any loaded contact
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

    // Enrich existing meetingAttendees if they match any loaded contact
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

    // 1. Add to toRecipients if not already present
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

    // 2. Auto-add contact to selected associations if not already present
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

    // Reset select to default
    select.value = '';
  }

  removeToRecipient(item: ToRecipientItem) {
    if (item.isFixed || this.entityType === 'CONTACT') return;
    this.toRecipients.update(items => items.filter(r => r.email.toLowerCase() !== item.email.toLowerCase()));

    // 2-way sync: Remove from selectedAssociations if it was added from contact and not locked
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
    if (event.key === 'Enter' || event.key === ',') {
      event.preventDefault();
      this.addManualEmail();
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

  getAddButtonLabel(): string {
    switch (this.entityType) {
      case 'COMPANY': return '+ Add Contact or Deal';
      case 'CONTACT': return '+ Add Company or Deal';
      case 'DEAL': return '+ Add Company or Contact';
      default: return '+ Add Associated Record';
    }
  }

  toggleAddDropdown() { this.showAddDropdown.update(v => !v); }

  addAssociation(item: AssociatedRecordItem) {
    this.selectedAssociations.update(items => [...items, item]);
    this.showAddDropdown.set(false);

    // Fetch related candidates and contacts for the newly associated record
    this.loadCandidatesForEntity(item.objectType, item.recordId, false);

    // 2-way sync: If adding a CONTACT association during Email compose, auto-add to toRecipients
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

    // 2-way sync: If adding a CONTACT association during Meeting compose, auto-add to meetingAttendees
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

    // 2-way sync: If removing a CONTACT association, also remove from toRecipients (if not fixed)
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

      // Also remove from meetingAttendees
      this.meetingAttendees.update(attendees =>
        attendees.filter(a => {
          const contact = this.relatedContacts().find(c => c.id === item.recordId);
          if (contact && a.email.toLowerCase() === contact.email.toLowerCase()) return false;
          return true;
        })
      );
    }
  }

  onMeetingContactSelect(event: Event) {
    const select = event.target as HTMLSelectElement;
    const selectedEmail = select.value;
    if (!selectedEmail) return;

    const contact = this.relatedContacts().find(c => c.email.toLowerCase() === selectedEmail.toLowerCase());
    const pureEmail = this.extractPureEmail(selectedEmail) || selectedEmail.trim();

    if (!this.meetingAttendees().some(a => a.email.toLowerCase() === pureEmail.toLowerCase())) {
      this.meetingAttendees.update(items => [
        ...items,
        {
          email: pureEmail,
          displayName: contact ? contact.name : undefined
        }
      ]);
    }

    // Auto-associate contact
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

  removeMeetingAttendee(att: { email: string; displayName?: string }) {
    this.meetingAttendees.update(items => items.filter(a => a.email.toLowerCase() !== att.email.toLowerCase()));
  }

  onMeetingAttendeeBoxClick(event: MouseEvent) {
    const target = event.currentTarget as HTMLElement;
    const input = target.querySelector('input');
    if (input) {
      input.focus();
    }
  }

  onMeetingAttendeeKeydown(event: KeyboardEvent) {
    if (event.key === 'Enter' || event.key === ',') {
      event.preventDefault();
      this.addManualMeetingAttendee();
    }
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
  }

  selectType(type: ActivityType) {
    this.activeType.set(type);
    if (type === 'MEETING' && (!this.meetingStartTime || !this.meetingEndTime)) {
      this.initDefaultMeetingTimes();
    }
    if (type === 'EMAIL' && !this.emailHtmlBody()) {
      this.applyInitialEmailHtml();
    }
  }

  getSubjectPlaceholder(): string {
    switch (this.activeType()) {
      case 'NOTE': return 'Note Title / Subject (optional)';
      case 'CALL': return 'Call Subject (e.g. Follow-up demo call)';
      case 'TASK': return 'Task Title / Subject (required)';
      case 'MEETING': return 'Meeting Title / Summary (e.g. Product Demo & Discussion)';
      case 'EMAIL': return 'Email Subject (required)';
      default: return 'Subject';
    }
  }

  getBodyPlaceholder(): string {
    switch (this.activeType()) {
      case 'NOTE': return 'Write note details here... Use @ to mention team/contact or + to add';
      case 'CALL': return 'Call notes, key discussion points, or next steps...';
      case 'TASK': return 'Task description or instructions...';
      case 'MEETING': return 'Meeting agenda and description for Google Calendar... Use @ or + to mention/add attendees';
      case 'EMAIL': return 'Email body content... Use @ or + to mention/add recipients';
      default: return 'Details...';
    }
  }

  onBodyInput(event: Event) {
    const textarea = this.bodyTextareaRef?.nativeElement;
    if (!textarea) return;
    const cursorPos = textarea.selectionStart;
    const textBeforeCursor = textarea.value.substring(0, cursorPos);

    // Match trailing @name, @email@domain.com, +name, or +email@domain.com
    // The query can include @ for email addresses (e.g. @user@gmail.com or +user@gmail.com)
    const match = textBeforeCursor.match(/(?:^|\s)([@+])([a-zA-Z0-9._%+\-@]*)$/);
    if (match) {
      const triggerChar = match[1] as '@' | '+';
      const rawQuery = match[2] || '';
      // If user typed @someEmail@domain.com — the query is someEmail@domain.com
      // Strip leading @ or + if present in query
      const query = (rawQuery.startsWith('@') || rawQuery.startsWith('+')) ? rawQuery.substring(1) : rawQuery;
      this.mentionTrigger.set(triggerChar);
      this.mentionQuery.set(query);
      this.mentionStartPos = cursorPos - rawQuery.length - 1;
      this.mentionSelectedIndex.set(0);
      this.showMentionPopup.set(true);
    } else {
      this.showMentionPopup.set(false);
    }
  }

  onBodyKeydown(event: KeyboardEvent) {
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
          this.selectMention(candidate);
        }
        return;
      } else if (event.key === 'Escape') {
        event.preventDefault();
        this.showMentionPopup.set(false);
        return;
      }
    }

    // Keyboard formatting shortcuts
    if ((event.ctrlKey || event.metaKey) && !event.shiftKey && !event.altKey) {
      if (event.key.toLowerCase() === 'b') {
        event.preventDefault();
        this.applyFormat('bold');
      } else if (event.key.toLowerCase() === 'i') {
        event.preventDefault();
        this.applyFormat('italic');
      } else if (event.key.toLowerCase() === 'u') {
        event.preventDefault();
        this.applyFormat('underline');
      } else if (event.key.toLowerCase() === 'k') {
        event.preventDefault();
        this.applyFormat('link');
      }
    }
  }

  selectMention(candidate: MentionCandidate, event?: MouseEvent) {
    if (event) {
      event.preventDefault();
      event.stopPropagation();
    }
    const textarea = this.bodyTextareaRef?.nativeElement;
    const trigger = this.mentionTrigger();
    
    // Choose clean mention label
    const displayLabel = candidate.email && (!candidate.name || candidate.name === candidate.email || candidate.name.includes('@'))
      ? candidate.email
      : candidate.name;
    const mentionText = `${trigger}${displayLabel} `;

    if (textarea) {
      const cursorPos = textarea.selectionStart;
      const textBefore = textarea.value.substring(0, this.mentionStartPos);
      const textAfter = textarea.value.substring(cursorPos);
      this.body = textBefore + mentionText + textAfter;

      setTimeout(() => {
        textarea.focus();
        const newPos = this.mentionStartPos + mentionText.length;
        textarea.setSelectionRange(newPos, newPos);
      }, 0);
    } else {
      this.body = (this.body || '') + mentionText;
    }

    this.showMentionPopup.set(false);

    // If candidate has an email or name that is an email, auto-add to To/CC/Attendees and Associations based on activeType
    const effectiveEmail = candidate.email || (candidate.name.includes('@') ? this.extractPureEmail(candidate.name) : null);
    if (effectiveEmail) {
      const pure = this.extractPureEmail(effectiveEmail) || effectiveEmail;

      if (this.activeType() === 'EMAIL') {
        if (candidate.type === 'USER') {
          // For user mentions, append to CC if not already present
          if (!this.emailCc.toLowerCase().includes(pure.toLowerCase())) {
            this.emailCc = this.emailCc ? `${this.emailCc}, ${pure}` : pure;
            this.toast.info(`Added team member ${candidate.name} to CC`);
          }
        } else {
          // Contact or external email -> add to To recipients
          if (!this.toRecipients().some(r => r.email.toLowerCase() === pure.toLowerCase())) {
            this.toRecipients.update(items => [
              ...items,
              {
                email: pure,
                name: candidate.name !== pure ? candidate.name : pure,
                contactId: candidate.id.startsWith('custom-') ? undefined : candidate.id,
                isFixed: false
              }
            ]);
            this.toast.info(`Added ${candidate.name} to recipients`);
          }
        }
      } else if (this.activeType() === 'MEETING') {
        // Auto-add to meeting attendees when mentioning someone in meeting body
        if (!this.meetingAttendees().some(a => a.email.toLowerCase() === pure.toLowerCase())) {
          this.meetingAttendees.update(items => [
            ...items,
            { email: pure, displayName: candidate.name !== pure ? candidate.name : undefined }
          ]);
          this.toast.info(`Added ${candidate.name} as meeting attendee`);
        }
      }

      // Auto-associate if contact (applies to all tabs)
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

  triggerMention(trigger: '@' | '+') {
    const textarea = this.bodyTextareaRef?.nativeElement;
    if (!textarea) return;
    textarea.focus();
    const start = textarea.selectionStart;
    const end = textarea.selectionEnd;
    const val = textarea.value;

    const prefix = (start > 0 && val[start - 1] !== ' ' && val[start - 1] !== '\n') ? ' ' : '';
    const insertion = `${prefix}${trigger}`;
    this.body = val.substring(0, start) + insertion + val.substring(end);
    this.mentionStartPos = start + prefix.length;
    this.mentionTrigger.set(trigger);
    this.mentionQuery.set('');
    this.mentionSelectedIndex.set(0);
    this.showMentionPopup.set(true);

    setTimeout(() => {
      textarea.focus();
      const pos = start + insertion.length;
      textarea.setSelectionRange(pos, pos);
    }, 0);
  }

  applyFormat(type: 'bold' | 'italic' | 'underline' | 'bullet' | 'number' | 'link') {
    const textarea = this.bodyTextareaRef?.nativeElement;
    if (!textarea) return;
    textarea.focus();
    const start = textarea.selectionStart;
    const end = textarea.selectionEnd;
    const selectedText = textarea.value.substring(start, end);
    const val = textarea.value;

    let replacement = '';
    let cursorOffset = 0;

    switch (type) {
      case 'bold':
        replacement = `**${selectedText || 'bold text'}**`;
        cursorOffset = selectedText ? replacement.length : 2;
        break;
      case 'italic':
        replacement = `*${selectedText || 'italic text'}*`;
        cursorOffset = selectedText ? replacement.length : 1;
        break;
      case 'underline':
        replacement = `<u>${selectedText || 'underlined text'}</u>`;
        cursorOffset = selectedText ? replacement.length : 3;
        break;
      case 'bullet':
        if (selectedText) {
          replacement = selectedText.split('\n').map(line => line.startsWith('• ') ? line : `• ${line}`).join('\n');
        } else {
          replacement = '\n• ';
        }
        cursorOffset = replacement.length;
        break;
      case 'number':
        if (selectedText) {
          replacement = selectedText.split('\n').map((line, idx) => `${idx + 1}. ${line.replace(/^\d+\.\s*/, '')}`).join('\n');
        } else {
          replacement = '\n1. ';
        }
        cursorOffset = replacement.length;
        break;
      case 'link':
        const url = prompt('Enter URL for the link:', 'https://');
        if (!url) return;
        const linkText = selectedText || prompt('Enter link text:', url) || url;
        replacement = `[${linkText}](${url})`;
        cursorOffset = replacement.length;
        break;
    }

    this.body = val.substring(0, start) + replacement + val.substring(end);
    setTimeout(() => {
      textarea.focus();
      const newPos = start + cursorOffset;
      textarea.setSelectionRange(newPos, newPos);
    }, 0);
  }

  generateRichHtmlFromBody(rawText: string): string {
    if (!rawText) return '';
    let html = rawText;

    // 1. Escape basic HTML entities to prevent malformed tags
    html = html
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;');

    // Restore explicit <u> tags allowed by composer
    html = html.replace(/&lt;u&gt;(.*?)&lt;\/u&gt;/gi, '<u>$1</u>');

    // 2. Bold **text** -> <strong>text</strong>
    html = html.replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>');

    // 3. Italic *text* -> <em>text</em>
    html = html.replace(/(?:^|[^*])\*([^*]+)\*(?:[^*]|$)/g, (match, p1) => {
      return match.replace(`*${p1}*`, `<em>${p1}</em>`);
    });

    // 4. Markdown links [text](url) -> <a href="url">text</a>
    html = html.replace(/\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)/g, '<a href="$2" style="color:#2563eb;text-decoration:underline;">$1</a>');

    // 5. Replace @mentions with stylized mention chips / email links
    html = html.replace(/(?:^|\s)@([a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,})/g, (match, email) => {
      return ` <a href="mailto:${email}" style="display:inline-block;padding:2px 8px;border-radius:12px;background-color:#eff6ff;color:#1d4ed8;font-weight:600;font-size:13px;text-decoration:none;border:1px solid #bfdbfe;">@${email}</a>`;
    });

    // 6. Replace +mentions with stylized mention chips / email links
    html = html.replace(/(?:^|\s)\+([a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,})/g, (match, email) => {
      return ` <a href="mailto:${email}" style="display:inline-block;padding:2px 8px;border-radius:12px;background-color:#f0fdf4;color:#15803d;font-weight:600;font-size:13px;text-decoration:none;border:1px solid #bbf7d0;">+${email}</a>`;
    });

    // 7. Named @mentions & +mentions: match @Name or +Name against known users and contacts
    const allKnown = [
      ...this.allUsers().map(u => ({ name: u.name || u.email, email: u.email, isUser: true })),
      ...this.relatedContacts().map(c => ({ name: c.name, email: c.email, isUser: false }))
    ];

    for (const person of allKnown) {
      if (!person.name) continue;
      const escapedName = person.name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      const mailLink = person.email ? `mailto:${person.email}` : '#';

      const atRegex = new RegExp(`(?:^|\\s)@(${escapedName})(?=\\s|$|[.,!?])`, 'g');
      html = html.replace(atRegex, () => {
        return ` <a href="${mailLink}" style="display:inline-block;padding:2px 8px;border-radius:12px;background-color:#eff6ff;color:#1d4ed8;font-weight:600;font-size:13px;text-decoration:none;border:1px solid #bfdbfe;">@${person.name}</a>`;
      });

      const plusRegex = new RegExp(`(?:^|\\s)\\+(${escapedName})(?=\\s|$|[.,!?])`, 'g');
      html = html.replace(plusRegex, () => {
        return ` <a href="${mailLink}" style="display:inline-block;padding:2px 8px;border-radius:12px;background-color:#f0fdf4;color:#15803d;font-weight:600;font-size:13px;text-decoration:none;border:1px solid #bbf7d0;">+${person.name}</a>`;
      });
    }

    // 8. Handle bullet points
    const lines = html.split('\n');
    const processedLines: string[] = [];
    let inUl = false;

    for (const line of lines) {
      const trimmed = line.trim();
      if (trimmed.startsWith('• ') || trimmed.startsWith('- ')) {
        if (!inUl) {
          processedLines.push('<ul style="margin:8px 0;padding-left:20px;">');
          inUl = true;
        }
        processedLines.push(`<li>${trimmed.substring(2)}</li>`);
      } else {
        if (inUl) {
          processedLines.push('</ul>');
          inUl = false;
        }
        processedLines.push(line);
      }
    }
    if (inUl) {
      processedLines.push('</ul>');
    }

    html = processedLines.join('\n');

    // 9. Convert newlines to paragraphs or line breaks
    return html
      .split('\n\n')
      .map(para => para.trim())
      .filter(Boolean)
      .map(para => {
        if (para.startsWith('<ul') || para.startsWith('<ol')) return para;
        return `<p style="margin:0 0 12px 0;line-height:1.6;font-family:Roboto,Helvetica,Arial,sans-serif;font-size:14px;color:#1f2937;">${para.replace(/\n/g, '<br/>')}</p>`;
      })
      .join('');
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
      error: (e) => {
        console.debug('Could not load user signatures:', e);
      }
    });
  }

  applyInitialEmailHtml() {
    const def = this.defaultSignature();
    const sigHtml = def?.htmlContent
      ? `<br><div class="crm-signature">${def.htmlContent}</div>`
      : '';
    const quoteHtml = this.replyContext?.bodyQuote || '';
    this.emailHtmlBody.set(`<p><br></p>${sigHtml}${quoteHtml}`);
  }

  onSignatureSelectChange(sigId: string) {
    this.selectedSignatureId.set(sigId);
    let currentHtml = this.emailHtmlBody() || '<p><br></p>';
    const sig = this.userSignatures().find(s => s.id === sigId);
    const newSigHtml = sig ? `<div class="crm-signature">${sig.htmlContent}</div>` : '';

    if (currentHtml.includes('class="crm-signature"')) {
      // Replace existing signature
      currentHtml = currentHtml.replace(/<div class="crm-signature">[\s\S]*?<\/div>/i, newSigHtml);
      this.emailHtmlBody.set(currentHtml);
    } else if (newSigHtml) {
      if (currentHtml.includes('class="gmail_quote"')) {
        const parts = currentHtml.split('<div class="gmail_quote"');
        const updated = `${parts[0]}<br>${newSigHtml}<div class="gmail_quote"${parts.slice(1).join('<div class="gmail_quote"')}`;
        this.emailHtmlBody.set(updated);
      } else {
        this.emailHtmlBody.set(`${currentHtml}<br>${newSigHtml}`);
      }
    }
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
    if (this.activeType() === 'MEETING') {
      return !!this.subject.trim() && !!this.meetingStartTime && !!this.meetingEndTime;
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

      // Auto-associate contact if known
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

  onSubmit() {
    this.syncBodyMentions();
    if (!this.isValid()) return;

    // Send Email via Gmail API
    if (this.activeType() === 'EMAIL' && !this.editActivity) {
      this.submitSendEmail();
      return;
    }

    // Schedule Meeting in CRM & Google Calendar
    if (this.activeType() === 'MEETING' && !this.editActivity) {
      this.submitMeeting();
      return;
    }

    // Update existing Meeting in CRM & Google Calendar
    if (this.activeType() === 'MEETING' && this.editActivity) {
      this.submitEditMeeting();
      return;
    }

    // Create / Update Note, Call, Task
    this.submitActivity();
  }

  /** Update existing Meeting in CRM and push changes to Google Calendar */
  private async submitEditMeeting() {
    this.addManualMeetingAttendee();
    this.syncBodyMentions();
    this.submitting.set(true);

    const meetingRecord = this.editActivity!.meeting as MeetingResponse | undefined;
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
      // Fallback: no linked meeting record; just update the Activity
      this.submitActivity();
      return;
    }

    let startIso: string | undefined;
    let endIso: string | undefined;
    try {
      if (this.meetingStartTime) startIso = new Date(this.meetingStartTime).toISOString();
      if (this.meetingEndTime) endIso = new Date(this.meetingEndTime).toISOString();
    } catch { /* ignore parse errors */ }

    let googleAccessToken: string | undefined;
    try {
      googleAccessToken = await this.authService.getGoogleAccessToken();
    } catch {
      const cached = this.authService.getCachedGoogleToken();
      if (cached) googleAccessToken = cached;
    }

    const attendeesReq = this.meetingAttendees()
      .filter(a => !!a.email && a.email.trim().includes('@'))
      .map(a => ({
        email: a.email.trim(),
        displayName: a.displayName?.trim() || undefined,
        attendeeType: 'REQUIRED' as const
      }));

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
        // Fetch fresh activity to emit updated version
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
        this.toast.error(err.error?.message || 'Failed to update meeting');
      }
    });
  }


  /** Schedule Meeting in CRM and push to Google Calendar */
  private async submitMeeting() {
    this.addManualMeetingAttendee();
    this.syncBodyMentions();
    this.submitting.set(true);

    if (!this.meetingStartTime || !this.meetingEndTime) {
      this.initDefaultMeetingTimes();
    }

    let startIso: string;
    let endIso: string;
    try {
      startIso = new Date(this.meetingStartTime).toISOString();
      endIso = new Date(this.meetingEndTime).toISOString();
    } catch {
      this.initDefaultMeetingTimes();
      startIso = new Date(this.meetingStartTime).toISOString();
      endIso = new Date(this.meetingEndTime).toISOString();
    }

    // Obtain Google OAuth token — use cached token if fresh, otherwise get a new one.
    // This is required so the backend can push the event to Google Calendar.
    let googleAccessToken: string | undefined;
    try {
      googleAccessToken = await this.authService.getGoogleAccessToken();
    } catch (tokenErr) {
      // User cancelled the Google sign-in popup or token unavailable.
      // Gracefully continue — backend will attempt fallback from stored user_oauth_tokens.
      const cachedToken = (this.authService as any).cachedGoogleToken as string | null;
      if (cachedToken) {
        googleAccessToken = cachedToken;
      }
      console.warn('[Meeting] Could not obtain Google access token; meeting will be saved in CRM only.', tokenErr);
    }

    const calendarWillSync = !!googleAccessToken;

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

  /** Send Email flow: obtain Gmail OAuth token, then call communications endpoint */
  private async submitSendEmail() {
    this.addManualEmail();
    this.syncBodyMentions();
    this.submitting.set(true);

    let googleAccessToken: string;
    try {
      googleAccessToken = await this.authService.getGmailAccessToken();
    } catch (err: unknown) {
      this.submitting.set(false);
      const msg = err instanceof Error ? err.message : 'Gmail authorisation failed.';
      this.toast.error(msg);
      return;
    }

    const associationRefs = this.selectedAssociations().map(item => ({
      objectType: item.objectType,
      recordId: item.recordId,
      associationType: `ACTIVITY_TO_${item.objectType}`
    }));

    // Clean multi-TO emails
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

    const richHtml = this.emailHtmlBody().trim() || this.generateRichHtmlFromBody(this.body.trim());
    const plainFallback = this.convertHtmlToPlainText(richHtml) || this.body.trim();

    const req: SendEmailRequest = {
      googleAccessToken,
      to: cleanTo,
      cc: cleanCc,
      bcc: cleanBcc,
      subject: this.subject.trim(),
      body: plainFallback,
      bodyHtml: richHtml,
      associations: associationRefs,
      replyToGmailMessageId: this.replyContext?.replyToGmailMessageId,
      replyToGmailThreadId: this.replyContext?.gmailThreadId
    };

    this.communicationApi.sendEmail(req).subscribe({
      next: (res) => {
        this.toast.success('Email sent successfully');
        this.submitting.set(false);
        this.saved.emit(res.data.activity);
        // Setup Gmail watch in the background if not already active
        this.communicationApi.setupGmailWatch(googleAccessToken).subscribe({
          error: (e) => console.debug('Gmail watch setup notice:', e)
        });
      },
      error: (err) => {
        this.submitting.set(false);
        this.toast.error(err.error?.error?.message || err.error?.message || 'Failed to send email');
      }
    });
  }

  /** Save activity (Note / Call / Task / Edit) */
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

    if (this.editActivity) {
      const updateReq: ActivityUpdateRequest = {
        subject: this.subject.trim() || undefined,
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
      const createReq: ActivityCreateRequest = {
        activityType: this.activeType(),
        subject: this.subject.trim() || undefined,
        body: this.body.trim() || undefined,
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
