import { ChangeDetectionStrategy, Component, DestroyRef, OnInit, computed, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { RouterModule } from '@angular/router';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { ContractApiService } from '../../../core/services/api/contract-api.service';
import { RbacService } from '../../../core/auth/rbac.service';
import { CrmDatePipe } from '../../../shared/pipes/crm-date.pipe';
import { ContractRegion, ContractsDashboard, MixItem, REGIONS } from '../models/contract.model';
import { LiveUpdatesService, onLiveChanges } from '../../../core/services/live-updates.service';

type MixView = 'category' | 'family' | 'region' | 'dealType';

/** Chart geometry (SVG user units; the chart scales to its container). */
const W = 960;
const H = 280;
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

/**
 * The contracts dashboard: ARR, growth, customers, product mix. All amounts are INR. Charts are inline SVG: ARR is a
 * line with a light wash, bookings are bars on the same axis; hovering a month shows both. A table view carries
 * every number for anyone who prefers it (or cannot rely on colour).
 */
@Component({
  selector: 'ctr-dashboard',
  standalone: true,
  imports: [CommonModule, RouterModule, CrmDatePipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <section class="dash" aria-label="Revenue analytics">
      <div class="dash-head">
        <div>
          <h2 class="dash-title">Revenue analytics</h2>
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
        <div class="tiles">
          <article class="tile">
            <span class="t-label">ARR</span>
            <span class="t-value" id="dash-arr">{{ inr(x.arr) }}</span>
            <span class="t-delta" [class.up]="x.arrGrowthPercent! > 0" [class.down]="x.arrGrowthPercent! < 0" *ngIf="x.arrGrowthPercent !== null">
              {{ x.arrGrowthPercent! > 0 ? '▲' : x.arrGrowthPercent! < 0 ? '▼' : '' }} {{ abs(x.arrGrowthPercent!) }}% vs a year ago
            </span>
            <span class="t-sub" *ngIf="x.arrGrowthPercent === null">No ARR a year ago to compare with</span>
          </article>
          <article class="tile">
            <span class="t-label">Booked in the last 12 months</span>
            <span class="t-value">{{ inr(x.bookedLast12Months) }}</span>
            <span class="t-sub">Annual value of orders completed</span>
          </article>
          <article class="tile">
            <span class="t-label">In the pipeline</span>
            <span class="t-value">{{ inr(x.pipelineAcv) }}</span>
            <span class="t-sub">{{ x.pipelineCount }} order{{ x.pipelineCount === 1 ? '' : 's' }} waiting for approval or signature</span>
          </article>
          <article class="tile">
            <span class="t-label">Active customers</span>
            <span class="t-value">{{ x.activeCustomers }}</span>
            <span class="t-sub">{{ x.newCustomersLast12Months }} new in the last 12 months · {{ x.activeContracts }} running orders</span>
          </article>
          <article class="tile">
            <span class="t-label">Ending in 60 days</span>
            <span class="t-value">{{ x.expiringSoonCount }}</span>
            <span class="t-sub">{{ inr(x.nonRenewingArr) }} of ARR will not renew</span>
          </article>
          <article class="tile">
            <span class="t-label">NDAs</span>
            <span class="t-value">{{ x.ndasCompleted }}</span>
            <span class="t-sub">signed · {{ x.ndasInProgress }} in progress</span>
          </article>
        </div>

        <div class="grid">
          <!-- ARR trend -->
          <section class="card wide" aria-labelledby="dash-trend-h">
            <div class="card-head">
              <h3 id="dash-trend-h">ARR by month, last 12 months</h3>
              <div class="legend" aria-hidden="false">
                <span class="key"><i class="sw ln"></i>ARR at month end</span>
                <span class="key"><i class="sw sq"></i>Booked that month</span>
              </div>
              <button type="button" class="link-btn" (click)="table.set(!table())" id="dash-table-toggle">{{ table() ? 'View chart' : 'View as table' }}</button>
            </div>

            <div class="chart-wrap" *ngIf="!table()">
              <svg class="chart" [attr.viewBox]="'0 0 ' + W + ' ' + H" role="img"
                   [attr.aria-label]="'ARR by month. Latest ' + inr(x.arr) + '.'" (mouseleave)="hover.set(null)">
                <g class="grid-lines">
                  <ng-container *ngFor="let t of yTicks()">
                    <line [attr.x1]="pad.left" [attr.x2]="W - pad.right" [attr.y1]="t.y" [attr.y2]="t.y"></line>
                    <text class="axis" [attr.x]="pad.left - 8" [attr.y]="t.y + 3.5" text-anchor="end">{{ t.label }}</text>
                  </ng-container>
                </g>
                <g>
                  <path *ngFor="let b of bars()" class="mk-bar" [attr.d]="b.path"></path>
                </g>
                <path class="area" [attr.d]="areaPath()"></path>
                <path class="line" [attr.d]="linePath()"></path>
                <g *ngIf="hover() !== null">
                  <line class="cross" [attr.x1]="px(hover()!)" [attr.x2]="px(hover()!)" [attr.y1]="pad.top" [attr.y2]="H - pad.bottom"></line>
                  <circle class="dot" [attr.cx]="px(hover()!)" [attr.cy]="py(x.trend[hover()!].arr)" r="4.5"></circle>
                </g>
                <circle *ngIf="hover() === null" class="dot" [attr.cx]="px(11)" [attr.cy]="py(x.trend[11].arr)" r="4.5"></circle>
                <text class="axis" *ngFor="let m of x.trend; let i = index" [attr.x]="px(i)" [attr.y]="H - 8" text-anchor="middle"
                      [class.hide]="i % 2 === 1 && narrow">{{ monthLabel(m.month) }}</text>
                <rect *ngFor="let m of x.trend; let i = index" class="hit" [attr.x]="px(i) - step() / 2" [attr.y]="pad.top"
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

          <!-- Product mix and splits -->
          <section class="card" aria-labelledby="dash-mix-h">
            <div class="card-head">
              <h3 id="dash-mix-h">ARR split</h3>
              <div class="seg" role="tablist" aria-label="Split by">
                <button *ngFor="let v of mixViews" type="button" role="tab" class="seg-b" [class.on]="mixView() === v.id"
                        [attr.aria-selected]="mixView() === v.id" (click)="mixView.set(v.id)" [id]="'dash-mix-' + v.id">{{ v.label }}</button>
              </div>
            </div>
            <ul class="bars" *ngIf="mixItems().length; else noMix">
              <li *ngFor="let m of mixItems()">
                <span class="b-name" [title]="m.name">{{ m.name }}</span>
                <span class="b-track"><span class="b-fill" [style.width.%]="barWidth(m.amount, mixMax())"></span></span>
                <span class="b-val">{{ inr(m.amount) }} <small>{{ m.percent }}%</small></span>
              </li>
            </ul>
            <ng-template #noMix><p class="muted">No running orders to split yet.</p></ng-template>
          </section>

          <!-- Top customers -->
          <section class="card" aria-labelledby="dash-top-h">
            <div class="card-head"><h3 id="dash-top-h">Biggest customers by ARR</h3></div>
            <ol class="bars ranked" *ngIf="x.topCustomers.length; else noTop">
              <li *ngFor="let c of x.topCustomers; let i = index">
                <span class="b-name"><a [routerLink]="['/companies', c.companyId]" *ngIf="rbac.can('company.view'); else plain">{{ c.name }}</a>
                  <ng-template #plain>{{ c.name }}</ng-template></span>
                <span class="b-track"><span class="b-fill" [style.width.%]="barWidth(c.arr, topMax())"></span></span>
                <span class="b-val">{{ inr(c.arr) }} <small>{{ c.contracts }} order{{ c.contracts === 1 ? '' : 's' }}</small></span>
              </li>
            </ol>
            <ng-template #noTop><p class="muted">No customers with a running order yet.</p></ng-template>
          </section>

          <!-- Next expiries -->
          <section class="card wide" aria-labelledby="dash-exp-h">
            <div class="card-head"><h3 id="dash-exp-h">Next renewals (ending within 60 days)</h3></div>
            <ul class="exp" *ngIf="x.expiring.length; else noExp">
              <li *ngFor="let e of x.expiring">
                <a [routerLink]="['/contracts', e.id]" class="exp-main"><span class="num">{{ e.contractNumber }}</span> {{ e.customerName }}<span class="muted"> · {{ e.product }}<ng-container *ngIf="e.domain"> · {{ e.domain }}</ng-container></span></a>
                <span class="exp-date">{{ e.endDate | crmDate }}</span>
                <span class="exp-amt">{{ inr(e.acv) }}</span>
                <span class="chip" *ngIf="e.nonRenewing">Will not renew</span>
              </li>
            </ul>
            <ng-template #noExp><p class="muted">Nothing ends in the next 60 days.</p></ng-template>
          </section>
        </div>

        <p class="rates" *ngIf="x.rates.length">
          Exchange rates (INR per unit):
          <ng-container *ngFor="let r of ratesShown(); let last = last">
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
      --viz-surface: var(--c-surface, #fff); --viz-ink: #0a2342; --viz-ink-2: #475569; --viz-muted: #64748b; --viz-grid: #e8edf2;
      --viz-s1: #1a6fa7; --viz-s2: #d97706; --viz-good: #15803d; --viz-bad: #b91c1c; }
    :host-context([data-theme='dark']) { --viz-surface: #123660; --viz-ink: #eaf2fb; --viz-ink-2: #c3d3e6; --viz-muted: #98aec7; --viz-grid: #24476f;
      --viz-s1: #3987e5; --viz-s2: #d95926; --viz-good: #4fd8ab; --viz-bad: #ff8d8d; }
    .dash { display: flex; flex-direction: column; gap: 14px; }
    .dash-head { display: flex; justify-content: space-between; align-items: flex-end; gap: 14px; flex-wrap: wrap; }
    .dash-title { margin: 0; font-size: 16px; font-weight: 800; }
    .dash-sub { margin: 3px 0 0; color: var(--viz-muted); font-size: 12.5px; max-width: 640px; }
    .region { display: flex; flex-direction: column; gap: 3px; }
    .region .cmp-input { appearance: none; -webkit-appearance: none; height: 34px; min-width: 150px; padding: 0 34px 0 12px; font: inherit; font-size: 13px; font-weight: 600; color: var(--viz-ink);
      background: var(--viz-surface) url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='12' height='12' viewBox='0 0 24 24' fill='none' stroke='%2364748b' stroke-width='3' stroke-linecap='round' stroke-linejoin='round'%3E%3Cpath d='m6 9 6 6 6-6'/%3E%3C/svg%3E") no-repeat right 12px center;
      border: 1px solid var(--c-line, #d9dee5); border-radius: 9px; cursor: pointer; }
    .region .cmp-input:hover { border-color: #b8c2cf; }
    .region .cmp-input:focus-visible { outline: 0; border-color: var(--c-brand-3, #1a6fa7); box-shadow: 0 0 0 3px var(--c-brand-ring, rgba(26, 111, 167, .18)); } .lbl { font-size: 11px; font-weight: 700; color: var(--viz-muted); }
    .notice { padding: 10px 14px; border-radius: 10px; background: #fffbeb; border: 1px solid #f3e0a8; color: #6b4a06; font-size: 13px; }
    :host-context([data-theme='dark']) .notice { background: #3a2e0f; border-color: #6b5316; color: #f2d58a; }
    .err { color: var(--viz-bad); margin: 0; }
    .tiles { display: grid; grid-template-columns: repeat(3, 1fr); gap: 12px; }
    @media (max-width: 900px) { .tiles { grid-template-columns: repeat(2, 1fr); } }
    @media (max-width: 520px) { .tiles { grid-template-columns: 1fr; } }
    .tile { display: flex; flex-direction: column; gap: 3px; padding: 13px 16px; border: 1px solid var(--c-line, #e4e7eb); border-radius: 14px; background: var(--viz-surface); }
    .t-label { font-size: 12px; font-weight: 600; color: var(--viz-muted); }
    .t-value { font-size: 25px; font-weight: 700; letter-spacing: -0.02em; color: var(--viz-ink); font-variant-numeric: tabular-nums; }
    .t-sub, .t-delta { font-size: 11.5px; color: var(--viz-muted); }
    .t-delta.up { color: var(--viz-good); font-weight: 700; } .t-delta.down { color: var(--viz-bad); font-weight: 700; }
    .grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(420px, 1fr)); gap: 14px; align-items: start; }
    .card { padding: 15px 18px; border: 1px solid var(--c-line, #e4e7eb); border-radius: 14px; background: var(--viz-surface); }
    .wide { grid-column: 1 / -1; }
    .card-head { display: flex; align-items: center; gap: 10px 16px; flex-wrap: wrap; margin-bottom: 10px; }
    .card-head h3 { margin: 0; font-size: 14px; font-weight: 800; color: var(--viz-ink); margin-right: auto; }
    .legend { display: flex; gap: 14px; font-size: 12px; color: var(--viz-ink-2); }
    .key { display: inline-flex; align-items: center; gap: 6px; }
    .sw { display: inline-block; flex: none; }
    .sw.ln { width: 16px; height: 2px; background: var(--viz-s1); border-radius: 2px; }
    .sw.sq { width: 10px; height: 10px; background: var(--viz-s2); border-radius: 2px; opacity: .85; }
    .link-btn { border: 0; background: none; color: var(--c-brand-3, #1a6fa7); font: inherit; font-size: 12.5px; font-weight: 700; cursor: pointer; padding: 2px 4px; }
    .chart-wrap { position: relative; }
    .chart { width: 100%; height: auto; display: block; overflow: visible; }
    .grid-lines line { stroke: var(--viz-grid); stroke-width: 1; }
    .axis { fill: var(--viz-muted); font-size: 11px; font-variant-numeric: tabular-nums; }
    .axis.hide { display: none; }
    .line { fill: none; stroke: var(--viz-s1); stroke-width: 2; stroke-linejoin: round; stroke-linecap: round; }
    .area { fill: var(--viz-s1); opacity: .1; }
    .mk-bar { fill: var(--viz-s2); opacity: .85; }
    .dot { fill: var(--viz-s1); stroke: var(--viz-surface); stroke-width: 2; }
    .cross { stroke: var(--viz-muted); stroke-width: 1; stroke-dasharray: 3 3; }
    .hit { fill: transparent; cursor: crosshair; }
    .tip { position: absolute; top: 4px; transform: translateX(-50%); pointer-events: none; display: flex; flex-direction: column; gap: 3px; padding: 8px 11px; border-radius: 10px;
      background: var(--viz-surface); border: 1px solid var(--c-line, #e4e7eb); box-shadow: 0 6px 18px -8px rgba(0,32,63,.35); font-size: 12px; color: var(--viz-ink); white-space: nowrap; }
    .tip span { display: inline-flex; align-items: center; gap: 6px; color: var(--viz-ink-2); font-variant-numeric: tabular-nums; }
    .tbl { width: 100%; border-collapse: collapse; font-size: 13px; color: var(--viz-ink); }
    .tbl th, .tbl td { padding: 6px 8px; border-top: 1px solid var(--viz-grid); text-align: left; } .tbl .num { text-align: right; font-variant-numeric: tabular-nums; }
    .seg { display: inline-flex; border: 1px solid var(--c-line, #e4e7eb); border-radius: 9px; overflow: hidden; }
    .seg-b { border: 0; background: transparent; padding: 5px 10px; font: inherit; font-size: 12px; font-weight: 600; color: var(--viz-ink-2); cursor: pointer; }
    .seg-b.on { background: var(--c-brand-soft, #eef6fb); color: var(--viz-ink); font-weight: 800; }
    :host-context([data-theme='dark']) .seg-b.on { background: #1b4a7a; }
    .bars { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; gap: 9px; }
    .bars li { display: grid; grid-template-columns: minmax(70px, 150px) 1fr auto; align-items: center; gap: 10px; font-size: 12.5px; }
    .b-name { color: var(--viz-ink); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; } .b-name a { color: inherit; text-decoration: none; font-weight: 600; } .b-name a:hover { text-decoration: underline; }
    .b-track { height: 10px; background: transparent; position: relative; }
    .b-fill { display: block; height: 10px; background: var(--viz-s1); border-radius: 0 4px 4px 0; min-width: 2px; }
    .b-val { color: var(--viz-ink); font-variant-numeric: tabular-nums; text-align: right; white-space: nowrap; } .b-val small { color: var(--viz-muted); margin-left: 4px; }
    .exp { list-style: none; margin: 0; padding: 0; }
    .exp li { display: grid; grid-template-columns: 1fr 90px 110px 110px; gap: 4px 14px; align-items: center; padding: 8px 2px; border-top: 1px solid var(--viz-grid); font-size: 13px; }
    .exp li:first-child { border-top: 0; }
    .exp-main { color: var(--viz-ink); text-decoration: none; font-weight: 600; } .exp-main:hover { text-decoration: underline; }
    .exp-date, .exp-amt { color: var(--viz-ink-2); font-variant-numeric: tabular-nums; } .exp-amt { font-weight: 700; color: var(--viz-ink); }
    .num { font-family: ui-monospace, Menlo, Consolas, monospace; font-size: 11.5px; color: var(--viz-muted); }
    .chip { font-size: 11px; font-weight: 700; padding: 2px 8px; border-radius: 999px; background: #fef2f2; color: #991b1b; }
    :host-context([data-theme='dark']) .chip { background: #4a1f25; color: #ffb4b4; }
    .muted { color: var(--viz-muted); margin: 0; }
    .rates { margin: 0; font-size: 12px; color: var(--viz-muted); } .rates small { opacity: .85; margin-left: 3px; }
    .skeleton { color: var(--viz-muted); padding: 24px; text-align: center; }
    /* Every box has a fixed height; when the data grows the box scrolls, the layout does not move. */
    .grid { align-items: stretch; }
    .card { display: flex; flex-direction: column; height: 340px; }
    .card.wide { height: auto; }
    .card > .bars { flex: 1; min-height: 0; overflow-y: auto; padding-right: 6px; }
    .card > .exp { max-height: 230px; overflow-y: auto; padding-right: 6px; }
    .card > .tbl { display: block; max-height: 300px; overflow: auto; }
    @media (max-width: 700px) { .grid { grid-template-columns: 1fr; } }
    @media (max-width: 640px) { .bars li { grid-template-columns: 1fr auto; } .bars .b-track { grid-column: 1 / -1; order: 3; } .exp li { grid-template-columns: 1fr auto; } }
  `]
})
export class ContractsDashboardComponent implements OnInit {
  private api = inject(ContractApiService);
  private destroyRef = inject(DestroyRef);
  readonly rbac = inject(RbacService);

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
  readonly hover = signal<number | null>(null);
  readonly table = signal(false);

  readonly mixItems = computed<MixItem[]>(() => {
    const x = this.d();
    if (!x) return [];
    const items = { category: x.byCategory, family: x.byFamily, region: x.byRegion, dealType: x.byDealType }[this.mixView()];
    return items.slice(0, 10);
  });
  readonly mixMax = computed(() => Math.max(0, ...this.mixItems().map(m => m.amount)));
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
      next: r => { this.d.set(r.data); this.loading.set(false); },
      error: () => { this.loading.set(false); this.failed.set(true); }
    });
  }

  inr(v: number | null | undefined): string {
    if (v === null || v === undefined) return '—';
    return new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: 0 }).format(v);
  }

  abs(v: number): number { return Math.abs(v); }

  barWidth(v: number, max: number): number { return max > 0 ? Math.max(1, (v / max) * 100) : 0; }

  monthLabel(m: string, long = false): string {
    const [y, mo] = m.split('-').map(Number);
    const names = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
    return long ? `${names[mo - 1]} ${y}` : names[mo - 1] + (mo === 1 ? ` ${String(y).slice(2)}` : '');
  }
}
