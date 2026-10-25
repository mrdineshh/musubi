import { Component, OnInit, inject, signal } from '@angular/core';
import { CommonModule, DecimalPipe, PercentPipe } from '@angular/common';
import { ActivatedRoute, Router, RouterModule } from '@angular/router';
import { HttpErrorResponse } from '@angular/common/http';
import { CampaignApiService } from '../../core/services/api/campaign-api.service';
import { GoogleConnectionService } from '../../core/services/google-connection.service';
import { UserApiService, UserDto } from '../../core/services/api/user-api.service';
import {
  AudienceMember,
  CAMPAIGN_STATUS_LABELS,
  CampaignAnalytics,
  EXIT_REASON_LABELS,
  JourneyDefinition,
  JourneyView,
  Campaign,
  CampaignEmail,
  CampaignEmailRequest,
  CampaignRequest,
  CampaignStatus,
  SendingStatus,
  campaignStatusBadgeClass
} from './models/campaign.model';
import { CampaignFormComponent } from './components/campaign-form/campaign-form.component';
import { CampaignEmailFormComponent } from './components/campaign-email-form/campaign-email-form.component';
import { CampaignJourneyEditorComponent } from './components/campaign-journey-editor/campaign-journey-editor.component';
import { CampaignAudiencePickerComponent } from './components/campaign-audience-picker/campaign-audience-picker.component';
import { ToastService } from '../../core/services/toast.service';
import { ConfirmationDialogComponent } from '../../shared/components/confirmation-dialog/confirmation-dialog.component';
import { PaginationComponent } from '../../shared/components/pagination/pagination.component';
import { CrmDatePipe } from '../../shared/pipes/crm-date.pipe';

type CampaignTab = 'overview' | 'audience' | 'emails' | 'journey' | 'analytics';

@Component({
  selector: 'crm-campaign-detail-page',
  standalone: true,
  imports: [
    CommonModule,
    RouterModule,
    CrmDatePipe,
    DecimalPipe,
    PercentPipe,
    CampaignFormComponent,
    CampaignEmailFormComponent,
    CampaignAudiencePickerComponent,
    CampaignJourneyEditorComponent,
    ConfirmationDialogComponent,
    PaginationComponent
  ],
  template: `
    <div class="workspace-page-container">
      <div class="workspace-top-bar">
        <div class="workspace-breadcrumbs">
          <a routerLink="/campaigns" class="breadcrumb-back-link">
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><polyline points="15 18 9 12 15 6"></polyline></svg>
            Campaigns
          </a>
          <span class="breadcrumb-separator">›</span>
          <span class="breadcrumb-current">{{ campaign()?.name || 'Loading...' }}</span>
        </div>

        <div class="workspace-actions" *ngIf="campaign() as c">
          <button class="btn btn-primary btn-sm" *ngIf="c.canEdit && (c.status === 'DRAFT' || c.status === 'PAUSED')"
                  [disabled]="!sendingStatus()?.enabled || googleBroken()"
                  [title]="!sendingStatus()?.enabled ? 'Email sending is not enabled yet' : (googleBroken() ? 'Reconnect Google first' : 'Start sending this campaign')"
                  (click)="setStatus('ACTIVE')">
            {{ c.status === 'PAUSED' ? 'Resume' : 'Activate' }}
          </button>
          <button class="btn btn-secondary btn-sm" *ngIf="c.canEdit && c.status === 'ACTIVE'" (click)="setStatus('PAUSED')">Pause</button>
          <button class="btn btn-secondary btn-sm" *ngIf="c.canEdit && (c.status === 'ACTIVE' || c.status === 'PAUSED')" (click)="setStatus('COMPLETED')">Mark Completed</button>
          <button class="btn btn-secondary btn-sm" *ngIf="c.canEdit && canMoveTo(c, 'ARCHIVED')" (click)="setStatus('ARCHIVED')">Archive</button>
          <button class="btn btn-secondary btn-sm" *ngIf="c.canEdit && c.status === 'ARCHIVED'" (click)="setStatus('DRAFT')">Restore to Draft</button>
          <button class="btn btn-secondary btn-sm" *ngIf="c.canEdit && editable(c)" (click)="showEditModal.set(true)">Edit</button>
          <button class="btn btn-ghost btn-sm btn-delete-record" *ngIf="c.canDelete" (click)="showDeleteConfirm.set(true)">Delete</button>
        </div>
      </div>

      <div *ngIf="loadError()" class="state-container">
        <h3 class="state-title">Could not load this campaign</h3>
        <p class="state-text">It may have been deleted, or you may not have access.</p>
        <a routerLink="/campaigns" class="btn btn-secondary btn-sm">Back to campaigns</a>
      </div>

      <div *ngIf="campaign() as c" class="campaign-workspace">
        <div class="google-warning" *ngIf="googleBroken()">
          <strong>Your Google connection needs attention.</strong>
          {{ google.status()?.reauthRequired ? google.attentionMessage() : (sendingStatus()?.googleProblem || 'Google is not connected.') }}
          Campaign emails are held until you reconnect.
          <button class="google-warning-btn" (click)="google.connect()" [disabled]="google.connecting()">
            {{ google.connecting() ? 'Opening Google…' : 'Reconnect Google' }}
          </button>
        </div>

        <div class="campaign-header">
          <h2 class="campaign-title">{{ c.name }}</h2>
          <span class="status-badge" [ngClass]="badgeClass(c.status)">{{ statusLabels[c.status] }}</span>
          <span class="campaign-owner">Owner: {{ c.ownerName }}</span>
        </div>

        <div class="tab-bar" role="tablist">
          <button *ngFor="let t of tabs" role="tab" class="tab-btn" [class.tab-btn--active]="tab() === t.key"
                  (click)="selectTab(t.key)">
            {{ t.label }}
            <span class="tab-count" *ngIf="t.key === 'audience'">{{ c.contactCount }}</span>
            <span class="tab-count" *ngIf="t.key === 'emails'">{{ c.emailCount }}</span>
          </button>
        </div>

        <!-- ── Overview ─────────────────────────────────────────────────────── -->
        <div *ngIf="tab() === 'overview'" class="tab-panel overview-grid">
          <div class="info-card">
            <div class="info-card-header"><h3 class="info-card-title">Campaign Information</h3></div>
            <div class="property-rows-list">
              <div class="property-row"><span class="prop-label">Status</span>
                <span class="prop-value"><span class="status-badge" [ngClass]="badgeClass(c.status)">{{ statusLabels[c.status] }}</span></span></div>
              <div class="property-row"><span class="prop-label">Owner</span><span class="prop-value font-medium">{{ c.ownerName }}</span></div>
              <div class="property-row"><span class="prop-label">Goal</span><span class="prop-value">{{ c.goal || '—' }}</span></div>
              <div class="property-row"><span class="prop-label">Start Date</span><span class="prop-value">{{ c.startDate ? (c.startDate | crmDate) : '—' }}</span></div>
              <div class="property-row"><span class="prop-label">End Date</span><span class="prop-value">{{ c.endDate ? (c.endDate | crmDate) : '—' }}</span></div>
              <div class="property-row" *ngIf="c.description"><span class="prop-label">Description</span><span class="prop-value description-text">{{ c.description }}</span></div>
              <div class="property-row"><span class="prop-label">Created</span><span class="prop-value">{{ c.createdAt | crmDate }}</span></div>
              <div class="property-row"><span class="prop-label">Last Updated</span><span class="prop-value">{{ c.updatedAt | crmDate:'datetime' }}</span></div>
            </div>
          </div>

          <div class="overview-side">
            <div class="info-card">
              <div class="info-card-header"><h3 class="info-card-title">Setup</h3></div>
              <ul class="checklist">
                <li [class.done]="c.contactCount > 0">
                  <span class="check-mark">{{ c.contactCount > 0 ? '✓' : '○' }}</span>
                  Audience: {{ c.contactCount | number }} contact{{ c.contactCount === 1 ? '' : 's' }}
                  <button class="link-btn" (click)="selectTab('audience')">{{ c.contactCount > 0 ? 'View' : 'Add contacts' }}</button>
                </li>
                <li [class.done]="c.emailCount > 0">
                  <span class="check-mark">{{ c.emailCount > 0 ? '✓' : '○' }}</span>
                  Emails: {{ c.emailCount | number }}
                  <button class="link-btn" (click)="selectTab('emails')">{{ c.emailCount > 0 ? 'View' : 'Create an email' }}</button>
                </li>
                <li [class.done]="c.journeySteps > 0">
                  <span class="check-mark">{{ c.journeySteps > 0 ? '✓' : '○' }}</span>
                  Journey: {{ c.journeySteps > 0 ? c.journeySteps + ' steps' : 'not built (optional)' }}
                  <button class="link-btn" (click)="selectTab('journey')">{{ c.journeySteps > 0 ? 'View' : 'Build' }}</button>
                </li>
              </ul>
            </div>

            <div class="info-card">
              <div class="info-card-header"><h3 class="info-card-title">Performance</h3></div>
              <div class="metric-grid">
                <div class="metric"><span class="metric-label">Audience</span><span class="metric-value">{{ c.contactCount | number }}</span></div>
                <div class="metric"><span class="metric-label">Emails</span><span class="metric-value">{{ c.emailCount | number }}</span></div>
                <div class="metric"><span class="metric-label">Open rate</span><span class="metric-value">{{ c.openRate === null ? '—' : (c.openRate | percent:'1.0-1') }}</span></div>
                <div class="metric"><span class="metric-label">Click rate</span><span class="metric-value">{{ c.clickRate === null ? '—' : (c.clickRate | percent:'1.0-1') }}</span></div>
                <div class="metric"><span class="metric-label">Replies</span><span class="metric-value">{{ c.replyCount === null ? '—' : c.replyCount }}</span></div>
              </div>
              <p class="muted note">Engagement figures appear once the campaign starts sending.</p>
            </div>
          </div>
        </div>

        <!-- ── Audience ─────────────────────────────────────────────────────── -->
        <div *ngIf="tab() === 'audience'" class="tab-panel">
          <div class="panel-toolbar">
            <h3 class="panel-title">Audience ({{ audienceTotal() | number }})</h3>
            <button class="btn btn-primary btn-sm" *ngIf="c.canEdit && editable(c)" (click)="showPicker.set(true)">+ Add Contacts</button>
          </div>
          <div class="table-wrapper">
            <table class="crm-table">
              <thead>
                <tr><th>Contact</th><th>Email</th><th>Company</th><th>Lifecycle</th><th>Added</th><th class="col-actions"></th></tr>
              </thead>
              <tbody>
                <tr *ngFor="let m of audience()">
                  <td>
                    <ng-container *ngIf="!m.restricted; else restricted">
                      <a [routerLink]="['/contacts', m.contactId]" class="row-link">{{ m.name }}</a>
                    </ng-container>
                    <ng-template #restricted><span class="muted">Restricted contact</span></ng-template>
                    <span class="tag tag--warn" *ngIf="m.unsubscribed" title="Will not receive campaign emails">Unsubscribed</span>
                  </td>
                  <td>{{ m.email || '—' }}</td>
                  <td>{{ m.companyName || '—' }}</td>
                  <td>{{ m.lifecycleStage || '—' }}</td>
                  <td>{{ m.addedAt | crmDate }}</td>
                  <td class="col-actions">
                    <button class="btn-icon btn-delete" *ngIf="c.canEdit && editable(c)" (click)="removeContact(m)" title="Remove from campaign">✕</button>
                  </td>
                </tr>
                <tr *ngIf="!audienceLoading() && audience().length === 0">
                  <td colspan="6" class="empty-cell">No contacts in this campaign yet.</td>
                </tr>
                <tr *ngIf="audienceLoading()"><td colspan="6" class="empty-cell">Loading…</td></tr>
              </tbody>
            </table>
          </div>
          <crm-pagination [page]="audiencePage()" [size]="audienceSize" [totalElements]="audienceTotal()"
                          [totalPages]="audienceTotalPages()" (pageChange)="loadAudience($event)"></crm-pagination>
        </div>

        <!-- ── Emails ───────────────────────────────────────────────────────── -->
        <div *ngIf="tab() === 'emails'" class="tab-panel">
          <div class="panel-toolbar">
            <h3 class="panel-title">Emails ({{ emails().length }})</h3>
            <button class="btn btn-primary btn-sm" *ngIf="c.canEdit && editable(c)" (click)="openEmailForm(null)">+ Add Email</button>
          </div>
          <div class="email-list">
            <div *ngFor="let e of emails(); let i = index" class="email-card">
              <div class="email-card-main">
                <div class="email-card-title">{{ i + 1 }}. {{ e.name }}</div>
                <div class="email-card-subject">{{ e.subject }}</div>
                <div class="muted">From: {{ e.senderName || c.ownerName }} · Updated {{ e.updatedAt | crmDate:'datetime' }}</div>
                <div class="send-stats" *ngIf="e.queued + e.sent + e.failed + e.skipped > 0">
                  <span class="tag" *ngIf="e.sent">{{ e.sent | number }} sent</span>
                  <span class="tag tag--info" *ngIf="e.queued">{{ e.queued | number }} waiting</span>
                  <span class="tag tag--warn" *ngIf="e.skipped">{{ e.skipped | number }} skipped</span>
                  <span class="tag tag--bad" *ngIf="e.failed">{{ e.failed | number }} failed</span>
                </div>
              </div>
              <div class="email-card-actions">
                <button class="btn btn-primary btn-xs" *ngIf="c.canEdit && c.status === 'ACTIVE' && c.journeySteps === 0" (click)="emailToSend.set(e)">
                  {{ e.failed ? 'Send / Retry failed' : 'Send to audience' }}
                </button>
                <button class="btn btn-secondary btn-xs" (click)="previewEmail.set(e)">Preview</button>
                <button class="btn btn-secondary btn-xs" *ngIf="c.canEdit && editable(c)" (click)="openEmailForm(e)">Edit</button>
                <button class="btn btn-ghost btn-xs btn-delete-record" *ngIf="c.canEdit && editable(c)" (click)="emailToDelete.set(e)">Delete</button>
              </div>
            </div>
            <div *ngIf="!emailsLoading() && emails().length === 0" class="empty-cell">No emails yet. Add the emails this campaign will send.</div>
            <div *ngIf="emailsLoading()" class="empty-cell">Loading…</div>
          </div>
        </div>

        <!-- ── Journey ──────────────────────────────────────────────────────── -->
        <div *ngIf="tab() === 'journey'" class="tab-panel">
          <div class="approval-box" *ngIf="journeyView()?.senders?.length">
            <div class="approval-title">Sending approval</div>
            <p class="muted">The journey sends from each sender's own Gmail without anyone pressing Send, so every sender approves once.</p>
            <div *ngFor="let s of journeyView()!.senders" class="approval-row">
              <span>{{ s.name }}<ng-container *ngIf="s.me"> (you)</ng-container></span>
              <span class="tag tag--bad" *ngIf="!s.googleConnected" title="Their Google connection has expired or is missing">Google not connected</span>
              <span class="tag" *ngIf="s.approved">Approved</span>
              <ng-container *ngIf="!s.approved">
                <span class="tag tag--warn">Waiting</span>
                <button class="btn btn-primary btn-xs" *ngIf="s.me && c.canEdit" (click)="approveJourney()">Approve sending</button>
              </ng-container>
            </div>
          </div>

          <crm-campaign-journey-editor
            [journey]="journeyView()?.journey ?? null"
            [emails]="emails()"
            [editable]="!!journeyView()?.editable && c.canEdit"
            [saving]="submitting()"
            [progress]="analytics()?.journey ?? null"
            (save)="saveJourney($event)">
          </crm-campaign-journey-editor>
        </div>

        <!-- ── Analytics ────────────────────────────────────────────────────── -->
        <div *ngIf="tab() === 'analytics'" class="tab-panel">
          <div *ngIf="analyticsLoading()" class="empty-cell">Loading…</div>
          <ng-container *ngIf="analytics() as a">
            <div class="metric-grid metric-grid--wide">
              <div class="metric"><span class="metric-label">Audience</span><span class="metric-value">{{ a.audience | number }}</span></div>
              <div class="metric"><span class="metric-label">Emails sent</span><span class="metric-value">{{ a.sent | number }}</span>
                <span class="metric-sub" *ngIf="a.queued">{{ a.queued | number }} waiting</span></div>
              <div class="metric"><span class="metric-label">Opened</span><span class="metric-value">{{ a.opened | number }}</span>
                <span class="metric-sub">{{ a.openRate === null ? '—' : (a.openRate | percent:'1.0-1') }}</span></div>
              <div class="metric"><span class="metric-label">Clicked</span><span class="metric-value">{{ a.clicked | number }}</span>
                <span class="metric-sub">{{ a.clickRate === null ? '—' : (a.clickRate | percent:'1.0-1') }}</span></div>
              <div class="metric"><span class="metric-label">Replied</span><span class="metric-value">{{ a.replied | number }}</span>
                <span class="metric-sub">{{ a.replyRate === null ? '—' : (a.replyRate | percent:'1.0-1') }}</span></div>
              <div class="metric"><span class="metric-label">Unsubscribed</span><span class="metric-value">{{ a.unsubscribed | number }}</span></div>
              <div class="metric" *ngIf="a.failed"><span class="metric-label">Failed</span><span class="metric-value">{{ a.failed | number }}</span></div>
              <div class="metric" *ngIf="a.skipped"><span class="metric-label">Skipped</span><span class="metric-value">{{ a.skipped | number }}</span></div>
            </div>

            <ng-container *ngIf="a.journey as j">
              <h3 class="panel-title section-gap">Journey progress</h3>
              <div class="metric-grid metric-grid--wide">
                <div class="metric"><span class="metric-label">In progress</span><span class="metric-value">{{ j.active + j.pending | number }}</span></div>
                <div class="metric"><span class="metric-label">Finished</span><span class="metric-value">{{ j.completed | number }}</span></div>
                <div class="metric"><span class="metric-label">Left early</span><span class="metric-value">{{ j.exited | number }}</span></div>
              </div>
              <ul class="exit-list" *ngIf="exitReasonList(j.exitReasons).length">
                <li *ngFor="let r of exitReasonList(j.exitReasons)">{{ r.label }}: <strong>{{ r.count | number }}</strong></li>
              </ul>
              <div class="table-wrapper" *ngIf="journeyView()?.journey as def">
                <table class="crm-table">
                  <thead><tr><th>Step</th><th style="text-align:right">Reached</th><th style="text-align:right">On it now</th></tr></thead>
                  <tbody>
                    <tr *ngFor="let p of j.steps">
                      <td>{{ p.index + 1 }}. {{ stepLabel(def, p.index) }}</td>
                      <td style="text-align:right">{{ p.entered | number }}</td>
                      <td style="text-align:right">{{ p.here | number }}</td>
                    </tr>
                  </tbody>
                </table>
              </div>
            </ng-container>

            <h3 class="panel-title section-gap">By email</h3>
            <div class="table-wrapper">
              <table class="crm-table">
                <thead>
                  <tr><th>Email</th><th style="text-align:right">Sent</th><th style="text-align:right">Opened</th><th style="text-align:right">Clicked</th><th style="text-align:right">Replied</th><th style="text-align:right">Failed</th></tr>
                </thead>
                <tbody>
                  <tr *ngFor="let e of a.emails">
                    <td>{{ e.name }}</td>
                    <td style="text-align:right">{{ e.sent | number }}</td>
                    <td style="text-align:right">{{ e.opened | number }} <span class="muted">{{ e.openRate === null ? '' : '(' + (e.openRate | percent:'1.0-0') + ')' }}</span></td>
                    <td style="text-align:right">{{ e.clicked | number }} <span class="muted">{{ e.clickRate === null ? '' : '(' + (e.clickRate | percent:'1.0-0') + ')' }}</span></td>
                    <td style="text-align:right">{{ e.replied | number }}</td>
                    <td style="text-align:right">{{ e.failed | number }}</td>
                  </tr>
                  <tr *ngIf="a.emails.length === 0"><td colspan="6" class="empty-cell">No emails yet.</td></tr>
                </tbody>
              </table>
            </div>

            <ng-container *ngIf="a.topLinks.length">
              <h3 class="panel-title section-gap">Most clicked links</h3>
              <div class="table-wrapper">
                <table class="crm-table">
                  <thead><tr><th>Link</th><th style="text-align:right">People</th><th style="text-align:right">Clicks</th></tr></thead>
                  <tbody>
                    <tr *ngFor="let l of a.topLinks">
                      <td class="link-cell">{{ l.url }}</td>
                      <td style="text-align:right">{{ l.uniqueClicks | number }}</td>
                      <td style="text-align:right">{{ l.totalClicks | number }}</td>
                    </tr>
                  </tbody>
                </table>
              </div>
            </ng-container>

            <p class="muted note-block">
              Figures count people, not events. Opens are approximate: some mail apps load images in advance and others block
              them, and a click counts as an open. Bounces are not tracked yet, so there is no delivered figure.
            </p>
          </ng-container>
        </div>
      </div>
    </div>

    <!-- Edit Campaign -->
    <div *ngIf="showEditModal()" class="crm-modal-backdrop" (click)="showEditModal.set(false)">
      <div class="crm-modal-container crm-modal-container--md" (click)="$event.stopPropagation()">
        <div class="crm-modal-header">
          <div class="crm-modal-header-left"><div class="crm-modal-header-text"><h3 class="crm-modal-title">Edit Campaign</h3></div></div>
          <button type="button" class="crm-modal-close-btn" (click)="showEditModal.set(false)" aria-label="Close">✕</button>
        </div>
        <div class="crm-modal-body">
          <crm-campaign-form [initialData]="campaign()!" [isEditMode]="true" [submitting]="submitting()"
                             (save)="updateCampaign($event)" (cancel)="showEditModal.set(false)"></crm-campaign-form>
        </div>
      </div>
    </div>

    <!-- Email editor -->
    <div *ngIf="showEmailModal()" class="crm-modal-backdrop" (click)="showEmailModal.set(false)">
      <div class="crm-modal-container crm-modal-container--md" (click)="$event.stopPropagation()">
        <div class="crm-modal-header">
          <div class="crm-modal-header-left"><div class="crm-modal-header-text">
            <h3 class="crm-modal-title">{{ editingEmail() ? 'Edit Email' : 'Add Email' }}</h3>
          </div></div>
          <button type="button" class="crm-modal-close-btn" (click)="showEmailModal.set(false)" aria-label="Close">✕</button>
        </div>
        <div class="crm-modal-body">
          <crm-campaign-email-form [initialData]="editingEmail() || undefined" [users]="users()" [submitting]="submitting()"
                                   (save)="saveEmail($event)" (cancel)="showEmailModal.set(false)"></crm-campaign-email-form>
        </div>
      </div>
    </div>

    <!-- Email preview -->
    <div *ngIf="previewEmail() as p" class="crm-modal-backdrop" (click)="previewEmail.set(null)">
      <div class="crm-modal-container crm-modal-container--md" (click)="$event.stopPropagation()">
        <div class="crm-modal-header">
          <div class="crm-modal-header-left"><div class="crm-modal-header-text">
            <h3 class="crm-modal-title">{{ p.subject }}</h3>
            <p class="crm-modal-subtitle">From: {{ p.senderName || campaign()?.ownerName }}</p>
          </div></div>
          <button type="button" class="crm-modal-close-btn" (click)="previewEmail.set(null)" aria-label="Close">✕</button>
        </div>
        <div class="crm-modal-body">
          <div class="preview-body" [innerHTML]="p.bodyHtml || '<p><em>No content yet.</em></p>'"></div>
        </div>
      </div>
    </div>

    <crm-campaign-audience-picker *ngIf="showPicker()" (confirm)="addContacts($event)" (cancel)="showPicker.set(false)"></crm-campaign-audience-picker>

    <crm-confirmation-dialog
      *ngIf="showDeleteConfirm()"
      title="Delete Campaign"
      message="Delete this campaign? Its audience and emails will be removed too. This cannot be undone."
      confirmText="Delete"
      confirmTheme="danger"
      [loading]="submitting()"
      (confirm)="deleteCampaign()"
      (cancel)="showDeleteConfirm.set(false)"
    ></crm-confirmation-dialog>

    <crm-confirmation-dialog
      *ngIf="emailToSend() as e"
      title="Send Email"
      [message]="sendMessage(e)"
      confirmText="Send"
      [loading]="submitting()"
      (confirm)="sendEmail(e)"
      (cancel)="emailToSend.set(null)"
    ></crm-confirmation-dialog>

    <crm-confirmation-dialog
      *ngIf="emailToDelete() as e"
      title="Delete Email"
      [message]="'Delete the email named ' + e.name + '? This cannot be undone.'"
      confirmText="Delete"
      confirmTheme="danger"
      (confirm)="deleteEmail(e)"
      (cancel)="emailToDelete.set(null)"
    ></crm-confirmation-dialog>
  `,
  styles: [`
    .campaign-workspace { padding: 0 4px; }
    .campaign-header { display: flex; align-items: center; gap: 10px; margin: 6px 0 10px; flex-wrap: wrap; }
    .campaign-title { font-size: 15px; font-weight: 700; margin: 0; color: var(--text-primary, #0f172a); }
    .campaign-owner { font-size: 10px; color: var(--text-muted, #64748b); }
    .tab-bar { display: flex; gap: 2px; border-bottom: 1px solid var(--border, #e2e8f0); margin-bottom: 10px; overflow-x: auto; }
    .tab-btn { background: none; border: none; padding: 7px 12px; font-size: 11px; font-weight: 600; color: var(--text-muted, #64748b);
               cursor: pointer; border-bottom: 2px solid transparent; white-space: nowrap; }
    .tab-btn:hover { color: var(--text-primary, #0f172a); }
    .tab-btn--active { color: var(--primary, #1e593a); border-bottom-color: var(--primary, #1e593a); }
    .tab-count { margin-left: 4px; font-size: 9px; background: #f1f5f9; color: #475569; border-radius: 8px; padding: 0 5px; }
    .overview-grid { display: grid; grid-template-columns: minmax(0, 1.2fr) minmax(0, 1fr); gap: 10px; }
    @media (max-width: 800px) { .overview-grid { grid-template-columns: 1fr; } }
    .overview-side { display: flex; flex-direction: column; gap: 10px; }
    .checklist { list-style: none; margin: 0; padding: 6px 12px 10px; font-size: 11px; display: flex; flex-direction: column; gap: 6px; }
    .checklist li.done { color: #15803d; }
    .check-mark { display: inline-block; width: 14px; font-weight: 700; }
    .link-btn { background: none; border: none; color: var(--primary, #1e593a); font-size: 10px; font-weight: 600; cursor: pointer; margin-left: 6px; padding: 0; }
    .link-btn:hover { text-decoration: underline; }
    .google-warning { background: #fffbeb; border: 1px solid #fde68a; color: #92400e; border-radius: 6px; padding: 8px 12px; font-size: 11px; margin: 6px 0 8px; }
    .google-warning-btn { margin-left: 8px; background: #92400e; color: #fff; border: 0; border-radius: 4px; padding: 3px 10px; font-size: 10.5px; font-weight: 700; cursor: pointer; }
    .google-warning-btn:disabled { opacity: .6; cursor: default; }
    .approval-box { background: #fff; border: 1px solid var(--border, #e2e8f0); border-radius: 6px; padding: 8px 12px; margin-bottom: 12px; max-width: 680px; }
    .approval-title { font-size: 11px; font-weight: 700; }
    .approval-row { display: flex; align-items: center; gap: 8px; font-size: 11px; padding: 3px 0; }
    .exit-list { font-size: 11px; margin: 8px 0; padding-left: 18px; }
    .metric-grid--wide { grid-template-columns: repeat(auto-fill, minmax(130px, 1fr)); padding: 0 0 8px; }
    .metric-sub { font-size: 9px; color: var(--text-muted, #64748b); }
    .section-gap { margin: 14px 0 6px; }
    .link-cell { max-width: 420px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
    .note-block { margin-top: 10px; }
    .metric-grid { display: grid; grid-template-columns: repeat(3, 1fr); gap: 6px; padding: 8px 12px; }
    .metric { background: var(--bg-body, #f8fafc); border: 1px solid var(--border, #e2e8f0); border-radius: 4px; padding: 6px 8px; display: flex; flex-direction: column; gap: 2px; }
    .metric-label { font-size: 8.5px; font-weight: 600; text-transform: uppercase; color: var(--text-muted, #64748b); }
    .metric-value { font-size: 14px; font-weight: 700; color: var(--text-primary, #0f172a); }
    .note { padding: 0 12px 8px; margin: 0; font-size: 9.5px; }
    .muted { color: var(--text-muted, #94a3b8); font-size: 10px; }
    .panel-toolbar { display: flex; align-items: center; justify-content: space-between; margin-bottom: 8px; }
    .panel-title { font-size: 12px; font-weight: 700; margin: 0; }
    .row-link { color: var(--primary, #1e593a); font-weight: 600; text-decoration: none; }
    .row-link:hover { text-decoration: underline; }
    .empty-cell { padding: 20px; text-align: center; color: var(--text-muted, #94a3b8); font-size: 11px; }
    .email-list { display: flex; flex-direction: column; gap: 6px; }
    .email-card { display: flex; align-items: center; justify-content: space-between; gap: 10px; padding: 8px 12px; background: #fff;
                  border: 1px solid var(--border, #e2e8f0); border-radius: 6px; }
    .email-card-title { font-size: 11.5px; font-weight: 700; }
    .email-card-subject { font-size: 11px; color: var(--text-secondary, #475569); margin: 1px 0; }
    .email-card-actions { display: flex; gap: 4px; flex-shrink: 0; }
    .send-stats { display: flex; gap: 4px; margin-top: 4px; flex-wrap: wrap; }
    .tag { display: inline-block; font-size: 9px; font-weight: 600; padding: 1px 6px; border-radius: 8px; background: #f0fdf4; color: #15803d; margin-left: 4px; }
    .send-stats .tag { margin-left: 0; }
    .tag--info { background: #eff6ff; color: #1d4ed8; }
    .tag--warn { background: #fffbeb; color: #b45309; }
    .tag--bad { background: #fef2f2; color: #b91c1c; }
    .placeholder-card { background: #fff; border: 1px dashed var(--border, #cbd5e1); border-radius: 6px; padding: 24px; font-size: 11.5px; max-width: 640px; }
    .preview-body { font-size: 12px; overflow-wrap: anywhere; }
    .badge-green { background: #f0fdf4; color: #15803d; border: 1px solid #bbf7d0; }
    .badge-blue { background: #eff6ff; color: #1d4ed8; border: 1px solid #bfdbfe; }
    .badge-amber { background: #fffbeb; color: #b45309; border: 1px solid #fde68a; }
    .badge-gray { background: #f1f5f9; color: #475569; border: 1px solid #e2e8f0; }
  `],
  styleUrls: ['../../shared/styles/workitem-detail-workspace.css']
})
export class CampaignDetailPageComponent implements OnInit {
  private route = inject(ActivatedRoute);
  private router = inject(Router);
  private api = inject(CampaignApiService);
  private userApi = inject(UserApiService);
  private toast = inject(ToastService);
  readonly google = inject(GoogleConnectionService);

  readonly statusLabels = CAMPAIGN_STATUS_LABELS;
  readonly audienceSize = 25;
  readonly tabs: { key: CampaignTab; label: string }[] = [
    { key: 'overview', label: 'Overview' },
    { key: 'audience', label: 'Audience' },
    { key: 'emails', label: 'Emails' },
    { key: 'journey', label: 'Journey' },
    { key: 'analytics', label: 'Analytics' }
  ];

  campaign = signal<Campaign | undefined>(undefined);
  loadError = signal(false);
  tab = signal<CampaignTab>('overview');
  submitting = signal(false);

  showEditModal = signal(false);
  showDeleteConfirm = signal(false);
  showPicker = signal(false);

  audience = signal<AudienceMember[]>([]);
  audiencePage = signal(0);
  audienceTotal = signal(0);
  audienceTotalPages = signal(0);
  audienceLoading = signal(false);

  emails = signal<CampaignEmail[]>([]);
  emailsLoading = signal(false);
  showEmailModal = signal(false);
  editingEmail = signal<CampaignEmail | null>(null);
  previewEmail = signal<CampaignEmail | null>(null);
  emailToDelete = signal<CampaignEmail | null>(null);
  emailToSend = signal<CampaignEmail | null>(null);
  sendingStatus = signal<SendingStatus | null>(null);
  analytics = signal<CampaignAnalytics | null>(null);
  journeyView = signal<JourneyView | null>(null);
  analyticsLoading = signal(false);
  users = signal<UserDto[]>([]);

  ngOnInit(): void {
    this.google.load();
    this.loadSendingStatus();
    this.route.paramMap.subscribe(params => {
      const id = params.get('id');
      if (id) this.loadCampaign(id);
    });
  }

  loadCampaign(id: string, keepTab = false): void {
    this.loadError.set(false);
    this.api.get(id).subscribe({
      next: res => {
        this.campaign.set(res.data);
        if (!keepTab) this.tab.set('overview');
      },
      error: () => {
        this.campaign.set(undefined);
        this.loadError.set(true);
      }
    });
  }

  loadJourney(): void {
    const c = this.campaign();
    if (!c) return;
    this.api.journey(c.id).subscribe({ next: res => this.journeyView.set(res.data), error: () => {} });
  }

  saveJourney(journey: JourneyDefinition): void {
    const c = this.campaign();
    if (!c) return;
    this.submitting.set(true);
    this.api.saveJourney(c.id, journey).subscribe({
      next: res => {
        this.submitting.set(false);
        this.journeyView.set(res.data);
        this.toast.success('Journey saved');
        this.refresh();
      },
      error: (err: HttpErrorResponse) => {
        this.submitting.set(false);
        this.toast.error(this.errorMessage(err, 'Could not save the journey'));
      }
    });
  }

  approveJourney(): void {
    const c = this.campaign();
    if (!c) return;
    this.api.approveJourney(c.id).subscribe({
      next: res => {
        this.journeyView.set(res.data);
        this.toast.success('Sending approved');
      },
      error: (err: HttpErrorResponse) => this.toast.error(this.errorMessage(err, 'Could not approve sending'))
    });
  }

  exitReasonList(reasons: Record<string, number>): { label: string; count: number }[] {
    return Object.entries(reasons).map(([k, v]) => ({ label: EXIT_REASON_LABELS[k] ?? k, count: v }));
  }

  stepLabel(def: JourneyDefinition, index: number): string {
    const s = def.steps[index];
    switch (s?.type) {
      case 'SEND_EMAIL': return 'Send ' + (this.emails().find(e => e.id === s.emailId)?.name ?? 'email');
      case 'WAIT': return 'Wait';
      case 'CONDITION': return 'Condition';
      default: return 'End';
    }
  }

  loadAnalytics(): void {
    const c = this.campaign();
    if (!c) return;
    this.analyticsLoading.set(true);
    this.api.analytics(c.id).subscribe({
      next: res => {
        this.analytics.set(res.data);
        this.analyticsLoading.set(false);
      },
      error: () => {
        this.analytics.set(null);
        this.analyticsLoading.set(false);
        this.toast.error('Could not load the analytics');
      }
    });
  }

  /** The user's Google connection is missing or dead: campaign emails cannot go out from their Gmail. */
  googleBroken(): boolean {
    return this.google.needsAttention() || this.sendingStatus()?.googleConnected === false;
  }

  private loadSendingStatus(): void {
    this.api.sendingStatus().subscribe({ next: res => this.sendingStatus.set(res.data), error: () => {} });
  }

  private refresh(): void {
    const c = this.campaign();
    if (c) this.loadCampaign(c.id, true);
  }

  selectTab(tab: CampaignTab): void {
    this.tab.set(tab);
    if (tab === 'audience') this.loadAudience(0);
    if (tab === 'emails') this.loadEmails();
    if (tab === 'journey') {
      this.loadJourney();
      this.loadEmails();
      this.loadAnalytics();
    }
    if (tab === 'analytics') {
      this.loadAnalytics();
      this.loadJourney();
    }
  }

  badgeClass(status: CampaignStatus): string {
    return campaignStatusBadgeClass(status);
  }

  editable(c: Campaign): boolean {
    return c.status !== 'COMPLETED' && c.status !== 'ARCHIVED';
  }

  canMoveTo(c: Campaign, target: CampaignStatus): boolean {
    return target === 'ARCHIVED' && (c.status === 'DRAFT' || c.status === 'PAUSED' || c.status === 'COMPLETED');
  }

  private errorMessage(err: HttpErrorResponse, fallback: string): string {
    return err.error?.error?.message ?? fallback;
  }

  // ─── Campaign ──────────────────────────────────────────────────────────────

  updateCampaign(body: CampaignRequest): void {
    const c = this.campaign();
    if (!c) return;
    this.submitting.set(true);
    this.api.update(c.id, body).subscribe({
      next: res => {
        this.submitting.set(false);
        this.campaign.set(res.data);
        this.showEditModal.set(false);
        this.toast.success('Campaign updated successfully');
      },
      error: (err: HttpErrorResponse) => {
        this.submitting.set(false);
        this.toast.error(this.errorMessage(err, 'Failed to update campaign'));
      }
    });
  }

  setStatus(status: CampaignStatus): void {
    const c = this.campaign();
    if (!c) return;
    this.api.changeStatus(c.id, status).subscribe({
      next: res => {
        this.campaign.set(res.data);
        this.toast.success(`Campaign moved to ${CAMPAIGN_STATUS_LABELS[status]}`);
      },
      error: (err: HttpErrorResponse) => this.toast.error(this.errorMessage(err, 'Could not change the status'))
    });
  }

  deleteCampaign(): void {
    const c = this.campaign();
    if (!c) return;
    this.submitting.set(true);
    this.api.delete(c.id).subscribe({
      next: () => {
        this.submitting.set(false);
        this.toast.success('Campaign deleted');
        this.router.navigate(['/campaigns']);
      },
      error: (err: HttpErrorResponse) => {
        this.submitting.set(false);
        this.showDeleteConfirm.set(false);
        this.toast.error(this.errorMessage(err, 'Could not delete the campaign'));
      }
    });
  }

  // ─── Audience ──────────────────────────────────────────────────────────────

  loadAudience(page: number): void {
    const c = this.campaign();
    if (!c) return;
    this.audienceLoading.set(true);
    this.api.audience(c.id, page, this.audienceSize).subscribe({
      next: res => {
        this.audience.set(res.data.content);
        this.audiencePage.set(res.data.number);
        this.audienceTotal.set(res.data.totalElements);
        this.audienceTotalPages.set(res.data.totalPages);
        this.audienceLoading.set(false);
      },
      error: () => {
        this.audience.set([]);
        this.audienceLoading.set(false);
        this.toast.error('Could not load the audience');
      }
    });
  }

  addContacts(contactIds: string[]): void {
    const c = this.campaign();
    if (!c) return;
    this.api.addContacts(c.id, contactIds).subscribe({
      next: res => {
        const r = res.data;
        this.showPicker.set(false);
        const parts = [`${r.added} added`];
        if (r.alreadyInCampaign) parts.push(`${r.alreadyInCampaign} already in the campaign`);
        if (r.skipped) parts.push(`${r.skipped} skipped (no email or no access)`);
        this.toast.success(parts.join(', '));
        this.loadAudience(0);
        this.refresh();
      },
      error: (err: HttpErrorResponse) => this.toast.error(this.errorMessage(err, 'Could not add contacts'))
    });
  }

  removeContact(member: AudienceMember): void {
    const c = this.campaign();
    if (!c) return;
    this.api.removeContact(c.id, member.contactId).subscribe({
      next: () => {
        this.toast.success('Contact removed from the campaign');
        this.loadAudience(this.audience().length === 1 && this.audiencePage() > 0 ? this.audiencePage() - 1 : this.audiencePage());
        this.refresh();
      },
      error: (err: HttpErrorResponse) => this.toast.error(this.errorMessage(err, 'Could not remove the contact'))
    });
  }

  // ─── Emails ────────────────────────────────────────────────────────────────

  loadEmails(): void {
    const c = this.campaign();
    if (!c) return;
    this.emailsLoading.set(true);
    this.api.emails(c.id).subscribe({
      next: res => {
        this.emails.set(res.data);
        this.emailsLoading.set(false);
      },
      error: () => {
        this.emails.set([]);
        this.emailsLoading.set(false);
        this.toast.error('Could not load the emails');
      }
    });
  }

  openEmailForm(email: CampaignEmail | null): void {
    this.editingEmail.set(email);
    if (this.users().length === 0) {
      this.userApi.listActive().subscribe({ next: res => this.users.set(res.data), error: () => {} });
    }
    this.showEmailModal.set(true);
  }

  saveEmail(body: CampaignEmailRequest): void {
    const c = this.campaign();
    if (!c) return;
    const editing = this.editingEmail();
    this.submitting.set(true);
    const request = editing ? this.api.updateEmail(c.id, editing.id, body) : this.api.createEmail(c.id, body);
    request.subscribe({
      next: () => {
        this.submitting.set(false);
        this.showEmailModal.set(false);
        this.toast.success(editing ? 'Email updated' : 'Email added');
        this.loadEmails();
        this.refresh();
      },
      error: (err: HttpErrorResponse) => {
        this.submitting.set(false);
        this.toast.error(this.errorMessage(err, 'Could not save the email'));
      }
    });
  }

  sendMessage(email: CampaignEmail): string {
    const c = this.campaign();
    const s = this.sendingStatus();
    const who = email.senderName || c?.ownerName || 'the sender';
    const room = s ? ` ${s.remaining.toLocaleString()} of ${s.dailyLimit.toLocaleString()} sends remain in the last 24 hours;` +
      ' anything beyond that waits and goes out automatically as the allowance frees up.' : '';
    return `Send "${email.name}" to the ${c?.contactCount ?? 0} contact(s) in this campaign from ${who}'s Gmail? ` +
      `Unsubscribed contacts are skipped and nobody receives the same email twice.${room}`;
  }

  sendEmail(email: CampaignEmail): void {
    const c = this.campaign();
    if (!c) return;
    this.submitting.set(true);
    this.api.sendEmail(c.id, email.id).subscribe({
      next: res => {
        const r = res.data;
        this.submitting.set(false);
        this.emailToSend.set(null);
        const parts = [`${r.queued + r.retried} queued`];
        if (r.alreadyQueuedOrSent) parts.push(`${r.alreadyQueuedOrSent} already sent or waiting`);
        if (r.suppressed) parts.push(`${r.suppressed} unsubscribed`);
        if (r.skipped) parts.push(`${r.skipped} skipped`);
        this.toast.success(parts.join(', ') + '. Delivery starts within a minute.');
        this.loadEmails();
        this.loadSendingStatus();
      },
      error: (err: HttpErrorResponse) => {
        this.submitting.set(false);
        this.emailToSend.set(null);
        this.toast.error(this.errorMessage(err, 'Could not queue the email'));
      }
    });
  }

  deleteEmail(email: CampaignEmail): void {
    const c = this.campaign();
    if (!c) return;
    this.api.deleteEmail(c.id, email.id).subscribe({
      next: () => {
        this.emailToDelete.set(null);
        this.toast.success('Email deleted');
        this.loadEmails();
        this.refresh();
      },
      error: (err: HttpErrorResponse) => {
        this.emailToDelete.set(null);
        this.toast.error(this.errorMessage(err, 'Could not delete the email'));
      }
    });
  }
}
