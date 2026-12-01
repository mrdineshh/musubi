import { datesPassed, todayInIndia } from './ui/campaign-dates';
import { Component, DestroyRef, ElementRef, HostListener, OnInit, ViewChild, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { ActivatedRoute, Router, RouterModule } from '@angular/router';
import { HttpErrorResponse } from '@angular/common/http';
import { firstValueFrom } from 'rxjs';
import { CampaignApiService } from '../../core/services/api/campaign-api.service';
import { GoogleConnectionService } from '../../core/services/google-connection.service';
import { RbacService } from '../../core/auth/rbac.service';
import {
  AddContactsResult,
  AddMatchingRequest,
  AudienceMember,
  CloneResult,
  CreatedCampaignResult,
  CAMPAIGN_STATUS_LABELS,
  Campaign,
  CampaignAnalytics,
  CampaignEmail,
  CampaignEmailRequest,
  CampaignRequest,
  CampaignStatus,
  EXIT_REASON_LABELS,
  EmailAnalysis,
  EmailContentType,
  EmailRecipient,
  ImportResult,
  JourneyDefinition,
  JourneyProgress,
  JourneyView,
  SendingStatus
} from './models/campaign.model';
import { CampaignFormComponent } from './components/campaign-form/campaign-form.component';
import { CampaignEmailStudioComponent, EmailStudioSave } from './components/campaign-email-studio/campaign-email-studio.component';
import { readBase64 } from './ui/attachment-rules';
import { CampaignEmailPreviewComponent } from './components/campaign-email-preview/campaign-email-preview.component';
import { EmailFrameComponent } from './ui/email-frame.component';
import { buildPreviewDoc } from './ui/email-preview';
import { CampaignAudiencePickerComponent } from './components/campaign-audience-picker/campaign-audience-picker.component';
import { CampaignEmailFollowUpComponent } from './components/campaign-email-followup/campaign-email-followup.component';
import { CampaignCloneDialogComponent } from './components/campaign-clone-dialog/campaign-clone-dialog.component';
import { EMAIL_SEGMENTS, EmailSegment, inEmailSegment } from './ui/email-segments';
import { JourneyBuilderComponent } from './journey/journey-builder.component';
import { JourneyProgressComponent } from './journey/journey-progress.component';
import { JourneyPeopleComponent } from './journey/journey-people.component';
import { ToastService } from '../../core/services/toast.service';
import { ConfirmationDialogComponent } from '../../shared/components/confirmation-dialog/confirmation-dialog.component';
import { PaginationComponent } from '../../shared/components/pagination/pagination.component';
import { CrmDatePipe } from '../../shared/pipes/crm-date.pipe';
import { CountUpDirective } from './ui/count-up.directive';
import { StatusPillComponent } from './ui/status-pill.component';
import { AvatarComponent } from './ui/avatar.component';
import { LiveUpdatesService, onLiveChanges } from '../../core/services/live-updates.service';

type CampaignTab = 'overview' | 'audience' | 'emails' | 'journey' | 'analytics';

interface FunnelRow {
  label: string;
  count: number;
  ratio: number;
  tone: string;
}

@Component({
  selector: 'crm-campaign-detail-page',
  standalone: true,
  imports: [
    CommonModule,
    RouterModule,
    CrmDatePipe,
    CampaignFormComponent,
    CampaignEmailStudioComponent,
    CampaignEmailPreviewComponent,
    EmailFrameComponent,
    CampaignAudiencePickerComponent,
    CampaignEmailFollowUpComponent,
    CampaignCloneDialogComponent,
    JourneyBuilderComponent, JourneyProgressComponent, JourneyPeopleComponent,
    ConfirmationDialogComponent,
    PaginationComponent,
    CountUpDirective,
    StatusPillComponent,
    AvatarComponent
  ],
  styleUrls: ['./ui/campaign-theme.css'],
  template: `
    <div class="page">
      <div class="topbar fade-up">
        <a routerLink="/campaigns" class="back">
          <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="m15 18-6-6 6-6"/></svg>
          Campaigns
        </a>

        <div class="actions" *ngIf="campaign() as c">
          <button class="cmp-btn cmp-btn--primary" *ngIf="c.canEdit && (c.status === 'DRAFT' || c.status === 'PAUSED' || c.status === 'SCHEDULED')"
                  [disabled]="!sendingStatus()?.enabled || googleBroken() || datesPassed(c) || c.awaitingApproval"
                  [title]="datesPassed(c) ? 'The end date has passed. Edit the campaign and choose new dates first.' : (c.awaitingApproval ? 'Sending is not approved yet: see the Journey tab' : (!sendingStatus()?.enabled ? 'Email sending is not enabled yet' : (googleBroken() ? 'Reconnect Google first' : 'Start sending this campaign')))"
                  (click)="setStatus('ACTIVE')">
            <svg width="13" height="13" viewBox="0 0 24 24" fill="currentColor"><path d="M8 5.5v13a1 1 0 0 0 1.5.86l10.5-6.5a1 1 0 0 0 0-1.72L9.5 4.64A1 1 0 0 0 8 5.5z"/></svg>
            {{ c.status === 'PAUSED' ? 'Resume' : (c.status === 'SCHEDULED' ? 'Start now' : (c.startDate && !startInPast(c) ? 'Activate now' : 'Activate')) }}
          </button>
          <button class="cmp-btn" *ngIf="c.canEdit && c.status === 'DRAFT' && c.startDate && !startInPast(c)"
                  [disabled]="!sendingStatus()?.enabled || googleBroken() || c.awaitingApproval"
                  [title]="c.awaitingApproval ? 'Sending is not approved yet: see the Journey tab' : 'Start by itself on the start date at 9:00 AM India time'"
                  (click)="setStatus('SCHEDULED')">
            <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/></svg>
            Schedule for {{ c.startDate | crmDate }}
          </button>
          <button class="cmp-btn" *ngIf="c.canEdit && c.status === 'SCHEDULED'" (click)="setStatus('DRAFT')" title="Back to draft; it will not start by itself">Cancel schedule</button>
          <button class="cmp-btn" *ngIf="c.canEdit && c.status === 'ACTIVE'" (click)="setStatus('PAUSED')">
            <svg width="13" height="13" viewBox="0 0 24 24" fill="currentColor"><rect x="6" y="5" width="4" height="14" rx="1"/><rect x="14" y="5" width="4" height="14" rx="1"/></svg>
            Pause
          </button>
          <button class="cmp-btn" *ngIf="c.canEdit && (c.status === 'ACTIVE' || c.status === 'PAUSED')" (click)="setStatus('COMPLETED')">Mark completed</button>
          <button class="cmp-btn" *ngIf="c.canEdit && canMoveTo(c, 'ARCHIVED')" (click)="setStatus('ARCHIVED')">Archive</button>
          <button class="cmp-btn" *ngIf="c.canEdit && c.status === 'ARCHIVED'" (click)="setStatus('DRAFT')">Restore to draft</button>
          <button class="cmp-btn" *ngIf="rbac.can('campaign.create')" (click)="showClone.set(true)" title="Make a copy of this campaign (audience, emails and journey) to edit">
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="9" y="9" width="11" height="11" rx="2"/><path d="M5 15V6a2 2 0 0 1 2-2h9"/></svg>
            Duplicate
          </button>
          <button class="cmp-btn" *ngIf="c.canEdit && editable(c)" (click)="showEditModal.set(true)">
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4z"/></svg>
            Edit
          </button>
          <button class="cmp-btn cmp-btn--ghost cmp-btn--danger" *ngIf="c.canDelete" (click)="showDeleteConfirm.set(true)">Delete</button>
        </div>
      </div>

      <div *ngIf="loadError()" class="cmp-card">
        <div class="cmp-empty">
          <h3 class="cmp-empty-title">Could not load this campaign</h3>
          <p class="cmp-empty-text">It may have been deleted, or you may not have access to it.</p>
          <a routerLink="/campaigns" class="cmp-btn">Back to campaigns</a>
        </div>
      </div>

      <section *ngIf="!campaign() && !loadError()" class="cmp-card hero" aria-hidden="true">
        <div class="cmp-skeleton" style="width: 54px; height: 54px; border-radius: 16px"></div>
        <div style="flex: 1">
          <div class="cmp-skeleton" style="height: 22px; width: 38%"></div>
          <div class="cmp-skeleton" style="height: 13px; width: 24%; margin-top: 12px"></div>
        </div>
      </section>

      <ng-container *ngIf="campaign() as c">
        <div class="google-warning" *ngIf="googleBroken()" role="alert">
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M10.3 3.9 1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0z"/><path d="M12 9v4M12 17h.01"/></svg>
          <span class="gw-text">
            <strong>Your Google connection needs attention.</strong>
            {{ google.status()?.reauthRequired ? google.attentionMessage() : (sendingStatus()?.googleProblem || 'Google is not connected.') }}
            Campaign emails are held until you reconnect.
          </span>
          <button class="cmp-btn cmp-btn--sm gw-btn" (click)="google.connect()" [disabled]="google.connecting()">
            {{ google.connecting() ? 'Opening Google…' : 'Reconnect Google' }}
          </button>
        </div>

        <div class="google-warning" *ngIf="datesPassed(c)" role="alert" id="campaign-dates-passed">
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="4" width="18" height="18" rx="2"/><path d="M16 2v4M8 2v4M3 10h18M12 14v2M12 19h.01"/></svg>
          <span class="gw-text">
            <strong>The dates have passed.</strong>
            This campaign ended on {{ c.endDate | crmDate }}. Choose new dates to {{ c.status === 'PAUSED' ? 'resume' : 'run' }} it.
          </span>
          <button class="cmp-btn cmp-btn--sm gw-btn" *ngIf="c.canEdit" (click)="showEditModal.set(true)">Change dates</button>
        </div>

        <div class="google-warning" *ngIf="c.awaitingApproval" role="alert" id="campaign-awaiting-approval">
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3 4 6v6c0 5 3.5 8 8 9 4.5-1 8-4 8-9V6z"/><path d="M12 8v5M12 16h.01"/></svg>
          <span class="gw-text">
            <strong>Sending is not approved yet.</strong>
            {{ isOwner(c) ? 'Approve it on the Journey tab' : c.ownerName + ' has to approve it on the Journey tab' }}
            {{ c.status === 'SCHEDULED' ? 'before the start date, or it will not start.' : 'before this campaign can be ' + (c.status === 'PAUSED' ? 'resumed.' : 'activated or scheduled.') }}
          </span>
          <button class="cmp-btn cmp-btn--sm gw-btn" *ngIf="tab() !== 'journey'" (click)="selectTab('journey')">{{ isOwner(c) ? 'Review and approve' : 'Open journey' }}</button>
        </div>

        <section class="hero cmp-card fade-up" style="--i: 1">
          <div class="hero-top">
            <div class="hero-icon" [attr.data-status]="c.status">
              <svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="m3 11 18-8v18L3 13z"/><path d="M11.6 16.8a3 3 0 1 1-5.8-1.6"/></svg>
            </div>
            <div class="hero-text">
              <div class="hero-title-row">
                <h1 class="hero-title">{{ c.name }}</h1>
                <cmp-status-pill [status]="c.status" />
              </div>
              <p class="hero-goal" *ngIf="c.goal">
                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="5"/><circle cx="12" cy="12" r="1.2" fill="currentColor"/></svg>
                {{ c.goal }}
              </p>
              <div class="hero-meta">
                <span class="meta"><cmp-avatar [name]="c.ownerName" [picture]="c.ownerPicture" [size]="22" /> {{ c.ownerName }}</span>
                <span class="meta" *ngIf="c.startDate || c.endDate">
                  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="4" width="18" height="18" rx="2"/><path d="M16 2v4M8 2v4M3 10h18"/></svg>
                  {{ c.startDate ? (c.startDate | crmDate) : '—' }} – {{ c.endDate ? (c.endDate | crmDate) : '—' }}
                </span>
                <span class="meta">
                  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M17 21v-2a4 4 0 0 0-4-4H7a4 4 0 0 0-4 4v2"/><circle cx="10" cy="7" r="4"/></svg>
                  {{ c.contactCount | number }} {{ c.contactCount === 1 ? 'contact' : 'contacts' }}
                </span>
                <span class="meta">
                  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="5" width="18" height="14" rx="2"/><path d="m3 7 9 6 9-6"/></svg>
                  {{ c.emailCount | number }} {{ c.emailCount === 1 ? 'email' : 'emails' }}
                </span>
              </div>
            </div>
          </div>

          <div class="jp" *ngIf="showJourneyProgress(c)" [attr.data-live]="c.status === 'ACTIVE'">
            <div class="jp-top">
              <span class="jp-title">Contacts finished</span>
              <span class="jp-nums"><b>{{ c.journeyFinished | number }}</b> of {{ c.contactCount | number }} contacts finished<em>{{ journeyPct(c) | number: '1.0-0' }}%</em></span>
            </div>
            <div class="jp-bar" role="progressbar" [attr.aria-valuenow]="journeyPct(c)" aria-valuemin="0" aria-valuemax="100" aria-label="Journey progress">
              <i [style.width.%]="journeyPct(c)"></i>
            </div>
          </div>

          <ol class="life" [attr.data-stage]="lifeStage(c)" aria-label="Campaign progress">
            <li class="life-step" [class.life-step--done]="lifeStage(c) > 0" [class.life-step--now]="lifeStage(c) === 0"><span class="life-dot"></span>{{ c.status === 'SCHEDULED' ? 'Scheduled' : 'Draft' }}</li>
            <li class="life-step" [class.life-step--done]="lifeStage(c) > 1" [class.life-step--now]="lifeStage(c) === 1" [class.life-step--paused]="c.status === 'PAUSED'">
              <span class="life-dot"></span>{{ c.status === 'PAUSED' ? 'Paused' : 'Running' }}
            </li>
            <li class="life-step" [class.life-step--now]="lifeStage(c) === 2"><span class="life-dot"></span>{{ c.status === 'ARCHIVED' ? 'Archived' : 'Completed' }}</li>
            <span class="life-line"><i [style.width.%]="lifeStage(c) * 50"></i></span>
          </ol>
        </section>

        <nav class="tabs fade-up" style="--i: 2" role="tablist" #tabBar>
          <button *ngFor="let t of tabs" type="button" role="tab" class="tab" [class.on]="tab() === t.key" [attr.aria-selected]="tab() === t.key"
                  (click)="selectTab(t.key)">
            {{ t.label }}
            <span class="tab-count" *ngIf="t.key === 'audience'">{{ c.contactCount }}</span>
            <span class="tab-count" *ngIf="t.key === 'emails'">{{ c.emailCount }}</span>
            <span class="tab-count tab-count--dot" *ngIf="t.key === 'journey' && c.journeySteps" title="Journey built"></span>
          </button>
          <span class="ink" [style.width.px]="inkW()" [style.transform]="'translateX(' + inkX() + 'px)'"></span>
        </nav>

        <!-- ── Overview ─────────────────────────────────────────────────── -->
        <div *ngIf="tab() === 'overview'" class="panel overview">
          <div class="col">
            <article class="cmp-card pad">
              <h3 class="cmp-card-title">Campaign details</h3>
              <dl class="defs">
                <div class="def"><dt>Goal</dt><dd>{{ c.goal || '—' }}</dd></div>
                <div class="def"><dt>Owner</dt><dd class="owner"><cmp-avatar [name]="c.ownerName" [picture]="c.ownerPicture" [size]="22" /> {{ c.ownerName }}</dd></div>
                <div class="def"><dt>Starts</dt><dd>{{ c.startDate ? (c.startDate | crmDate) : '—' }}</dd></div>
                <div class="def"><dt>Ends</dt><dd>{{ c.endDate ? (c.endDate | crmDate) : '—' }}</dd></div>
                <div class="def def--wide" *ngIf="c.description"><dt>Description</dt><dd>{{ c.description }}</dd></div>
                <div class="def"><dt>Created</dt><dd>{{ c.createdAt | crmDate }}</dd></div>
                <div class="def"><dt>Last updated</dt><dd>{{ c.updatedAt | crmDate:'datetime' }}</dd></div>
              </dl>
            </article>

            <article class="cmp-card pad">
              <h3 class="cmp-card-title">Performance</h3>
              <ng-container *ngIf="c.openRate !== null; else notSent">
                <div class="gauges">
                  <div class="gauge">
                    <span class="gauge-ring" [style.--p]="c.openRate! * 100" style="--tone: var(--brand-text)"><b><span [cmpCountUp]="c.openRate" cmpFormat="percent"></span></b></span>
                    <span class="gauge-l">Open rate</span>
                  </div>
                  <div class="gauge">
                    <span class="gauge-ring" [style.--p]="(c.clickRate ?? 0) * 100" style="--tone: var(--brand-text)"><b><span [cmpCountUp]="c.clickRate" cmpFormat="percent"></span></b></span>
                    <span class="gauge-l">Click rate</span>
                  </div>
                  <div class="gauge">
                    <span class="gauge-num" [cmpCountUp]="c.replyCount"></span>
                    <span class="gauge-l">Replies</span>
                  </div>
                </div>
              </ng-container>
              <ng-template #notSent>
                <div class="soft-empty">
                  <svg width="30" height="30" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><path d="M3 3v18h18"/><path d="m7 15 4-4 3 3 5-6"/></svg>
                  <span>Opens, clicks and replies show up here once the campaign starts sending.</span>
                </div>
              </ng-template>
            </article>
          </div>

          <div class="col">
            <article class="cmp-card pad">
              <div class="setup-head">
                <div>
                  <h3 class="cmp-card-title">Get it ready</h3>
                  <p class="cmp-card-sub">{{ setupDone(c) }} of 4 done</p>
                </div>
                <span class="ring" [style.--p]="setupDone(c) * 25"><b>{{ setupDone(c) }}/4</b></span>
              </div>
              <ul class="steps">
                <li class="step" [class.step--done]="c.contactCount > 0">
                  <span class="tick"><svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3.2" stroke-linecap="round" stroke-linejoin="round"><path d="m5 12 5 5 9-10"/></svg></span>
                  <span class="step-text"><b>Audience</b><small>{{ c.contactCount > 0 ? (c.contactCount | number) + ' contacts' : 'Add the people to email' }}</small></span>
                  <button class="cmp-btn cmp-btn--sm" (click)="selectTab('audience')">{{ c.contactCount > 0 ? 'View' : 'Add people' }}</button>
                </li>
                <li class="step" [class.step--done]="c.emailCount > 0">
                  <span class="tick"><svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3.2" stroke-linecap="round" stroke-linejoin="round"><path d="m5 12 5 5 9-10"/></svg></span>
                  <span class="step-text"><b>Emails</b><small>{{ c.emailCount > 0 ? c.emailCount + ' written' : 'Write what you want to send' }}</small></span>
                  <button class="cmp-btn cmp-btn--sm" (click)="selectTab('emails')">{{ c.emailCount > 0 ? 'View' : 'Write email' }}</button>
                </li>
                <li class="step" [class.step--done]="c.journeySteps > 0">
                  <span class="tick"><svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3.2" stroke-linecap="round" stroke-linejoin="round"><path d="m5 12 5 5 9-10"/></svg></span>
                  <span class="step-text"><b>Journey</b><small>{{ c.journeySteps > 0 ? c.journeySteps + ' steps designed' : 'Optional: automate the follow-up' }}</small></span>
                  <button class="cmp-btn cmp-btn--sm" (click)="selectTab('journey')">{{ c.journeySteps > 0 ? 'View' : 'Design' }}</button>
                </li>
                <li class="step" [class.step--done]="c.status !== 'DRAFT' && c.status !== 'SCHEDULED'">
                  <span class="tick"><svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3.2" stroke-linecap="round" stroke-linejoin="round"><path d="m5 12 5 5 9-10"/></svg></span>
                  <span class="step-text"><b>Launch</b><small>{{ c.status === 'DRAFT' ? (datesPassed(c) ? 'Change the dates first: the end date has passed' : (c.awaitingApproval ? 'Approve sending on the Journey tab first' : (c.startDate && !startInPast(c) ? 'Activate now, or schedule it for the start date' : 'Activate when you are ready'))) : (c.status === 'SCHEDULED' ? 'Starts ' + (c.startDate | crmDate) + ' at 9:00 AM IST' : 'Launched') }}</small></span>
                </li>
              </ul>
            </article>
          </div>
        </div>

        <!-- ── Audience ─────────────────────────────────────────────────── -->
        <div *ngIf="tab() === 'audience'" class="panel">
          <article class="cmp-card">
            <header class="p-head">
              <div class="p-title">
                <h3 class="cmp-card-title">Audience</h3>
                <span class="cmp-chip cmp-chip--green">{{ audienceTotal() | number }}</span>
              </div>
              <div class="p-tools">
                <label class="mini-search">
                  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/></svg>
                  <input type="text" placeholder="Filter this page…" [value]="audienceFilter()" (input)="audienceFilter.set($any($event.target).value)" aria-label="Filter the audience" />
                </label>
                <button class="cmp-btn cmp-btn--primary cmp-btn--sm" *ngIf="c.canEdit && editable(c)" (click)="showPicker.set(true)">
                  <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round"><path d="M12 5v14M5 12h14"/></svg>
                  Add people
                </button>
              </div>
            </header>

            <div class="rows" *ngIf="!audienceLoading() || audience().length">
              <div class="arow arow--head"><span>Contact</span><span>Company</span><span>Lifecycle</span><span>Added</span><span></span></div>
              <div *ngFor="let m of filteredAudience(); let i = index" class="arow fade-up" [style.--i]="i">
                <span class="who">
                  <cmp-avatar [name]="m.restricted ? '?' : m.name" [size]="34" />
                  <span class="who-text">
                    <ng-container *ngIf="!m.restricted; else restricted">
                      <a *ngIf="m.contactId" [routerLink]="['/contacts', m.contactId]" class="who-name">{{ m.name }}</a>
                      <span *ngIf="!m.contactId" class="who-name">{{ m.name }}</span>
                      <small>{{ m.email || '—' }}</small>
                    </ng-container>
                    <ng-template #restricted><span class="who-name who-name--lock">Restricted contact</span><small>You do not have access to this contact</small></ng-template>
                  </span>
                </span>
                <span>{{ m.companyName || '—' }}</span>
                <span><span class="cmp-chip" *ngIf="m.lifecycleStage" [ngClass]="lifecycleTone(m.lifecycleStage)">{{ m.lifecycleStage }}</span><span class="cmp-chip cmp-chip--blue" *ngIf="m.imported" title="Added from an uploaded list. Not a CRM contact.">Uploaded</span><ng-container *ngIf="!m.lifecycleStage && !m.imported">—</ng-container></span>
                <span class="cmp-muted">{{ m.addedAt | crmDate }}</span>
                <span class="arow-end">
                  <span class="cmp-chip cmp-chip--amber" *ngIf="m.unsubscribed" title="Will not receive campaign emails">Unsubscribed</span>
                  <button class="cmp-btn cmp-btn--ghost cmp-btn--icon cmp-btn--danger rm" *ngIf="c.canEdit && editable(c)" [disabled]="removing().has(m.memberId)" (click)="removeContact(m)" title="Remove from campaign" aria-label="Remove from campaign">
                    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><path d="M18 6 6 18M6 6l12 12"/></svg>
                  </button>
                </span>
              </div>
              <div *ngIf="audience().length && filteredAudience().length === 0" class="soft-empty soft-empty--row">Nobody on this page matches “{{ audienceFilter() }}”.</div>
            </div>

            <div class="rows" *ngIf="audienceLoading() && audience().length === 0" aria-hidden="true">
              <div *ngFor="let n of [1, 2, 3, 4]" class="arow">
                <span class="who"><span class="cmp-skeleton" style="width: 34px; height: 34px; border-radius: 50%"></span><span class="cmp-skeleton" style="height: 13px; width: 130px"></span></span>
                <span class="cmp-skeleton" style="height: 12px; width: 70px"></span><span class="cmp-skeleton" style="height: 18px; width: 70px"></span><span class="cmp-skeleton" style="height: 12px; width: 70px"></span><span></span>
              </div>
            </div>

            <div class="cmp-empty" *ngIf="!audienceLoading() && audience().length === 0">
              <svg width="72" height="72" viewBox="0 0 84 84" fill="none" aria-hidden="true"><circle cx="42" cy="42" r="40" fill="var(--primary-50)"/><circle cx="34" cy="34" r="8" fill="var(--bg-surface)" stroke="var(--primary-200)" stroke-width="2"/><path d="M20 62c0-8 6-14 14-14s14 6 14 14" stroke="var(--brand-text)" stroke-width="2.4" stroke-linecap="round"/><circle cx="54" cy="36" r="6" fill="var(--bg-surface)" stroke="var(--primary-200)" stroke-width="2"/><path d="M50 50c8-1 14 4 14 12" stroke="var(--brand-text)" stroke-width="2.4" stroke-linecap="round"/></svg>
              <h3 class="cmp-empty-title">No one in this campaign yet</h3>
              <p class="cmp-empty-text">Add CRM contacts, or upload a CSV of the people who should receive these emails.</p>
              <button class="cmp-btn cmp-btn--primary" *ngIf="c.canEdit && editable(c)" (click)="showPicker.set(true)">Add people</button>
            </div>
          </article>
          <crm-pagination [page]="audiencePage()" [size]="audienceSize" [totalElements]="audienceTotal()" [totalPages]="audienceTotalPages()" (pageChange)="loadAudience($event)"></crm-pagination>
        </div>

        <!-- ── Emails ───────────────────────────────────────────────────── -->
        <div *ngIf="tab() === 'emails'" class="panel">
          <div class="p-head p-head--bare">
            <div class="p-title"><h3 class="cmp-card-title">Emails</h3><span class="cmp-chip cmp-chip--green">{{ emails().length }}</span></div>
          </div>

          <div class="egrid">
            <article *ngFor="let e of emails(); let i = index" class="ecard cmp-card cmp-card--hover fade-up" [style.--i]="i">
              <header class="ecard-head">
                <span class="enum">{{ i + 1 }}</span>
                <div class="etitle"><b>{{ e.name }}</b><span class="cmp-chip" [class.cmp-chip--indigo]="e.contentType === 'HTML'">{{ e.contentType === 'HTML' ? 'HTML design' : 'Written' }}</span><span class="cmp-chip cmp-chip--green" *ngIf="inJourney(e)">In journey</span></div>
              </header>
              <p class="esubject">{{ e.subject }}</p>
              <button type="button" class="ethumb" (click)="previewEmail.set(e)" [attr.aria-label]="'Preview ' + e.name">
                <cmp-email-frame [thumb]="true" [doc]="thumbDoc(e)"></cmp-email-frame>
                <span class="ethumb-hint">Preview</span>
              </button>
              <div class="esender"><cmp-avatar [name]="c.ownerName" [picture]="c.ownerPicture" [size]="20" /> From {{ c.ownerName }}</div>
              <div class="eattach" *ngIf="e.attachments.length" [title]="attachmentNames(e)">
                <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21.44 11.05l-9.19 9.19a6 6 0 0 1-8.49-8.49l9.19-9.19a4 4 0 0 1 5.66 5.66l-9.2 9.19a2 2 0 0 1-2.83-2.83l8.49-8.48"/></svg>
                {{ e.attachments.length }} {{ e.attachments.length === 1 ? 'file' : 'files' }} attached
              </div>

              <div class="estats" *ngIf="e.sent + e.queued + e.failed + e.skipped > 0">
                <span class="estat estat--green"><b>{{ e.sent | number }}</b> sent</span>
                <span class="estat estat--blue" *ngIf="e.queued"><b>{{ e.queued | number }}</b> waiting</span>
                <span class="estat estat--amber" *ngIf="e.skipped"><b>{{ e.skipped | number }}</b> skipped</span>
                <span class="estat estat--red" *ngIf="e.failed"><b>{{ e.failed | number }}</b> failed</span>
              </div>

              <footer class="eactions">
                <button class="cmp-btn cmp-btn--primary cmp-btn--sm" *ngIf="c.canEdit && c.status === 'ACTIVE' && c.journeySteps === 0" (click)="emailToSend.set(e)">
                  {{ e.failed ? 'Send / retry failed' : 'Send to audience' }}
                </button>
                <span class="spacer"></span>
                <button class="cmp-btn cmp-btn--ghost cmp-btn--sm" (click)="previewEmail.set(e)">Preview</button>
                <button class="cmp-btn cmp-btn--ghost cmp-btn--sm" *ngIf="c.canEdit && editable(c)" (click)="openEmailForm(e)">Edit</button>
                <button class="cmp-btn cmp-btn--ghost cmp-btn--sm cmp-btn--danger" *ngIf="c.canEdit && editable(c)" (click)="emailToDelete.set(e)">Delete</button>
              </footer>
            </article>

            <ng-container *ngIf="c.canEdit && editable(c) && emails().length">
              <button class="ecard ecard--new fade-up" [style.--i]="emails().length" (click)="openEmailForm(null)">
                <span class="plus"><svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"><path d="M12 5v14M5 12h14"/></svg></span>
                <b>Write an email</b><small>A simple message, in the editor</small>
              </button>
              <button class="ecard ecard--new fade-up" [style.--i]="emails().length + 1" (click)="openEmailForm(null, 'HTML')">
                <span class="plus"><svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="m16 18 6-6-6-6M8 6l-6 6 6 6"/></svg></span>
                <b>Paste an HTML design</b><small>From Mailchimp, Stripo, Beefree, Canva…</small>
              </button>
            </ng-container>
          </div>

          <div class="cmp-card" *ngIf="!emailsLoading() && emails().length === 0">
            <div class="cmp-empty">
              <svg width="72" height="72" viewBox="0 0 84 84" fill="none" aria-hidden="true"><circle cx="42" cy="42" r="40" fill="var(--primary-50)"/><rect x="20" y="27" width="44" height="30" rx="6" fill="var(--bg-surface)" stroke="var(--primary-200)" stroke-width="2"/><path d="m22 31 20 14 20-14" stroke="var(--brand-text)" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/></svg>
              <h3 class="cmp-empty-title">No emails yet</h3>
              <p class="cmp-empty-text">Paste a finished HTML design from your design tool, or write a simple message. You can arrange the emails in a journey afterwards.</p>
              <div class="empty-actions" *ngIf="c.canEdit && editable(c)">
                <button class="cmp-btn cmp-btn--primary" (click)="openEmailForm(null, 'HTML')">
                  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="m16 18 6-6-6-6M8 6l-6 6 6 6"/></svg>
                  Paste an HTML design
                </button>
                <button class="cmp-btn" (click)="openEmailForm(null)">Write in the editor</button>
              </div>
            </div>
          </div>
          <div class="egrid" *ngIf="emailsLoading() && emails().length === 0" aria-hidden="true">
            <div *ngFor="let n of [1, 2]" class="ecard cmp-card"><div class="cmp-skeleton" style="height: 16px; width: 50%"></div><div class="cmp-skeleton" style="height: 12px; width: 80%; margin-top: 14px"></div><div class="cmp-skeleton" style="height: 12px; width: 65%; margin-top: 8px"></div></div>
          </div>
        </div>

        <!-- ── Journey ──────────────────────────────────────────────────── -->
        <div *ngIf="tab() === 'journey'" class="panel">
          <article class="cmp-card pad approval" *ngIf="journeyView()?.senders?.length">
            <div class="ap-head">
              <span class="ap-ico"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3 4 6v6c0 5 3.5 8 8 9 4.5-1 8-4 8-9V6z"/><path d="m9 12 2 2 4-4"/></svg></span>
              <div><h3 class="cmp-card-title">Sending approval</h3><p class="cmp-card-sub">The journey emails from the owner's own Gmail without anyone pressing Send. The owner approves this once; until then the campaign cannot be activated or scheduled.</p></div>
            </div>
            <div class="ap-rows">
              <div *ngFor="let s of journeyView()!.senders" class="ap-row">
                <cmp-avatar [name]="s.name" [size]="26" />
                <span class="ap-name">{{ s.name }}<ng-container *ngIf="s.me"> <em>(you)</em></ng-container></span>
                <span class="cmp-chip cmp-chip--red" *ngIf="!s.googleConnected" title="Their Google connection has expired or is missing">Google not connected</span>
                <span class="cmp-chip cmp-chip--green" *ngIf="s.approved">
                  <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3.2" stroke-linecap="round" stroke-linejoin="round"><path d="m5 12 5 5 9-10"/></svg> Approved
                </span>
                <ng-container *ngIf="!s.approved">
                  <span class="cmp-chip cmp-chip--amber">Waiting</span>
                  <button class="cmp-btn cmp-btn--primary cmp-btn--sm" *ngIf="s.me && c.canEdit" (click)="approveJourney()">Approve sending</button>
                </ng-container>
              </div>
            </div>
          </article>

          <crm-journey-progress *ngIf="progressToShow(c) as p" [progress]="p" [campaign]="c" />

          <crm-journey-builder
            [status]="c.status"
            [startDate]="c.startDate"
            [endDate]="c.endDate"
            (showPeople)="peopleOnStep.set($event)"
            (writeEmail)="writeForStep($event)"
            [journey]="journeyView()?.journey ?? null"
            [emails]="emails()"
            [editable]="!!journeyView()?.editable && c.canEdit"
            [lockedSteps]="journeyView()?.lockedSteps ?? []"
            [saving]="submitting()"
            [progress]="analytics()?.journey ?? null"
            [audienceCount]="c.contactCount"
            (save)="saveJourney($event)">
          </crm-journey-builder>
        </div>

        <!-- ── Analytics ────────────────────────────────────────────────── -->
        <div *ngIf="tab() === 'analytics'" class="panel">
          <div *ngIf="analyticsLoading() && !analytics()" class="tiles" aria-hidden="true">
            <div *ngFor="let n of [1, 2, 3, 4, 5, 6]" class="tile cmp-card"><div class="cmp-skeleton" style="height: 12px; width: 50%"></div><div class="cmp-skeleton" style="height: 26px; width: 40%; margin-top: 12px"></div></div>
          </div>

          <ng-container *ngIf="analytics() as a">
            <div class="tiles">
              <article class="tile cmp-card cmp-card--hover fade-up" style="--i: 0; --tone: var(--text-muted)"><span class="t-l">Audience</span><span class="t-n" [cmpCountUp]="a.audience"></span><span class="t-s">contacts</span></article>
              <article class="tile cmp-card cmp-card--hover fade-up" style="--i: 1; --tone: var(--brand-text)"><span class="t-l">Emails sent</span><span class="t-n" [cmpCountUp]="a.sent"></span><span class="t-s" *ngIf="a.queued">{{ a.queued | number }} waiting</span><span class="t-s" *ngIf="!a.queued">delivered to Gmail</span></article>
              <article class="tile cmp-card cmp-card--hover fade-up" style="--i: 2; --tone: var(--brand-text)"><span class="t-l">Opened</span><span class="t-n" [cmpCountUp]="a.opened"></span><span class="t-s">{{ a.openRate === null ? '—' : (a.openRate * 100 | number: '1.0-1') + '% of sent' }}</span></article>
              <article class="tile cmp-card cmp-card--hover fade-up" style="--i: 3; --tone: var(--viz-violet)"><span class="t-l">Clicked</span><span class="t-n" [cmpCountUp]="a.clicked"></span><span class="t-s">{{ a.clickRate === null ? '—' : (a.clickRate * 100 | number: '1.0-1') + '% of sent' }}</span></article>
              <article class="tile cmp-card cmp-card--hover fade-up" style="--i: 4; --tone: var(--warning)"><span class="t-l">Replied</span><span class="t-n" [cmpCountUp]="a.replied"></span><span class="t-s">{{ a.replyRate === null ? '—' : (a.replyRate * 100 | number: '1.0-1') + '% of sent' }}</span></article>
              <article class="tile cmp-card cmp-card--hover fade-up" style="--i: 5; --tone: var(--danger)"><span class="t-l">Unsubscribed</span><span class="t-n" [cmpCountUp]="a.unsubscribed"></span><span class="t-s" *ngIf="a.failed || a.skipped">{{ a.failed }} failed · {{ a.skipped }} skipped</span><span class="t-s" *ngIf="!a.failed && !a.skipped">opted out</span></article>
            </div>

            <div class="agrid">
              <article class="cmp-card pad fade-up" style="--i: 6">
                <h3 class="cmp-card-title">Engagement funnel</h3>
                <p class="cmp-card-sub">Of everyone emailed, how many took each step.</p>
                <div class="funnel">
                  <div *ngFor="let f of funnelRows(a); let i = index" class="frow">
                    <div class="frow-top"><span>{{ f.label }}</span><b>{{ f.count | number }}<small *ngIf="i > 0 && a.sent"> · {{ f.ratio * 100 | number: '1.0-0' }}%</small></b></div>
                    <div class="fbar"><i [style.width.%]="f.ratio * 100" [attr.data-tone]="f.tone" [style.animation-delay.ms]="i * 120"></i></div>
                  </div>
                </div>
              </article>

              <article class="cmp-card pad fade-up" style="--i: 7" *ngIf="a.journey as j">
                <h3 class="cmp-card-title">Journey progress</h3>
                <p class="cmp-card-sub">Where contacts are right now.</p>
                <div class="donut-wrap">
                  <span class="donut" [style.background]="donutStyle(j)"><b>{{ j.active + j.pending + j.completed + j.exited | number }}</b><small>contacts</small></span>
                  <ul class="legend">
                    <li><i style="background: var(--primary)"></i>In progress <b>{{ j.active + j.pending | number }}</b></li>
                    <li><i style="background: var(--viz-violet)"></i>Finished <b>{{ j.completed | number }}</b></li>
                    <li><i style="background: var(--viz-amber)"></i>Left early <b>{{ j.exited | number }}</b></li>
                  </ul>
                </div>
                <div class="reasons" *ngIf="exitReasonList(j.exitReasons).length">
                  <span class="cmp-chip cmp-chip--amber" *ngFor="let r of exitReasonList(j.exitReasons)">{{ r.label }}: {{ r.count | number }}</span>
                </div>
              </article>
            </div>

            <article class="cmp-card pad fade-up" style="--i: 8">
              <h3 class="cmp-card-title">By email</h3>
              <div class="etable" *ngIf="a.emails.length; else noEmailsYet">
                <div class="erow erow--head"><span>Email</span><span>Sent</span><span>Opened</span><span>Clicked</span><span>Replied</span><span>Failed</span></div>
                <div *ngFor="let e of a.emails; let i = index" class="erow erow--click" [class.erow--on]="selectedEmailId() === e.emailId"
                     tabindex="0" role="button" (click)="selectEmail(e.emailId, true)" (keydown.enter)="selectEmail(e.emailId, true)">
                  <span class="en"><b>{{ e.name }}</b></span>
                  <span>{{ e.sent | number }}</span>
                  <span><span class="mbar"><i [style.width.%]="(e.openRate ?? 0) * 100" style="--tone: var(--brand-text)"></i></span>{{ e.opened | number }}<small *ngIf="e.openRate !== null"> {{ e.openRate * 100 | number: '1.0-0' }}%</small></span>
                  <span><span class="mbar"><i [style.width.%]="(e.clickRate ?? 0) * 100" style="--tone: var(--viz-violet)"></i></span>{{ e.clicked | number }}<small *ngIf="e.clickRate !== null"> {{ e.clickRate * 100 | number: '1.0-0' }}%</small></span>
                  <span>{{ e.replied | number }}</span>
                  <span [class.bad]="e.failed > 0">{{ e.failed | number }}</span>
                </div>
              </div>
              <ng-template #noEmailsYet><div class="soft-empty">No emails yet.</div></ng-template>
            </article>

            <article class="cmp-card pad fade-up" style="--i: 9" *ngIf="a.topLinks.length">
              <h3 class="cmp-card-title">Most clicked links</h3>
              <div class="links">
                <div *ngFor="let l of a.topLinks" class="lrow">
                  <span class="lurl" [title]="l.url">{{ l.url }}</span>
                  <span class="lbar"><i [style.width.%]="linkRatio(a, l.totalClicks) * 100"></i></span>
                  <span class="ln"><b>{{ l.uniqueClicks | number }}</b> people · {{ l.totalClicks | number }} clicks</span>
                </div>
              </div>
            </article>

            <article class="cmp-card pad fade-up each" id="each-email" style="--i: 9" *ngIf="a.emails.length">
              <h3 class="cmp-card-title">Each email in depth</h3>
              <p class="cmp-card-sub">Pick an email to see who received it and what happened with it.</p>
              <div class="echips" role="tablist" aria-label="Choose an email">
                <button *ngFor="let e of a.emails; let i = index" type="button" role="tab" class="echip" [class.on]="selectedEmailId() === e.emailId"
                        [attr.aria-selected]="selectedEmailId() === e.emailId" (click)="selectEmail(e.emailId)">
                  <span class="echip-n">{{ i + 1 }}</span>{{ e.name }}
                </button>
              </div>

              <div *ngIf="emailLoading() && !emailAnalysis()" class="soft-empty">Loading…</div>
              <ng-container *ngIf="emailAnalysis() as m">
                <div class="esub-row">
                  <p class="esub">Subject: <b>{{ m.subject }}</b></p>
                  <button type="button" class="cmp-btn cmp-btn--sm" *ngIf="rbac.can('campaign.create')" (click)="showFollowUp.set(true)"
                          title="Make a new campaign of the people of a group of this email's results">
                    <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 5v14M5 12h14"/></svg>
                    Create campaign from these people
                  </button>
                </div>
                <div class="mtiles">
                  <div class="mtile" style="--tone: var(--brand-text)"><span class="t-l">Sent</span><b>{{ m.sent | number }}</b><small *ngIf="m.queued">{{ m.queued | number }} waiting</small></div>
                  <div class="mtile" style="--tone: var(--brand-text)"><span class="t-l">Opened</span><b>{{ m.opened | number }}</b><small>{{ m.openRate === null ? '—' : (m.openRate * 100 | number: '1.0-0') + '%' }}</small></div>
                  <div class="mtile" style="--tone: var(--viz-violet)"><span class="t-l">Clicked</span><b>{{ m.clicked | number }}</b><small>{{ m.clickRate === null ? '—' : (m.clickRate * 100 | number: '1.0-0') + '%' }}</small></div>
                  <div class="mtile" style="--tone: var(--warning)"><span class="t-l">Replied</span><b>{{ m.replied | number }}</b><small>{{ m.replyRate === null ? '—' : (m.replyRate * 100 | number: '1.0-0') + '%' }}</small></div>
                  <div class="mtile" style="--tone: var(--danger)"><span class="t-l">Unsubscribed</span><b>{{ m.unsubscribed | number }}</b><small>opted out</small></div>
                  <div class="mtile" style="--tone: var(--text-muted)"><span class="t-l">Not sent</span><b>{{ m.failed + m.skipped | number }}</b><small>{{ m.failed }} failed · {{ m.skipped }} skipped</small></div>
                </div>

                <div class="elinks" *ngIf="m.links.length">
                  <span class="elinks-h">Links people clicked in this email</span>
                  <div *ngFor="let l of m.links" class="lrow">
                    <span class="lurl" [title]="l.url">{{ l.url }}</span>
                    <span class="lbar"><i [style.width.%]="(l.totalClicks / maxLinkClicks(m)) * 100"></i></span>
                    <span class="ln"><b>{{ l.uniqueClicks | number }}</b> people · {{ l.totalClicks | number }} clicks</span>
                  </div>
                </div>

                <div class="seg-row" role="tablist" aria-label="Filter recipients of this email">
                  <button *ngFor="let sg of emailSegments" type="button" class="seg" [class.on]="emailSegment() === sg.key" (click)="emailSegment.set(sg.key); emailPage.set(0)">
                    {{ sg.label }} <b>{{ emailSegCount(sg.key) | number }}</b>
                  </button>
                </div>
                <p class="seg-hint">{{ emailSegHint() }}</p>

                <div class="ptable" *ngIf="shownRecipients().length; else noRecipients">
                  <div class="prow prow--head erec"><span>Person</span><span>Company</span><span>What happened</span><span>Sent</span><span>First opened</span></div>
                  <div *ngFor="let r of pagedRecipients()" class="prow erec">
                    <span class="pwho">
                      <cmp-avatar [name]="r.name || '?'" [size]="30" />
                      <span class="pwho-t">
                        <a *ngIf="!r.restricted && r.contactId" [routerLink]="['/contacts', r.contactId]" class="who-name">{{ r.name }}</a>
                        <b *ngIf="r.restricted" class="who-name">Restricted contact</b>
                        <small>{{ r.email || '—' }}</small>
                      </span>
                    </span>
                    <span class="pco">{{ r.companyName || '—' }}</span>
                    <span class="pchips">
                      <span class="cmp-chip cmp-chip--amber" *ngIf="r.replied">Replied</span>
                      <span class="cmp-chip cmp-chip--indigo" *ngIf="r.clicked" [title]="r.clickedLinks.join(', ')">Clicked{{ r.clickedLinks.length ? ' · ' + hostOf(r.clickedLinks[0]) : '' }}</span>
                      <span class="cmp-chip cmp-chip--blue" *ngIf="r.opened && !r.clicked && !r.replied">Opened</span>
                      <span class="cmp-chip" *ngIf="r.status === 'SENT' && !r.opened && !r.replied">Not opened</span>
                      <span class="cmp-chip cmp-chip--red" *ngIf="r.unsubscribed" title="This address opted out. Do not email it.">Unsubscribed</span>
                      <span class="cmp-chip cmp-chip--red" *ngIf="r.status === 'FAILED'" [title]="r.error || ''">Failed</span>
                      <span class="cmp-chip" *ngIf="r.status === 'SKIPPED'" [title]="r.error || ''">Skipped{{ r.error ? ' · ' + r.error : '' }}</span>
                      <span class="cmp-chip cmp-chip--amber" *ngIf="r.status === 'QUEUED' || r.status === 'SENDING'">Waiting to send</span>
                    </span>
                    <span class="pwhen">{{ r.sentAt ? (r.sentAt | crmDate:'datetime') : '—' }}</span>
                    <span class="pwhen">{{ r.firstOpenedAt ? (r.firstOpenedAt | crmDate:'datetime') : '—' }}</span>
                  </div>
                </div>
                <crm-pagination *ngIf="shownRecipients().length > recipientPageSize" [page]="emailPage()" [size]="recipientPageSize"
                                [totalElements]="shownRecipients().length" [totalPages]="recipientPages()" (pageChange)="emailPage.set($event)"></crm-pagination>
                <ng-template #noRecipients><div class="soft-empty">Nobody here.</div></ng-template>
              </ng-container>
            </article>

            <p class="foot">
              Figures count people, not events. Opens are approximate: some mail apps load images in advance and others block them, and a click counts as an open. Bounces are not tracked yet, so there is no delivered figure.
            </p>
          </ng-container>
        </div>
      </ng-container>
    </div>

    <!-- Edit Campaign -->
    <div *ngIf="showEditModal()" class="crm-modal-backdrop" (click)="showEditModal.set(false)">
      <div class="crm-modal-container rf-modal" (click)="$event.stopPropagation()">
        <div class="crm-modal-header">
          <div class="crm-modal-header-left"><div class="crm-type-badge-icon"><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M22 12h-4l-3 9L9 3l-3 9H2"/></svg></div><div class="crm-modal-header-text"><h3 class="crm-modal-title">Edit campaign</h3><p class="crm-modal-subtitle">Update the campaign definition</p></div></div>
          <button type="button" class="crm-modal-close-btn" (click)="showEditModal.set(false)" aria-label="Close">✕</button>
        </div>
        <div class="rf-modal-body">
          <crm-campaign-form [initialData]="campaign()!" [isEditMode]="true" [submitting]="submitting()"
                             (save)="updateCampaign($event)" (cancel)="showEditModal.set(false)"></crm-campaign-form>
        </div>
      </div>
    </div>

    <crm-journey-people *ngIf="peopleOnStep() as ps" [campaignId]="campaign()!.id" [step]="ps.step" [title]="ps.title"
      [waiting]="ps.waiting" [status]="campaign()!.status" (close)="peopleOnStep.set(null)" />

    <!-- Email studio -->
    <crm-campaign-email-studio *ngIf="showEmailModal() && campaign() as c"
      [initialData]="editingEmail() || undefined" [campaignId]="c.id" [ownerName]="c.ownerName"
      [startMode]="emailStartMode()" [submitting]="submitting()" [siblings]="emails()"
      [placement]="writingFor()?.placement ?? null" [startAi]="!!writingFor()"
      (save)="saveEmail($event)" (cancel)="showEmailModal.set(false)"></crm-campaign-email-studio>

    <!-- Email preview -->
    <crm-campaign-email-preview *ngIf="previewEmail() as p"
      [email]="p" [campaignId]="campaign()!.id" [ownerName]="campaign()!.ownerName" [canTest]="!!campaign()?.canEdit"
      (close)="previewEmail.set(null)"></crm-campaign-email-preview>

    <crm-campaign-audience-picker *ngIf="showPicker()" [campaignId]="campaign()?.id ?? null" [busy]="pickerBusy()"
      (confirm)="addContacts($event)" (addMatching)="addMatching($event)"
      (imported)="onImported($event)" (cancel)="showPicker.set(false)"></crm-campaign-audience-picker>

    <crm-campaign-email-followup *ngIf="showFollowUp() && emailAnalysis() && campaign() as c"
      [campaignId]="c.id" [campaignName]="c.name" [analysis]="emailAnalysis()!" [startSegment]="emailSegment()"
      (cancel)="showFollowUp.set(false)" (created)="onFollowUpCreated($event)"></crm-campaign-email-followup>

    <crm-campaign-clone-dialog *ngIf="showClone() && campaign() as c" [campaign]="c"
      (cancel)="showClone.set(false)" (cloned)="onCloned($event)"></crm-campaign-clone-dialog>

    <crm-confirmation-dialog
      *ngIf="showDeleteConfirm()"
      title="Delete campaign"
      message="Delete this campaign? Its audience and emails will be removed too. This cannot be undone."
      confirmText="Delete"
      confirmTheme="danger"
      [loading]="submitting()"
      (confirm)="deleteCampaign()"
      (cancel)="showDeleteConfirm.set(false)"
    ></crm-confirmation-dialog>

    <crm-confirmation-dialog
      *ngIf="emailToSend() as e"
      title="Send email"
      [message]="sendMessage(e)"
      confirmText="Send"
      [loading]="submitting()"
      (confirm)="sendEmail(e)"
      (cancel)="emailToSend.set(null)"
    ></crm-confirmation-dialog>

    <crm-confirmation-dialog
      *ngIf="emailToDelete() as e"
      title="Delete email"
      [message]="'Delete the email named ' + e.name + '? This cannot be undone.'"
      confirmText="Delete"
      confirmTheme="danger"
      (confirm)="deleteEmail(e)"
      (cancel)="emailToDelete.set(null)"
    ></crm-confirmation-dialog>
  `,
  styles: [`
    /* The page is drawn a little smaller than the rest of the app so it fits a normal screen at 100% browser zoom. */
    .page { padding: 4px 4px 32px; zoom: 0.8; }
    .topbar { display: flex; align-items: center; justify-content: space-between; gap: 12px; flex-wrap: wrap; margin: 4px 0 14px; }
    .back { display: inline-flex; align-items: center; gap: 4px; padding: 6px 10px 6px 6px; border-radius: 10px; color: var(--c-ink-2); font-weight: 600; font-size: 13px; text-decoration: none; transition: background 0.18s, transform 0.2s var(--c-ease); }
    .back:hover { background: var(--c-brand-soft); transform: translateX(-2px); }
    .actions { display: flex; gap: 8px; flex-wrap: wrap; align-items: center; }

    .google-warning { display: flex; align-items: center; gap: 12px; padding: 11px 14px; margin-bottom: 14px; border-radius: 12px; background: var(--c-warn-soft); border: 1px solid var(--warning-border); color: var(--warning); animation: cmpFadeUp 0.4s var(--c-ease) both; }
    .gw-text { flex: 1; font-size: 13px; }
    .gw-btn { background: var(--viz-amber); color: var(--text-on-primary); border-color: transparent; }
    .gw-btn:hover:not(:disabled) { background: var(--viz-amber); color: var(--text-on-primary); }

    /* Hero */
    .hero { padding: 22px 24px 18px; margin-bottom: 16px; display: flex; flex-direction: column; gap: 20px; overflow: hidden; position: relative; }
    .hero::before { content: ''; position: absolute; right: -70px; top: -90px; width: 260px; height: 260px; border-radius: 50%; background: radial-gradient(circle, var(--c-brand-soft), transparent 70%); pointer-events: none; }
    .hero-top { display: flex; align-items: center; gap: 18px; position: relative; }
    .hero-icon { width: 58px; height: 58px; border-radius: 18px; display: inline-flex; align-items: center; justify-content: center; color: var(--text-on-primary); flex-shrink: 0; background: linear-gradient(135deg, var(--c-brand) 0%, var(--c-brand-3) 100%); box-shadow: 0 12px 24px -12px rgba(10, 14, 35, 0.85); transition: transform 0.4s var(--c-spring); }
    .hero:hover .hero-icon { transform: rotate(-6deg) scale(1.05); }
    .hero-icon[data-status='PAUSED'] { background: linear-gradient(135deg, var(--warning), var(--viz-amber)); box-shadow: 0 12px 24px -12px rgba(217, 119, 6, 0.8); }
    .hero-icon[data-status='COMPLETED'] { background: linear-gradient(135deg, var(--viz-violet), var(--viz-blue)); box-shadow: 0 12px 24px -12px rgba(79, 70, 229, 0.8); }
    .hero-icon[data-status='ARCHIVED'], .hero-icon[data-status='DRAFT'] { background: linear-gradient(135deg, var(--text-muted), var(--viz-slate)); box-shadow: 0 12px 24px -12px rgba(100, 116, 139, 0.7); }
    .hero-icon[data-status='SCHEDULED'] { background: linear-gradient(135deg, var(--primary), var(--viz-blue)); box-shadow: 0 12px 24px -12px rgba(37, 99, 235, 0.8); }
    .hero-text { min-width: 0; }
    .hero-title-row { display: flex; align-items: center; gap: 12px; flex-wrap: wrap; }
    .hero-title { margin: 0; font-size: 24px; font-weight: 800; letter-spacing: -0.025em; line-height: 1.2; }
    .hero-goal { display: flex; align-items: center; gap: 7px; margin: 6px 0 0; color: var(--c-ink-2); font-size: 13.5px; }
    .hero-goal svg { color: var(--c-brand-3); flex-shrink: 0; }
    .hero-meta { display: flex; align-items: center; gap: 16px; flex-wrap: wrap; margin-top: 10px; }
    .meta { display: inline-flex; align-items: center; gap: 7px; color: var(--c-muted); font-size: 12.5px; }

    .life { list-style: none; margin: 0; padding: 0; display: grid; grid-template-columns: repeat(3, 1fr); position: relative; }
    .life-step { position: relative; z-index: 1; display: flex; flex-direction: column; align-items: center; gap: 6px; font-size: 11.5px; font-weight: 700; color: var(--c-faint); letter-spacing: 0.02em; }
    .life-step:first-child { align-items: flex-start; }
    .life-step:nth-child(3) { align-items: flex-end; }
    .life-dot { width: 14px; height: 14px; border-radius: 50%; background: var(--bg-surface); border: 3px solid var(--border-dark); transition: all 0.4s var(--c-ease); }
    .life-step--done { color: var(--c-brand-2); }
    .life-step--done .life-dot { background: var(--c-brand-3); border-color: var(--c-brand-3); }
    .life-step--now { color: var(--c-ink); }
    .life-step--now .life-dot { border-color: var(--c-brand-3); background: var(--bg-surface); box-shadow: 0 0 0 5px rgba(10, 14, 35, 0.18); }
    .life-step--paused { color: var(--c-wait); }
    .life-step--paused .life-dot { border-color: var(--warning); box-shadow: 0 0 0 5px rgba(245, 158, 11, 0.2); }
    .life-line { position: absolute; left: 7px; right: 7px; top: 6px; height: 3px; border-radius: 3px; background: var(--border); z-index: 0; }
    .life-line i { display: block; height: 100%; border-radius: 3px; background: linear-gradient(90deg, var(--c-brand-3), var(--viz-blue)); transition: width 0.8s var(--c-ease); }
    .life-step--done .life-dot, .life-step--now .life-dot { position: relative; z-index: 2; }

    /* Tabs */
    .tabs { position: relative; display: flex; gap: 4px; margin: 0 0 16px; padding: 4px; border-radius: 14px; background: var(--bg-surface-subtle); width: max-content; max-width: 100%; overflow-x: auto; }
    .tab { position: relative; z-index: 1; display: inline-flex; align-items: center; gap: 7px; height: 36px; padding: 0 16px; border: 0; border-radius: 10px; background: transparent; color: var(--c-muted); font: inherit; font-size: 13px; font-weight: 700; cursor: pointer; transition: color 0.2s; white-space: nowrap; }
    .tab:hover { color: var(--c-ink); }
    .tab.on { color: var(--c-brand); }
    .ink { position: absolute; z-index: 0; left: 0; top: 4px; bottom: 4px; border-radius: 10px; background: var(--bg-surface); box-shadow: 0 2px 8px -2px rgba(10, 14, 35, 0.18); transition: transform 0.35s var(--c-ease), width 0.35s var(--c-ease); }
    .tab-count { min-width: 20px; height: 20px; padding: 0 6px; display: inline-flex; align-items: center; justify-content: center; border-radius: 999px; background: color-mix(in srgb, var(--primary) 7%, transparent); color: var(--c-ink-2); font-size: 11px; font-weight: 800; }
    .tab.on .tab-count { background: var(--c-brand-soft); color: var(--c-brand); }
    .tab-count--dot { min-width: 8px; width: 8px; height: 8px; padding: 0; background: var(--c-cond); }

    .panel { animation: cmpFadeUp 0.45s var(--c-ease) both; }
    .pad { padding: 18px 20px; }
    .col { display: flex; flex-direction: column; gap: 16px; min-width: 0; }
    .overview { display: grid; grid-template-columns: minmax(0, 1.25fr) minmax(0, 1fr); gap: 16px; align-items: start; }

    .defs { display: grid; grid-template-columns: 1fr 1fr; gap: 14px 20px; margin: 14px 0 0; }
    .def dt { font-size: 11px; font-weight: 700; color: var(--c-faint); text-transform: uppercase; letter-spacing: 0.05em; }
    .def dd { margin: 4px 0 0; font-size: 13.5px; font-weight: 600; }
    .def--wide { grid-column: 1 / -1; }
    .def--wide dd { font-weight: 500; color: var(--c-ink-2); }
    .owner { display: flex; align-items: center; gap: 8px; }

    .gauges { display: flex; gap: 22px; margin-top: 16px; flex-wrap: wrap; }
    .gauge { display: flex; flex-direction: column; align-items: center; gap: 8px; }
    .gauge-ring, .ring { --p: 0; width: 84px; height: 84px; border-radius: 50%; display: inline-flex; align-items: center; justify-content: center; background: conic-gradient(var(--tone, var(--c-brand-3)) calc(var(--p) * 1%), var(--bg-surface-subtle) 0); position: relative; }
    .gauge-ring::before, .ring::before { content: ''; position: absolute; inset: 8px; border-radius: 50%; background: var(--bg-surface); }
    .gauge-ring b, .ring b { position: relative; font-size: 17px; font-weight: 800; letter-spacing: -0.02em; }
    .gauge-num { width: 84px; height: 84px; display: inline-flex; align-items: center; justify-content: center; font-size: 30px; font-weight: 800; letter-spacing: -0.03em; }
    .gauge-l { font-size: 12px; font-weight: 600; color: var(--c-muted); }
    .soft-empty { display: flex; align-items: center; gap: 12px; margin-top: 14px; padding: 16px; border-radius: 12px; background: var(--c-surface-2); color: var(--c-muted); font-size: 13px; border: 1px dashed var(--c-line); }
    .soft-empty svg { color: var(--brand-text); flex-shrink: 0; }
    .soft-empty--row { margin: 12px 16px; }

    .setup-head { display: flex; align-items: center; justify-content: space-between; gap: 12px; }
    .ring { width: 54px; height: 54px; flex-shrink: 0; }
    .ring::before { inset: 6px; }
    .ring b { font-size: 12.5px; }
    .steps { list-style: none; margin: 14px 0 0; padding: 0; display: flex; flex-direction: column; gap: 4px; }
    .step { display: flex; align-items: center; gap: 12px; padding: 10px 8px; border-radius: 12px; transition: background 0.2s; }
    .step:hover { background: var(--c-surface-2); }
    .tick { width: 24px; height: 24px; border-radius: 50%; border: 2px solid var(--border-dark); color: transparent; display: inline-flex; align-items: center; justify-content: center; flex-shrink: 0; transition: all 0.35s var(--c-spring); }
    .step--done .tick { background: var(--primary); border-color: var(--primary); color: var(--text-on-primary); animation: cmpPop 0.4s var(--c-spring) both; }
    .step-text { flex: 1; display: flex; flex-direction: column; min-width: 0; }
    .step-text b { font-size: 13.5px; }
    .step-text small { font-size: 12px; color: var(--c-muted); }
    .step--done .step-text b { color: var(--c-brand-2); }

    /* Audience */
    .p-head { display: flex; align-items: center; justify-content: space-between; gap: 12px; flex-wrap: wrap; padding: 16px 18px; }
    .p-head--bare { padding: 0 2px 12px; }
    .p-title { display: flex; align-items: center; gap: 10px; }
    .p-tools { display: flex; align-items: center; gap: 10px; flex-wrap: wrap; }
    .mini-search { position: relative; display: flex; align-items: center; color: var(--c-faint); }
    .mini-search svg { position: absolute; left: 10px; pointer-events: none; }
    .mini-search input { height: 32px; width: 210px; padding: 0 10px 0 30px; border: 1px solid var(--c-line); border-radius: 10px; font: inherit; font-size: 12.5px; background: var(--bg-surface); transition: border-color 0.18s, box-shadow 0.18s, width 0.25s var(--c-ease); }
    .mini-search input:focus { outline: none; width: 250px; border-color: var(--c-brand-3); box-shadow: 0 0 0 3px var(--c-brand-ring); }
    .rows { border-top: 1px solid var(--c-line-2); }
    .arow { display: grid; grid-template-columns: minmax(220px, 2fr) 1.1fr 1fr 0.9fr minmax(110px, auto); align-items: center; gap: 14px; padding: 11px 18px; border-bottom: 1px solid var(--c-line-2); font-size: 13px; transition: background 0.18s; }
    .arow:not(.arow--head):hover { background: var(--c-surface-2); }
    .arow--head { padding-top: 9px; padding-bottom: 9px; font-size: 11px; font-weight: 800; color: var(--c-faint); text-transform: uppercase; letter-spacing: 0.06em; background: var(--c-surface-2); }
    .who { display: flex; align-items: center; gap: 12px; min-width: 0; }
    .who-text { display: flex; flex-direction: column; min-width: 0; }
    .who-text small { color: var(--c-muted); font-size: 12px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
    .who-name { font-weight: 700; color: var(--c-ink); text-decoration: none; }
    a.who-name:hover { color: var(--c-brand-2); text-decoration: underline; }
    .who-name--lock { color: var(--c-muted); font-style: italic; font-weight: 600; }
    .arow-end { display: flex; align-items: center; justify-content: flex-end; gap: 6px; }
    .rm { opacity: 0; transition: opacity 0.15s; }
    .arow:hover .rm, .rm:focus-visible { opacity: 1; }

    /* Emails */
    .egrid { display: grid; grid-template-columns: repeat(auto-fill, minmax(360px, 1fr)); gap: 14px; }
    .ecard { padding: 16px 18px 12px; display: flex; flex-direction: column; gap: 8px; min-width: 0; }
    .ecard-head { display: flex; align-items: center; gap: 10px; }
    .enum { width: 26px; height: 26px; border-radius: 9px; background: var(--c-brand-soft); color: var(--c-brand-2); font-weight: 800; font-size: 12.5px; display: inline-flex; align-items: center; justify-content: center; flex-shrink: 0; }
    .etitle { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; font-size: 14.5px; }
    .esubject { margin: 2px 0 0; font-weight: 600; font-size: 13.5px; color: var(--c-ink); }
    .esnippet { margin: 0; color: var(--c-muted); font-size: 12.5px; display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden; }
    .esender { display: flex; align-items: center; gap: 7px; font-size: 12px; color: var(--c-muted); margin-top: 2px; }
    .estats { display: flex; gap: 6px; flex-wrap: wrap; }
    .estat { font-size: 11.5px; font-weight: 600; padding: 3px 9px; border-radius: 999px; }
    .estat b { font-weight: 800; }
    .estat--green { background: var(--c-send-soft); color: var(--c-send); }
    .estat--blue { background: var(--c-info-soft); color: var(--c-info); }
    .estat--amber { background: var(--c-wait-soft); color: var(--c-wait); }
    .estat--red { background: var(--c-danger-soft); color: var(--c-danger); }
    .eactions { display: flex; align-items: center; gap: 2px; margin-top: auto; padding-top: 8px; border-top: 1px solid var(--c-line-2); }
    .spacer { flex: 1; }
    .ecard--new { border: 2px dashed var(--primary-200); border-radius: var(--c-radius); background: transparent; box-shadow: none; align-items: center; justify-content: center; text-align: center; cursor: pointer; min-height: 170px; font: inherit; color: var(--c-muted); transition: all 0.25s var(--c-ease); }
    .ecard--new:hover { border-color: var(--c-brand-3); background: var(--c-brand-soft); color: var(--c-brand-2); transform: translateY(-2px); }
    .ecard--new b { font-size: 14px; color: var(--c-ink); }
    .ecard--new small { font-size: 12px; }
    .plus { width: 44px; height: 44px; border-radius: 50%; background: var(--c-brand-soft); color: var(--c-brand-2); display: inline-flex; align-items: center; justify-content: center; transition: transform 0.3s var(--c-spring); }
    .ecard--new:hover .plus { transform: rotate(90deg) scale(1.1); background: var(--bg-surface); }
    .ethumb { position: relative; display: block; width: 100%; height: 190px; padding: 0; border: 1px solid var(--c-line); border-radius: 12px; overflow: hidden; cursor: pointer; background: var(--bg-surface-subtle); transition: border-color 0.2s, box-shadow 0.25s var(--c-ease); }
    .ethumb:hover { border-color: var(--c-brand-3); box-shadow: 0 8px 22px -12px rgba(10, 14, 35, 0.45); }
    .ethumb:focus-visible { outline: none; box-shadow: 0 0 0 3px var(--c-brand-ring); }
    .ethumb-hint { position: absolute; right: 10px; bottom: 10px; padding: 4px 12px; border-radius: 999px; background: color-mix(in srgb, var(--primary) 78%, transparent); color: var(--text-on-primary); font-size: 11.5px; font-weight: 700; opacity: 0; transform: translateY(4px); transition: opacity 0.2s, transform 0.25s var(--c-ease); }
    .ethumb:hover .ethumb-hint { opacity: 1; transform: none; }
    .empty-actions { display: flex; gap: 8px; flex-wrap: wrap; justify-content: center; margin-top: 6px; }
    .preview-body { font-size: 13px; overflow-wrap: anywhere; }

    /* Journey tab */
    .approval { margin-bottom: 14px; }
    .ap-head { display: flex; gap: 12px; align-items: flex-start; }
    .ap-ico { width: 34px; height: 34px; border-radius: 10px; background: var(--c-send-soft); color: var(--c-send); display: inline-flex; align-items: center; justify-content: center; flex-shrink: 0; }
    .ap-rows { display: flex; flex-direction: column; gap: 8px; margin-top: 12px; }
    .ap-row { display: flex; align-items: center; gap: 10px; flex-wrap: wrap; padding: 8px 10px; border-radius: 10px; background: var(--c-surface-2); }
    .ap-name { font-weight: 700; flex: 1; }
    .ap-name em { font-weight: 500; color: var(--c-muted); font-style: normal; }

    /* Analytics */
    .tiles { display: grid; grid-template-columns: repeat(6, 1fr); gap: 12px; margin-bottom: 14px; }
    .tile { padding: 14px 16px; display: flex; flex-direction: column; gap: 2px; position: relative; overflow: hidden; }
    .tile::before { content: ''; position: absolute; left: 0; top: 0; bottom: 0; width: 4px; background: var(--tone); opacity: 0.85; }
    .t-l { font-size: 11.5px; font-weight: 700; color: var(--c-muted); text-transform: uppercase; letter-spacing: 0.05em; }
    .t-n { font-size: 28px; font-weight: 800; letter-spacing: -0.03em; line-height: 1.2; font-variant-numeric: tabular-nums; color: var(--tone); }
    .t-s { font-size: 12px; color: var(--c-faint); }
    .agrid { display: grid; grid-template-columns: repeat(auto-fit, minmax(340px, 1fr)); gap: 14px; margin-bottom: 14px; }

    .funnel { display: flex; flex-direction: column; gap: 14px; margin-top: 16px; }
    .frow-top { display: flex; justify-content: space-between; font-size: 13px; margin-bottom: 6px; font-weight: 600; }
    .frow-top b { font-weight: 800; }
    .frow-top small { font-weight: 600; color: var(--c-muted); }
    .fbar { height: 12px; border-radius: 99px; background: var(--bg-surface-subtle); overflow: hidden; }
    .fbar i { display: block; height: 100%; border-radius: 99px; transform-origin: left; animation: grow 1s var(--c-ease) both; background: linear-gradient(90deg, var(--primary), var(--musubi-cyan)); }
    .fbar i[data-tone='blue'] { background: linear-gradient(90deg, var(--primary), var(--musubi-cyan)); }
    .fbar i[data-tone='indigo'] { background: linear-gradient(90deg, var(--viz-blue), var(--viz-violet)); }
    .fbar i[data-tone='amber'] { background: linear-gradient(90deg, var(--viz-amber), var(--warning)); }
    @keyframes grow { from { transform: scaleX(0); } }

    .donut-wrap { display: flex; align-items: center; gap: 26px; margin-top: 16px; flex-wrap: wrap; }
    .donut { width: 128px; height: 128px; border-radius: 50%; position: relative; display: inline-flex; flex-direction: column; align-items: center; justify-content: center; animation: cmpPop 0.6s var(--c-ease) both; }
    .donut::before { content: ''; position: absolute; inset: 15px; border-radius: 50%; background: var(--bg-surface); }
    .donut b { position: relative; font-size: 24px; font-weight: 800; letter-spacing: -0.03em; line-height: 1; }
    .donut small { position: relative; font-size: 11px; color: var(--c-muted); font-weight: 600; margin-top: 2px; }
    .legend { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; gap: 9px; font-size: 13px; }
    .legend li { display: flex; align-items: center; gap: 9px; }
    .legend i { width: 10px; height: 10px; border-radius: 3px; flex-shrink: 0; }
    .legend b { margin-left: 4px; font-weight: 800; }
    .reasons { display: flex; gap: 6px; flex-wrap: wrap; margin-top: 14px; }

    .etable { margin-top: 12px; }
    .erow { display: grid; grid-template-columns: minmax(150px, 1.6fr) 0.7fr 1.5fr 1.5fr 0.7fr 0.7fr; gap: 14px; align-items: center; padding: 11px 6px; border-bottom: 1px solid var(--c-line-2); font-size: 13px; font-variant-numeric: tabular-nums; }
    .erow:last-child { border-bottom: 0; }
    .erow--head { font-size: 11px; font-weight: 800; color: var(--c-faint); text-transform: uppercase; letter-spacing: 0.06em; padding-top: 4px; }
    .erow small { color: var(--c-muted); }
    .erow .bad { color: var(--c-danger); font-weight: 800; }
    .mbar { display: block; height: 5px; border-radius: 99px; background: var(--bg-surface-subtle); overflow: hidden; margin-bottom: 4px; max-width: 120px; }
    .mbar i { display: block; height: 100%; border-radius: 99px; background: var(--tone); transform-origin: left; animation: grow 0.9s var(--c-ease) both; }

    .links { display: flex; flex-direction: column; gap: 12px; margin-top: 14px; }
    .lrow { display: grid; grid-template-columns: minmax(160px, 1.4fr) 1fr auto; gap: 14px; align-items: center; font-size: 13px; }
    .lurl { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-weight: 600; color: var(--c-info); }
    .lbar { height: 8px; border-radius: 99px; background: var(--bg-surface-subtle); overflow: hidden; }
    .lbar i { display: block; height: 100%; border-radius: 99px; background: linear-gradient(90deg, var(--viz-blue), var(--viz-violet)); transform-origin: left; animation: grow 0.9s var(--c-ease) both; }
    .ln { color: var(--c-muted); font-size: 12.5px; white-space: nowrap; }
    .ln b { color: var(--c-ink); }
    .erow--click { cursor: pointer; border-radius: 8px; transition: background 0.15s; }
    .erow--click:hover { background: var(--c-surface-2); }
    .erow--on { background: var(--c-brand-soft); }
    .echips { display: flex; gap: 6px; flex-wrap: wrap; margin: 14px 0 4px; }
    .echip { display: inline-flex; align-items: center; gap: 8px; padding: 6px 12px 6px 6px; border-radius: 99px; border: 1px solid var(--c-line); background: var(--bg-surface); font: inherit; font-size: 12.5px; font-weight: 600; color: var(--c-ink-2); cursor: pointer; transition: all 0.18s var(--c-ease); }
    .echip:hover { border-color: var(--c-brand-3); transform: translateY(-1px); }
    .echip-n { width: 20px; height: 20px; border-radius: 50%; display: inline-flex; align-items: center; justify-content: center; background: var(--c-surface-2); font-size: 11px; font-weight: 800; }
    .echip.on { background: var(--gradient-primary); color: var(--text-on-primary); border-color: transparent; }
    .echip.on .echip-n { background: color-mix(in srgb, var(--bg-surface) 22%, transparent); }
    .eattach { display: inline-flex; align-items: center; gap: 6px; font-size: 12px; font-weight: 600; color: var(--c-muted); }
    .esub-row { display: flex; align-items: center; justify-content: space-between; gap: 12px; flex-wrap: wrap; }
    .esub { margin: 12px 2px 0; font-size: 13px; color: var(--c-muted); }
    .esub b { color: var(--c-ink); }
    .mtiles { display: grid; grid-template-columns: repeat(6, 1fr); gap: 10px; margin-top: 12px; }
    .mtile { border: 1px solid var(--c-line-2); border-left: 3px solid var(--tone); border-radius: 10px; padding: 10px 12px; display: flex; flex-direction: column; gap: 1px; background: var(--bg-surface); }
    .mtile b { font-size: 22px; font-weight: 800; letter-spacing: -0.02em; color: var(--tone); font-variant-numeric: tabular-nums; }
    .mtile small { font-size: 11.5px; color: var(--c-faint); }
    .elinks { margin-top: 16px; display: flex; flex-direction: column; gap: 10px; }
    .elinks-h { font-size: 11px; font-weight: 800; color: var(--c-faint); text-transform: uppercase; letter-spacing: 0.06em; }
    .erec { grid-template-columns: minmax(190px, 1.4fr) minmax(90px, 0.9fr) minmax(190px, 1.7fr) minmax(110px, 0.9fr) minmax(110px, 0.9fr); }
    .jp { position: relative; }
    .jp-top { display: flex; justify-content: space-between; align-items: baseline; gap: 12px; margin-bottom: 8px; font-size: 12.5px; }
    .jp-title { font-weight: 800; font-size: 11.5px; text-transform: uppercase; letter-spacing: 0.06em; color: var(--c-muted); }
    .jp-nums { color: var(--c-ink-2); }
    .jp-nums b { color: var(--c-ink); font-weight: 800; font-variant-numeric: tabular-nums; }
    .jp-nums em { font-style: normal; font-weight: 800; color: var(--c-brand-2); margin-left: 10px; }
    .jp-bar { height: 10px; border-radius: 99px; background: var(--bg-surface-subtle); overflow: hidden; }
    .jp-bar i { display: block; height: 100%; border-radius: 99px; background: linear-gradient(90deg, var(--primary), var(--musubi-cyan)); transition: width 0.9s var(--c-ease); position: relative; overflow: hidden; }
    .jp[data-live='true'] .jp-bar i::after { content: ''; position: absolute; inset: 0; background: linear-gradient(100deg, transparent 20%, color-mix(in srgb, var(--bg-surface) 55%, transparent) 50%, transparent 80%); transform: translateX(-100%); animation: jpShine 2.2s ease-in-out infinite; }
    @keyframes jpShine { to { transform: translateX(100%); } }
    @media (prefers-reduced-motion: reduce) { .jp[data-live='true'] .jp-bar i::after { animation: none; } }

    .seg-row { display: flex; gap: 6px; flex-wrap: wrap; margin-top: 14px; }
    .seg { display: inline-flex; align-items: center; gap: 7px; padding: 6px 12px; border-radius: 99px; border: 1px solid var(--c-line); background: var(--bg-surface); font: inherit; font-size: 12.5px; font-weight: 600; color: var(--c-ink-2); cursor: pointer; transition: all 0.18s var(--c-ease); }
    .seg b { font-weight: 800; font-variant-numeric: tabular-nums; color: var(--c-muted); }
    .seg:hover { border-color: var(--c-brand-3); transform: translateY(-1px); }
    .seg.on { background: var(--gradient-primary); color: var(--text-on-primary); border-color: transparent; }
    .seg.on b { color: var(--text-on-primary); }
    .seg-hint { margin: 10px 2px 0; font-size: 12.5px; color: var(--c-muted); min-height: 18px; }
    .ptable { margin-top: 8px; }
    .prow { display: grid; grid-template-columns: minmax(200px, 1.5fr) minmax(100px, 1fr) minmax(180px, 1.6fr) 0.5fr minmax(110px, 0.9fr); gap: 14px; align-items: center; padding: 10px 6px; border-bottom: 1px solid var(--c-line-2); font-size: 13px; }
    .prow--head { font-size: 11px; font-weight: 800; color: var(--c-faint); text-transform: uppercase; letter-spacing: 0.06em; padding-top: 4px; }
    .pwho { display: flex; align-items: center; gap: 10px; min-width: 0; }
    .pwho-t { display: flex; flex-direction: column; min-width: 0; }
    .pwho-t small { color: var(--c-muted); font-size: 12px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
    .pco { color: var(--c-ink-2); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
    .pchips { display: flex; gap: 5px; flex-wrap: wrap; }
    .pnum { font-variant-numeric: tabular-nums; }
    .pwhen { color: var(--c-muted); font-size: 12.5px; }
    .foot { margin: 12px 4px 0; font-size: 12px; color: var(--c-faint); max-width: 820px; }

    @media (max-width: 1100px) {
      .overview { grid-template-columns: 1fr; }
      .tiles { grid-template-columns: repeat(3, 1fr); }
      .mtiles { grid-template-columns: repeat(3, 1fr); }
    }
    @media (max-width: 760px) {
      .tiles { grid-template-columns: repeat(2, 1fr); }
      .arow { grid-template-columns: 1fr auto; }
      .arow > :nth-child(2), .arow > :nth-child(3), .arow > :nth-child(4) { display: none; }
      .arow--head { display: none; }
      .erow { grid-template-columns: 1.4fr 1fr 1fr; }
      .erow > :nth-child(n+4) { display: none; }
      .lrow { grid-template-columns: 1fr; }
      .prow { grid-template-columns: 1.4fr 1fr; }
      .mtiles { grid-template-columns: repeat(2, 1fr); }
      .erec > :nth-child(4), .erec > :nth-child(5) { display: none; }
      .prow > :nth-child(2), .prow > :nth-child(4), .prow > :nth-child(5), .prow--head { display: none; }
      .defs { grid-template-columns: 1fr; }
    }
  `]
})
export class CampaignDetailPageComponent implements OnInit {
  private route = inject(ActivatedRoute);
  private router = inject(Router);
  private api = inject(CampaignApiService);
  private toast = inject(ToastService);
  readonly google = inject(GoogleConnectionService);
  readonly rbac = inject(RbacService);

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
  /** An add-people request is running: the dialog's buttons wait, so a second click cannot repeat it. */
  pickerBusy = signal(false);
  showFollowUp = signal(false);
  showClone = signal(false);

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
  @ViewChild(JourneyBuilderComponent) private journeyBuilder?: JourneyBuilderComponent;
  /** The journey step an email is being written for. */
  writingFor = signal<{ nodeId: string; placement: string | null } | null>(null);
  journeyView = signal<JourneyView | null>(null);
  /** The journey step whose people are being listed. */
  peopleOnStep = signal<{ step: number; title: string; waiting: boolean } | null>(null);
  analyticsLoading = signal(false);
  selectedEmailId = signal<string | null>(null);
  emailAnalysis = signal<EmailAnalysis | null>(null);
  emailLoading = signal(false);
  emailSegment = signal<EmailSegment>('all');
  emailPage = signal(0);
  readonly recipientPageSize = 10;
  readonly emailSegments = EMAIL_SEGMENTS;
  private destroyRef = inject(DestroyRef);

  @ViewChild('tabBar') tabBar?: ElementRef<HTMLElement>;
  inkX = signal(0);
  inkW = signal(0);
  audienceFilter = signal('');
  emailStartMode = signal<EmailContentType>('RICH_TEXT');
  private thumbCache = new Map<string, string>();

  private live = inject(LiveUpdatesService);

  constructor() {
    // Status, progress and audience changed by someone else (or by the sending worker) appear without a refresh.
    onLiveChanges(this.live.watch(c => c.type === 'CAMPAIGN' && c.recordId === this.campaign()?.id), b => {
      const c = this.campaign();
      if (!c) return;
      this.loadCampaign(c.id, true);
      if (this.showsFigures()) this.loadAnalytics(true);
      if (this.tab() === 'audience' && (b.overflow || b.changes.some(x => x.kind === 'RELATED'))) {
        this.loadAudience(this.audiencePage());
      }
    });
  }

  ngOnInit(): void {
    this.google.load();
    this.loadSendingStatus();
    this.route.paramMap.subscribe(params => {
      const id = params.get('id');
      if (!id) return;
      if (this.campaign() && this.campaign()!.id !== id) this.forgetCampaign();
      this.loadCampaign(id);
    });
    // While a campaign is running, keep its progress and numbers current.
    const timer = setInterval(() => {
      const c = this.campaign();
      if (!c || c.status !== 'ACTIVE' || document.hidden) return;
      this.loadCampaign(c.id, true);
      if (this.showsFigures()) this.loadAnalytics(true);
    }, 20000);
    this.destroyRef.onDestroy(() => clearInterval(timer));
  }

  showJourneyProgress(c: Campaign): boolean {
    return c.journeySteps > 0 && c.status !== 'DRAFT' && c.contactCount > 0;
  }

  /** The tabs that draw live figures. */
  private showsFigures(): boolean {
    return this.tab() === 'analytics' || this.tab() === 'journey';
  }

  /** The progress card of the journey tab: once someone is under way or done. */
  progressToShow(c: Campaign): JourneyProgress | null {
    const p = this.analytics()?.journey;
    const started = !!p && p.active + p.completed + p.exited > 0;
    return started && p!.percent !== null && c.status !== 'DRAFT' && c.status !== 'SCHEDULED' ? p! : null;
  }

  journeyPct(c: Campaign): number {
    return c.contactCount ? Math.min(100, (c.journeyFinished / c.contactCount) * 100) : 0;
  }

  /** Moving to another campaign (after a copy, say): nothing of the previous one may stay on screen. */
  private forgetCampaign(): void {
    this.campaign.set(undefined);
    this.emails.set([]);
    this.audience.set([]);
    this.audienceTotal.set(0);
    this.audienceTotalPages.set(0);
    this.audiencePage.set(0);
    this.analytics.set(null);
    this.journeyView.set(null);
    this.peopleOnStep.set(null);
    this.selectedEmailId.set(null);
    this.emailAnalysis.set(null);
    this.emailSegment.set('all');
    this.emailPage.set(0);
    this.showPicker.set(false);
    this.showEmailModal.set(false);
    this.showFollowUp.set(false);
    this.showClone.set(false);
  }

  /** A campaign was made from the people of a group: go to it. */
  onFollowUpCreated(r: CreatedCampaignResult): void {
    this.showFollowUp.set(false);
    const left = [r.skippedUnsubscribed ? `${r.skippedUnsubscribed} unsubscribed` : '', r.skippedNoAccess ? `${r.skippedNoAccess} you cannot access` : '']
      .filter(Boolean).join(' and ');
    this.toast.success(`Created "${r.name}" with ${r.added} ${r.added === 1 ? 'person' : 'people'}${left ? ` (${left} left out)` : ''}`);
    void this.router.navigate(['/campaigns', r.campaignId]);
  }

  /** The campaign was duplicated: go to the copy, which is a draft ready to edit. */
  onCloned(r: CloneResult): void {
    this.showClone.set(false);
    const parts = [`${r.emails} ${r.emails === 1 ? 'email' : 'emails'}`, `${r.audience} ${r.audience === 1 ? 'person' : 'people'}`];
    this.toast.success(`Created "${r.name}" (${parts.join(', ')}). Edit it, then activate it when ready.${r.skippedNoAccess ? ` ${r.skippedNoAccess} contacts you cannot access were not copied.` : ''}`);
    void this.router.navigate(['/campaigns', r.campaignId]);
  }

  loadCampaign(id: string, keepTab = false): void {
    this.loadError.set(false);
    this.api.get(id).subscribe({
      next: res => {
        this.campaign.set(res.data);
        if (!keepTab) this.tab.set('overview');
        setTimeout(() => this.moveInk());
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
        this.loadAnalytics(true);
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
        this.refresh();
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

  loadAnalytics(quiet = false): void {
    const c = this.campaign();
    if (!c) return;
    if (!quiet) this.analyticsLoading.set(true);
    this.api.analytics(c.id).subscribe({
      next: res => {
        this.analytics.set(res.data);
        this.analyticsLoading.set(false);
        const current = this.selectedEmailId();
        if (!current || !res.data.emails.some(e => e.emailId === current)) {
          this.selectedEmailId.set(res.data.emails[0]?.emailId ?? null);
          this.emailAnalysis.set(null);
        }
        if (this.tab() === 'analytics') this.loadEmailAnalysis(!!this.emailAnalysis());
      },
      error: (err) => {
        this.analyticsLoading.set(false);
        // a background refresh that fails keeps the figures on screen and tries again
        if (quiet && this.analytics()) return;
        this.analytics.set(null);
        this.toast.error(err, 'Could not load the analytics');
      }
    });
  }

  /** Opens one email's analysis. Called with no id it keeps the current choice (or picks the first email). */
  selectEmail(emailId: string | null, scroll = false): void {
    const c = this.campaign();
    if (!c || !emailId) return;
    if (this.selectedEmailId() !== emailId) {
      this.selectedEmailId.set(emailId);
      this.emailAnalysis.set(null);
      this.emailSegment.set('all');
      this.emailPage.set(0);
    }
    this.loadEmailAnalysis();
    if (scroll) setTimeout(() => document.getElementById('each-email')?.scrollIntoView({ behavior: 'smooth', block: 'start' }));
  }

  loadEmailAnalysis(quiet = false): void {
    const c = this.campaign();
    const id = this.selectedEmailId();
    if (!c || !id) return;
    if (!quiet) this.emailLoading.set(true);
    this.api.emailAnalysis(c.id, id).subscribe({
      next: res => {
        if (this.selectedEmailId() === id) this.emailAnalysis.set(res.data);
        this.emailLoading.set(false);
      },
      error: (err) => {
        this.emailLoading.set(false);
        if (!quiet) this.toast.error(err, 'Could not load this email');
      }
    });
  }

  emailSegCount(key: EmailSegment): number {
    return (this.emailAnalysis()?.recipients ?? []).filter(r => inEmailSegment(r, key)).length;
  }

  shownRecipients(): EmailRecipient[] {
    const key = this.emailSegment();
    return (this.emailAnalysis()?.recipients ?? []).filter(r => inEmailSegment(r, key));
  }

  /** One page of the recipients of the chosen email (the filter is applied first). */
  pagedRecipients(): EmailRecipient[] {
    const all = this.shownRecipients();
    const last = Math.max(0, Math.ceil(all.length / this.recipientPageSize) - 1);
    const from = Math.min(this.emailPage(), last) * this.recipientPageSize;
    return all.slice(from, from + this.recipientPageSize);
  }

  recipientPages(): number {
    return Math.max(1, Math.ceil(this.shownRecipients().length / this.recipientPageSize));
  }

  emailSegHint(): string {
    switch (this.emailSegment()) {
      case 'opened': return 'They read this email (opens are approximate).';
      case 'clicked': return 'They clicked a link in this email: the warmest leads.';
      case 'replied': return 'They answered this email.';
      case 'notOpened': return 'Got this email but no open yet. They did not reach the later steps that depend on it.';
      case 'unsubscribed': return 'These addresses opted out. Do not email them again.';
      case 'notSent': return 'This email did not go to these people: failed, skipped (for example unsubscribed) or still waiting.';
      default: return 'Everyone this email was meant for, most engaged first.';
    }
  }

  maxLinkClicks(m: EmailAnalysis): number {
    return Math.max(1, ...m.links.map(l => l.totalClicks));
  }

  hostOf(url: string): string {
    try { return new URL(url).hostname.replace(/^www\./, ''); } catch { return url; }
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
    setTimeout(() => this.moveInk());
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

  /** Slides the highlight under the active tab. */
  private moveInk(): void {
    const el = this.tabBar?.nativeElement.querySelector<HTMLElement>('button.on');
    if (!el) return;
    this.inkX.set(el.offsetLeft);
    this.inkW.set(el.offsetWidth);
  }

  @HostListener('window:resize')
  onResize(): void {
    this.moveInk();
  }

  /** 0 draft, 1 running, 2 finished: where the campaign is on the progress line in the header. */
  lifeStage(c: Campaign): number {
    switch (c.status) {
      case 'ACTIVE':
      case 'PAUSED': return 1;
      case 'COMPLETED':
      case 'ARCHIVED': return 2;
      default: return 0;
    }
  }

  setupDone(c: Campaign): number {
    return [c.contactCount > 0, c.emailCount > 0, c.journeySteps > 0, c.status !== 'DRAFT'].filter(Boolean).length;
  }

  filteredAudience(): AudienceMember[] {
    const q = this.audienceFilter().trim().toLowerCase();
    if (!q) return this.audience();
    return this.audience().filter(m =>
      [m.name, m.email, m.companyName, m.lifecycleStage].some(v => (v ?? '').toLowerCase().includes(q)));
  }

  lifecycleTone(stage: string): string {
    const s = stage.toLowerCase();
    if (s.includes('customer')) return 'cmp-chip--green';
    if (s.includes('qualified') || s.includes('opportunity')) return 'cmp-chip--indigo';
    if (s.includes('lead') || s.includes('new')) return 'cmp-chip--blue';
    return '';
  }

  snippet(html: string | null | undefined): string {
    return (html ?? '').replace(/<[^>]*>/g, ' ').replace(/&nbsp;/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 140);
  }

  inJourney(e: CampaignEmail): boolean {
    return !!this.journeyView()?.journey?.steps.some(s => s.emailId === e.id);
  }

  funnelRows(a: CampaignAnalytics): FunnelRow[] {
    const base = a.sent || 1;
    return [
      { label: 'Sent', count: a.sent, ratio: a.sent ? 1 : 0, tone: 'green' },
      { label: 'Opened', count: a.opened, ratio: Math.min(1, a.opened / base), tone: 'blue' },
      { label: 'Clicked', count: a.clicked, ratio: Math.min(1, a.clicked / base), tone: 'indigo' },
      { label: 'Replied', count: a.replied, ratio: Math.min(1, a.replied / base), tone: 'amber' }
    ];
  }

  donutStyle(j: JourneyProgress): string {
    const parts = [
      { n: j.active + j.pending, c: 'var(--viz-blue)' },
      { n: j.completed, c: 'var(--viz-violet)' },
      { n: j.exited, c: 'var(--viz-amber)' }
    ];
    const total = parts.reduce((s, p) => s + p.n, 0);
    if (total === 0) return 'var(--bg-surface-subtle)';
    let at = 0;
    const stops = parts.filter(p => p.n > 0).map(p => {
      const from = at;
      at += (p.n / total) * 100;
      return `${p.c} ${from}% ${at}%`;
    });
    return `conic-gradient(${stops.join(', ')})`;
  }

  linkRatio(a: CampaignAnalytics, clicks: number): number {
    const max = Math.max(1, ...a.topLinks.map(l => l.totalClicks));
    return clicks / max;
  }

  editable(c: Campaign): boolean {
    return c.status !== 'COMPLETED' && c.status !== 'ARCHIVED';
  }

  readonly datesPassed = datesPassed;

  /** Only the owner can approve the journey's sending. */
  isOwner(c: Campaign): boolean {
    return this.rbac.profile()?.id === c.ownerId;
  }

  /** The start date is before today in India time (the schedule job reads dates there). */
  startInPast(c: Campaign): boolean {
    return !!c.startDate && c.startDate < todayInIndia();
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
        if (this.showsFigures()) this.loadAnalytics(true);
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
      error: (err) => {
        this.audience.set([]);
        this.audienceLoading.set(false);
        this.toast.error(err, 'Could not load the audience');
      }
    });
  }

  addContacts(contactIds: string[]): void {
    const c = this.campaign();
    if (!c || this.pickerBusy()) return;
    this.pickerBusy.set(true);
    this.api.addContacts(c.id, contactIds).subscribe({
      next: res => this.addedContacts(res.data),
      error: (err: HttpErrorResponse) => {
        this.pickerBusy.set(false);
        this.toast.error(this.errorMessage(err, 'Could not add contacts'));
      }
    });
  }

  /** Adds everyone the picker's current view, search and filters show. */
  addMatching(request: AddMatchingRequest): void {
    const c = this.campaign();
    if (!c || this.pickerBusy()) return;
    this.pickerBusy.set(true);
    this.api.addMatching(c.id, request).subscribe({
      next: res => this.addedContacts(res.data),
      error: (err: HttpErrorResponse) => {
        this.pickerBusy.set(false);
        this.toast.error(this.errorMessage(err, 'Could not add these contacts'));
      }
    });
  }

  private addedContacts(r: AddContactsResult): void {
    this.pickerBusy.set(false);
    this.showPicker.set(false);
    const parts = [`${r.added} added`];
    if (r.alreadyInCampaign) parts.push(`${r.alreadyInCampaign} already in the campaign`);
    if (r.skipped) parts.push(`${r.skipped} skipped (no email or no access)`);
    this.toast.success(parts.join(', '));
    this.loadAudience(0);
    this.refresh();
  }

  /** People were added from an uploaded CSV. */
  onImported(r: ImportResult): void {
    this.showPicker.set(false);
    const parts = [`${r.added} added`];
    if (r.matchedCrmContacts) parts.push(`${r.matchedCrmContacts} matched existing CRM contacts`);
    if (r.alreadyInCampaign) parts.push(`${r.alreadyInCampaign} already in the campaign`);
    if (r.skipped) parts.push(`${r.skipped} skipped`);
    this.toast.success(parts.join(', '));
    this.loadAudience(0);
    this.refresh();
  }

  /** Members being removed right now: a second click before the first finishes must not send a second request. */
  removing = signal<Set<string>>(new Set());

  removeContact(member: AudienceMember): void {
    const c = this.campaign();
    if (!c || this.removing().has(member.memberId)) return;
    const done = () => this.removing.update(s => { const n = new Set(s); n.delete(member.memberId); return n; });
    this.removing.update(s => new Set(s).add(member.memberId));
    this.api.removeMember(c.id, member.memberId).subscribe({
      next: () => {
        done();
        this.toast.success(member.imported ? 'Person removed from the campaign' : 'Contact removed from the campaign');
        this.loadAudience(this.audience().length === 1 && this.audiencePage() > 0 ? this.audiencePage() - 1 : this.audiencePage());
        this.refresh();
      },
      error: (err: HttpErrorResponse) => {
        done();
        this.toast.error(this.errorMessage(err, 'Could not remove this person'));
      }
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
      error: (err) => {
        this.emails.set([]);
        this.emailsLoading.set(false);
        this.toast.error(err, 'Could not load the emails');
      }
    });
  }

  /** The small picture of an email on its card; built once per version of the email. */
  thumbDoc(e: CampaignEmail): string {
    const key = e.id + '|' + e.updatedAt;
    let doc = this.thumbCache.get(key);
    if (doc === undefined) {
      doc = e.bodyHtml?.trim() ? buildPreviewDoc(e.bodyHtml, e.contentType ?? 'RICH_TEXT', this.campaign()?.ownerName ?? '') : '';
      this.thumbCache.set(key, doc);
    }
    return doc;
  }

  /** A journey step asks for its email: the editor opens with Gemini, which is told where the step sits. */
  writeForStep(step: { nodeId: string; placement: string | null }): void {
    this.openEmailForm(null, 'HTML');
    this.writingFor.set(step);
  }

  openEmailForm(email: CampaignEmail | null, mode: EmailContentType = 'RICH_TEXT'): void {
    this.writingFor.set(null);
    this.editingEmail.set(email);
    this.emailStartMode.set(mode);
    this.showEmailModal.set(true);
  }

  saveEmail(save: EmailStudioSave): void {
    const c = this.campaign();
    if (!c || this.submitting()) return;
    const editing = this.editingEmail();
    this.submitting.set(true);
    const request = editing ? this.api.updateEmail(c.id, editing.id, save.request) : this.api.createEmail(c.id, save.request);
    request.subscribe({
      next: async res => {
        // The email is saved, so the editor closes whatever happens to its files: staying open would let a second
        // Save create the email again. Files that could not be added are reported, and the email can be edited again.
        const problems = await this.syncAttachments(c.id, res.data.id, save);
        this.submitting.set(false);
        this.showEmailModal.set(false);
        const step = this.writingFor();
        this.writingFor.set(null);
        if (step && !editing && this.journeyBuilder?.assignEmail(step.nodeId, res.data.id)) {
          this.toast.info('The email is on the journey step. Save the journey to keep it there.');
        }
        if (problems.length) {
          this.toast.error(`${editing ? 'Email updated' : 'Email added'}, but ${problems.length === 1 ? 'a file' : problems.length + ' files'} could not be attached: ${problems.join(' ')}`);
        } else {
          this.toast.success(editing ? 'Email updated' : 'Email added');
        }
        this.loadEmails();
        this.refresh();
      },
      error: (err: HttpErrorResponse) => {
        this.submitting.set(false);
        this.toast.error(this.errorMessage(err, 'Could not save the email'));
      }
    });
  }

  /** Removes the files taken off the email and uploads the new ones, one at a time. Returns what went wrong, if anything. */
  private async syncAttachments(campaignId: string, emailId: string, save: EmailStudioSave): Promise<string[]> {
    const problems: string[] = [];
    for (const id of save.removedAttachmentIds) {
      try {
        await firstValueFrom(this.api.removeAttachment(campaignId, emailId, id));
      } catch (e) {
        problems.push('A file that was removed could not be taken off the email.');
      }
    }
    for (const file of save.files) {
      try {
        const dataBase64 = await readBase64(file);
        await firstValueFrom(this.api.addAttachment(campaignId, emailId, { fileName: file.name, contentType: file.type, dataBase64 }));
      } catch (e) {
        problems.push(`"${file.name}": ${this.errorMessage(e as HttpErrorResponse, 'upload failed')}.`);
      }
    }
    return problems;
  }

  attachmentNames(email: CampaignEmail): string {
    return email.attachments.map(a => a.fileName).join(', ');
  }

  sendMessage(email: CampaignEmail): string {
    const c = this.campaign();
    const s = this.sendingStatus();
    const who = c?.ownerName || 'the sender';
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
