import { ChangeDetectionStrategy, Component, OnInit, computed, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { RouterModule } from '@angular/router';
import { HomeApiService, HomeChangeItem, HomeMeeting, HomeSection, HomeView } from '../../core/services/api/home-api.service';
import { LiveUpdatesService, onLiveChanges } from '../../core/services/live-updates.service';
import { LoadingStateComponent, ErrorStateComponent } from '../../shared/components/states/states.component';
import { QUICK_ACTIONS, QuickActionDef, ago, initials } from './home-actions';

interface WeekDay { key: string; name: string; num: number; date: Date; count: number; past: boolean; today: boolean; }

/**
 * The landing page. Everything on it is the signed-in person's own: meetings on their calendar, things waiting on them,
 * the figures for their role, records they opened, and notifications sent to them. What shows, in what order, and which
 * buttons are at the top is chosen in Profile, Home tab.
 */
@Component({
  selector: 'crm-home-page',
  standalone: true,
  imports: [CommonModule, RouterModule, LoadingStateComponent, ErrorStateComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="page">
      <header class="hello">
        <div class="hello-text">
          <span class="date">{{ todayLabel }}</span>
          <h1 class="greet">{{ greeting }}<ng-container *ngIf="view()?.firstName as n">, <span class="name">{{ n }}</span></ng-container></h1>
          <p class="summary" *ngIf="summary() as s">{{ s }}</p>
        </div>
        <div class="actions">
          <a *ngFor="let a of actions()" class="qa" [routerLink]="a.route" [queryParams]="a.query" [id]="'home-qa-' + a.code">
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
              <path *ngFor="let d of a.icon" [attr.d]="d"></path>
            </svg>{{ a.label }}
          </a>
          <a class="qa qa-icon" routerLink="/profile" [queryParams]="{ tab: 'home' }" title="Customise Home" aria-label="Customise Home" id="home-customise">
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 21v-7M4 10V3M12 21v-9M12 8V3M20 21v-5M20 12V3M1 14h6M9 8h6M17 16h6"></path></svg>
          </a>
        </div>
      </header>

      <crm-loading-state *ngIf="loading() && !view()" message="Loading your Home…" />
      <crm-error-state *ngIf="error() && !view()" title="Home could not load" message="Please try again." (retry)="load()" />

      <div class="grid" *ngIf="view() as v">
        <ng-container *ngFor="let s of sections()">

          <!-- ── This week ─────────────────────────────────────────────── -->
          <section *ngIf="s === 'today'" class="card card--accent" id="home-today">
            <div class="card-head">
              <div><h2 class="h2">This week</h2><span class="cap">Customer meetings from your calendar</span></div>
            </div>
            <div class="week" role="tablist" aria-label="Days of this week">
              <button *ngFor="let d of week()" type="button" class="day" role="tab"
                      [class.day--today]="d.today" [class.day--past]="d.past" [class.day--on]="d.key === selectedDay()"
                      [attr.aria-selected]="d.key === selectedDay()" [disabled]="d.past" (click)="selectedDay.set(d.key)">
                <span class="day-name">{{ d.name }}</span>
                <span class="day-num">{{ d.num }}</span>
                <span class="day-count">{{ d.past ? '' : (d.count ? d.count + (d.count === 1 ? ' meeting' : ' meetings') : '–') }}</span>
              </button>
            </div>
            <div class="day-list">
              <span class="day-title">{{ selectedLabel() }}</span>
              <div class="scroll day-scroll">
                <div *ngFor="let m of dayMeetings()" class="meet">
                  <span class="meet-time">{{ m.allDay ? 'All day' : time(m.start) }}</span>
                  <div class="meet-main">
                    <a *ngIf="m.link; else plainTitle" class="meet-title" [routerLink]="m.link">{{ m.title }}</a>
                    <ng-template #plainTitle><span class="meet-title">{{ m.title }}</span></ng-template>
                    <span class="meet-with" *ngIf="m.withText">{{ m.withText }}</span>
                  </div>
                  <a *ngIf="m.joinUrl" class="join" [href]="m.joinUrl" target="_blank" rel="noopener">Join</a>
                </div>
                <p class="empty" *ngIf="!dayMeetings().length">
                  <ng-container *ngIf="v.calendarSynced">No customer meetings {{ selectedDay() === todayKey ? 'today' : 'this day' }}.</ng-container>
                  <ng-container *ngIf="!v.calendarSynced">Connect Google in <a routerLink="/profile" [queryParams]="{ tab: 'integrations' }">Profile</a> to see your meetings here.</ng-container>
                </p>
              </div>
            </div>
          </section>

          <!-- ── Needs your attention ──────────────────────────────────── -->
          <section *ngIf="s === 'attention'" class="card" id="home-attention">
            <div class="card-head">
              <div><h2 class="h2">Needs your attention</h2><span class="cap">Only things waiting on you</span></div>
            </div>
            <div class="counters" *ngIf="v.attention.counters.length">
              <div *ngFor="let c of v.attention.counters" class="counter" [ngClass]="'tone-' + c.tone">
                <span class="counter-n">{{ c.count }}</span>
                <span class="counter-l">{{ c.label }}</span>
              </div>
            </div>
            <div class="scroll att-scroll">
              <a *ngFor="let it of v.attention.items" class="att" [routerLink]="it.link">
                <span class="dot" [ngClass]="'dot-' + it.tone" aria-hidden="true"></span>
                <span class="att-main"><span class="att-title">{{ it.title }}</span><span class="att-meta">{{ it.meta }}</span></span>
                <span class="tag" [ngClass]="'tag-' + it.tone">{{ it.tag }}</span>
              </a>
              <p class="empty" *ngIf="!v.attention.items.length">Nothing is waiting on you.</p>
            </div>
          </section>

          <!-- ── Numbers ───────────────────────────────────────────────── -->
          <section *ngIf="s === 'numbers' && v.numbers as n" class="numbers wide" id="home-numbers">
            <div class="num-head">
              <div><h2 class="h2">{{ n.title }}</h2><span class="cap">{{ n.rule }}</span></div>
              <div class="num-right">
                <a class="link" [routerLink]="n.link">{{ n.linkLabel }}</a>
                <div class="team-switch" *ngIf="n.teams && n.teams.length > 1" role="group" aria-label="Team">
                  <button type="button" class="tbtn" (click)="stepTeam(-1)" [disabled]="teamIndex() <= 0" aria-label="Previous team">
                    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M15 18l-6-6 6-6"></path></svg>
                  </button>
                  <span class="team-name"><span class="tn">{{ n.teams[teamIndex()].name }}</span><span class="tp">Team {{ teamIndex() + 1 }} of {{ n.teams.length }}</span></span>
                  <button type="button" class="tbtn" (click)="stepTeam(1)" [disabled]="teamIndex() >= n.teams.length - 1" aria-label="Next team">
                    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9 18l6-6-6-6"></path></svg>
                  </button>
                </div>
                <span class="team-one" *ngIf="n.teams && n.teams.length === 1">{{ n.teams[0].name }}</span>
              </div>
            </div>
            <div class="stats" [class.stats--busy]="teamLoading()">
              <div *ngFor="let st of n.stats" class="stat">
                <span class="stat-l">{{ st.label }}</span>
                <span class="stat-v">{{ st.value }}</span>
                <span class="stat-foot">
                  <span *ngIf="st.change" class="delta" [class.delta--up]="st.up === true" [class.delta--down]="st.up === false">{{ st.change }}</span>
                  <span class="stat-note" *ngIf="st.note">{{ st.note }}</span>
                </span>
              </div>
            </div>
            <div class="view" *ngIf="n.view" [class.stats--busy]="teamLoading()">
              <h3 class="h3">{{ n.viewTitle }}</h3>
              <div *ngIf="n.view === 'bars'" class="bars">
                <div *ngFor="let b of n.bars" class="bar-row">
                  <span class="bar-l">{{ b.label }}</span>
                  <span class="bar-track"><span class="bar-fill" [style.width.%]="b.percent"></span></span>
                  <span class="bar-v">{{ b.value }} <span class="bar-n">· {{ b.count }}</span></span>
                </div>
              </div>
              <div *ngIf="n.view === 'table'" class="table-wrap">
                <div class="scroll table-scroll">
                  <div class="trow thead" [style.grid-template-columns]="cols(n.columns)">
                    <span *ngFor="let h of n.columns">{{ h }}</span>
                  </div>
                  <ng-container *ngFor="let r of n.rows">
                    <a *ngIf="rowLink(n.columns, r) as href; else plainRow" class="trow tlink" [routerLink]="href" [style.grid-template-columns]="cols(n.columns)">
                      <span *ngFor="let c of cells(n.columns, r)">{{ c }}</span>
                    </a>
                    <ng-template #plainRow>
                      <div class="trow" [style.grid-template-columns]="cols(n.columns)"><span *ngFor="let c of cells(n.columns, r)">{{ c }}</span></div>
                    </ng-template>
                  </ng-container>
                </div>
              </div>
            </div>
            <p class="view-empty cap" *ngIf="!n.view">Nothing to show here yet.</p>
            <p class="note" *ngFor="let t of n.notes">{{ t }}</p>
          </section>

          <!-- ── Pick up where you left off ────────────────────────────── -->
          <section *ngIf="s === 'recent'" class="card card--flat" id="home-recent">
            <div class="card-head">
              <div><h2 class="h3">Pick up where you left off</h2><span class="cap">Records you opened recently, that you can still open</span></div>
            </div>
            <div class="recent">
              <a *ngFor="let r of v.recent" class="rc" [routerLink]="r.link">
                <span class="rc-icon" aria-hidden="true">
                  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path *ngFor="let d of recentIcon(r.type)" [attr.d]="d"></path></svg>
                </span>
                <span class="rc-text"><span class="rc-name">{{ r.label }}</span><span class="rc-kind">{{ r.typeLabel }} · {{ when(r.openedAt) }}</span></span>
              </a>
            </div>
            <p class="empty" *ngIf="!v.recent.length">Records you open will show here.</p>
          </section>

          <!-- ── What changed on your records ──────────────────────────── -->
          <section *ngIf="s === 'changes'" class="card card--flat" id="home-changes">
            <div class="card-head">
              <div><h2 class="h3">What changed on your records</h2><span class="cap">What others did on records that are yours</span></div>
            </div>
            <div class="scroll feed-scroll">
              <ng-container *ngFor="let f of v.changes">
                <a *ngIf="f.link; else plainFeed" class="feed" [routerLink]="f.link">
                  <span class="who" aria-hidden="true">{{ who(f) }}</span>
                  <span class="feed-text">{{ f.text }}</span>
                  <span class="feed-when"><span *ngIf="f.unread" class="unread" title="Unread"></span>{{ when(f.at) }}</span>
                </a>
                <ng-template #plainFeed>
                  <div class="feed">
                    <span class="who" aria-hidden="true">{{ who(f) }}</span>
                    <span class="feed-text">{{ f.text }}</span>
                    <span class="feed-when"><span *ngIf="f.unread" class="unread" title="Unread"></span>{{ when(f.at) }}</span>
                  </div>
                </ng-template>
              </ng-container>
              <p class="empty" *ngIf="!v.changes.length">Nothing new on your records.</p>
            </div>
          </section>

        </ng-container>
      </div>
    </div>
  `,
  styles: [`
    :host { display: block; }
    .page { zoom: 0.8; padding: 4px 4px 32px; display: flex; flex-direction: column; gap: 24px; color: var(--text-primary); }

    .hello { display: flex; flex-wrap: wrap; align-items: flex-end; justify-content: space-between; gap: 18px; }
    .hello-text { display: flex; flex-direction: column; gap: 6px; min-width: 0; }
    .date { font-size: 14px; color: var(--text-muted); }
    .greet { margin: 0; font-size: 32px; font-weight: 700; letter-spacing: -0.02em; color: var(--text-heading); line-height: 1.15; }
    .name { color: var(--brand-text); }
    .summary { margin: 0; font-size: 15px; color: var(--text-secondary); }
    .actions { display: flex; flex-wrap: wrap; gap: 8px; }
    .qa { display: inline-flex; align-items: center; gap: 8px; min-height: 44px; padding: 0 14px; border: 1px solid var(--border);
          border-radius: 10px; background: var(--bg-surface); color: var(--text-primary); font-size: 14px; font-weight: 600;
          text-decoration: none; transition: border-color 0.15s, background 0.15s, transform 0.15s; }
    .qa svg { color: var(--brand-text); flex-shrink: 0; }
    .qa:hover { border-color: var(--primary-300); background: var(--bg-surface-hover); transform: translateY(-1px); }
    .qa:focus-visible, .tbtn:focus-visible, .day:focus-visible, .att:focus-visible, .rc:focus-visible, .feed:focus-visible, .tlink:focus-visible { outline: none; box-shadow: var(--ring-focus); }
    .qa-icon { width: 44px; padding: 0; justify-content: center; }
    .qa-icon svg { color: var(--text-secondary); }

    .grid { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); grid-auto-flow: row dense; gap: 20px; align-items: stretch; }
    .wide { grid-column: 1 / -1; }
    @media (max-width: 1100px) { .grid { grid-template-columns: minmax(0, 1fr); } }

    .card { display: flex; flex-direction: column; gap: 14px; padding: 22px; border-radius: 16px; background: var(--bg-surface);
            border: 1px solid var(--border-light); box-shadow: var(--shadow-card); min-width: 0; }
    .card--accent { border-top: 3px solid var(--primary); }
    .card--flat { box-shadow: none; padding: 20px 22px; gap: 12px; }
    .card-head { display: flex; align-items: baseline; justify-content: space-between; gap: 12px; }
    .card-head > div { display: flex; flex-direction: column; gap: 3px; }
    .h2 { margin: 0; font-size: 18px; font-weight: 600; color: var(--text-heading); }
    .h3 { margin: 0; font-size: 16px; font-weight: 600; color: var(--text-heading); }
    .cap { font-size: 12px; color: var(--text-muted); }
    .empty { margin: 0; padding: 10px; font-size: 14px; color: var(--text-muted); }
    .empty a, .link { color: var(--brand-text); font-weight: 600; text-decoration: none; }
    .link { font-size: 13px; }
    .link:hover, .empty a:hover { text-decoration: underline; }
    .scroll { overflow-y: auto; scrollbar-width: thin; scrollbar-color: var(--border-dark) transparent; }

    .week { display: grid; grid-template-columns: repeat(7, minmax(0, 1fr)); gap: 6px; }
    .day { display: flex; flex-direction: column; align-items: center; gap: 2px; padding: 8px 4px; border-radius: 10px; border: 1px solid var(--border-light);
           background: var(--bg-surface); color: var(--text-primary); font: inherit; cursor: pointer; transition: background 0.15s, border-color 0.15s; }
    .day:hover:not(:disabled) { border-color: var(--primary-300); }
    .day--past { opacity: 0.45; cursor: default; }
    .day--today { border-color: var(--primary-300); }
    .day--on { background: var(--gradient-primary); color: var(--text-on-primary); border-color: transparent; }
    .day-name { font-size: 11px; font-weight: 600; letter-spacing: 0.04em; opacity: 0.85; }
    .day-num { font-size: 20px; font-weight: 700; }
    .day-count { font-size: 11px; opacity: 0.85; min-height: 14px; }
    .day-list { display: flex; flex-direction: column; border-radius: 12px; background: var(--bg-surface-subtle); border: 1px solid var(--border-light); }
    .day-title { padding: 10px 14px 4px; font-size: 12px; font-weight: 600; letter-spacing: 0.04em; color: var(--text-muted); text-transform: uppercase; }
    .day-scroll { max-height: 200px; padding: 0 4px 6px; }
    .meet { display: flex; align-items: center; gap: 14px; padding: 9px 10px; }
    .meet-time { width: 72px; flex-shrink: 0; font-size: 14px; font-weight: 700; font-variant-numeric: tabular-nums; }
    .meet-main { display: flex; flex-direction: column; gap: 2px; flex: 1; min-width: 0; }
    .meet-title { font-size: 15px; font-weight: 600; color: var(--text-primary); text-decoration: none; overflow-wrap: anywhere; }
    a.meet-title:hover { color: var(--brand-text); }
    .meet-with { font-size: 13px; color: var(--text-muted); }
    .join { display: inline-flex; align-items: center; min-height: 36px; padding: 0 14px; border-radius: 9px; background: var(--gradient-primary);
            color: var(--text-on-primary); font-size: 13px; font-weight: 700; text-decoration: none; flex-shrink: 0; }
    .join:hover { background: var(--gradient-primary-hover); }

    .counters { display: grid; grid-template-columns: repeat(auto-fit, minmax(130px, 1fr)); gap: 10px; }
    .counter { display: flex; flex-direction: column; gap: 6px; padding: 12px 14px; border-radius: 12px; border: 1px solid transparent; }
    .counter-n { font-size: 26px; font-weight: 700; line-height: 1; }
    .counter-l { font-size: 13px; font-weight: 600; }
    .tone-red { background: var(--danger-light); border-color: var(--danger-border); color: var(--danger); }
    .tone-amber { background: var(--warning-bg); border-color: var(--warning-border); color: var(--warning); }
    .tone-teal { background: var(--accent-soft); border-color: var(--accent-line); color: var(--accent-text); }
    .tone-slate { background: var(--bg-surface-subtle); border-color: var(--border); color: var(--text-secondary); }
    .att-scroll { max-height: 300px; display: flex; flex-direction: column; padding-right: 4px; }
    .att { display: flex; align-items: center; gap: 12px; padding: 11px 8px; border-radius: 10px; color: var(--text-primary); text-decoration: none; }
    .att:hover, .rc:hover, .tlink:hover, a.feed:hover { background: var(--bg-surface-hover); }
    .dot { width: 8px; height: 8px; border-radius: 50%; flex-shrink: 0; }
    .dot-red { background: var(--danger); } .dot-amber { background: var(--viz-amber); } .dot-teal { background: var(--accent); } .dot-slate { background: var(--viz-slate); }
    .att-main { display: flex; flex-direction: column; gap: 2px; flex: 1; min-width: 0; }
    .att-title { font-size: 15px; font-weight: 600; overflow-wrap: anywhere; }
    .att-meta { font-size: 13px; color: var(--text-muted); }
    .tag { font-size: 12px; font-weight: 700; padding: 3px 10px; border-radius: 99px; white-space: nowrap; flex-shrink: 0; }
    .tag-red { background: var(--danger-light); color: var(--danger); }
    .tag-amber { background: var(--warning-bg); color: var(--warning); }
    .tag-teal { background: var(--accent-soft); color: var(--accent-text); }
    .tag-slate { background: var(--bg-surface-subtle); color: var(--text-secondary); }

    .numbers { display: flex; flex-direction: column; gap: 14px; min-width: 0; }
    .num-head { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 12px; }
    .num-head > div:first-child { display: flex; flex-direction: column; gap: 3px; }
    .num-right { display: flex; align-items: center; gap: 16px; flex-wrap: wrap; margin-left: auto; }
    .team-switch { display: flex; align-items: center; gap: 8px; }
    .tbtn { width: 40px; height: 40px; border: 1px solid var(--border); border-radius: 10px; background: var(--bg-surface); color: var(--text-label);
            cursor: pointer; display: inline-flex; align-items: center; justify-content: center; }
    .tbtn:hover:not(:disabled) { border-color: var(--primary-300); background: var(--bg-surface-hover); }
    .tbtn:disabled { opacity: 0.4; cursor: default; }
    .team-name { min-width: 190px; text-align: center; display: flex; flex-direction: column; }
    .tn { font-size: 15px; font-weight: 700; color: var(--text-heading); }
    .tp { font-size: 12px; color: var(--text-muted); }
    .team-one { font-size: 14px; font-weight: 700; color: var(--text-heading); }
    .stats { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(100%, 230px), 1fr)); gap: 14px; transition: opacity 0.15s; }
    .stats--busy { opacity: 0.55; }
    .stat { display: flex; flex-direction: column; gap: 8px; padding: 18px; border-radius: 14px; background: var(--bg-surface); border: 1px solid var(--border-light); }
    .stat-l { font-size: 13px; font-weight: 600; color: var(--text-secondary); }
    .stat-v { font-size: 30px; font-weight: 700; letter-spacing: -0.02em; color: var(--text-heading); font-variant-numeric: tabular-nums; }
    .stat-foot { display: flex; align-items: center; gap: 8px; font-size: 13px; flex-wrap: wrap; }
    .delta { font-weight: 700; padding: 1px 8px; border-radius: 99px; background: var(--bg-surface-subtle); color: var(--text-secondary); }
    .delta--up { background: var(--success-bg); color: var(--success); }
    .delta--down { background: var(--danger-light); color: var(--danger); }
    .stat-note { color: var(--text-muted); }
    .view { padding: 20px 22px; border-radius: 14px; background: var(--bg-surface); border: 1px solid var(--border-light); display: flex; flex-direction: column; gap: 12px; transition: opacity 0.15s; }
    .bars { display: flex; flex-direction: column; gap: 10px; }
    .bar-row { display: grid; grid-template-columns: 170px minmax(0, 1fr) 140px; align-items: center; gap: 14px; }
    .bar-l { font-size: 14px; color: var(--text-label); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
    .bar-track { height: 12px; border-radius: 4px; background: var(--bg-surface-subtle); overflow: hidden; }
    .bar-fill { display: block; height: 100%; border-radius: 4px; background: var(--viz-ramp-3); }
    .bar-v { font-size: 14px; font-weight: 600; text-align: right; font-variant-numeric: tabular-nums; }
    .bar-n { font-weight: 400; color: var(--text-muted); }
    .table-wrap { overflow-x: auto; }
    .table-scroll { min-width: 560px; max-height: 280px; display: flex; flex-direction: column; }
    .trow { display: grid; align-items: center; border-radius: 8px; color: var(--text-primary); text-decoration: none; }
    .trow > span { padding: 11px 10px; font-size: 14px; font-variant-numeric: tabular-nums; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
    .thead { position: sticky; top: 0; background: var(--bg-surface); z-index: 1; border-bottom: 1px solid var(--border-light); border-radius: 0; }
    .thead > span { padding: 8px 10px; font-size: 12px; font-weight: 600; color: var(--text-muted); }
    .note { margin: 0; font-size: 12px; color: var(--text-muted); }
    .view-empty { margin: 0; }

    .recent { display: grid; grid-template-columns: repeat(auto-fill, minmax(200px, 1fr)); gap: 8px; }
    .rc { display: flex; align-items: center; gap: 10px; padding: 10px; border: 1px solid var(--border-light); border-radius: 10px; color: var(--text-primary); text-decoration: none; min-width: 0; }
    .rc-icon { display: inline-flex; align-items: center; justify-content: center; width: 32px; height: 32px; border-radius: 8px; background: var(--info-bg); color: var(--brand-text); flex-shrink: 0; }
    .rc-text { display: flex; flex-direction: column; min-width: 0; }
    .rc-name { font-size: 14px; font-weight: 600; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
    .rc-kind { font-size: 12px; color: var(--text-muted); }

    .feed-scroll { max-height: 236px; display: flex; flex-direction: column; padding-right: 4px; }
    .feed { display: flex; gap: 12px; align-items: flex-start; padding: 8px 6px; border-radius: 8px; color: var(--text-label); text-decoration: none; }
    .who { display: inline-flex; align-items: center; justify-content: center; width: 30px; height: 30px; border-radius: 50%; background: var(--primary-100);
           color: var(--primary-800); font-size: 12px; font-weight: 700; flex-shrink: 0; }
    .feed-text { flex: 1; font-size: 14px; line-height: 1.45; overflow-wrap: anywhere; }
    .feed-when { display: inline-flex; align-items: center; gap: 6px; font-size: 12px; color: var(--text-muted); white-space: nowrap; }
    .unread { width: 7px; height: 7px; border-radius: 50%; background: var(--brand-text); }

    @media (max-width: 700px) {
      .greet { font-size: 26px; }
      .card { padding: 16px; }
      .week { gap: 4px; }
      .day-num { font-size: 16px; }
      .day-count { display: none; }
      .bar-row { grid-template-columns: 110px minmax(0, 1fr) 100px; gap: 8px; }
      .team-name { min-width: 130px; }
    }
  `]
})
export class HomePageComponent implements OnInit {
  private api = inject(HomeApiService);
  private live = inject(LiveUpdatesService);

  readonly view = signal<HomeView | null>(null);
  readonly loading = signal(false);
  readonly error = signal(false);
  readonly teamLoading = signal(false);
  private readonly teamId = signal<string | null>(null);

  readonly todayKey = dayKey(new Date());
  readonly selectedDay = signal(this.todayKey);
  readonly todayLabel = new Date().toLocaleDateString('en-IN', { weekday: 'long', day: 'numeric', month: 'long' });
  readonly greeting = greetingFor(new Date().getHours());

  readonly sections = computed<HomeSection[]>(() => {
    const v = this.view();
    if (!v) return [];
    const hidden = new Set(v.hiddenSections);
    return v.sectionOrder.filter(s => !hidden.has(s) && (s !== 'numbers' || !!v.numbers));
  });

  readonly actions = computed<QuickActionDef[]>(() =>
    (this.view()?.quickActions ?? []).map(c => QUICK_ACTIONS[c]).filter((a): a is QuickActionDef => !!a));

  readonly week = computed<WeekDay[]>(() => {
    const meetings = this.view()?.meetings ?? [];
    const now = new Date();
    const monday = new Date(now);
    monday.setHours(0, 0, 0, 0);
    monday.setDate(monday.getDate() - ((monday.getDay() + 6) % 7));
    const days: WeekDay[] = [];
    for (let i = 0; i < 7; i++) {
      const d = new Date(monday);
      d.setDate(monday.getDate() + i);
      const key = dayKey(d);
      days.push({
        key, date: d, num: d.getDate(),
        name: d.toLocaleDateString('en-IN', { weekday: 'short' }).toUpperCase(),
        count: meetings.filter(m => dayKey(new Date(m.start)) === key).length,
        past: key < this.todayKey, today: key === this.todayKey
      });
    }
    return days;
  });

  readonly dayMeetings = computed<HomeMeeting[]>(() => {
    const key = this.selectedDay();
    return (this.view()?.meetings ?? []).filter(m => dayKey(new Date(m.start)) === key);
  });

  readonly selectedLabel = computed(() => {
    const key = this.selectedDay();
    if (key === this.todayKey) return 'Today';
    const d = this.week().find(w => w.key === key)?.date;
    return d ? d.toLocaleDateString('en-IN', { weekday: 'long', day: 'numeric', month: 'short' }) : '';
  });

  readonly teamIndex = computed(() => {
    const n = this.view()?.numbers;
    if (!n?.teams?.length) return 0;
    return Math.max(0, n.teams.findIndex(t => t.id === n.teamId));
  });

  /** One line under the greeting, from what is on the page. */
  readonly summary = computed(() => {
    const v = this.view();
    if (!v) return '';
    const shown = new Set(this.sections());
    const parts: string[] = [];
    if (shown.has('today')) {
      const today = v.meetings.filter(m => dayKey(new Date(m.start)) === this.todayKey).length;
      if (today) parts.push(`${today} customer ${today === 1 ? 'meeting' : 'meetings'} today`);
    }
    if (shown.has('attention')) {
      const n = v.attention.items.length;
      if (n) parts.push(`${n} ${n === 1 ? 'thing' : 'things'} waiting on you`);
    }
    if (!parts.length) return shown.has('attention') ? 'Nothing is waiting on you.' : '';
    const s = parts.join(', ');
    return s.charAt(0).toUpperCase() + s.slice(1) + '.';
  });

  constructor() {
    // Something changed that may be on this page: reload quietly (the feed waits for changes to settle).
    onLiveChanges(this.live.watchTypes('DEAL', 'CONTRACT', 'CAMPAIGN', 'NOTIFICATION', 'USER', 'TEAM'), () => this.load(true));
  }

  ngOnInit(): void {
    this.load();
  }

  load(quiet = false): void {
    if (!quiet) { this.loading.set(true); this.error.set(false); }
    this.api.home(this.teamId()).subscribe({
      next: res => {
        this.view.set(res.data);
        this.loading.set(false);
        this.teamLoading.set(false);
      },
      error: () => {
        this.loading.set(false);
        this.teamLoading.set(false);
        if (!quiet) this.error.set(true);
      }
    });
  }

  stepTeam(step: number): void {
    const n = this.view()?.numbers;
    if (!n?.teams?.length) return;
    const next = n.teams[this.teamIndex() + step];
    if (!next) return;
    this.teamId.set(next.id);
    this.teamLoading.set(true);
    this.load(true);
  }

  time(iso: string): string {
    return new Date(iso).toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit' });
  }

  /** Initials of whoever did it; an email names its sender only in the text ("Email from …"). */
  who(f: HomeChangeItem): string {
    if (f.actorName) return initials(f.actorName);
    if (f.type === 'EMAIL_RECEIVED') return initials(f.text.replace(/^Email from\s+/, ''));
    return initials(null);
  }

  when(iso: string): string {
    return ago(iso);
  }

  cols(columns: string[] | null): string {
    const n = columns?.length ?? 1;
    return `minmax(0, 1.6fr) repeat(${n - 1}, minmax(0, 1fr))`;
  }

  /** Rows of orders and campaigns carry their link as one extra cell. */
  rowLink(columns: string[] | null, row: string[]): string | null {
    return columns && row.length > columns.length ? row[row.length - 1] : null;
  }

  cells(columns: string[] | null, row: string[]): string[] {
    return columns ? row.slice(0, columns.length) : row;
  }

  recentIcon(type: string): string[] {
    switch (type) {
      case 'COMPANY': return QUICK_ACTIONS['NEW_COMPANY'].icon;
      case 'CONTACT': return QUICK_ACTIONS['NEW_CONTACT'].icon;
      case 'DEAL': return QUICK_ACTIONS['NEW_DEAL'].icon;
      case 'CAMPAIGN': return QUICK_ACTIONS['NEW_CAMPAIGN'].icon;
      case 'TEAM': return QUICK_ACTIONS['NEW_TEAM'].icon;
      default: return QUICK_ACTIONS['NEW_ORDER'].icon;
    }
  }
}

function dayKey(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

function greetingFor(hour: number): string {
  return hour < 12 ? 'Good morning' : hour < 17 ? 'Good afternoon' : 'Good evening';
}
