import {
  ChangeDetectionStrategy, Component, ElementRef, OnDestroy, afterNextRender, computed, inject, input, signal, viewChild
} from '@angular/core';
import { RouterLink } from '@angular/router';

/**
 * Small, dependency-free chart widgets for the dashboard. They read their colours from the --dx-* tokens
 * defined on the dashboard page, so they follow the light/dark theme without any JS. Every widget animates
 * in once (CSS only, disabled for prefers-reduced-motion) and supports hover read-outs.
 */

let uid = 0;

// ─── helpers ────────────────────────────────────────────────────────────────

/** 0 … top ticks that read well on an axis (integers only for small counts). */
export function niceTicks(max: number): number[] {
  if (!(max > 0)) return [0, 1];
  if (max <= 4) return Array.from({ length: Math.ceil(max) + 1 }, (_, i) => i);
  const raw = max / 3;
  const mag = Math.pow(10, Math.floor(Math.log10(raw)));
  const norm = raw / mag;
  const step = (norm <= 1 ? 1 : norm <= 2 ? 2 : norm <= 5 ? 5 : 10) * mag;
  const top = Math.ceil(max / step) * step;
  const out: number[] = [];
  for (let v = 0; v <= top + step / 2; v += step) out.push(v);
  return out;
}

/** Compact axis label: 1.2k, 3.4M. */
export function axisLabel(v: number): string {
  const a = Math.abs(v);
  if (a >= 1e7) return (v / 1e7).toFixed(a % 1e7 ? 1 : 0).replace(/\.0$/, '') + 'Cr';
  if (a >= 1e5) return (v / 1e5).toFixed(a % 1e5 ? 1 : 0).replace(/\.0$/, '') + 'L';
  if (a >= 1e3) return (v / 1e3).toFixed(a % 1e3 ? 1 : 0).replace(/\.0$/, '') + 'k';
  return String(v);
}

/** Smooth line through the points that never overshoots (monotone cubic), so a quiet day never dips below zero. */
function monotonePath(pts: { x: number; y: number }[]): string {
  const n = pts.length;
  if (!n) return '';
  if (n === 1) return `M${pts[0].x} ${pts[0].y}`;
  const dx: number[] = [], m: number[] = [], t: number[] = new Array(n);
  for (let i = 0; i < n - 1; i++) {
    dx[i] = pts[i + 1].x - pts[i].x;
    m[i] = (pts[i + 1].y - pts[i].y) / dx[i];
  }
  t[0] = m[0];
  t[n - 1] = m[n - 2];
  for (let i = 1; i < n - 1; i++) t[i] = m[i - 1] * m[i] <= 0 ? 0 : (m[i - 1] + m[i]) / 2;
  for (let i = 0; i < n - 1; i++) {
    if (m[i] === 0) { t[i] = 0; t[i + 1] = 0; continue; }
    const a = t[i] / m[i], b = t[i + 1] / m[i], s = a * a + b * b;
    if (s > 9) { const k = 3 / Math.sqrt(s); t[i] = k * a * m[i]; t[i + 1] = k * b * m[i]; }
  }
  let d = `M${pts[0].x.toFixed(1)} ${pts[0].y.toFixed(1)}`;
  for (let i = 0; i < n - 1; i++) {
    const h = dx[i] / 3;
    d += ` C${(pts[i].x + h).toFixed(1)} ${(pts[i].y + t[i] * h).toFixed(1)}, ${(pts[i + 1].x - h).toFixed(1)} ${(pts[i + 1].y - t[i + 1] * h).toFixed(1)}, ${pts[i + 1].x.toFixed(1)} ${pts[i + 1].y.toFixed(1)}`;
  }
  return d;
}

// ─── Card shell ─────────────────────────────────────────────────────────────

@Component({
  selector: 'dx-card',
  standalone: true,
  imports: [RouterLink],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <section class="card">
      <header class="head">
        <div class="titles">
          <h3>{{ title() }}</h3>
          @if (subtitle()) { <p>{{ subtitle() }}</p> }
        </div>
        @if (report()) {
          <a class="link" routerLink="/reports" [queryParams]="{ report: report() }">
            View report
            <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12h14M13 6l6 6-6 6"/></svg>
          </a>
        }
        <ng-content select="[dx-head]" />
      </header>
      <div class="body"><ng-content /></div>
    </section>
  `,
  styles: [`
    :host { display: block; min-width: 0; }
    .card {
      height: 100%; box-sizing: border-box; display: flex; flex-direction: column; gap: 11px;
      background: var(--dx-surface); border: 1px solid var(--dx-border); border-radius: 11px;
      padding: 13px 14.5px 14.5px; box-shadow: var(--dx-shadow);
      transition: border-color .2s ease, box-shadow .2s ease, transform .2s ease;
    }
    .card:hover { border-color: var(--dx-border-strong); box-shadow: var(--dx-shadow-hover); }
    .head { display: flex; align-items: flex-start; justify-content: space-between; gap: 8px; }
    h3 { margin: 0; font-size: 11px; font-weight: 700; letter-spacing: -0.01em; color: var(--dx-ink); }
    p { margin: 3px 0 0; font-size: 9px; color: var(--dx-muted); line-height: 1.35; }
    .link {
      display: inline-flex; align-items: center; gap: 3px; flex-shrink: 0; white-space: nowrap;
      font-size: 9px; font-weight: 600; color: var(--dx-link); text-decoration: none;
      padding: 3px 7px; border-radius: 799px; background: var(--dx-link-bg);
      transition: background .15s ease, gap .2s ease;
    }
    .link:hover { gap: 5.5px; background: var(--dx-link-bg-hover); }
    .link:focus-visible { outline: 2px solid var(--dx-link); outline-offset: 2px; }
    .body { flex: 1; min-height: 0; display: flex; flex-direction: column; }
  `]
})
export class DxCardComponent {
  title = input.required<string>();
  subtitle = input('');
  /** Report key for the "View report" link; omit for no link. */
  report = input('');
}

// ─── Area / line chart ──────────────────────────────────────────────────────

@Component({
  selector: 'dx-area-chart',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="wrap" #wrap [style.color]="color()" [style.height.px]="height() + 24"
         (pointermove)="onMove($event)" (pointerleave)="hover.set(-1)">
      <svg [attr.width]="w()" [attr.height]="height()" [attr.viewBox]="'0 0 ' + w() + ' ' + height()" role="img" [attr.aria-label]="ariaLabel()">
        <defs>
          <linearGradient [attr.id]="gid" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stop-color="currentColor" stop-opacity="0.30"/>
            <stop offset="100%" stop-color="currentColor" stop-opacity="0"/>
          </linearGradient>
        </defs>
        @for (t of geo().ticks; track t.v) {
          <line class="grid" [attr.x1]="padL" [attr.x2]="w() - padR" [attr.y1]="t.y" [attr.y2]="t.y"/>
          <text class="ylab" x="0" [attr.y]="t.y + 3.5">{{ t.label }}</text>
        }
        @if (!geo().empty) {
          <path class="area" [attr.d]="geo().area" [attr.fill]="'url(#' + gid + ')'"/>
          <path class="line" [attr.d]="geo().line" pathLength="1"/>
          @if (hover() >= 0 && geo().pts[hover()]; as p) {
            <line class="cross" [attr.x1]="p.x" [attr.x2]="p.x" [attr.y1]="padT" [attr.y2]="geo().base"/>
            <circle class="halo" [attr.cx]="p.x" [attr.cy]="p.y" r="8"/>
            <circle class="dot" [attr.cx]="p.x" [attr.cy]="p.y" r="4"/>
          }
        }
      </svg>
      <div class="xaxis" [style.padding-left.px]="padL" [style.padding-right.px]="padR">
        @for (l of geo().xlabels; track $index) { <span>{{ l }}</span> }
      </div>
      @if (geo().empty) { <div class="empty">{{ emptyText() }}</div> }
      @if (hover() >= 0 && geo().pts[hover()]; as p) {
        <div class="tip" [style.left]="'clamp(45px, ' + p.x + 'px, calc(100% - 45px))'">
          <b>{{ p.value }}</b> <span>{{ unit() }}</span>
          <i>{{ p.label }}</i>
        </div>
      }
    </div>
  `,
  styles: [`
    :host { display: block; }
    .wrap { position: relative; width: 100%; touch-action: pan-y; }
    svg { display: block; overflow: visible; }
    .grid { stroke: var(--dx-grid); stroke-width: 1; stroke-dasharray: 3 4; }
    .ylab { fill: var(--dx-muted); font-size: 9px; font-variant-numeric: tabular-nums; }
    .line { fill: none; stroke: currentColor; stroke-width: 2.4; stroke-linecap: round; stroke-linejoin: round;
            stroke-dasharray: 1; stroke-dashoffset: 0; animation: dx-draw 1.1s var(--dx-ease) backwards; }
    .area { animation: dx-fade .9s ease .25s backwards; }
    .cross { stroke: currentColor; stroke-opacity: .35; stroke-width: 1; stroke-dasharray: 3 3; }
    .halo { fill: currentColor; fill-opacity: .18; }
    .dot { fill: var(--dx-surface); stroke: currentColor; stroke-width: 2.4; }
    .xaxis { display: flex; justify-content: space-between; margin-top: 5px; font-size: 9px; color: var(--dx-muted); box-sizing: border-box; }
    .empty { position: absolute; inset: 0 0 19px 0; display: flex; align-items: center; justify-content: center;
             font-size: 9.5px; color: var(--dx-muted); pointer-events: none; }
    .tip {
      position: absolute; top: -6px; transform: translate(-50%, -100%); pointer-events: none; white-space: nowrap;
      background: var(--dx-tip-bg); color: var(--dx-tip-ink); border-radius: 6.5px; padding: 5px 8px; font-size: 9px;
      box-shadow: 0 6.5px 17.5px -8px rgba(0,0,0,.45); display: flex; align-items: baseline; gap: 4px; z-index: 2;
      animation: dx-fade .12s ease backwards;
    }
    .tip b { font-size: 10.5px; font-variant-numeric: tabular-nums; }
    .tip span { opacity: .8; }
    .tip i { font-style: normal; opacity: .65; margin-left: 3px; }
    @keyframes dx-draw { from { stroke-dashoffset: 1; } to { stroke-dashoffset: 0; } }
    @keyframes dx-fade { from { opacity: 0; } to { opacity: 1; } }
    @media (prefers-reduced-motion: reduce) { .line, .area, .tip { animation: none; } }
  `]
})
export class DxAreaChartComponent implements OnDestroy {
  points = input.required<{ period: string; count: number }[]>();
  color = input('var(--dx-blue)');
  unit = input('');
  height = input(120);
  emptyText = input('Nothing recorded in this period');
  ariaLabel = input('Trend chart');

  readonly gid = 'dxa' + (++uid);
  readonly padL = 26;
  readonly padR = 8;
  readonly padT = 10;
  readonly w = signal(320);
  readonly hover = signal(-1);

  private wrap = viewChild.required<ElementRef<HTMLElement>>('wrap');
  private ro?: ResizeObserver;

  constructor() {
    afterNextRender(() => {
      const el = this.wrap().nativeElement;
      this.w.set(Math.max(160, Math.round(el.clientWidth)));
      if (typeof ResizeObserver !== 'undefined') {
        this.ro = new ResizeObserver(() => this.w.set(Math.max(160, Math.round(el.clientWidth))));
        this.ro.observe(el);
      }
    });
  }

  ngOnDestroy(): void { this.ro?.disconnect(); }

  readonly geo = computed(() => {
    const data = this.points() ?? [];
    const w = this.w(), h = this.height();
    const base = h - 4;
    const innerW = w - this.padL - this.padR, innerH = base - this.padT;
    const max = Math.max(...data.map(p => p.count), 0);
    const tickVals = niceTicks(max);
    const top = tickVals[tickVals.length - 1] || 1;
    const stepX = data.length > 1 ? innerW / (data.length - 1) : 0;
    const pts = data.map((p, i) => ({
      x: data.length > 1 ? this.padL + i * stepX : this.padL + innerW / 2,
      y: this.padT + innerH * (1 - p.count / top),
      value: p.count,
      label: p.period
    }));
    const line = monotonePath(pts);
    const area = pts.length > 1 ? `${line} L${pts[pts.length - 1].x.toFixed(1)} ${base} L${pts[0].x.toFixed(1)} ${base} Z` : '';
    const k = Math.min(data.length, w > 520 ? 6 : 4);
    const xlabels: string[] = [];
    for (let i = 0; i < k; i++) xlabels.push(data[k === 1 ? 0 : Math.round((i * (data.length - 1)) / (k - 1))].period);
    return {
      pts, line, area, base, xlabels,
      empty: data.length === 0 || max === 0,
      ticks: tickVals.map(v => ({ v, y: this.padT + innerH * (1 - v / top), label: axisLabel(v) }))
    };
  });

  onMove(e: PointerEvent): void {
    const g = this.geo();
    if (g.empty || !g.pts.length) return;
    const rect = this.wrap().nativeElement.getBoundingClientRect();
    const x = e.clientX - rect.left;
    let best = 0, dist = Infinity;
    for (let i = 0; i < g.pts.length; i++) {
      const d = Math.abs(g.pts[i].x - x);
      if (d < dist) { dist = d; best = i; }
    }
    this.hover.set(best);
  }
}

// ─── Horizontal bar list ────────────────────────────────────────────────────

@Component({
  selector: 'dx-bar-list',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="list">
      @for (it of rows(); track it.key) {
        <div class="row" [style.--i]="$index" [title]="it.label + ': ' + it.display">
          <div class="top">
            <span class="dot" [style.background]="it.color"></span>
            <span class="name">{{ it.label }}</span>
            @if (showShare()) { <span class="share">{{ it.share }}%</span> }
            <span class="val">{{ it.display }}</span>
          </div>
          <div class="track"><div class="fill" [style.width.%]="it.pct" [style.background]="it.color"></div></div>
        </div>
      }
    </div>
  `,
  styles: [`
    :host { display: block; }
    .list { display: flex; flex-direction: column; gap: 9px; }
    .row { animation: dx-in .5s var(--dx-ease) backwards; animation-delay: calc(var(--i) * 35ms); }
    .top { display: flex; align-items: center; gap: 5.5px; font-size: 9.5px; margin-bottom: 4px; min-width: 0; }
    .dot { width: 6.5px; height: 6.5px; border-radius: 3px; flex-shrink: 0; }
    .name { flex: 1; min-width: 0; color: var(--dx-ink-2); font-weight: 500; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
    .share { color: var(--dx-muted); font-size: 9px; font-variant-numeric: tabular-nums; }
    .val { color: var(--dx-ink); font-weight: 700; font-variant-numeric: tabular-nums; white-space: nowrap; }
    .track { height: 5.5px; border-radius: 799px; background: var(--dx-track); overflow: hidden; }
    .fill {
      height: 100%; border-radius: 799px; min-width: 3px;
      transition: width .6s var(--dx-ease);
      animation: dx-grow .9s var(--dx-ease) backwards; animation-delay: calc(var(--i) * 35ms + 120ms);
    }
    .row:hover .fill { filter: brightness(1.12); }
    @keyframes dx-grow { from { width: 0; } }
    @keyframes dx-in { from { opacity: 0; transform: translateY(5px); } }
    @media (prefers-reduced-motion: reduce) { .row, .fill { animation: none; } }
  `]
})
export class DxBarListComponent {
  items = input.required<any[]>();
  labelKey = input('label');
  valueKey = input('count');
  /** Optional field that holds a ready-made display string (e.g. a formatted amount). */
  displayKey = input('');
  /** Value formatter; defaults to plain digits. */
  fmt = input<(n: number) => string>((n: number) => String(n));
  /** One colour for every bar; otherwise each item's own `color`. */
  accent = input('');
  showShare = input(false);
  limit = input(0);

  readonly rows = computed(() => {
    let list = this.items() ?? [];
    if (this.limit() > 0) list = list.slice(0, this.limit());
    const lk = this.labelKey(), vk = this.valueKey(), dk = this.displayKey(), f = this.fmt();
    const values = list.map(i => Number(i[vk]) || 0);
    const max = Math.max(...values, 1);
    const sum = values.reduce((a, b) => a + b, 0) || 1;
    return list.map((i, idx) => ({
      key: String(i.id ?? i[lk] ?? idx),
      label: String(i[lk] ?? ''),
      pct: (values[idx] * 100) / max,
      share: Math.round((values[idx] * 100) / sum),
      display: dk && i[dk] != null ? String(i[dk]) : f(values[idx]),
      color: this.accent() || i.color || 'var(--dx-blue)'
    }));
  });
}

// ─── Donut with legend ──────────────────────────────────────────────────────

@Component({
  selector: 'dx-donut',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="wrap">
      <div class="ring" (pointerleave)="active.set(-1)">
        <svg viewBox="0 0 120 120" role="img" aria-label="Distribution">
          <circle class="bg" cx="60" cy="60" [attr.r]="R" fill="none" [attr.stroke-width]="T"/>
          @for (s of segs(); track s.key) {
            <circle class="seg" cx="60" cy="60" [attr.r]="R" fill="none"
                    [class.dim]="active() >= 0 && active() !== $index"
                    [class.on]="active() === $index"
                    [style.stroke]="s.color"
                    [attr.stroke-width]="active() === $index ? T + 3 : T"
                    [attr.stroke-dasharray]="s.dash" [attr.stroke-dashoffset]="s.offset"
                    [style.--c]="circ" [style.--i]="$index"
                    (pointerenter)="active.set($index)"/>
          }
        </svg>
        <div class="center">
          <b>{{ centerValue() }}</b>
          <span>{{ centerLabel() }}</span>
        </div>
      </div>
      <ul class="legend">
        @for (s of segs(); track s.key) {
          <li [class.on]="active() === $index" [class.dim]="active() >= 0 && active() !== $index"
              (pointerenter)="active.set($index)" (pointerleave)="active.set(-1)">
            <span class="dot" [style.background]="s.color"></span>
            <span class="name">{{ s.label }}</span>
            <span class="num">{{ s.count }}</span>
            <span class="pct">{{ s.pct }}%</span>
          </li>
        }
      </ul>
    </div>
  `,
  styles: [`
    :host { display: block; }
    .wrap { display: flex; align-items: center; justify-content: center; gap: 17.5px; flex-wrap: wrap; padding: 3px 0; }
    .ring { position: relative; width: 120px; height: 120px; flex-shrink: 0; }
    svg { width: 100%; height: 100%; transform: rotate(-90deg); overflow: visible; }
    .bg { stroke: var(--dx-track); }
    .seg { transition: opacity .2s ease, stroke-width .2s ease; cursor: pointer;
           animation: dx-seg .9s var(--dx-ease) backwards; animation-delay: calc(var(--i) * 90ms); }
    .seg.dim { opacity: .3; }
    .center { position: absolute; inset: 0; display: flex; flex-direction: column; align-items: center; justify-content: center; pointer-events: none; }
    .center b { font-size: 19.5px; font-weight: 800; letter-spacing: -0.03em; color: var(--dx-ink); font-variant-numeric: tabular-nums; line-height: 1; }
    .center span { margin-top: 3px; font-size: 9px; font-weight: 600; letter-spacing: .09em; text-transform: uppercase; color: var(--dx-muted); max-width: 59px; text-align: center; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
    .legend { list-style: none; margin: 0; padding: 0; flex: 1 1 136px; min-width: 128px; max-width: 224px; display: flex; flex-direction: column; gap: 2px; }
    li { display: flex; align-items: center; gap: 6.5px; font-size: 9.5px; padding: 5px 6.5px; border-radius: 6.5px; cursor: default; transition: background .15s ease, opacity .2s ease; }
    li.on { background: var(--dx-hover); }
    li.dim { opacity: .45; }
    .dot { width: 7px; height: 7px; border-radius: 3px; flex-shrink: 0; }
    .name { flex: 1; color: var(--dx-ink-2); font-weight: 500; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
    .num { font-weight: 700; color: var(--dx-ink); font-variant-numeric: tabular-nums; }
    .pct { width: 30.5px; text-align: right; color: var(--dx-muted); font-size: 9px; font-variant-numeric: tabular-nums; }
    @keyframes dx-seg { from { stroke-dasharray: 0 var(--c); opacity: 0; } }
    @media (prefers-reduced-motion: reduce) { .seg { animation: none; } }
  `]
})
export class DxDonutComponent {
  items = input.required<{ label: string; count: number; color: string }[]>();
  centerLabel = input('Total');
  readonly R = 46;
  readonly T = 14;
  readonly circ = 2 * Math.PI * 46;
  readonly active = signal(-1);

  readonly total = computed(() => (this.items() ?? []).reduce((a, i) => a + i.count, 0));

  readonly segs = computed(() => {
    const list = (this.items() ?? []).filter(i => i.count > 0);
    const total = list.reduce((a, i) => a + i.count, 0) || 1;
    const gap = list.length > 1 ? 2.2 : 0;
    let acc = 0;
    return list.map((i, idx) => {
      const len = (i.count / total) * this.circ;
      const seg = {
        key: i.label + idx, label: i.label, count: i.count, color: i.color,
        pct: Math.round((i.count * 100) / total),
        dash: `${Math.max(len - gap, 0.5)} ${this.circ}`,
        offset: -acc
      };
      acc += len;
      return seg;
    });
  });

  centerValue(): string {
    const a = this.active(), s = this.segs();
    return String(a >= 0 && s[a] ? s[a].count : this.total());
  }
}

// ─── Stacked column chart ───────────────────────────────────────────────────

@Component({
  selector: 'dx-column-chart',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="wrap">
      <div class="plot" [class.hovering]="hover() >= 0" [style.height.px]="height()" (pointerleave)="hover.set(-1)">
        @for (t of g().ticks; track t.v) {
          <div class="gl" [style.bottom.%]="t.pct"><span>{{ t.label }}</span></div>
        }
        <div class="cols">
          @for (c of g().cols; track $index) {
            <div class="col" [class.on]="hover() === $index" (pointerenter)="hover.set($index)">
              @for (s of c.segs; track s.key) {
                <div class="seg" [style.height.%]="s.h" [style.background]="s.color" [style.--i]="$index"></div>
              }
            </div>
          }
        </div>
        @if (hover() >= 0 && g().cols[hover()]; as c) {
          <div class="tip" [style.left]="'clamp(56px, ' + c.left + '%, calc(100% - 56px))'">
            <i>{{ c.label }}</i>
            @for (s of c.segs; track s.key) {
              <span><em [style.background]="s.color"></em>{{ s.name }} <b>{{ s.value }}</b></span>
            }
          </div>
        }
      </div>
      <div class="xaxis"><span>{{ first() }}</span><span>{{ mid() }}</span><span>{{ last() }}</span></div>
      <div class="legend">
        @for (s of series(); track s.key) { <span><em [style.background]="s.color"></em>{{ s.label }}</span> }
      </div>
    </div>
  `,
  styles: [`
    :host { display: block; }
    .plot { position: relative; margin-left: 24px; }
    .gl { position: absolute; left: -24px; right: 0; height: 0; border-top: 1px dashed var(--dx-grid); pointer-events: none; }
    .gl span { position: absolute; left: 0; top: -7px; font-size: 9px; color: var(--dx-muted); background: transparent; font-variant-numeric: tabular-nums; }
    .cols { position: absolute; inset: 0; display: flex; align-items: flex-end; gap: 3px; }
    .col { flex: 1; height: 100%; display: flex; flex-direction: column-reverse; gap: 1px; border-radius: 3px 3px 0 0; cursor: default; position: relative; }
    .col::before { content: ''; position: absolute; inset: 0; border-radius: 3px; background: var(--dx-hover); opacity: 0; transition: opacity .15s ease; }
    .col.on::before { opacity: 1; }
    .seg { position: relative; width: 100%; min-height: 0; border-radius: 3px 3px 0 0; transform-origin: bottom;
           animation: dx-up .8s var(--dx-ease) backwards; animation-delay: calc(var(--i) * 18ms); transition: height .5s var(--dx-ease), opacity .15s ease; }
    .hovering .col:not(.on) .seg { opacity: .5; }
    .xaxis { display: flex; justify-content: space-between; margin: 6.5px 0 0 24px; font-size: 9px; color: var(--dx-muted); }
    .legend { display: flex; justify-content: center; gap: 13px; margin-top: 8px; font-size: 9px; color: var(--dx-ink-2); }
    .legend span, .tip span { display: inline-flex; align-items: center; gap: 5px; }
    em { width: 6.5px; height: 6.5px; border-radius: 3px; display: inline-block; }
    .tip { position: absolute; top: -8px; transform: translate(-50%, -100%); pointer-events: none; white-space: nowrap; z-index: 3;
           background: var(--dx-tip-bg); color: var(--dx-tip-ink); border-radius: 6.5px; padding: 5.5px 9px; font-size: 9px;
           display: flex; flex-direction: column; gap: 3px; box-shadow: 0 6.5px 17.5px -8px rgba(0,0,0,.45); animation: dx-fade .12s ease backwards; }
    .tip i { font-style: normal; opacity: .65; font-size: 9px; }
    .tip b { margin-left: auto; padding-left: 8px; font-variant-numeric: tabular-nums; }
    @keyframes dx-up { from { transform: scaleY(0); } }
    @keyframes dx-fade { from { opacity: 0; } }
    @media (prefers-reduced-motion: reduce) { .seg, .tip { animation: none; } }
  `]
})
export class DxColumnChartComponent {
  items = input.required<any[]>();
  series = input.required<{ key: string; label: string; color: string }[]>();
  labelKey = input('period');
  height = input(120);
  readonly hover = signal(-1);

  readonly g = computed(() => {
    const data = this.items() ?? [];
    const ser = this.series();
    const totals = data.map(d => ser.reduce((a, s) => a + (Number(d[s.key]) || 0), 0));
    const ticks = niceTicks(Math.max(...totals, 0));
    const top = ticks[ticks.length - 1] || 1;
    return {
      ticks: ticks.map(v => ({ v, pct: (v / top) * 100, label: axisLabel(v) })),
      cols: data.map((d, i) => ({
        label: String(d[this.labelKey()] ?? ''),
        left: ((i + 0.5) / data.length) * 100,
        segs: ser.map(s => ({
          key: s.key, name: s.label, color: s.color,
          value: Number(d[s.key]) || 0,
          h: ((Number(d[s.key]) || 0) / top) * 100
        }))
      }))
    };
  });

  first(): string { const d = this.items(); return d?.length ? String(d[0][this.labelKey()]) : ''; }
  mid(): string { const d = this.items(); return d?.length ? String(d[Math.floor(d.length / 2)][this.labelKey()]) : ''; }
  last(): string { const d = this.items(); return d?.length ? String(d[d.length - 1][this.labelKey()]) : ''; }
}
