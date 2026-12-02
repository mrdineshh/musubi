import { ChangeDetectionStrategy, Component, HostListener, OnDestroy, OnInit, computed, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { RouterModule } from '@angular/router';
import { AuditLogDto, AuditLogSearchParams, AuditLogsApiService } from '../../core/services/api/audit-logs-api.service';
import { UserApiService, UserDto } from '../../core/services/api/user-api.service';
import { LiveUpdatesService, onLiveChanges } from '../../core/services/live-updates.service';
import { AvatarComponent } from '../../features/campaigns/ui/avatar.component';
import { DateInputComponent } from '../../shared/components/date-input/date-input.component';
import { PaginationComponent } from '../../shared/components/pagination/pagination.component';
import { SelectMenuComponent, SelectMenuOption } from '../../shared/components/select-menu/select-menu.component';
import { formatIstDateTime, formatUtcDateTime, istDayToUtcParam, parseUtcDate } from '../../shared/utils/date.utils';

type Period = 'hour' | 'today' | '7d' | '30d' | 'all';
type Group = 'CHANGES' | 'OPENED' | 'ACCESS' | 'REQUESTS' | 'SYSTEM';

const PERIODS: { key: Period; label: string }[] = [
  { key: 'hour', label: 'Last hour' },
  { key: 'today', label: 'Today' },
  { key: '7d', label: '7 days' },
  { key: '30d', label: '30 days' },
  { key: 'all', label: 'All time' }
];

/** The "what" chips. Every entry belongs to exactly one of them. */
const GROUPS: { key: Group; label: string; hint: string }[] = [
  { key: 'CHANGES', label: 'Changes', hint: 'Records and settings that were added, edited or deleted' },
  { key: 'OPENED', label: 'Opened', hint: 'A contact, company, deal, contract, campaign or team was opened' },
  { key: 'ACCESS', label: 'People & access', hint: 'Users, permissions, sharing, teams, ownership and Google connections' },
  { key: 'REQUESTS', label: 'Requests', hint: 'The behind-the-scenes requests the application made for someone' },
  { key: 'SYSTEM', label: 'System', hint: 'Background jobs, clean-ups and the assistant' }
];

const TYPES: SelectMenuOption[] = [
  { value: '', label: 'Anything' },
  { value: 'CONTACT', label: 'Contacts' },
  { value: 'COMPANY', label: 'Companies' },
  { value: 'DEAL', label: 'Deals' },
  { value: 'CONTRACT', label: 'Contracts' },
  { value: 'CAMPAIGN', label: 'Campaigns' },
  { value: 'ACTIVITY', label: 'Activities' },
  { value: 'MEETING', label: 'Meetings' },
  { value: 'TEAM', label: 'Teams' },
  { value: 'USER', label: 'People and permissions' },
  { value: 'VIEW', label: 'Saved views' },
  { value: 'PROPERTY', label: 'Custom properties' },
  { value: 'EMAIL_THREAD', label: 'Email conversations' },
  { value: 'SYSTEM', label: 'The system itself' }
];

/**
 * The audit log, told in plain words: when, who, what kind of thing it was, a sentence about what happened, and what it
 * was done to (with the record's name, not its id). Everything can be narrowed by time, person, kind of event, kind of
 * record, a name or a word, and the exact dates. The sentences are made by the server (AuditNarrator); the original
 * entry is always one click away.
 */
@Component({
  selector: 'crm-admin-audit-logs-page',
  standalone: true,
  imports: [CommonModule, FormsModule, RouterModule, AvatarComponent, DateInputComponent, PaginationComponent, SelectMenuComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  styleUrls: ['../../features/campaigns/ui/campaign-theme.css'],
  template: `
    <div class="page">
      <header class="head fade-up">
        <div>
          <h1 class="title">Audit log</h1>
          <p class="sub">Who did what in Musubi, in plain words. Entries are kept for 12 months and cannot be changed.</p>
        </div>
      </header>

      <div class="bar fade-up" style="--i: 1">
        <div class="periods" role="tablist" aria-label="How far back">
          <button *ngFor="let p of periods" type="button" role="tab" class="chip" [class.on]="period() === p.key"
                  [attr.aria-selected]="period() === p.key" (click)="setPeriod(p.key)">{{ p.label }}</button>
        </div>
        <span class="spacer"></span>
        <span class="count" aria-live="polite">{{ total() | number }} {{ total() === 1 ? 'event' : 'events' }}</span>
        <label class="search">
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><circle cx="11" cy="11" r="7"/><path d="m21 21-4.3-4.3"/></svg>
          <input type="search" placeholder="Search a name or a word" [ngModel]="search()" (ngModelChange)="onSearch($event)" aria-label="Search the audit log" />
        </label>
        <button type="button" class="cmp-btn" [class.cmp-btn--primary]="panel()" (click)="panel.set(!panel())" aria-haspopup="dialog" [attr.aria-expanded]="panel()">
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 5h18l-7 8v6l-4 2v-8z"/></svg>
          Filters<span class="badge" *ngIf="activeCount()">{{ activeCount() }}</span>
        </button>
      </div>

      <div class="active fade-up" *ngIf="activeChips().length" style="--i: 2">
        <button *ngFor="let c of activeChips()" type="button" class="tag" (click)="c.clear()" [title]="'Remove: ' + c.label">
          {{ c.label }}
          <svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" aria-hidden="true"><path d="M18 6 6 18M6 6l12 12"/></svg>
        </button>
        <button type="button" class="linklike" (click)="resetAll()">Clear all</button>
      </div>

      <section class="cmp-card table fade-up" style="--i: 3" aria-label="Audit log entries">
        <div class="row row--head" role="row">
          <span>When</span><span>Who</span><span>Kind</span><span>What happened</span><span>On what</span><span></span>
        </div>

        <ng-container *ngIf="loading() && !logs().length">
          <div class="row" *ngFor="let n of [1, 2, 3, 4, 5, 6]" aria-hidden="true">
            <span><i class="cmp-skeleton" style="display: block; height: 12px; width: 70%"></i></span>
            <span><i class="cmp-skeleton" style="display: block; height: 12px; width: 60%"></i></span>
            <span><i class="cmp-skeleton" style="display: block; height: 18px; width: 70px; border-radius: 99px"></i></span>
            <span><i class="cmp-skeleton" style="display: block; height: 12px; width: 85%"></i></span>
            <span><i class="cmp-skeleton" style="display: block; height: 12px; width: 50%"></i></span>
            <span></span>
          </div>
        </ng-container>

        <div class="empty" *ngIf="error()">
          <p>{{ error() }}</p>
          <button type="button" class="cmp-btn cmp-btn--sm" (click)="load()">Try again</button>
        </div>

        <div class="empty" *ngIf="!loading() && !error() && !logs().length">
          <p><b>Nothing matches.</b> No events in this time with these filters.</p>
          <button type="button" class="cmp-btn cmp-btn--sm" *ngIf="activeCount() || search() || period() !== 'all'" (click)="resetAll(true)">Show all time</button>
        </div>

        <ng-container *ngFor="let log of logs(); trackBy: trackById">
          <div class="row row--item" role="row" tabindex="0" [class.row--open]="open() === log.id" (click)="toggle(log.id)" (keydown.enter)="toggle(log.id)"
               [attr.aria-expanded]="open() === log.id">
            <span class="when" [title]="utc(log.createdAt)">
              <b>{{ ago(log.createdAt) }}</b>
              <small>{{ ist(log.createdAt) }}</small>
            </span>
            <span class="who">
              <cmp-avatar [name]="log.actorName || 'System'" [size]="26" />
              <span class="who-t"><b>{{ log.actorName || 'System' }}</b><small *ngIf="log.actorEmail">{{ log.actorEmail }}</small></span>
            </span>
            <span><span class="kind" [attr.data-tone]="log.tone">{{ log.kind }}</span></span>
            <span class="what">{{ log.summary || log.description }}</span>
            <span class="on" (click)="$event.stopPropagation()">
              <ng-container *ngIf="log.targetName; else none">
                <a *ngIf="log.targetRoute; else plain" [routerLink]="log.targetRoute" class="on-name">{{ log.targetName }}</a>
                <ng-template #plain><b class="on-name">{{ log.targetName }}</b></ng-template>
                <small>{{ log.targetType }}</small>
              </ng-container>
              <ng-template #none><span class="muted">—</span></ng-template>
            </span>
            <span class="chev" aria-hidden="true">
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="m6 9 6 6 6-6"/></svg>
            </span>
          </div>

          <div class="detail" *ngIf="open() === log.id">
            <dl class="facts">
              <div><dt>Happened</dt><dd>{{ ist(log.createdAt, true) }}<small>{{ utc(log.createdAt) }}</small></dd></div>
              <div><dt>Done by</dt><dd>{{ log.actorName || 'System' }}<small *ngIf="log.actorEmail">{{ log.actorEmail }}</small></dd></div>
              <div><dt>Event</dt><dd>{{ eventName(log.action) }}<small class="mono">{{ log.action }}</small></dd></div>
              <div *ngIf="log.targetName || log.recordId"><dt>Record</dt>
                <dd>
                  <ng-container *ngIf="log.targetName">{{ log.targetType }}: {{ log.targetName }}</ng-container>
                  <ng-container *ngIf="!log.targetName">{{ typeName(log.objectType) }}</ng-container>
                  <small class="mono" *ngIf="log.recordId">{{ log.recordId }}</small>
                </dd>
              </div>
              <div *ngIf="request(log) as r"><dt>Request</dt><dd><span class="mono">{{ r.method }} {{ r.path }}</span><small>Answered with status {{ r.status }}</small></dd></div>
              <div *ngIf="log.ipAddress"><dt>From</dt><dd>{{ log.ipAddress }}<small *ngIf="browser(log.userAgent) as b" [title]="log.userAgent || ''">{{ b }}</small></dd></div>
            </dl>

            <div class="orig" *ngIf="log.description && log.description !== log.summary">
              <span class="orig-l">Recorded as</span>
              <span>{{ log.description }}</span>
            </div>

            <div class="states" *ngIf="log.beforeData || log.afterData">
              <div *ngIf="log.beforeData" class="state state--before">
                <h4>Before</h4>
                <ng-container *ngTemplateOutlet="values; context: { $implicit: pairs(log.beforeData) }"></ng-container>
              </div>
              <div *ngIf="log.afterData" class="state state--after">
                <h4>After</h4>
                <ng-container *ngTemplateOutlet="values; context: { $implicit: pairs(log.afterData) }"></ng-container>
              </div>
            </div>
          </div>
        </ng-container>

        <ng-template #values let-rows>
          <ng-container *ngIf="rows.length; else raw">
            <div class="kv" *ngFor="let r of rows"><span>{{ r[0] }}</span><b>{{ r[1] }}</b></div>
          </ng-container>
          <ng-template #raw><span class="muted">Nothing recorded</span></ng-template>
        </ng-template>
      </section>

      <crm-pagination [page]="page()" [size]="pageSize" [totalElements]="total()" [totalPages]="totalPages()" (pageChange)="goTo($event)"></crm-pagination>
    </div>

    <!-- Filters -->
    <div class="scrim" *ngIf="panel()" (click)="panel.set(false)"></div>
    <aside class="drawer" *ngIf="panel()" role="dialog" aria-label="Filters" aria-modal="true">
      <header class="d-head">
        <h2>Filters</h2>
        <button type="button" class="d-x" (click)="panel.set(false)" aria-label="Close filters">
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"><path d="M18 6 6 18M6 6l12 12"/></svg>
        </button>
      </header>

      <div class="d-body">
        <div class="field">
          <span class="lab">Person</span>
          <app-select-menu [options]="people()" [ngModel]="person()" (ngModelChange)="setPerson($event)" placeholder="Everyone" searchPlaceholder="Find a person" />
        </div>

        <div class="field">
          <span class="lab">What</span>
          <div class="groups">
            <button *ngFor="let g of groups" type="button" class="chip chip--sm" [class.on]="has(g.key)" [attr.aria-pressed]="has(g.key)"
                    [title]="g.hint" (click)="toggleGroup(g.key)">{{ g.label }}</button>
          </div>
          <small class="hint">{{ whatHint() }}</small>
        </div>

        <div class="field">
          <span class="lab">Done to</span>
          <app-select-menu [options]="types" [ngModel]="type()" (ngModelChange)="setType($event)" placeholder="Anything" [searchable]="false" />
        </div>

        <div class="field">
          <span class="lab">From (exact)</span>
          <crm-date-input datetime [ngModel]="from()" [max]="to()" (ngModelChange)="setFrom($event)" ariaLabel="From, date and time in IST" />
        </div>
        <div class="field">
          <span class="lab">To (exact)</span>
          <crm-date-input datetime [ngModel]="to()" [min]="from()" (ngModelChange)="setTo($event)" ariaLabel="To, date and time in IST" />
          <small class="hint">Times are Indian Standard Time.</small>
        </div>
      </div>

      <footer class="d-foot">
        <button type="button" class="cmp-btn" (click)="resetAll()">Reset all</button>
        <button type="button" class="cmp-btn cmp-btn--primary" (click)="panel.set(false)">Show {{ total() | number }} {{ total() === 1 ? 'event' : 'events' }}</button>
      </footer>
    </aside>
  `,
  styles: [`
    /* Drawn at 80% like the other modern pages, so every page shares one scale. */
    .page { padding: 4px 4px 32px; max-width: 1375px; zoom: 0.8; }
    .head { margin: 4px 0 16px; }
    .title { margin: 0; font-size: 24px; font-weight: 800; letter-spacing: -0.025em; }
    .sub { margin: 4px 0 0; color: var(--c-muted); font-size: 13.5px; }

    .bar { display: flex; align-items: center; gap: 12px; flex-wrap: wrap; margin-bottom: 14px; }
    .periods { display: flex; gap: 8px; flex-wrap: wrap; }
    .chip { border: 1px solid var(--c-line); background: var(--bg-surface); color: var(--c-ink-2); font: inherit; font-size: 13px; font-weight: 600; padding: 7px 16px; border-radius: 99px; cursor: pointer; transition: all 0.18s var(--c-ease); }
    .chip:hover { border-color: var(--c-brand-3); color: var(--c-brand); }
    .chip.on { background: var(--gradient-primary); border-color: transparent; color: var(--text-on-primary); box-shadow: 0 4px 12px -4px color-mix(in srgb, var(--c-brand-3) 60%, transparent); }
    .chip:focus-visible { outline: 2px solid var(--c-brand-3); outline-offset: 2px; }
    .chip--sm { padding: 5px 13px; font-size: 12.5px; }
    .spacer { flex: 1; }
    .count { font-size: 13px; font-weight: 700; color: var(--c-muted); font-variant-numeric: tabular-nums; }
    .search { display: flex; align-items: center; gap: 8px; width: 280px; max-width: 100%; padding: 0 12px; border: 1px solid var(--c-line); border-radius: 10px; background: var(--bg-surface); color: var(--c-muted); }
    .search:focus-within { border-color: var(--c-brand-3); box-shadow: 0 0 0 3px var(--c-brand-ring); }
    .search input { flex: 1; min-width: 0; border: 0; outline: none; background: transparent; padding: 9px 0; font: inherit; font-size: 13px; color: var(--c-ink); }
    .badge { margin-left: 8px; min-width: 18px; height: 18px; padding: 0 5px; border-radius: 99px; background: var(--gradient-primary); color: var(--text-on-primary); font-size: 11px; font-weight: 800; display: inline-flex; align-items: center; justify-content: center; border: 1px solid var(--c-line); }
    .cmp-btn--primary .badge { background: var(--bg-surface); color: var(--c-ink); }

    .active { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; margin-bottom: 12px; }
    .tag { display: inline-flex; align-items: center; gap: 7px; border: 1px solid var(--c-brand-ring); background: var(--c-brand-soft); color: var(--c-brand); font: inherit; font-size: 12px; font-weight: 700; padding: 4px 10px; border-radius: 99px; cursor: pointer; }
    .tag:hover { background: color-mix(in srgb, var(--c-brand-soft) 70%, var(--c-brand-ring)); }
    .linklike { border: 0; background: transparent; color: var(--c-muted); font: inherit; font-size: 12px; font-weight: 700; cursor: pointer; text-decoration: underline; }

    .table { padding: 0; overflow: hidden; }
    .row { display: grid; grid-template-columns: 150px 210px 96px minmax(220px, 1fr) 230px 28px; gap: 14px; align-items: center; padding: 11px 18px; border-bottom: 1px solid var(--c-line-2); }
    .row:last-child { border-bottom: 0; }
    .row--head { padding-top: 10px; padding-bottom: 10px; background: var(--c-surface-2); font-size: 11px; font-weight: 800; text-transform: uppercase; letter-spacing: 0.06em; color: var(--c-faint); }
    .row--item { cursor: pointer; transition: background 0.15s; }
    .row--item:hover, .row--open { background: var(--c-surface-2); }
    .row--item:focus-visible { outline: 2px solid var(--c-brand-3); outline-offset: -2px; }
    .when b, .when small, .who-t b, .who-t small, .on small { display: block; }
    .when b { font-size: 13px; color: var(--c-ink); }
    .when small { font-size: 11.5px; color: var(--c-muted); margin-top: 1px; }
    .who { display: flex; align-items: center; gap: 9px; min-width: 0; }
    .who-t { min-width: 0; line-height: 1.25; }
    .who-t b { font-size: 13px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
    .who-t small { font-size: 11.5px; color: var(--c-muted); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
    .kind { display: inline-block; padding: 3px 11px; border-radius: 99px; font-size: 12px; font-weight: 700; background: var(--c-surface-2); color: var(--c-ink-2); border: 1px solid var(--c-line); }
    .kind[data-tone='added'] { background: var(--c-send-soft); color: var(--c-send); border-color: transparent; }
    .kind[data-tone='changed'] { background: var(--c-brand-soft); color: var(--c-brand); border-color: transparent; }
    .kind[data-tone='removed'] { background: var(--danger-light); color: var(--danger); border-color: transparent; }
    .kind[data-tone='opened'] { background: var(--c-cond-soft); color: var(--c-cond); border-color: transparent; }
    .what { font-size: 13.5px; line-height: 1.45; color: var(--c-ink); overflow-wrap: anywhere; }
    .on { min-width: 0; line-height: 1.25; }
    .on-name { display: block; font-size: 13px; font-weight: 700; color: var(--c-ink); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
    a.on-name:hover { color: var(--c-brand); }
    .on small { font-size: 11.5px; color: var(--c-muted); }
    .muted { color: var(--c-faint); }
    .chev { color: var(--c-faint); transition: transform 0.2s var(--c-ease); display: inline-flex; }
    .row--open .chev { transform: rotate(180deg); color: var(--c-brand); }
    .empty { padding: 36px 18px; text-align: center; color: var(--c-muted); font-size: 13.5px; }
    .empty p { margin: 0 0 12px; }

    .detail { padding: 14px 18px 18px 18px; background: var(--c-surface-2); border-bottom: 1px solid var(--c-line-2); animation: cmpFade 0.25s both; }
    .facts { display: grid; grid-template-columns: repeat(auto-fit, minmax(220px, 1fr)); gap: 14px 22px; margin: 0; }
    .facts dt { font-size: 11px; font-weight: 800; text-transform: uppercase; letter-spacing: 0.06em; color: var(--c-faint); margin-bottom: 3px; }
    .facts dd { margin: 0; font-size: 13px; color: var(--c-ink); overflow-wrap: anywhere; }
    .facts dd small { display: block; font-size: 11.5px; color: var(--c-muted); margin-top: 2px; }
    .mono { font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace; font-size: 11.5px; }
    .orig { display: flex; gap: 10px; margin-top: 14px; padding: 9px 12px; border-radius: 10px; background: var(--bg-surface); border: 1px solid var(--c-line-2); font-size: 12.5px; color: var(--c-ink-2); overflow-wrap: anywhere; }
    .orig-l { flex-shrink: 0; font-size: 11px; font-weight: 800; text-transform: uppercase; letter-spacing: 0.06em; color: var(--c-faint); padding-top: 1px; }
    .states { display: grid; grid-template-columns: repeat(auto-fit, minmax(260px, 1fr)); gap: 12px; margin-top: 14px; }
    .state { padding: 10px 12px; border-radius: 10px; background: var(--bg-surface); border: 1px solid var(--c-line-2); }
    .state h4 { margin: 0 0 6px; font-size: 11px; font-weight: 800; text-transform: uppercase; letter-spacing: 0.06em; }
    .state--before h4 { color: var(--danger); }
    .state--after h4 { color: var(--success); }
    .kv { display: flex; justify-content: space-between; gap: 14px; padding: 3px 0; font-size: 12.5px; border-bottom: 1px dashed var(--c-line-2); }
    .kv:last-child { border-bottom: 0; }
    .kv span { color: var(--c-muted); }
    .kv b { font-weight: 600; text-align: right; overflow-wrap: anywhere; }

    .scrim { position: fixed; inset: 0; z-index: 1400; background: var(--bg-overlay); animation: cmpFade 0.2s both; }
    .drawer { position: fixed; top: 0; right: 0; bottom: 0; z-index: 1410; width: min(380px, 100vw); display: flex; flex-direction: column; background: var(--bg-surface); color: var(--c-ink);
      border-left: 1px solid var(--c-line); box-shadow: -24px 0 60px -20px rgba(10, 14, 35, 0.35); animation: auditSlide 0.25s var(--c-ease) both; }
    @keyframes auditSlide { from { transform: translateX(24px); opacity: 0; } to { transform: none; opacity: 1; } }
    .d-head { display: flex; align-items: center; justify-content: space-between; padding: 18px 20px 12px; }
    .d-head h2 { margin: 0; font-size: 18px; font-weight: 800; }
    .d-x { border: 0; background: transparent; color: var(--c-muted); cursor: pointer; padding: 6px; border-radius: 8px; display: inline-flex; }
    .d-x:hover { background: var(--c-surface-2); color: var(--c-ink); }
    .d-body { flex: 1; overflow: auto; padding: 4px 20px 16px; display: flex; flex-direction: column; gap: 18px; }
    .field { display: flex; flex-direction: column; gap: 7px; }
    .lab { font-size: 11.5px; font-weight: 800; text-transform: uppercase; letter-spacing: 0.06em; color: var(--c-muted); }
    .groups { display: flex; flex-wrap: wrap; gap: 8px; }
    .hint { color: var(--c-faint); font-size: 11.5px; line-height: 1.4; }
    .d-foot { display: flex; gap: 10px; justify-content: space-between; padding: 14px 20px; border-top: 1px solid var(--c-line-2); }

    @media (max-width: 1100px) {
      .row { grid-template-columns: 130px 170px 90px minmax(160px, 1fr) 24px; }
      .row > .on { display: none; }
      .row--head > :nth-child(5) { display: none; }
    }
    @media (max-width: 760px) {
      .row { grid-template-columns: 1fr auto; gap: 6px 10px; }
      .row--head { display: none; }
      .row > .what { grid-column: 1 / -1; order: 5; }
      .row > .who { grid-column: 1 / -1; order: 1; }
      .row > .when { order: 2; }
      .row > :nth-child(3) { order: 3; justify-self: end; }
      .row > .chev { display: none; }
      .search { width: 100%; }
    }
    @media (prefers-reduced-motion: reduce) { .drawer, .detail, .scrim { animation: none; } }
  `]
})
export class AdminAuditLogsPageComponent implements OnInit, OnDestroy {
  private api = inject(AuditLogsApiService);
  private userApi = inject(UserApiService);
  private live = inject(LiveUpdatesService);

  readonly periods = PERIODS;
  readonly groups = GROUPS;
  readonly types = TYPES;
  readonly pageSize = 25;

  readonly logs = signal<AuditLogDto[]>([]);
  readonly loading = signal(true);
  readonly error = signal<string | null>(null);
  readonly open = signal<string | null>(null);
  readonly panel = signal(false);
  readonly users = signal<UserDto[]>([]);

  readonly period = signal<Period>('7d');
  readonly search = signal('');
  readonly person = signal('');
  readonly type = signal('');
  /** The kinds of event shown; all of them means no filter. */
  readonly kinds = signal<Group[]>(GROUPS.map(g => g.key));
  /** Exact bounds, "YYYY-MM-DDTHH:mm" in IST; they replace the time chips while set. */
  readonly from = signal('');
  readonly to = signal('');

  readonly page = signal(0);
  readonly total = signal(0);
  readonly totalPages = signal(0);

  readonly people = computed<SelectMenuOption[]>(() => [
    { value: '', label: 'Everyone' },
    ...this.users().map(u => ({ value: u.id, label: u.name || u.email, sub: u.email }))
  ]);

  readonly activeChips = computed(() => {
    const chips: { label: string; clear: () => void }[] = [];
    if (this.person()) chips.push({ label: 'Person: ' + (this.users().find(u => u.id === this.person())?.name ?? 'selected'), clear: () => this.setPerson('') });
    if (this.kinds().length < GROUPS.length) {
      chips.push({ label: 'Showing: ' + GROUPS.filter(g => this.kinds().includes(g.key)).map(g => g.label).join(', '), clear: () => this.setKinds(GROUPS.map(g => g.key)) });
    }
    if (this.type()) chips.push({ label: 'On: ' + (TYPES.find(t => t.value === this.type())?.label ?? this.type()), clear: () => this.setType('') });
    if (this.from() || this.to()) {
      chips.push({ label: 'Dates: ' + (this.from() ? this.from().replace('T', ' ') : 'start') + ' to ' + (this.to() ? this.to().replace('T', ' ') : 'now'),
        clear: () => { this.from.set(''); this.to.set(''); this.period.set('7d'); this.reload(); } });
    }
    return chips;
  });
  readonly activeCount = computed(() => this.activeChips().length);

  private searchTimer: ReturnType<typeof setTimeout> | null = null;
  private requests = 0;

  constructor() {
    // New entries appear as they are written.
    onLiveChanges(this.live.watch(c => c.type === 'AUDIT'), () => this.load(true));
  }

  ngOnInit(): void {
    this.userApi.list().subscribe({ next: res => this.users.set(res.data || []) });
    this.load();
  }

  ngOnDestroy(): void {
    if (this.searchTimer) clearTimeout(this.searchTimer);
  }

  // ─── Loading ───────────────────────────────────────────────────────────────

  /** @param quiet a live update: keep the rows on screen while reloading */
  load(quiet = false): void {
    if (!quiet) {
      this.loading.set(true);
      this.error.set(null);
    }
    const mine = ++this.requests;
    const [from, to] = this.bounds();
    const params: AuditLogSearchParams = {
      page: this.page(),
      size: this.pageSize,
      search: this.search().trim() || undefined,
      objectType: this.type() || undefined,
      actorId: this.person() || undefined,
      kinds: this.kinds().length < GROUPS.length ? this.kinds().join(',') : undefined,
      from, to
    };
    this.api.getAuditLogs(params).subscribe({
      next: res => {
        if (mine !== this.requests) return;   // a newer search is already on its way
        this.logs.set(res.data.content || []);
        this.total.set(res.data.totalElements || 0);
        this.totalPages.set(res.data.totalPages || 0);
        this.loading.set(false);
      },
      error: () => {
        if (mine !== this.requests) return;
        if (quiet && this.logs().length) return;
        this.error.set('The audit log could not be loaded.');
        this.loading.set(false);
      }
    });
  }

  /** The time window as the server wants it (UTC). Relative choices are worked out each time, so "Last hour" stays the last hour. */
  private bounds(): [string | undefined, string | undefined] {
    if (this.from() || this.to()) return [this.fromIst(this.from()), this.fromIst(this.to())];
    const now = Date.now();
    const ago = (ms: number) => new Date(now - ms).toISOString().slice(0, 19);
    switch (this.period()) {
      case 'hour': return [ago(3600_000), undefined];
      case 'today': return [istDayToUtcParam(new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' }), 'start'), undefined];
      case '7d': return [ago(7 * 86400_000), undefined];
      case '30d': return [ago(30 * 86400_000), undefined];
      default: return [undefined, undefined];
    }
  }

  /** "2026-12-02T10:15" typed in IST becomes the same moment in UTC. */
  private fromIst(value: string): string | undefined {
    if (!value) return undefined;
    const d = new Date(`${value.length === 16 ? value + ':00' : value}+05:30`);
    return isNaN(d.getTime()) ? undefined : d.toISOString().slice(0, 19);
  }

  private reload(): void {
    this.page.set(0);
    this.open.set(null);
    this.load();
  }

  // ─── Choosing what to see ──────────────────────────────────────────────────

  setPeriod(p: Period): void {
    this.period.set(p);
    this.from.set('');
    this.to.set('');
    this.reload();
  }

  onSearch(value: string): void {
    this.search.set(value);
    if (this.searchTimer) clearTimeout(this.searchTimer);
    this.searchTimer = setTimeout(() => this.reload(), 350);
  }

  setPerson(id: string): void { this.person.set(id || ''); this.reload(); }
  setType(t: string): void { this.type.set(t || ''); this.reload(); }
  setFrom(v: string): void { this.from.set(v || ''); this.reload(); }
  setTo(v: string): void { this.to.set(v || ''); this.reload(); }
  setKinds(k: Group[]): void { this.kinds.set(k); this.reload(); }

  has(g: Group): boolean { return this.kinds().includes(g); }

  /** Turning the last chip off would show nothing, so it turns everything back on instead. */
  toggleGroup(g: Group): void {
    const now = this.has(g) ? this.kinds().filter(k => k !== g) : [...this.kinds(), g];
    this.setKinds(now.length ? now : GROUPS.map(x => x.key));
  }

  whatHint(): string {
    const n = this.kinds().length;
    return n === GROUPS.length ? 'Everything is shown. Turn a kind off to hide it.' : `Showing ${n} of ${GROUPS.length} kinds.`;
  }

  resetAll(allTime = false): void {
    this.search.set('');
    this.person.set('');
    this.type.set('');
    this.from.set('');
    this.to.set('');
    this.kinds.set(GROUPS.map(g => g.key));
    this.period.set(allTime ? 'all' : '7d');
    this.reload();
  }

  goTo(p: number): void {
    this.page.set(p);
    this.open.set(null);
    this.load();
  }

  toggle(id: string): void {
    this.open.set(this.open() === id ? null : id);
  }

  trackById = (_: number, log: AuditLogDto) => log.id;

  @HostListener('document:keydown.escape')
  onEscape(): void {
    if (this.panel()) this.panel.set(false);
  }

  // ─── Showing an entry ──────────────────────────────────────────────────────

  /** "5 min ago", "2 days ago"; the exact time is on the line below and in the tooltip. */
  ago(value?: string | null): string {
    const at = parseUtcDate(value);
    if (!at) return '—';
    const minutes = Math.floor((Date.now() - at.getTime()) / 60000);
    if (minutes < 1) return 'Just now';
    if (minutes < 60) return `${minutes} min ago`;
    const hours = Math.floor(minutes / 60);
    if (hours < 24) return `${hours} ${hours === 1 ? 'hour' : 'hours'} ago`;
    const days = Math.floor(hours / 24);
    return days < 8 ? `${days} ${days === 1 ? 'day' : 'days'} ago` : formatIstDateTime(value, '—', false).slice(0, 10);
  }

  ist(value?: string | null, seconds = false): string { return formatIstDateTime(value, '—', seconds); }
  utc(value?: string | null): string { return formatUtcDateTime(value); }

  /** "CAMPAIGN_STATUS_CHANGED" as "Campaign status changed". */
  eventName(action: string): string {
    const text = (action || '').toLowerCase().replace(/_/g, ' ');
    return text.charAt(0).toUpperCase() + text.slice(1);
  }

  typeName(type?: string): string {
    return type ? this.eventName(type) : '—';
  }

  /** The request behind a trail entry, when it was one. */
  request(log: AuditLogDto): { method: string; path: string; status: number } | null {
    if (!log.metadata) return null;
    try {
      const m = JSON.parse(log.metadata);
      return m && typeof m === 'object' && m.path ? { method: String(m.method ?? ''), path: String(m.path), status: Number(m.status ?? 0) } : null;
    } catch { return null; }
  }

  /** A short name for the browser, from its user-agent text. */
  browser(ua?: string | null): string {
    if (!ua) return '';
    const os = /Windows/.test(ua) ? 'Windows' : /Android/.test(ua) ? 'Android' : /iPhone|iPad/.test(ua) ? 'iOS' : /Mac OS/.test(ua) ? 'Mac' : /Linux/.test(ua) ? 'Linux' : '';
    const name = /Edg\//.test(ua) ? 'Edge' : /Chrome\//.test(ua) ? 'Chrome' : /Firefox\//.test(ua) ? 'Firefox' : /Safari\//.test(ua) ? 'Safari' : '';
    return [name, os].filter(Boolean).join(' on ');
  }

  /** What was before or after, as label and value pairs. Not an object: nothing to list. */
  pairs(json?: string | null): [string, string][] {
    if (!json) return [];
    try {
      const data = JSON.parse(json);
      if (!data || typeof data !== 'object' || Array.isArray(data)) return [];
      return Object.entries(data).map(([k, v]) => [this.label(k), this.value(v)] as [string, string]);
    } catch { return []; }
  }

  private label(key: string): string {
    const text = key.replace(/([a-z])([A-Z])/g, '$1 $2').replace(/_/g, ' ').toLowerCase();
    return text.charAt(0).toUpperCase() + text.slice(1);
  }

  private value(v: unknown): string {
    if (v === null || v === undefined || v === '') return '—';
    if (typeof v === 'object') return JSON.stringify(v);
    return String(v);
  }
}
