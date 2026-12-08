import { Component, OnInit, inject, signal, ChangeDetectionStrategy } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router, RouterModule } from '@angular/router';
import { takeCreateFlag } from '../../core/utils/create-flag';
import { Subject, debounceTime } from 'rxjs';
import { HttpErrorResponse } from '@angular/common/http';
import { CampaignApiService } from '../../core/services/api/campaign-api.service';
import { UserApiService, UserDto } from '../../core/services/api/user-api.service';
import { RbacService } from '../../core/auth/rbac.service';
import {
  CAMPAIGN_STATUSES,
  CAMPAIGN_STATUS_LABELS,
  Campaign,
  CampaignRequest,
  CampaignStatus,
  CampaignSummary
} from './models/campaign.model';
import { CampaignFormComponent } from './components/campaign-form/campaign-form.component';
import { ConfirmationDialogComponent } from '../../shared/components/confirmation-dialog/confirmation-dialog.component';
import { PaginationComponent } from '../../shared/components/pagination/pagination.component';
import { ToastService } from '../../core/services/toast.service';
import { CrmDatePipe } from '../../shared/pipes/crm-date.pipe';
import { CountUpDirective } from './ui/count-up.directive';
import { StatusPillComponent } from './ui/status-pill.component';
import { datesPassed } from './ui/campaign-dates';
import { AvatarComponent } from './ui/avatar.component';
import { LiveUpdatesService, onLiveChanges } from '../../core/services/live-updates.service';

@Component({
  selector: 'crm-campaigns-page',
  standalone: true,
  imports: [
    CommonModule,
    FormsModule,
    RouterModule,
    CrmDatePipe,
    CampaignFormComponent,
    ConfirmationDialogComponent,
    PaginationComponent,
    CountUpDirective,
    StatusPillComponent,
    AvatarComponent
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  styleUrls: ['./ui/campaign-theme.css'],
  template: `
    <div class="page">
      <header class="head fade-up">
        <div>
          <h1 class="title">Campaigns</h1>
          <p class="subtitle">Plan, send and track email campaigns.</p>
        </div>
        <button class="cmp-btn cmp-btn--primary" *ngIf="rbac.can('campaign.create')" (click)="openCreateModal()" id="btn-create-campaign">
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round"><path d="M12 5v14M5 12h14"/></svg>
          New campaign
        </button>
      </header>

      <section class="kpis">
        <article class="kpi cmp-card cmp-card--hover fade-up" style="--i: 1; --tone: var(--c-brand-3); --tone-soft: var(--c-brand-soft)">
          <span class="kpi-ico">
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="m3 11 18-8v18L3 13z"/><path d="M11.6 16.8a3 3 0 1 1-5.8-1.6"/></svg>
          </span>
          <div class="kpi-body">
            <span class="kpi-label">Total campaigns</span>
            <span class="kpi-value" [cmpCountUp]="summary()?.totalCampaigns ?? null"></span>
            <span class="kpi-sub">Across every status</span>
          </div>
        </article>
        <article class="kpi cmp-card cmp-card--hover fade-up" style="--i: 2; --tone: var(--brand-text); --tone-soft: var(--primary-50)">
          <span class="kpi-ico">
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="9"/><path d="m10 8 6 4-6 4z" fill="currentColor"/></svg>
          </span>
          <div class="kpi-body">
            <span class="kpi-label">Running now</span>
            <span class="kpi-value" [cmpCountUp]="summary()?.activeCampaigns ?? null"></span>
            <span class="kpi-sub">Sending to their audiences</span>
          </div>
        </article>
        <article class="kpi cmp-card cmp-card--hover fade-up" style="--i: 3; --tone: var(--viz-violet); --tone-soft: var(--primary-50)">
          <span class="kpi-ico">
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M17 21v-2a4 4 0 0 0-4-4H7a4 4 0 0 0-4 4v2"/><circle cx="10" cy="7" r="4"/><path d="M21 21v-2a4 4 0 0 0-3-3.9M16 3.1a4 4 0 0 1 0 7.8"/></svg>
          </span>
          <div class="kpi-body">
            <span class="kpi-label">People in campaigns</span>
            <span class="kpi-value" [cmpCountUp]="summary()?.contactsInCampaigns ?? null"></span>
            <span class="kpi-sub">Unique contacts across audiences</span>
          </div>
        </article>
      </section>

      <section class="toolbar fade-up" style="--i: 4">
        <label class="search">
          <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/></svg>
          <input type="text" class="search-input" placeholder="Search campaigns…" [(ngModel)]="searchQuery" (ngModelChange)="search$.next($event)" aria-label="Search campaigns" />
          <button *ngIf="searchQuery" type="button" class="search-clear" (click)="searchQuery = ''; applyFilters()" aria-label="Clear search">✕</button>
        </label>

        <div class="chips" role="group" aria-label="Filter by status">
          <button type="button" class="fchip" [class.fchip--on]="!statusFilter" (click)="setStatus('')">All</button>
          <button type="button" *ngFor="let s of statuses" class="fchip" [class.fchip--on]="statusFilter === s" [attr.data-status]="s" (click)="setStatus(s)">
            {{ statusLabels[s] }}
          </button>
        </div>

        <select *ngIf="users().length" class="cmp-select owner" [(ngModel)]="ownerFilter" (change)="applyFilters()" aria-label="Filter by owner">
          <option value="">All owners</option>
          <option *ngFor="let u of users()" [value]="u.id">{{ u.name }}</option>
        </select>
      </section>

      <section class="list" aria-live="polite">
        <ng-container *ngIf="loading() && campaigns().length === 0">
          <div *ngFor="let n of [1, 2, 3, 4]" class="row cmp-card sk-row" aria-hidden="true">
            <div class="cmp-skeleton" style="height: 16px; width: 34%"></div>
            <div class="cmp-skeleton" style="height: 12px; width: 22%; margin-top: 10px"></div>
          </div>
        </ng-container>

        <a *ngFor="let item of campaigns(); let i = index; trackBy: trackById" class="row cmp-card cmp-card--hover fade-up" [style.--i]="i"
           [attr.data-status]="item.status" [routerLink]="['/campaigns', item.id]">
          <span class="rail"></span>

          <div class="r-main">
            <div class="r-name">
              <span class="r-title">{{ item.name }}</span>
              <cmp-status-pill [status]="item.status" />
            </div>
            <div class="r-goal" *ngIf="item.goal">{{ item.goal }}</div>
            <div class="r-meta">
              <span class="meta"><cmp-avatar [name]="item.ownerName" [picture]="item.ownerPicture" [size]="20" />{{ item.ownerName }}</span>
              <span class="meta" *ngIf="item.startDate || item.endDate">
                <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="4" width="18" height="18" rx="2"/><path d="M16 2v4M8 2v4M3 10h18"/></svg>
                {{ item.startDate ? (item.startDate | crmDate) : '—' }} – {{ item.endDate ? (item.endDate | crmDate) : '—' }}
              </span>
              <span class="cmp-chip cmp-chip--amber" *ngIf="datesPassed(item)" title="The end date has passed. Open the campaign and choose new dates to run it.">Dates have passed</span>
              <span class="cmp-chip cmp-chip--indigo" *ngIf="item.journeySteps">
                <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M6 3v6a4 4 0 0 0 4 4h4a4 4 0 0 1 4 4v4"/><circle cx="6" cy="3" r="1.5"/></svg>
                {{ item.journeySteps }}-step journey
              </span>
            </div>
            <div class="r-prog" *ngIf="item.journeySteps && item.status !== 'DRAFT' && item.contactCount" [attr.data-live]="item.status === 'ACTIVE'"
                 [title]="item.journeyFinished + ' of ' + item.contactCount + ' contacts finished the journey'">
              <span class="r-prog-bar"><i [style.width.%]="(item.journeyFinished / item.contactCount) * 100"></i></span>
              <span class="r-prog-t">{{ item.journeyFinished | number }}/{{ item.contactCount | number }} finished</span>
            </div>
          </div>

          <div class="r-stats">
            <div class="stat"><span class="stat-n">{{ item.contactCount | number }}</span><span class="stat-l">Audience</span></div>
            <div class="stat"><span class="stat-n">{{ item.emailCount | number }}</span><span class="stat-l">Emails</span></div>
            <div class="stat stat--meter">
              <span class="stat-n">{{ item.openRate === null ? '—' : (item.openRate * 100 | number: '1.0-0') + '%' }}</span>
              <span class="meter" [class.meter--empty]="item.openRate === null"><i [style.width.%]="(item.openRate ?? 0) * 100"></i></span>
              <span class="stat-l">Open rate</span>
            </div>
            <div class="stat stat--meter">
              <span class="stat-n">{{ item.clickRate === null ? '—' : (item.clickRate * 100 | number: '1.0-0') + '%' }}</span>
              <span class="meter meter--blue" [class.meter--empty]="item.clickRate === null"><i [style.width.%]="(item.clickRate ?? 0) * 100"></i></span>
              <span class="stat-l">Click rate</span>
            </div>
            <div class="stat"><span class="stat-n">{{ item.replyCount === null ? '—' : item.replyCount }}</span><span class="stat-l">Replies</span></div>
          </div>

          <div class="r-actions" (click)="$event.preventDefault(); $event.stopPropagation()">
            <button class="cmp-btn cmp-btn--ghost cmp-btn--icon" *ngIf="item.canEdit" (click)="openEditModal(item)" title="Edit campaign" aria-label="Edit campaign">
              <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4z"/></svg>
            </button>
            <button class="cmp-btn cmp-btn--ghost cmp-btn--icon cmp-btn--danger" *ngIf="item.canDelete" (click)="itemToDelete = item" title="Delete campaign" aria-label="Delete campaign">
              <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 6h18M8 6V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2m3 0-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6"/></svg>
            </button>
          </div>
          <svg class="chev" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m9 6 6 6-6 6"/></svg>
        </a>

        <div *ngIf="!loading() && campaigns().length === 0" class="cmp-card empty">
          <div class="cmp-empty">
            <svg width="84" height="84" viewBox="0 0 84 84" fill="none" aria-hidden="true">
              <circle cx="42" cy="42" r="40" fill="var(--primary-50)"/>
              <rect x="20" y="26" width="44" height="32" rx="6" fill="var(--bg-surface)" stroke="var(--primary-200)" stroke-width="2"/>
              <path d="m22 30 20 14 20-14" stroke="var(--brand-text)" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/>
              <circle cx="62" cy="24" r="8" fill="var(--brand-text)"/><path d="M62 20v8M58 24h8" stroke="var(--text-on-primary)" stroke-width="2.2" stroke-linecap="round"/>
            </svg>
            <h3 class="cmp-empty-title">{{ loadError() ? 'Could not load campaigns' : (hasActiveFilters() ? 'No campaigns match' : 'Start your first campaign') }}</h3>
            <p class="cmp-empty-text">
              {{ loadError() ? 'Something went wrong on our side. Try again in a moment.' : (hasActiveFilters() ? 'Try a different search or clear the filters.' : 'Build an audience, write the emails, and let the journey do the follow-up.') }}
            </p>
            <button *ngIf="!loadError() && !hasActiveFilters() && rbac.can('campaign.create')" class="cmp-btn cmp-btn--primary" (click)="openCreateModal()">New campaign</button>
            <button *ngIf="loadError()" class="cmp-btn" (click)="load()">Try again</button>
            <button *ngIf="!loadError() && hasActiveFilters()" class="cmp-btn" (click)="clearFilters()">Clear filters</button>
          </div>
        </div>
      </section>

      <crm-pagination
        [page]="page()"
        [size]="size"
        [totalElements]="totalElements()"
        [totalPages]="totalPages()"
        (pageChange)="onPageChange($event)">
      </crm-pagination>

      <div class="crm-modal-backdrop" *ngIf="showModal" (click)="closeModal()">
        <div class="crm-modal-container rf-modal" (click)="$event.stopPropagation()">
          <div class="crm-modal-header">
            <div class="crm-modal-header-left">
              <div class="crm-type-badge-icon"><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M22 12h-4l-3 9L9 3l-3 9H2"/></svg></div>
              <div class="crm-modal-header-text">
                <h3 class="crm-modal-title">{{ editingItem ? 'Edit campaign' : 'New campaign' }}</h3>
                <p class="crm-modal-subtitle">
                  {{ editingItem ? 'Update the campaign definition' : 'Define the campaign; add its audience and emails next' }}
                </p>
              </div>
            </div>
            <button class="crm-modal-close-btn" (click)="closeModal()" aria-label="Close">✕</button>
          </div>

          <div class="rf-modal-body">
            <crm-campaign-form
              [initialData]="editingItem || undefined"
              [isEditMode]="!!editingItem"
              [submitting]="saving()"
              (save)="handleSave($event)"
              (cancel)="closeModal()">
            </crm-campaign-form>
          </div>
        </div>
      </div>

      <crm-confirmation-dialog
        *ngIf="itemToDelete"
        title="Delete campaign"
        [message]="'Delete \\'' + itemToDelete.name + '\\'? Its audience and emails will be removed too. This cannot be undone.'"
        confirmText="Delete campaign"
        confirmTheme="danger"
        (confirm)="executeDelete()"
        (cancel)="itemToDelete = null">
      </crm-confirmation-dialog>
    </div>
  `,
  styles: [`
    .page { padding: 4px 4px 28px; zoom: 0.8; }
    .r-prog { display: flex; align-items: center; gap: 10px; margin-top: 10px; max-width: 360px; }
    .r-prog-bar { flex: 1; height: 6px; border-radius: 99px; background: var(--bg-surface-subtle); overflow: hidden; }
    .r-prog-bar i { display: block; height: 100%; border-radius: 99px; background: linear-gradient(90deg, var(--primary), var(--musubi-cyan)); transition: width 0.9s var(--c-ease); position: relative; overflow: hidden; }
    .r-prog[data-live='true'] .r-prog-bar i::after { content: ''; position: absolute; inset: 0; background: linear-gradient(100deg, transparent 20%, color-mix(in srgb, var(--bg-surface) 55%, transparent) 50%, transparent 80%); transform: translateX(-100%); animation: rpShine 2.2s ease-in-out infinite; }
    @keyframes rpShine { to { transform: translateX(100%); } }
    @media (prefers-reduced-motion: reduce) { .r-prog[data-live='true'] .r-prog-bar i::after { animation: none; } }
    .r-prog-t { font-size: 11.5px; font-weight: 600; color: var(--c-muted); white-space: nowrap; font-variant-numeric: tabular-nums; }
    .head { display: flex; align-items: flex-end; justify-content: space-between; gap: 16px; flex-wrap: wrap; margin: 6px 0 18px; }
    .title { margin: 0; font-size: 26px; font-weight: 800; letter-spacing: -0.025em; line-height: 1.15; }
    .subtitle { margin: 4px 0 0; color: var(--c-muted); font-size: 13.5px; }

    .kpis { display: grid; grid-template-columns: repeat(3, 1fr); gap: 14px; margin-bottom: 18px; }
    .kpi { display: flex; align-items: center; gap: 14px; padding: 16px 18px; position: relative; overflow: hidden; }
    .kpi::after { content: ''; position: absolute; right: -28px; top: -28px; width: 96px; height: 96px; border-radius: 50%; background: var(--tone-soft); opacity: 0.7; pointer-events: none; }
    .kpi-ico { width: 44px; height: 44px; border-radius: 13px; flex-shrink: 0; display: inline-flex; align-items: center; justify-content: center; color: var(--tone); background: var(--tone-soft); position: relative; z-index: 1; transition: transform 0.3s var(--c-spring); }
    .kpi:hover .kpi-ico { transform: scale(1.08) rotate(-4deg); }
    .kpi-body { display: flex; flex-direction: column; position: relative; z-index: 1; min-width: 0; }
    .kpi-label { font-size: 12px; font-weight: 700; color: var(--c-muted); letter-spacing: 0.01em; }
    .kpi-value { font-size: 30px; font-weight: 800; letter-spacing: -0.03em; line-height: 1.15; font-variant-numeric: tabular-nums; }
    .kpi-sub { font-size: 12px; color: var(--c-faint); }

    .toolbar { display: flex; align-items: center; gap: 12px; flex-wrap: wrap; margin-bottom: 14px; }
    .search { position: relative; display: flex; align-items: center; width: 280px; color: var(--c-faint); }
    .search svg { position: absolute; left: 12px; pointer-events: none; }
    .search-input { width: 100%; height: 38px; padding: 0 34px 0 36px; border: 1px solid var(--c-line); border-radius: 12px; background: var(--bg-surface); font: inherit; font-size: 13px; color: var(--c-ink); transition: border-color 0.18s, box-shadow 0.18s, width 0.25s var(--c-ease); }
    .search-input:focus { outline: none; border-color: var(--c-brand-3); box-shadow: 0 0 0 3px var(--c-brand-ring); }
    .search-input::placeholder { color: var(--c-faint); }
    .search-clear { position: absolute; right: 8px; width: 22px; height: 22px; border: 0; border-radius: 50%; background: var(--bg-surface-subtle); color: var(--c-muted); font-size: 10px; cursor: pointer; }
    .search-clear:hover { background: var(--bg-surface-hover); }

    .chips { display: flex; gap: 6px; flex-wrap: wrap; }
    .fchip { height: 32px; padding: 0 13px; border: 1px solid var(--c-line); border-radius: 999px; background: var(--bg-surface); color: var(--c-ink-2); font: inherit; font-size: 12.5px; font-weight: 600; cursor: pointer; transition: all 0.18s var(--c-ease); }
    .fchip:hover { border-color: var(--border-dark); background: var(--c-brand-soft); transform: translateY(-1px); }
    .fchip--on { background: linear-gradient(135deg, var(--c-brand) 0%, var(--c-brand-2) 100%); border-color: transparent; color: var(--text-on-primary); box-shadow: 0 6px 14px -8px rgba(10, 14, 35, 0.8); }
    .fchip--on:hover { background: linear-gradient(135deg, var(--primary) 0%, var(--c-brand) 100%); }
    .owner { height: 38px; min-width: 150px; margin-left: auto; }

    .list { display: flex; flex-direction: column; gap: 10px; }
    .row { position: relative; display: grid; grid-template-columns: minmax(240px, 1.3fr) minmax(300px, 1.7fr) auto 18px; align-items: center; gap: 18px; padding: 16px 18px 16px 24px; text-decoration: none; color: inherit; overflow: hidden; cursor: pointer; }
    .sk-row { display: block; padding: 20px 24px; }
    .rail { position: absolute; left: 0; top: 0; bottom: 0; width: 5px; background: var(--rail, var(--bg-surface-subtle)); transition: width 0.25s var(--c-ease); }
    .row:hover .rail { width: 8px; }
    .row[data-status='ACTIVE'] { --rail: linear-gradient(180deg, var(--primary), var(--musubi-cyan)); }
    .row[data-status='SCHEDULED'] { --rail: linear-gradient(180deg, var(--primary), var(--musubi-cyan)); }
    .row[data-status='PAUSED'] { --rail: linear-gradient(180deg, var(--viz-amber), var(--warning)); }
    .row[data-status='COMPLETED'] { --rail: linear-gradient(180deg, var(--viz-blue), var(--viz-violet)); }
    .row[data-status='ARCHIVED'] { --rail: var(--bg-surface-subtle); }

    .r-main { min-width: 0; }
    .r-name { display: flex; align-items: center; gap: 10px; flex-wrap: wrap; }
    .r-title { font-size: 15.5px; font-weight: 800; letter-spacing: -0.015em; }
    .r-goal { margin-top: 3px; color: var(--c-muted); font-size: 12.5px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
    .r-meta { display: flex; align-items: center; gap: 12px; flex-wrap: wrap; margin-top: 9px; color: var(--c-ink-2); font-size: 12px; }
    .meta { display: inline-flex; align-items: center; gap: 6px; color: var(--c-muted); }

    .r-stats { display: grid; grid-template-columns: repeat(5, minmax(56px, 1fr)); gap: 14px; }
    .stat { display: flex; flex-direction: column; gap: 3px; min-width: 0; }
    .stat-n { font-size: 17px; font-weight: 800; letter-spacing: -0.02em; font-variant-numeric: tabular-nums; }
    .stat-l { font-size: 11px; font-weight: 600; color: var(--c-faint); text-transform: uppercase; letter-spacing: 0.04em; }
    .meter { height: 5px; border-radius: 99px; background: var(--bg-surface-subtle); overflow: hidden; }
    .meter i { display: block; height: 100%; border-radius: 99px; background: linear-gradient(90deg, var(--primary), var(--musubi-cyan)); transform-origin: left; animation: grow 0.9s var(--c-ease) both; animation-delay: 0.25s; }
    .meter--blue i { background: linear-gradient(90deg, var(--primary), var(--musubi-cyan)); }
    .meter--empty i { width: 0 !important; }
    @keyframes grow { from { transform: scaleX(0); } }

    .r-actions { display: flex; gap: 2px; opacity: 0; transform: translateX(6px); transition: opacity 0.2s, transform 0.25s var(--c-ease); }
    .row:hover .r-actions, .row:focus-within .r-actions { opacity: 1; transform: none; }
    .chev { color: var(--c-faint); transition: transform 0.25s var(--c-ease), color 0.2s; }
    .row:hover .chev { transform: translateX(3px); color: var(--c-brand-3); }

    .empty { margin-top: 4px; }

    @media (max-width: 1100px) {
      .row { grid-template-columns: 1fr 18px; }
      .r-stats { grid-column: 1 / -1; grid-row: 2; }
      .r-actions { grid-column: 1; grid-row: 3; opacity: 1; transform: none; justify-self: end; }
      .kpis { grid-template-columns: 1fr; }
      .owner { margin-left: 0; }
    }
  `]
})
export class CampaignsPageComponent implements OnInit {
  private api = inject(CampaignApiService);
  private userApi = inject(UserApiService);
  private router = inject(Router);
  private route = inject(ActivatedRoute);
  private toast = inject(ToastService);
  rbac = inject(RbacService);

  readonly statuses = CAMPAIGN_STATUSES;
  readonly statusLabels = CAMPAIGN_STATUS_LABELS;
  readonly size = 25;

  campaigns = signal<Campaign[]>([]);
  summary = signal<CampaignSummary | null>(null);
  users = signal<UserDto[]>([]);
  page = signal(0);
  totalElements = signal(0);
  totalPages = signal(0);
  loading = signal(false);
  loadError = signal(false);
  saving = signal(false);

  searchQuery = '';
  statusFilter: CampaignStatus | '' = '';
  ownerFilter = '';
  search$ = new Subject<string>();

  showModal = false;
  editingItem: Campaign | null = null;
  itemToDelete: Campaign | null = null;

  private live = inject(LiveUpdatesService);

  constructor() {
    this.search$.pipe(debounceTime(300)).subscribe(() => this.applyFilters());
    // Status changes (scheduled, running, completed) and new campaigns from others.
    onLiveChanges(this.live.watch(c => c.type === 'CAMPAIGN' && c.kind === 'RECORD'), () => {
      this.load(true);
      this.loadSummary();
    });
  }

  ngOnInit(): void {
    // Home quick action: open the new-record form straight away
    if (takeCreateFlag(this.route, this.router) && this.rbac.can('campaign.create')) this.openCreateModal();
    this.load();
    this.loadSummary();
    this.userApi.listActive().subscribe({ next: res => this.users.set(res.data), error: () => {} });
  }

  trackById = (_: number, c: Campaign) => c.id;

  /** @param quiet live update: keep the current rows on screen while reloading */
  load(quiet = false): void {
    if (quiet && this.loading()) return;
    if (!quiet) {
      this.loading.set(true);
      this.loadError.set(false);
    }
    this.api.list({
      page: this.page(),
      size: this.size,
      search: this.searchQuery.trim(),
      status: this.statusFilter,
      ownerId: this.ownerFilter
    }).subscribe({
      next: res => {
        this.campaigns.set(res.data.content);
        this.totalElements.set(res.data.totalElements);
        this.totalPages.set(res.data.totalPages);
        this.loading.set(false);
      },
      error: () => {
        this.loading.set(false);
        if (quiet) return;
        this.campaigns.set([]);
        this.loadError.set(true);
      }
    });
  }

  private loadSummary(): void {
    this.api.summary().subscribe({ next: res => this.summary.set(res.data), error: () => {} });
  }

  readonly datesPassed = datesPassed;

  setStatus(status: CampaignStatus | ''): void {
    this.statusFilter = status;
    this.applyFilters();
  }

  applyFilters(): void {
    this.page.set(0);
    this.load();
  }

  onPageChange(page: number): void {
    this.page.set(page);
    this.load();
  }

  hasActiveFilters(): boolean {
    return !!this.searchQuery.trim() || !!this.statusFilter || !!this.ownerFilter;
  }

  clearFilters(): void {
    this.searchQuery = '';
    this.statusFilter = '';
    this.ownerFilter = '';
    this.applyFilters();
  }

  navigateToDetail(id: string): void {
    this.router.navigate(['/campaigns', id]);
  }

  openCreateModal(): void {
    this.editingItem = null;
    this.showModal = true;
  }

  openEditModal(item: Campaign): void {
    this.editingItem = { ...item };
    this.showModal = true;
  }

  closeModal(): void {
    this.showModal = false;
    this.editingItem = null;
  }

  handleSave(data: CampaignRequest): void {
    this.saving.set(true);
    const editing = this.editingItem;
    const request = editing ? this.api.update(editing.id, data) : this.api.create(data);
    request.subscribe({
      next: res => {
        this.saving.set(false);
        this.closeModal();
        if (editing) {
          this.toast.success('Campaign updated successfully');
          this.load();
          this.loadSummary();
        } else {
          this.toast.success('Campaign created. Add its audience and emails next.');
          this.router.navigate(['/campaigns', res.data.id]);
        }
      },
      error: (err: HttpErrorResponse) => {
        this.saving.set(false);
        this.toast.error(err.error?.error?.message ?? 'Could not save the campaign');
      }
    });
  }

  executeDelete(): void {
    const item = this.itemToDelete;
    if (!item) return;
    this.api.delete(item.id).subscribe({
      next: () => {
        this.toast.success('Campaign deleted');
        this.itemToDelete = null;
        this.load();
        this.loadSummary();
      },
      error: (err: HttpErrorResponse) => {
        this.itemToDelete = null;
        this.toast.error(err.error?.error?.message ?? 'Could not delete the campaign');
      }
    });
  }
}
