import { ChangeDetectionStrategy, Component, computed, input, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { BuilderChart, ChartKind, FieldType } from './report-builder.models';
import { CHART_NEUTRALS, paletteColor } from '../../../shared/utils/chart-palette';
import { formatCrmCurrency, formatIndianNumber } from '../../../shared/utils/currency.utils';

interface Tick { y: number; label: string; }
interface Bar { x: number; y: number; w: number; h: number; color: string; tip: string; }
interface HBar { x: number; y: number; w: number; h: number; color: string; tip: string; valueLabel: string; valueX: number; }
interface XLabel { x: number; y: number; text: string; rotate: boolean; }
interface Line { points: string; area: string; color: string; dots: { x: number; y: number; tip: string }[]; }
interface Slice { path: string; color: string; tip: string; label: string; valueLabel: string; pct: string; }
interface RowLabel { y: number; text: string; }

const W = 720;

@Component({
  selector: 'crm-report-chart',
  standalone: true,
  imports: [CommonModule],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="chart-wrap" #wrap (mouseleave)="hideTip()">
      <!-- Legend (multi-series) -->
      <div class="legend" *ngIf="showLegend()">
        <span class="legend-item" *ngFor="let s of chart().series; let i = index">
          <span class="legend-dot" [style.background]="color(i)"></span>{{ s.name }}
        </span>
      </div>

      <!-- Vertical bars / stacked -->
      <svg *ngIf="kind() === 'column' || kind() === 'stacked'" [attr.viewBox]="'0 0 ' + W + ' ' + columnGeo().height" class="chart-svg" role="img">
        <g *ngFor="let t of columnGeo().ticks">
          <line [attr.x1]="ML" [attr.x2]="W - MR" [attr.y1]="t.y" [attr.y2]="t.y" [attr.stroke]="grid" stroke-dasharray="3 3"/>
          <text [attr.x]="ML - 8" [attr.y]="t.y + 3" text-anchor="end" class="axis-text">{{ t.label }}</text>
        </g>
        <rect *ngFor="let b of columnGeo().bars" [attr.x]="b.x" [attr.y]="b.y" [attr.width]="b.w" [attr.height]="b.h"
              [attr.fill]="b.color" rx="2" class="mark"
              (mousemove)="showTip($event, wrap, b.tip)"/>
        <text *ngFor="let l of columnGeo().xLabels" [attr.x]="l.x" [attr.y]="l.y" class="axis-text"
              [attr.text-anchor]="l.rotate ? 'end' : 'middle'"
              [attr.transform]="l.rotate ? 'rotate(-35 ' + l.x + ' ' + l.y + ')' : null">{{ l.text }}</text>
      </svg>

      <!-- Horizontal bars -->
      <svg *ngIf="kind() === 'bar'" [attr.viewBox]="'0 0 ' + W + ' ' + barGeo().height" class="chart-svg" role="img">
        <text *ngFor="let l of barGeo().labels" [attr.x]="BAR_LABEL_W - 8" [attr.y]="l.y" text-anchor="end" class="axis-text strong">{{ l.text }}</text>
        <g *ngFor="let b of barGeo().bars">
          <rect [attr.x]="b.x" [attr.y]="b.y" [attr.width]="b.w" [attr.height]="b.h" [attr.fill]="b.color" rx="2" class="mark"
                (mousemove)="showTip($event, wrap, b.tip)"/>
          <text [attr.x]="b.valueX" [attr.y]="b.y + b.h / 2 + 3" class="axis-text value">{{ b.valueLabel }}</text>
        </g>
      </svg>

      <!-- Line / area -->
      <svg *ngIf="kind() === 'line' || kind() === 'area'" [attr.viewBox]="'0 0 ' + W + ' ' + lineGeo().height" class="chart-svg" role="img">
        <defs>
          <linearGradient *ngFor="let l of lineGeo().lines; let i = index" [attr.id]="'rb-area-' + uid + i" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" [attr.stop-color]="l.color" stop-opacity="0.22"/>
            <stop offset="100%" [attr.stop-color]="l.color" stop-opacity="0"/>
          </linearGradient>
        </defs>
        <g *ngFor="let t of lineGeo().ticks">
          <line [attr.x1]="ML" [attr.x2]="W - MR" [attr.y1]="t.y" [attr.y2]="t.y" [attr.stroke]="grid" stroke-dasharray="3 3"/>
          <text [attr.x]="ML - 8" [attr.y]="t.y + 3" text-anchor="end" class="axis-text">{{ t.label }}</text>
        </g>
        <g *ngFor="let l of lineGeo().lines; let i = index">
          <path *ngIf="kind() === 'area'" [attr.d]="l.area" [attr.fill]="'url(#rb-area-' + uid + i + ')'"/>
          <polyline [attr.points]="l.points" fill="none" [attr.stroke]="l.color" stroke-width="2.2" stroke-linejoin="round" stroke-linecap="round"/>
          <circle *ngFor="let d of l.dots" [attr.cx]="d.x" [attr.cy]="d.y" r="3.4" fill="var(--bg-surface)" [attr.stroke]="l.color" stroke-width="2"
                  class="mark" (mousemove)="showTip($event, wrap, d.tip)"/>
        </g>
        <text *ngFor="let l of lineGeo().xLabels" [attr.x]="l.x" [attr.y]="l.y" class="axis-text"
              [attr.text-anchor]="l.rotate ? 'end' : 'middle'"
              [attr.transform]="l.rotate ? 'rotate(-35 ' + l.x + ' ' + l.y + ')' : null">{{ l.text }}</text>
      </svg>

      <!-- Donut / pie -->
      <div class="donut-layout" *ngIf="kind() === 'donut' || kind() === 'pie'">
        <svg viewBox="0 0 200 200" class="donut-svg" role="img">
          <path *ngFor="let s of donutGeo().slices" [attr.d]="s.path" [attr.fill]="s.color" stroke="var(--bg-surface)" stroke-width="1.5" class="mark"
                (mousemove)="showTip($event, wrap, s.tip)"/>
          <ng-container *ngIf="kind() === 'donut'">
            <text x="100" y="98" text-anchor="middle" class="donut-total">{{ donutGeo().totalLabel }}</text>
            <text x="100" y="114" text-anchor="middle" class="donut-caption">{{ donutGeo().caption }}</text>
          </ng-container>
        </svg>
        <div class="donut-legend">
          <div class="donut-row" *ngFor="let s of donutGeo().slices">
            <span class="legend-dot" [style.background]="s.color"></span>
            <span class="donut-name" [title]="s.label">{{ s.label }}</span>
            <span class="donut-val">{{ s.valueLabel }}</span>
            <span class="donut-pct">{{ s.pct }}</span>
          </div>
        </div>
      </div>

      <div class="chart-note" *ngIf="chart().truncated">Showing the first {{ chart().labels.length }} groups. Use "Top N" or filters to narrow the chart.</div>

      <div class="tip" *ngIf="tip() as t" [style.left.px]="t.x" [style.top.px]="t.y">{{ t.text }}</div>
    </div>
  `,
  styles: [`
    :host { display: block; }
    .chart-wrap { position: relative; width: 100%; }
    .chart-svg { width: 100%; height: auto; display: block; overflow: visible; }
    .axis-text { font-size: 10px; fill: var(--text-muted); font-family: inherit; }
    .axis-text.strong { fill: var(--text-secondary); font-weight: 500; }
    .axis-text.value { fill: var(--text-primary); font-weight: 600; }
    .mark { transition: opacity 0.12s ease; }
    .mark:hover { opacity: 0.82; }

    .legend { display: flex; flex-wrap: wrap; gap: 4px 14px; margin: 0 0 8px; padding-left: 2px; }
    .legend-item { display: inline-flex; align-items: center; gap: 6px; font-size: 10.5px; color: var(--text-secondary); font-weight: 500; }
    .legend-dot { width: 8px; height: 8px; border-radius: 50%; flex-shrink: 0; display: inline-block; }

    .donut-layout { display: flex; align-items: center; justify-content: center; gap: 28px; padding: 6px 0; flex-wrap: wrap; }
    .donut-svg { width: 210px; height: 210px; flex-shrink: 0; }
    .donut-total { font-size: 17px; font-weight: 700; fill: var(--text-primary); font-family: inherit; }
    .donut-caption { font-size: 8.5px; fill: var(--text-muted); text-transform: uppercase; letter-spacing: 0.06em; font-weight: 600; font-family: inherit; }
    .donut-legend { display: flex; flex-direction: column; min-width: 230px; max-width: 340px; flex: 1; max-height: 230px; overflow-y: auto; scrollbar-width: thin; }
    .donut-row { display: grid; grid-template-columns: 10px 1fr auto 46px; align-items: center; gap: 8px; padding: 5px 2px; border-bottom: 1px dashed var(--primary-100); font-size: 11px; }
    .donut-row:last-child { border-bottom: 0; }
    .donut-name { color: var(--text-primary); font-weight: 500; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
    .donut-val { font-weight: 700; color: var(--text-primary); }
    .donut-pct { color: var(--text-muted); font-size: 10px; text-align: right; }

    .chart-note { margin-top: 6px; font-size: 10px; color: var(--text-muted); }
    .tip {
      position: absolute; z-index: 5; pointer-events: none; transform: translate(12px, -110%);
      background: var(--brand-deep); color: var(--text-on-primary); font-size: 10.5px; line-height: 1.35; padding: 5px 9px; border-radius: 8px;
      box-shadow: var(--shadow-md); white-space: pre-line; max-width: 280px;
    }
  `]
})
export class ReportChartComponent {
  readonly chart = input.required<BuilderChart>();
  readonly kind = input<ChartKind>('column');

  protected readonly W = W;
  protected readonly ML = 62;
  protected readonly MR = 14;
  protected readonly BAR_LABEL_W = 170;
  protected readonly grid = CHART_NEUTRALS.grid;
  protected readonly uid = Math.random().toString(36).slice(2, 7);

  protected readonly tip = signal<{ x: number; y: number; text: string } | null>(null);

  protected readonly showLegend = computed(() => {
    const k = this.kind();
    return this.chart().series.length > 1 && k !== 'donut' && k !== 'pie';
  });

  protected color(i: number): string {
    return paletteColor(i);
  }

  // ── Tooltip ──

  protected showTip(e: MouseEvent, wrap: HTMLElement, text: string): void {
    const r = wrap.getBoundingClientRect();
    this.tip.set({ x: e.clientX - r.left, y: e.clientY - r.top, text });
  }

  protected hideTip(): void {
    this.tip.set(null);
  }

  // ── Formatting ──

  private fmt(v: number, type: FieldType): string {
    return type === 'CURRENCY' ? formatCrmCurrency(v, 'INR', { showDecimals: false }) : formatIndianNumber(v, 2);
  }

  private compact(v: number, type: FieldType): string {
    const abs = Math.abs(v);
    let s: string;
    if (abs >= 1e7) s = (v / 1e7).toFixed(abs >= 1e8 ? 0 : 1).replace(/\.0$/, '') + ' Cr';
    else if (abs >= 1e5) s = (v / 1e5).toFixed(1).replace(/\.0$/, '') + ' L';
    else if (abs >= 1e3) s = (v / 1e3).toFixed(1).replace(/\.0$/, '') + 'K';
    else s = String(Math.round(v * 100) / 100);
    return type === 'CURRENCY' ? '₹' + s : s;
  }

  private truncate(s: string, max: number): string {
    return s.length > max ? s.slice(0, max - 1) + '…' : s;
  }

  private niceMax(max: number): number {
    if (max <= 0) return 1;
    const exp = Math.pow(10, Math.floor(Math.log10(max)));
    const f = max / exp;
    const nice = f <= 1 ? 1 : f <= 2 ? 2 : f <= 2.5 ? 2.5 : f <= 5 ? 5 : 10;
    return nice * exp;
  }

  private yTicks(yMax: number, top: number, plotH: number, type: FieldType): Tick[] {
    const steps = 4;
    return Array.from({ length: steps + 1 }, (_, i) => {
      const v = (yMax / steps) * i;
      return { y: top + plotH - (plotH * i) / steps, label: this.compact(v, type) };
    });
  }

  private xLabels(labels: string[], xAt: (i: number) => number, y: number): XLabel[] {
    const n = labels.length;
    const rotate = n > 7;
    const every = n > 24 ? Math.ceil(n / 24) : 1;
    return labels
      .map((text, i) => ({ x: xAt(i), y, text: this.truncate(text, rotate ? 14 : 12), rotate, i }))
      .filter(l => l.i % every === 0)
      .map(({ x, y: yy, text, rotate: r }) => ({ x, y: yy, text, rotate: r }));
  }

  // ── Column / stacked geometry ──

  protected readonly columnGeo = computed(() => {
    const c = this.chart();
    const stacked = this.kind() === 'stacked';
    const n = c.labels.length;
    const m = c.series.length;
    const T = 10;
    const bottom = n > 7 ? 70 : 34;
    const H = 300;
    const plotH = H - T - bottom;
    const plotW = W - this.ML - this.MR;
    const type = c.series[0]?.type ?? 'NUMBER';

    const totals = c.labels.map((_, i) => c.series.reduce((a, s) => a + (s.values[i] ?? 0), 0));
    const rawMax = stacked ? Math.max(...totals, 0) : Math.max(...c.series.flatMap(s => s.values), 0);
    const yMax = this.niceMax(rawMax);
    const step = plotW / Math.max(n, 1);
    const groupW = Math.min(step * 0.7, stacked || m === 1 ? 46 : 22 * m);
    const bars: Bar[] = [];

    c.labels.forEach((label, i) => {
      const cx = this.ML + step * i + step / 2;
      if (stacked) {
        let acc = 0;
        c.series.forEach((s, si) => {
          const v = s.values[i] ?? 0;
          if (v <= 0) return;
          const h = (v / yMax) * plotH;
          bars.push({
            x: cx - groupW / 2, w: groupW, h, y: T + plotH - ((acc + v) / yMax) * plotH,
            color: this.color(si), tip: `${label}\n${s.name}: ${this.fmt(v, s.type)}`
          });
          acc += v;
        });
      } else {
        const bw = groupW / m;
        c.series.forEach((s, si) => {
          const v = s.values[i] ?? 0;
          const h = Math.max((v / yMax) * plotH, v > 0 ? 1 : 0);
          bars.push({
            x: cx - groupW / 2 + bw * si + (m > 1 ? 1 : 0), w: bw - (m > 1 ? 2 : 0), h, y: T + plotH - h,
            color: this.color(m === 1 ? 0 : si), tip: `${label}\n${s.name}: ${this.fmt(v, s.type)}`
          });
        });
      }
    });

    return {
      height: H,
      ticks: this.yTicks(yMax, T, plotH, type),
      bars,
      xLabels: this.xLabels(c.labels, i => this.ML + step * i + step / 2, T + plotH + 16)
    };
  });

  // ── Horizontal bar geometry ──

  protected readonly barGeo = computed(() => {
    const c = this.chart();
    const n = c.labels.length;
    const m = c.series.length;
    const rowH = Math.max(22, 8 + m * 12);
    const H = Math.max(110, n * rowH + 16);
    const plotX = this.BAR_LABEL_W;
    const plotW = W - plotX - 90;
    const max = this.niceMax(Math.max(...c.series.flatMap(s => s.values), 0));
    const bars: HBar[] = [];
    const labels: RowLabel[] = [];

    c.labels.forEach((label, i) => {
      const top = 8 + i * rowH;
      labels.push({ y: top + rowH / 2 + 3, text: this.truncate(label, 24) });
      const bh = Math.min(16, (rowH - 8) / m);
      c.series.forEach((s, si) => {
        const v = s.values[i] ?? 0;
        const w = Math.max((v / max) * plotW, v > 0 ? 2 : 0);
        const y = top + (rowH - bh * m) / 2 + bh * si;
        bars.push({
          x: plotX, y, w, h: bh - (m > 1 ? 2 : 0), color: this.color(m === 1 ? 0 : si),
          tip: `${label}\n${s.name}: ${this.fmt(v, s.type)}`,
          valueLabel: this.compact(v, s.type), valueX: plotX + w + 6
        });
      });
    });
    return { height: H, bars, labels };
  });

  // ── Line / area geometry ──

  protected readonly lineGeo = computed(() => {
    const c = this.chart();
    const n = c.labels.length;
    const T = 10;
    const bottom = n > 7 ? 70 : 34;
    const H = 300;
    const plotH = H - T - bottom;
    const plotW = W - this.ML - this.MR;
    const type = c.series[0]?.type ?? 'NUMBER';
    const yMax = this.niceMax(Math.max(...c.series.flatMap(s => s.values), 0));
    const xAt = (i: number) => (n === 1 ? this.ML + plotW / 2 : this.ML + (plotW * i) / (n - 1));
    const baseY = T + plotH;

    const lines: Line[] = c.series.map((s, si) => {
      const pts = c.labels.map((label, i) => {
        const v = s.values[i] ?? 0;
        return { x: xAt(i), y: baseY - (v / yMax) * plotH, tip: `${label}\n${s.name}: ${this.fmt(v, s.type)}` };
      });
      const points = pts.map(p => `${p.x},${p.y}`).join(' ');
      const area = pts.length
        ? `M ${pts[0].x},${baseY} ` + pts.map(p => `L ${p.x},${p.y}`).join(' ') + ` L ${pts[pts.length - 1].x},${baseY} Z`
        : '';
      return { points, area, color: this.color(si), dots: pts };
    });

    return { height: H, ticks: this.yTicks(yMax, T, plotH, type), lines, xLabels: this.xLabels(c.labels, xAt, baseY + 16) };
  });

  // ── Donut / pie geometry ──

  protected readonly donutGeo = computed(() => {
    const c = this.chart();
    const s = c.series[0];
    const values = (s?.values ?? []).map(v => Math.max(v ?? 0, 0));
    const total = values.reduce((a, b) => a + b, 0);
    const donut = this.kind() === 'donut';
    const cx = 100, cy = 100, r = 92, inner = donut ? 56 : 0;
    const slices: Slice[] = [];
    let angle = -Math.PI / 2;

    values.forEach((v, i) => {
      if (v <= 0 || total <= 0) return;
      const frac = v / total;
      const a0 = angle;
      const a1 = angle + frac * Math.PI * 2;
      angle = a1;
      const label = c.labels[i];
      slices.push({
        path: frac >= 0.9999 ? this.fullRing(cx, cy, r, inner) : this.arc(cx, cy, r, inner, a0, a1),
        color: this.color(i),
        label,
        valueLabel: this.fmt(v, s.type),
        pct: (frac * 100).toFixed(frac < 0.1 ? 1 : 0) + '%',
        tip: `${label}\n${this.fmt(v, s.type)} (${(frac * 100).toFixed(1)}%)`
      });
    });

    return {
      slices,
      totalLabel: s ? this.compact(total, s.type) : '0',
      caption: s ? this.truncate(s.name, 16) : ''
    };
  });

  private arc(cx: number, cy: number, r: number, inner: number, a0: number, a1: number): string {
    const large = a1 - a0 > Math.PI ? 1 : 0;
    const p = (rad: number, a: number) => `${cx + rad * Math.cos(a)},${cy + rad * Math.sin(a)}`;
    if (inner <= 0) {
      return `M ${cx},${cy} L ${p(r, a0)} A ${r},${r} 0 ${large} 1 ${p(r, a1)} Z`;
    }
    return `M ${p(r, a0)} A ${r},${r} 0 ${large} 1 ${p(r, a1)} L ${p(inner, a1)} A ${inner},${inner} 0 ${large} 0 ${p(inner, a0)} Z`;
  }

  private fullRing(cx: number, cy: number, r: number, inner: number): string {
    const circle = (rad: number, sweep: number) =>
      `M ${cx - rad},${cy} A ${rad},${rad} 0 1 ${sweep} ${cx + rad},${cy} A ${rad},${rad} 0 1 ${sweep} ${cx - rad},${cy} Z`;
    return inner > 0 ? `${circle(r, 1)} ${circle(inner, 0)}` : circle(r, 1);
  }
}
