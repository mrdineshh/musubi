import { ChangeDetectionStrategy, Component, DestroyRef, EventEmitter, Input, OnInit, Output, computed, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { RouterModule } from '@angular/router';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { ContractApiService } from '../../../core/services/api/contract-api.service';
import { RbacService } from '../../../core/auth/rbac.service';
import { CrmDatePipe } from '../../../shared/pipes/crm-date.pipe';
import { CONTRACT_STATUS_LABELS, ContractRegion, ContractStatus, ContractsDashboard, MixItem, REGIONS } from '../models/contract.model';
import { LiveUpdatesService, onLiveChanges } from '../../../core/services/live-updates.service';

type MixView = 'category' | 'family' | 'region' | 'dealType';

/** Chart geometry (SVG user units; the chart scales to its container). */
const W = 960;
const H = 300;
const PAD = { left: 58, right: 14, top: 14, bottom: 30 };

/** Indian grouping: 1.2 Cr, 12.5 L, 8.5 K. One style per axis. */
export function compactInr(v: number): string {
  const a = Math.abs(v);
  if (a >= 1e7) return `${trim(v / 1e7)} Cr`;
  if (a >= 1e5) return `${trim(v / 1e5)} L`;
  if (a >= 1e3) return `${trim(v / 1e3)} K`;
  return `${Math.round(v)}`;
}
function trim(n: number): string { return (Math.round(n * 100) / 100).toString(); }

/** The next round number above v, in fine steps so the chart does not waste half its height. */
function niceMax(v: number): number {
  if (v <= 0) return 1;
  const exp = Math.pow(10, Math.floor(Math.log10(v)));
  const f = v / exp;
  const step = [1, 1.2, 1.6, 2, 2.4, 3, 4, 5, 6, 8, 10].find(s => f <= s + 1e-9) ?? 10;
  return step * exp;
}

/** One colour per stage, from the global data palette (styles/tokens.css, section 9). */
const STAGE_COLOUR: Record<ContractStatus, string> = {
  DRAFT: 'var(--viz-slate)', PENDING_MANAGER_APPROVAL: 'var(--viz-amber)', PENDING_APPROVAL: 'var(--viz-amber)', APPROVED: 'var(--viz-blue)',
  INTERNAL_SIGNED: 'var(--viz-violet)', SENT_FOR_SIGNATURE: 'var(--viz-violet)', CHANGES_REQUESTED: 'var(--viz-rose)', CUSTOMER_SIGNED: 'var(--viz-sky)',
  COMPLETED: 'var(--viz-green)', REJECTED: 'var(--viz-rose)', CANCELLED: 'var(--viz-slate)'
};
const MIX_COLOURS = ['var(--viz-blue)', 'var(--viz-cyan)', 'var(--viz-green)', 'var(--viz-amber)', 'var(--viz-violet)', 'var(--viz-rose)', 'var(--viz-sky)', 'var(--viz-slate)'];

/**
 * The contracts analytics, laid out as a mosaic: stages as a bar chart next to the big ARR chart, then the ARR split
 * as a donut, the biggest customers, and three side tiles. All amounts are INR. Charts are inline SVG; a table view
 * carries every number for anyone who prefers it (or cannot rely on colour).
 */
@Component({
  selector: 'ctr-dashboard',
  standalone: true,
  imports: [CommonModule, RouterModule, CrmDatePipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <section class="dash" aria-label="Contract analytics">
      <div class="dash-head">
        <div>
          <h2 class="dash-title">Analytics</h2>
          <p class="dash-sub">In INR, over the orders you can see. ARR is the annual value of completed orders that are running today.</p>
        </div>
        <label class="region">
          <span class="lbl">Region</span>
          <select class="cmp-input" [value]="region()" (change)="setRegion($any($event.target).value)" id="dash-region">
            <option value="">All regions</option>
            <option *ngFor="let r of regions" [value]="r.value">{{ r.label }}</option>
          </select>
        </label>
      </div>

      <div class="notice" *ngIf="d()?.missingRates?.length" id="dash-missing-rates" role="status">
        <strong>No exchange rate for {{ d()!.missingRates.join(', ') }}.</strong>
        Orders in {{ d()!.missingRates.length > 1 ? 'those currencies are' : 'that currency is' }} left out of these totals.
        <a *ngIf="rbac.can('contract.manage')" routerLink="/contracts/settings" fragment="exchange-rates">Set the rate</a>
        <span *ngIf="!rbac.can('contract.manage')">Ask a contract administrator to set it.</span>
      </div>

      <p class="err" *ngIf="failed()">The analytics could not be loaded. Try again in a moment.</p>

      <ng-container *ngIf="d() as x">
        <div class="mosaic">
          <!-- Stages: a normal-size chart on the left -->
          <section class="card c-stage" aria-labelledby="dash-stage-h" style="--i:0">
            <div class="card-head"><h3 id="dash-stage-h">Contracts by stage</h3><span class="head-n">{{ stageTotal() }} in total</span></div>
            <ul class="stage-list">
              <li *ngFor="let s of stageRows(); trackBy: byIndex; let i = index" [class.zero]="s.count === 0" [style.--i]="i">
                <span class="st-name"><i class="st-dot" [style.background]="s.colour"></i>{{ s.label }}</span>
                <span class="st-track"><span class="st-fill" [style.width.%]="s.width" [style.background]="s.colour"></span></span>
                <span class="st-n">{{ s.count }}</span>
              </li>
            </ul>
          </section>

          <!-- ARR: the big chart on the right -->
          <section class="card c-arr" aria-labelledby="dash-trend-h" style="--i:1">
            <div class="arr-top">
              <div class="arr-main">
                <span class="t-label" id="dash-trend-h">ARR today</span>
                <span class="arr-value" id="dash-arr">{{ inr(x.arr) }}</span>
                <span class="chip-delta" [class.up]="x.arrGrowthPercent! > 0" [class.down]="x.arrGrowthPercent! < 0" *ngIf="x.arrGrowthPercent !== null">
                  {{ x.arrGrowthPercent! > 0 ? '▲' : x.arrGrowthPercent! < 0 ? '▼' : '' }} {{ abs(x.arrGrowthPercent!) }}% vs a year ago
                </span>
                <span class="t-sub" *ngIf="x.arrGrowthPercent === null">No ARR a year ago to compare with</span>
              </div>
              <div class="arr-stat"><span class="t-label">Booked, last 12 months</span><span class="arr-stat-v">{{ inr(x.bookedLast12Months) }}</span></div>
              <div class="arr-stat"><span class="t-label">In the pipeline</span><span class="arr-stat-v">{{ inr(x.pipelineAcv) }}</span><span class="t-sub">{{ x.pipelineCount }} order{{ x.pipelineCount === 1 ? '' : 's' }} to approve or sign</span></div>
            </div>
            <div class="card-head slim">
              <div class="legend"><span class="key"><i class="sw ln"></i>ARR at month end</span><span class="key"><i class="sw sq"></i>Booked that month</span></div>
              <button type="button" class="link-btn" (click)="table.set(!table())" id="dash-table-toggle">{{ table() ? 'View chart' : 'View as table' }}</button>
            </div>

            <div class="chart-wrap" *ngIf="!table()">
              <svg class="chart" [attr.viewBox]="'0 0 ' + W + ' ' + H" role="img"
                   [attr.aria-label]="'ARR by month. Latest ' + inr(x.arr) + '.'" (mouseleave)="hover.set(null)">
                <g class="grid-lines">
                  <ng-container *ngFor="let t of yTicks(); trackBy: byIndex">
                    <line [attr.x1]="pad.left" [attr.x2]="W - pad.right" [attr.y1]="t.y" [attr.y2]="t.y"></line>
                    <text class="axis" [attr.x]="pad.left - 8" [attr.y]="t.y + 3.5" text-anchor="end">{{ t.label }}</text>
                  </ng-container>
                </g>
                <g><path *ngFor="let b of bars(); trackBy: byIndex; let i = index" class="mk-bar" [style.animation-delay.ms]="i * 40" [attr.d]="b.path"></path></g>
                <path class="area" [attr.d]="areaPath()"></path>
                <path class="line" pathLength="1" [attr.d]="linePath()"></path>
                <g *ngIf="hover() !== null">
                  <line class="cross" [attr.x1]="px(hover()!)" [attr.x2]="px(hover()!)" [attr.y1]="pad.top" [attr.y2]="H - pad.bottom"></line>
                  <circle class="dot" [attr.cx]="px(hover()!)" [attr.cy]="py(x.trend[hover()!].arr)" r="4.5"></circle>
                </g>
                <circle *ngIf="hover() === null && x.trend.length" class="dot pulse" [attr.cx]="px(x.trend.length - 1)" [attr.cy]="py(x.trend[x.trend.length - 1].arr)" r="4.5"></circle>
                <text class="axis" *ngFor="let m of x.trend; let i = index; trackBy: byIndex" [attr.x]="px(i)" [attr.y]="H - 8" text-anchor="middle"
                      [class.hide]="i % 2 === 1 && narrow">{{ monthLabel(m.month) }}</text>
                <rect *ngFor="let m of x.trend; let i = index; trackBy: byIndex" class="hit" [attr.x]="px(i) - step() / 2" [attr.y]="pad.top"
                      [attr.width]="step()" [attr.height]="H - pad.top - pad.bottom" (mouseenter)="hover.set(i)" (touchstart)="hover.set(i)"></rect>
              </svg>
              <div class="tip" *ngIf="hover() !== null" [style.left.%]="tipLeft()" role="status">
                <strong>{{ monthLabel(x.trend[hover()!].month, true) }}</strong>
                <span><i class="sw ln"></i>ARR {{ inr(x.trend[hover()!].arr) }}</span>
                <span><i class="sw sq"></i>Booked {{ inr(x.trend[hover()!].booked) }}</span>
              </div>
            </div>

            <table class="tbl" *ngIf="table()">
              <thead><tr><th>Month</th><th class="num">ARR at month end</th><th class="num">Booked that month</th></tr></thead>
              <tbody><tr *ngFor="let m of x.trend"><td>{{ monthLabel(m.month, true) }}</td><td class="num">{{ inr(m.arr) }}</td><td class="num">{{ inr(m.booked) }}</td></tr></tbody>
            </table>
          </section>

          <!-- ARR split as a donut -->
          <section class="card c-split" aria-labelledby="dash-mix-h" style="--i:2">
            <div class="card-head">
              <h3 id="dash-mix-h">ARR split</h3>
              <div class="seg" role="tablist" aria-label="Split by">
                <button *ngFor="let v of mixViews" type="button" role="tab" class="seg-b" [class.on]="mixView() === v.id"
                        [attr.aria-selected]="mixView() === v.id" (click)="mixView.set(v.id)" [id]="'dash-mix-' + v.id">{{ v.label }}</button>
              </div>
            </div>
            <div class="split" *ngIf="mixItems().length; else noMix">
              <div class="donut-wrap">
                <svg class="donut" viewBox="0 0 42 42" role="img" [attr.aria-label]="'ARR split by ' + mixView()">
                  <circle class="donut-bg" cx="21" cy="21" r="15.9155"></circle>
                  <circle *ngFor="let s of donut(); trackBy: byIndex; let i = index" class="donut-seg" cx="21" cy="21" r="15.9155"
                          [class.dim]="mixHover() !== null && mixHover() !== i"
                          [style.stroke]="s.colour" [attr.stroke-dasharray]="s.dash" [attr.stroke-dashoffset]="s.offset" [style.animation-delay.ms]="i * 90"
                          (mouseenter)="mixHover.set(i)" (mouseleave)="mixHover.set(null)"></circle>
                </svg>
                <div class="donut-center"><span class="dc-label">{{ mixHover() !== null ? mixItems()[mixHover()!].name : 'Total ARR' }}</span>
                  <span class="dc-value">{{ compact(mixHover() !== null ? mixItems()[mixHover()!].amount : mixTotal()) }}</span></div>
              </div>
              <ul class="legend-list">
                <li *ngFor="let m of mixItems(); trackBy: byIndex; let i = index" [class.dim]="mixHover() !== null && mixHover() !== i" (mouseenter)="mixHover.set(i)" (mouseleave)="mixHover.set(null)">
                  <i class="lg-dot" [style.background]="colour(i)"></i><span class="lg-name" [title]="m.name">{{ m.name }}</span><span class="lg-pct">{{ m.percent }}%</span>
                </li>
              </ul>
            </div>
            <ng-template #noMix><p class="muted">No running orders to split yet.</p></ng-template>
          </section>

          <!-- Biggest customers -->
          <section class="card c-top" aria-labelledby="dash-top-h" style="--i:3">
            <div class="card-head"><h3 id="dash-top-h">Biggest customers by ARR</h3></div>
            <ol class="top-list" *ngIf="x.topCustomers.length; else noTop">
              <li *ngFor="let c of x.topCustomers; let i = index; trackBy: byIndex" [style.--i]="i">
                <span class="rank">{{ i + 1 }}</span>
                <span class="top-body">
                  <span class="top-name"><a [routerLink]="['/companies', c.companyId]" *ngIf="rbac.can('company.view'); else plain">{{ c.name }}</a><ng-template #plain>{{ c.name }}</ng-template></span>
                  <span class="top-track"><span class="top-fill" [style.width.%]="barWidth(c.arr, topMax())"></span></span>
                </span>
                <span class="top-val">{{ compact(c.arr) }}<small>{{ c.contracts }} order{{ c.contracts === 1 ? '' : 's' }}</small></span>
              </li>
            </ol>
            <ng-template #noTop><p class="muted">No customers with a running order yet.</p></ng-template>
          </section>

          <!-- Three side tiles -->
          <div class="c-side">
            <article class="side-tile" style="--i:4">
              <span class="t-label">Active customers</span>
              <span class="side-value">{{ x.activeCustomers }}</span>
              <span class="side-bar"><i [style.width.%]="share(x.newCustomersLast12Months, x.activeCustomers)"></i></span>
              <span class="t-sub">{{ x.newCustomersLast12Months }} new in 12 months · {{ x.activeContracts }} running orders</span>
            </article>
            <article class="side-tile warn" style="--i:5">
              <span class="t-label">Ending in 60 days</span>
              <span class="side-value">{{ x.expiringSoonCount }}</span>
              <span class="side-bar warn"><i [style.width.%]="share(x.nonRenewingArr, x.arr)"></i></span>
              <span class="t-sub">{{ inr(x.nonRenewingArr) }} of ARR will not renew</span>
            </article>
            <article class="side-tile good" style="--i:6">
              <span class="t-label">NDAs</span>
              <span class="side-value">{{ x.ndasCompleted }}<small> signed</small></span>
              <span class="side-bar good"><i [style.width.%]="share(x.ndasCompleted, x.ndasCompleted + x.ndasInProgress)"></i></span>
              <span class="t-sub">{{ x.ndasInProgress }} in progress</span>
            </article>
          </div>
        </div>

        <p class="rates" *ngIf="x.rates.length">
          Exchange rates (INR per unit):
          <ng-container *ngFor="let r of ratesShown(); trackBy: byIndex; let last = last">
            <span>{{ r.currency }} {{ r.rateToInr }}<ng-container *ngIf="r.updatedAt"> <small>({{ r.source === 'MANUAL' ? 'set by hand' : 'automatic' }}, {{ r.updatedAt | crmDate }})</small></ng-container></span><ng-container *ngIf="!last"> · </ng-container>
          </ng-container>
          <span *ngIf="!ratesShown().length">none yet</span>
        </p>
      </ng-container>

      <div class="skeleton" *ngIf="loading()" aria-busy="true">Loading the analytics…</div>
    </section>
  `,
  styles: [`
    :host { display: block; grid-column: 1 / -1;
      /* No colours of its own: chart colours are the global data palette (styles/tokens.css, section 9). */
      --viz-surface: var(--bg-surface); --viz-ink-2: var(--text-secondary);
      --viz-s1: var(--viz-blue); --viz-s2: var(--viz-amber); --viz-good: var(--success); --viz-bad: var(--danger); }
    .dash { display: flex; flex-direction: column; gap: 14px; }
    .dash-head { display: flex; justify-content: space-between; align-items: flex-end; gap: 14px; flex-wrap: wrap; }
    .dash-title { margin: 0; font-size: 16px; font-weight: 800; }
    .dash-sub { margin: 3px 0 0; color: var(--viz-muted); font-size: 12.5px; max-width: 640px; }
    .region { display: flex; flex-direction: column; gap: 3px; }
    .region .cmp-input { appearance: none; -webkit-appearance: none; height: 34px; min-width: 150px; padding: 0 34px 0 12px; font: inherit; font-size: 13px; font-weight: 600; color: var(--viz-ink);
      background: var(--viz-surface) url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='12' height='12' viewBox='0 0 24 24' fill='none' stroke='%2364748b' stroke-width='3' stroke-linecap='round' stroke-linejoin='round'%3E%3Cpath d='m6 9 6 6 6-6'/%3E%3C/svg%3E") no-repeat right 12px center;
      border: 1px solid var(--c-line, var(--border-dark)); border-radius: 9px; cursor: pointer; }
    .region .cmp-input:hover { border-color: var(--border-dark); }
    .region .cmp-input:focus-visible { outline: 0; border-color: var(--c-brand-3, var(--primary)); box-shadow: 0 0 0 3px var(--c-brand-ring, rgba(26, 111, 167, .18)); } .lbl { font-size: 11px; font-weight: 700; color: var(--viz-muted); }
    .notice { padding: 10px 14px; border-radius: 10px; background: var(--warning-bg); border: 1px solid var(--warning-border); color: var(--warning); font-size: 13px; }
    .err { color: var(--viz-bad); margin: 0; }

    /* The mosaic: a normal chart on the left, a big one on the right; then three boxes of one size. */
    .mosaic { display: grid; grid-template-columns: repeat(12, minmax(0, 1fr)); gap: 14px; }
    .c-stage { grid-column: span 4; } .c-arr { grid-column: span 8; }
    .c-split, .c-top, .c-side { grid-column: span 4; }
    @media (max-width: 1100px) { .c-stage, .c-arr, .c-split, .c-top, .c-side { grid-column: 1 / -1; } }
    .card { display: flex; flex-direction: column; padding: 15px 18px; border: 1px solid var(--c-line, var(--border)); border-radius: 14px; background: var(--viz-surface);
      animation: dRise 0.5s var(--ease-out, cubic-bezier(0.16, 1, 0.3, 1)) backwards; animation-delay: calc(var(--i, 0) * 70ms); transition: box-shadow 0.25s, transform 0.25s, border-color 0.25s; }
    .card:hover { box-shadow: var(--shadow-card-hover); border-color: color-mix(in srgb, var(--accent) 40%, var(--c-line, var(--border))); }
    @keyframes dRise { from { opacity: 0; transform: translateY(14px); } to { opacity: 1; transform: none; } }
    .c-stage, .c-arr { min-height: 372px; } .c-split, .c-top { min-height: 300px; }
    .card-head { display: flex; align-items: center; gap: 10px 16px; flex-wrap: wrap; margin-bottom: 10px; }
    .card-head.slim { margin: 6px 0 4px; }
    .card-head h3 { margin: 0; font-size: 14px; font-weight: 800; color: var(--viz-ink); margin-right: auto; }
    .head-n { font-size: 11.5px; font-weight: 700; color: var(--viz-muted); }
    .t-label { font-size: 12px; font-weight: 600; color: var(--viz-muted); }
    .t-sub { font-size: 11.5px; color: var(--viz-muted); }

    /* stages */
    .stage-list { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; gap: 8px; flex: 1; justify-content: space-between; }
    .stage-list li { display: grid; grid-template-columns: minmax(0, 150px) 1fr 26px; align-items: center; gap: 10px; font-size: 12.5px; }
    .stage-list li.zero { opacity: 0.55; }
    .st-name { display: flex; align-items: center; gap: 7px; color: var(--viz-ink); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-weight: 600; }
    .st-dot { width: 8px; height: 8px; border-radius: 50%; flex: none; }
    .st-track { height: 12px; border-radius: 6px; background: var(--bg-surface-subtle); overflow: hidden; }
    .st-fill { display: block; height: 100%; border-radius: 6px; min-width: 2px; transform-origin: left; animation: dGrow 0.9s var(--ease-out, ease) backwards; animation-delay: calc(var(--i, 0) * 60ms + 200ms); }
    .stage-list li.zero .st-fill { min-width: 0; }
    .st-n { text-align: right; font-weight: 800; color: var(--viz-ink); font-variant-numeric: tabular-nums; }
    @keyframes dGrow { from { transform: scaleX(0); } to { transform: scaleX(1); } }

    /* ARR */
    .arr-top { display: grid; grid-template-columns: 1.3fr 1fr 1fr; gap: 12px; padding-bottom: 10px; border-bottom: 1px dashed var(--viz-grid); }
    .arr-main { display: flex; flex-direction: column; gap: 2px; }
    .arr-value { font-size: 32px; font-weight: 800; letter-spacing: -0.03em; color: var(--viz-ink); font-variant-numeric: tabular-nums; line-height: 1.1; }
    .chip-delta { align-self: flex-start; font-size: 11.5px; font-weight: 700; padding: 2px 9px; border-radius: 999px; background: var(--bg-surface-subtle); color: var(--viz-muted); }
    .chip-delta.up { background: var(--success-bg); color: var(--viz-good); } .chip-delta.down { background: var(--danger-light); color: var(--viz-bad); }
    .arr-stat { display: flex; flex-direction: column; gap: 2px; padding-left: 14px; border-left: 1px solid var(--viz-grid); justify-content: center; }
    .arr-stat-v { font-size: 20px; font-weight: 800; letter-spacing: -0.02em; color: var(--viz-ink); font-variant-numeric: tabular-nums; }
    @media (max-width: 760px) { .arr-top { grid-template-columns: 1fr; } .arr-stat { padding-left: 0; border-left: 0; } }
    .legend { display: flex; gap: 14px; font-size: 12px; color: var(--viz-ink-2); margin-right: auto; }
    .key { display: inline-flex; align-items: center; gap: 6px; }
    .sw { display: inline-block; flex: none; }
    .sw.ln { width: 16px; height: 2px; background: var(--viz-s1); border-radius: 2px; }
    .sw.sq { width: 10px; height: 10px; background: var(--viz-s2); border-radius: 2px; opacity: .85; }
    .link-btn { border: 0; background: none; color: var(--c-brand-3, var(--brand-text)); font: inherit; font-size: 12.5px; font-weight: 700; cursor: pointer; padding: 2px 4px; }
    .chart-wrap { position: relative; flex: 1; min-height: 0; display: flex; align-items: center; }
    .chart { width: 100%; height: auto; display: block; overflow: visible; }
    .grid-lines line { stroke: var(--viz-grid); stroke-width: 1; }
    .axis { fill: var(--viz-muted); font-size: 11px; font-variant-numeric: tabular-nums; }
    .axis.hide { display: none; }
    .line { fill: none; stroke: var(--viz-s1); stroke-width: 2.4; stroke-linejoin: round; stroke-linecap: round; stroke-dasharray: 1; stroke-dashoffset: 1; animation: dDraw 1.4s var(--ease-out, ease) 0.2s forwards; }
    @keyframes dDraw { to { stroke-dashoffset: 0; } }
    .area { fill: var(--viz-s1); opacity: .1; animation: dFade 1s ease 0.6s backwards; }
    @keyframes dFade { from { opacity: 0; } }
    .mk-bar { fill: var(--viz-s2); opacity: .85; transform-box: fill-box; transform-origin: bottom; animation: dBar 0.7s var(--ease-out, ease) backwards; }
    @keyframes dBar { from { transform: scaleY(0); } to { transform: scaleY(1); } }
    .dot { fill: var(--viz-s1); stroke: var(--viz-surface); stroke-width: 2; }
    .dot.pulse { animation: dPulse 2s ease-in-out infinite; transform-box: fill-box; transform-origin: center; }
    @keyframes dPulse { 0%, 100% { transform: scale(1); } 50% { transform: scale(1.35); } }
    .cross { stroke: var(--viz-muted); stroke-width: 1; stroke-dasharray: 3 3; }
    .hit { fill: transparent; cursor: crosshair; }
    .tip { position: absolute; top: 4px; transform: translateX(-50%); pointer-events: none; display: flex; flex-direction: column; gap: 3px; padding: 8px 11px; border-radius: 10px;
      background: var(--viz-surface); border: 1px solid var(--c-line, var(--border)); box-shadow: 0 6px 18px -8px rgba(10, 14, 35, .35); font-size: 12px; color: var(--viz-ink); white-space: nowrap; }
    .tip span { display: inline-flex; align-items: center; gap: 6px; color: var(--viz-ink-2); font-variant-numeric: tabular-nums; }
    .tbl { display: block; max-height: 260px; overflow: auto; width: 100%; border-collapse: collapse; font-size: 13px; color: var(--viz-ink); }
    .tbl th, .tbl td { padding: 6px 8px; border-top: 1px solid var(--viz-grid); text-align: left; } .tbl .num { text-align: right; font-variant-numeric: tabular-nums; }

    /* split donut */
    .seg { display: inline-flex; border: 1px solid var(--c-line, var(--border)); border-radius: 9px; overflow: hidden; }
    .seg-b { border: 0; background: transparent; padding: 5px 9px; font: inherit; font-size: 11.5px; font-weight: 600; color: var(--viz-ink-2); cursor: pointer; transition: background 0.15s; }
    .seg-b:hover { background: var(--bg-surface-hover); }
    .seg-b.on { background: var(--c-brand-soft, var(--primary-50)); color: var(--viz-ink); font-weight: 800; }
    .split { display: flex; align-items: center; gap: 16px; flex: 1; min-height: 0; }
    .donut-wrap { position: relative; flex: none; width: 150px; height: 150px; }
    .donut { width: 100%; height: 100%; transform: rotate(-90deg); }
    .donut-bg { fill: none; stroke: var(--bg-surface-subtle); stroke-width: 5.2; }
    .donut-seg { fill: none; stroke-width: 5.2; transition: opacity 0.2s, stroke-width 0.2s; animation: dDonut 0.9s var(--ease-out, ease) backwards; cursor: pointer; }
    .donut-seg:hover { stroke-width: 6.4; } .donut-seg.dim { opacity: 0.3; }
    @keyframes dDonut { from { stroke-dasharray: 0 100; } }
    .donut-center { position: absolute; inset: 0; display: flex; flex-direction: column; align-items: center; justify-content: center; text-align: center; padding: 0 28px; pointer-events: none; }
    .dc-label { font-size: 10px; font-weight: 600; color: var(--viz-muted); line-height: 1.2; max-width: 80px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
    .dc-value { font-size: 17px; font-weight: 800; letter-spacing: -0.02em; color: var(--viz-ink); }
    .legend-list { list-style: none; margin: 0; padding: 0; flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 6px; max-height: 200px; overflow-y: auto; }
    .legend-list li { display: flex; align-items: center; gap: 8px; font-size: 12px; padding: 3px 6px; border-radius: 6px; cursor: default; transition: background 0.15s, opacity 0.2s; }
    .legend-list li:hover { background: var(--bg-surface-hover); } .legend-list li.dim { opacity: 0.4; }
    .lg-dot { width: 9px; height: 9px; border-radius: 3px; flex: none; }
    .lg-name { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; color: var(--viz-ink); font-weight: 600; }
    .lg-pct { color: var(--viz-muted); font-variant-numeric: tabular-nums; font-weight: 700; }

    /* top customers */
    .top-list { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; gap: 10px; flex: 1; min-height: 0; overflow-y: auto; padding-right: 4px; }
    .top-list li { display: grid; grid-template-columns: 24px 1fr auto; align-items: center; gap: 10px; animation: dRise 0.4s var(--ease-out, ease) backwards; animation-delay: calc(var(--i, 0) * 60ms + 250ms); }
    .rank { width: 24px; height: 24px; border-radius: 8px; display: inline-flex; align-items: center; justify-content: center; font-size: 11px; font-weight: 800; background: var(--bg-surface-subtle); color: var(--viz-muted); }
    .top-list li:first-child .rank { background: color-mix(in srgb, var(--accent) 22%, transparent); color: var(--accent-text); }
    .top-body { display: flex; flex-direction: column; gap: 5px; min-width: 0; }
    .top-name { font-size: 12.5px; font-weight: 700; color: var(--viz-ink); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; } .top-name a { color: inherit; text-decoration: none; } .top-name a:hover { text-decoration: underline; }
    .top-track { height: 6px; border-radius: 3px; background: var(--bg-surface-subtle); overflow: hidden; }
    .top-fill { display: block; height: 100%; border-radius: 3px; background: linear-gradient(90deg, var(--viz-blue), var(--viz-cyan)); transform-origin: left; animation: dGrow 0.9s var(--ease-out, ease) backwards; animation-delay: 0.4s; }
    .top-val { display: flex; flex-direction: column; align-items: flex-end; font-size: 13px; font-weight: 800; color: var(--viz-ink); font-variant-numeric: tabular-nums; } .top-val small { font-size: 10.5px; font-weight: 600; color: var(--viz-muted); }

    /* side tiles */
    .c-side { display: grid; grid-template-rows: repeat(3, 1fr); gap: 14px; }
    .side-tile { display: flex; flex-direction: column; justify-content: center; gap: 3px; padding: 12px 16px; border: 1px solid var(--c-line, var(--border)); border-radius: 14px; background: var(--viz-surface);
      animation: dRise 0.5s var(--ease-out, ease) backwards; animation-delay: calc(var(--i, 0) * 70ms); transition: box-shadow 0.25s, border-color 0.25s, transform 0.25s; }
    .side-tile:hover { transform: translateY(-2px); box-shadow: var(--shadow-card-hover); }
    .side-value { font-size: 26px; font-weight: 800; letter-spacing: -0.02em; color: var(--viz-ink); font-variant-numeric: tabular-nums; line-height: 1.1; } .side-value small { font-size: 12px; font-weight: 600; color: var(--viz-muted); }
    .side-bar { height: 6px; border-radius: 3px; background: var(--bg-surface-subtle); overflow: hidden; margin: 3px 0; }
    .side-bar i { display: block; height: 100%; border-radius: 3px; background: var(--viz-blue); transform-origin: left; animation: dGrow 0.9s var(--ease-out, ease) backwards; animation-delay: 0.5s; }
    .side-bar.warn i { background: var(--viz-amber); } .side-bar.good i { background: var(--viz-green); }
    .muted { color: var(--viz-muted); margin: 0; }
    .rates { margin: 0; font-size: 12px; color: var(--viz-muted); } .rates small { opacity: .85; margin-left: 3px; }
    .skeleton { color: var(--viz-muted); padding: 24px; text-align: center; }
    @media (prefers-reduced-motion: reduce) { .card, .side-tile, .st-fill, .top-fill, .side-bar i, .line, .area, .mk-bar, .donut-seg, .top-list li, .dot.pulse { animation: none; } .line { stroke-dashoffset: 0; } }
  `]
})
export class ContractsDashboardComponent implements OnInit {
  private api = inject(ContractApiService);
  private destroyRef = inject(DestroyRef);
  readonly rbac = inject(RbacService);

  /** The stage counts the overview page already has; shown as the stage chart. */
  readonly stagesIn = signal<{ status: ContractStatus; count: number }[]>([]);
  @Input() set stages(v: { status: ContractStatus; count: number }[] | null | undefined) { this.stagesIn.set(v ?? []); }
  /** Tells the page what the analytics loaded (the page lists the renewals that are due). */
  @Output() loaded = new EventEmitter<ContractsDashboard>();

  readonly W = W;
  readonly H = H;
  readonly pad = PAD;
  readonly narrow = typeof window !== 'undefined' && window.innerWidth < 560;
  readonly regions = REGIONS;
  readonly mixViews: { id: MixView; label: string }[] = [
    { id: 'category', label: 'Category' }, { id: 'family', label: 'Product' }, { id: 'region', label: 'Region' }, { id: 'dealType', label: 'Deal type' }
  ];

  readonly d = signal<ContractsDashboard | null>(null);
  readonly loading = signal(true);
  readonly failed = signal(false);
  readonly region = signal<ContractRegion | ''>('');
  readonly mixView = signal<MixView>('category');
  readonly mixHover = signal<number | null>(null);
  /** Rows keep their elements when the numbers are recomputed, so hovering never replays the entrance animations. */
  readonly byIndex = (i: number) => i;
  readonly hover = signal<number | null>(null);
  readonly table = signal(false);

  readonly stageTotal = computed(() => this.stagesIn().reduce((n, s) => n + s.count, 0));
  readonly stageRows = computed(() => {
    const rows = this.stagesIn();
    const max = Math.max(1, ...rows.map(r => r.count));
    return rows.map(r => ({ ...r, label: CONTRACT_STATUS_LABELS[r.status] ?? r.status, colour: STAGE_COLOUR[r.status] ?? 'var(--viz-slate)', width: r.count ? Math.max(3, (r.count / max) * 100) : 0 }));
  });

  readonly mixItems = computed<MixItem[]>(() => {
    const x = this.d();
    if (!x) return [];
    const items = { category: x.byCategory, family: x.byFamily, region: x.byRegion, dealType: x.byDealType }[this.mixView()];
    return items.slice(0, 8);
  });
  readonly mixTotal = computed(() => this.mixItems().reduce((n, m) => n + m.amount, 0));
  /** Donut segments on a circle whose circumference is 100, so a percent is a length. */
  readonly donut = computed(() => {
    const items = this.mixItems();
    const total = this.mixTotal() || 1;
    let acc = 0;
    return items.map((m, i) => {
      const pct = (m.amount / total) * 100;
      const seg = { colour: MIX_COLOURS[i % MIX_COLOURS.length], dash: `${Math.max(0, pct - 0.8).toFixed(2)} ${(100 - Math.max(0, pct - 0.8)).toFixed(2)}`, offset: (-acc).toFixed(2) };
      acc += pct;
      return seg;
    });
  });
  readonly topMax = computed(() => Math.max(0, ...(this.d()?.topCustomers ?? []).map(c => c.arr)));

  /** Highest value on the axis: ARR and bookings share one axis. */
  private readonly yMax = computed(() => {
    const t = this.d()?.trend ?? [];
    return niceMax(Math.max(0, ...t.map(p => p.arr), ...t.map(p => p.booked)));
  });

  readonly yTicks = computed(() => {
    const max = this.yMax();
    return [0, 1, 2, 3, 4].map(i => ({ y: this.py(max * i / 4), label: compactInr(max * i / 4) }));
  });

  readonly linePath = computed(() => this.points().map((p, i) => `${i ? 'L' : 'M'}${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(' '));
  readonly areaPath = computed(() => {
    const pts = this.points();
    if (!pts.length) return '';
    const base = H - PAD.bottom;
    return `M${pts[0].x.toFixed(1)},${base} ` + pts.map(p => `L${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(' ') + ` L${pts[pts.length - 1].x.toFixed(1)},${base} Z`;
  });
  readonly bars = computed(() => (this.d()?.trend ?? []).map((m, i) => {
    const w = Math.min(22, this.step() * 0.5);
    const x = this.px(i) - w / 2;
    const base = H - PAD.bottom;
    const top = this.py(m.booked);
    const h = base - top;
    if (h < 1) return { path: '' };
    const r = Math.min(4, h, w / 2);
    // 4px rounded data-end, square at the baseline
    return { path: `M${x},${base} V${top + r} Q${x},${top} ${x + r},${top} H${x + w - r} Q${x + w},${top} ${x + w},${top + r} V${base} Z` };
  }));
  readonly step = computed(() => (W - PAD.left - PAD.right) / Math.max(1, (this.d()?.trend.length ?? 12)));
  readonly ratesShown = computed(() => (this.d()?.rates ?? []).filter(r => r.currency !== 'INR' && r.rateToInr !== null));
  readonly tipLeft = computed(() => {
    const i = this.hover();
    return i === null ? 0 : Math.min(88, Math.max(12, (this.px(i) / W) * 100));
  });

  private points = computed(() => (this.d()?.trend ?? []).map((m, i) => ({ x: this.px(i), y: this.py(m.arr) })));

  private live = inject(LiveUpdatesService);

  constructor() {
    onLiveChanges(this.live.watchTypes('CONTRACT'), () => this.load(true));
  }

  ngOnInit(): void { this.load(); }

  px(i: number): number { return PAD.left + this.step() * (i + 0.5); }
  py(v: number): number { return PAD.top + (H - PAD.top - PAD.bottom) * (1 - v / (this.yMax() || 1)); }

  setRegion(code: string): void {
    this.region.set(code as ContractRegion | '');
    this.load();
  }

  private load(quiet = false): void {
    if (quiet && this.loading()) return;
    if (!quiet) {
      this.loading.set(true);
      this.failed.set(false);
    }
    this.api.dashboard(this.region() || undefined).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: r => { this.d.set(r.data); this.loading.set(false); this.loaded.emit(r.data); },
      error: () => { this.loading.set(false); this.failed.set(true); }
    });
  }

  inr(v: number | null | undefined): string {
    if (v === null || v === undefined) return '—';
    return new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: 0 }).format(v);
  }

  /** ₹1.2 Cr style, for tight spaces. */
  compact(v: number): string { return '₹' + compactInr(v); }

  colour(i: number): string { return MIX_COLOURS[i % MIX_COLOURS.length]; }

  share(part: number, whole: number): number { return whole > 0 ? Math.min(100, Math.max(part > 0 ? 4 : 0, (part / whole) * 100)) : 0; }

  abs(v: number): number { return Math.abs(v); }

  barWidth(v: number, max: number): number { return max > 0 ? Math.max(1, (v / max) * 100) : 0; }

  monthLabel(m: string, long = false): string {
    const [y, mo] = m.split('-').map(Number);
    const names = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
    return long ? `${names[mo - 1]} ${y}` : names[mo - 1] + (mo === 1 ? ` ${String(y).slice(2)}` : '');
  }
}
