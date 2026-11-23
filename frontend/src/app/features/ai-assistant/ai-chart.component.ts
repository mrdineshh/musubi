import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import { AiChart } from './models/ai-assistant.model';

const PALETTE = ['var(--viz-blue)', 'var(--viz-cyan)', 'var(--viz-amber)', 'var(--viz-violet)', 'var(--viz-rose)', 'var(--viz-sky)', 'var(--viz-green)', 'var(--viz-slate)'];

interface Bar { x: number; y: number; w: number; h: number; color: string; tip: string; }
interface Tick { y: number; label: string; }
interface XLabel { x: number; y: number; text: string; rotate: boolean; }
interface Line { color: string; points: string; dots: { x: number; y: number; tip: string }[]; }
interface Slice { path: string; color: string; tip: string; }
interface LegendItem { color: string; label: string; }

/**
 * Dependency-free SVG chart (bar, line, pie, doughnut) for assistant replies. Swapping this component for a
 * charting library later only requires keeping the {@link AiChart} input.
 */
@Component({
  selector: 'crm-ai-chart',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="chart-card">
      @if (chart().title) {
        <div class="chart-title">{{ chart().title }}</div>
      }

      @if (isPie()) {
        <div class="pie-row">
          <svg [attr.viewBox]="'0 0 ' + SIZE + ' ' + SIZE" class="pie-svg" role="img" [attr.aria-label]="chart().title">
            @for (s of slices(); track $index) {
              <path [attr.d]="s.path" [attr.fill]="s.color" stroke="var(--bg-surface)" stroke-width="1"><title>{{ s.tip }}</title></path>
            }
          </svg>
          <ul class="legend">
            @for (l of legend(); track $index) {
              <li><span class="swatch" [style.background]="l.color"></span><span class="legend-text">{{ l.label }}</span></li>
            }
          </ul>
        </div>
      } @else {
        <svg [attr.viewBox]="'0 0 ' + W + ' ' + H" class="xy-svg" role="img" [attr.aria-label]="chart().title">
          @for (t of ticks(); track $index) {
            <line [attr.x1]="ML" [attr.x2]="W - MR" [attr.y1]="t.y" [attr.y2]="t.y" stroke="var(--viz-grid)" stroke-width="1" />
            <text [attr.x]="ML - 5" [attr.y]="t.y + 3" text-anchor="end" class="axis-text">{{ t.label }}</text>
          }
          @if (chart().type === 'bar') {
            @for (b of bars(); track $index) {
              <rect [attr.x]="b.x" [attr.y]="b.y" [attr.width]="b.w" [attr.height]="b.h" [attr.fill]="b.color" rx="1.5"><title>{{ b.tip }}</title></rect>
            }
          } @else {
            @for (ln of lines(); track $index) {
              <polyline [attr.points]="ln.points" fill="none" [attr.stroke]="ln.color" stroke-width="2" stroke-linejoin="round" />
              @for (d of ln.dots; track $index) {
                <circle [attr.cx]="d.x" [attr.cy]="d.y" r="2.6" [attr.fill]="ln.color"><title>{{ d.tip }}</title></circle>
              }
            }
          }
          @for (l of xLabels(); track $index) {
            <text [attr.x]="l.x" [attr.y]="l.y" class="axis-text" [attr.text-anchor]="l.rotate ? 'end' : 'middle'"
                  [attr.transform]="l.rotate ? 'rotate(-40 ' + l.x + ' ' + l.y + ')' : null">{{ l.text }}</text>
          }
        </svg>
        @if (chart().datasets.length > 1) {
          <ul class="legend legend-inline">
            @for (l of legend(); track $index) {
              <li><span class="swatch" [style.background]="l.color"></span><span class="legend-text">{{ l.label }}</span></li>
            }
          </ul>
        }
      }
    </div>
  `,
  styles: [`
    .chart-card { background: var(--bg-surface); border: 1px solid var(--border); border-radius: var(--radius-lg, 11px); padding: 8px 8px 6px; }
    .chart-title { font-size: 10.5px; font-weight: 700; color: var(--text-primary); margin: 0 0 4px 2px; }
    .xy-svg { width: 100%; height: auto; display: block; }
    .axis-text { font-size: 8px; fill: var(--text-muted); }
    .pie-row { display: flex; align-items: center; gap: 10px; }
    .pie-svg { width: 120px; height: 120px; flex-shrink: 0; }
    .legend { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; gap: 3px; min-width: 0; }
    .legend-inline { flex-direction: row; flex-wrap: wrap; gap: 4px 10px; margin-top: 2px; }
    .legend li { display: flex; align-items: center; gap: 5px; font-size: 9.5px; color: var(--text-secondary); min-width: 0; }
    .swatch { width: 8px; height: 8px; border-radius: 2px; flex-shrink: 0; }
    .legend-text { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  `]
})
export class AiChartComponent {
  chart = input.required<AiChart>();

  readonly W = 340;
  readonly H = 200;
  readonly ML = 40;
  readonly MR = 8;
  readonly MT = 8;
  readonly SIZE = 120;

  isPie = computed(() => this.chart().type === 'pie' || this.chart().type === 'doughnut');

  private plotH = computed(() => this.H - this.MT - this.bottomMargin());
  private bottomMargin = computed(() => (this.rotateLabels() ? 46 : 26));
  private rotateLabels = computed(() => this.chart().labels.length > 6 || this.chart().labels.some(l => l.length > 9));

  private yMax = computed(() => {
    const max = Math.max(0, ...this.chart().datasets.flatMap(d => d.data));
    return niceCeil(max || 1);
  });

  private yScale = (v: number) => this.MT + this.plotH() * (1 - v / this.yMax());

  ticks = computed<Tick[]>(() => {
    if (this.isPie()) return [];
    const max = this.yMax();
    return [0, 0.25, 0.5, 0.75, 1].map(f => ({ y: this.yScale(max * f), label: compact(max * f) }));
  });

  xLabels = computed<XLabel[]>(() => {
    if (this.isPie()) return [];
    const labels = this.chart().labels;
    const slot = (this.W - this.ML - this.MR) / Math.max(labels.length, 1);
    const rotate = this.rotateLabels();
    // Skip some labels when there are too many to read
    const step = Math.ceil(labels.length / 14) || 1;
    return labels
      .map((text, i) => ({
        x: this.ML + slot * i + slot / 2,
        y: this.H - this.bottomMargin() + 12,
        text: text.length > 12 ? text.slice(0, 11) + '…' : text,
        rotate,
        keep: i % step === 0
      }))
      .filter(l => l.keep)
      .map(({ x, y, text, rotate: r }) => ({ x, y, text, rotate: r }));
  });

  bars = computed<Bar[]>(() => {
    const c = this.chart();
    const n = c.labels.length;
    const sets = c.datasets.length || 1;
    const slot = (this.W - this.ML - this.MR) / Math.max(n, 1);
    const groupW = slot * 0.72;
    const barW = groupW / sets;
    const base = this.yScale(0);
    const out: Bar[] = [];
    c.datasets.forEach((ds, si) => {
      ds.data.forEach((v, i) => {
        const y = this.yScale(Math.max(v, 0));
        out.push({
          x: this.ML + slot * i + (slot - groupW) / 2 + barW * si,
          y,
          w: Math.max(barW - 1, 1),
          h: Math.max(base - y, 0),
          color: PALETTE[si % PALETTE.length],
          tip: `${c.labels[i]} — ${ds.label}: ${fmt(v)}`
        });
      });
    });
    return out;
  });

  lines = computed<Line[]>(() => {
    const c = this.chart();
    const n = c.labels.length;
    const slot = (this.W - this.ML - this.MR) / Math.max(n, 1);
    return c.datasets.map((ds, si) => {
      const dots = ds.data.map((v, i) => ({
        x: this.ML + slot * i + slot / 2,
        y: this.yScale(v),
        tip: `${c.labels[i]} — ${ds.label}: ${fmt(v)}`
      }));
      return { color: PALETTE[si % PALETTE.length], points: dots.map(d => `${d.x},${d.y}`).join(' '), dots };
    });
  });

  slices = computed<Slice[]>(() => {
    const c = this.chart();
    const data = c.datasets[0]?.data ?? [];
    const total = data.reduce((a, b) => a + Math.max(b, 0), 0);
    if (total <= 0) return [];
    const cx = this.SIZE / 2;
    const r = this.SIZE / 2 - 2;
    const inner = c.type === 'doughnut' ? r * 0.58 : 0;
    let angle = -Math.PI / 2;
    const out: Slice[] = [];
    data.forEach((v, i) => {
      if (v <= 0) return;
      const frac = v / total;
      const tip = `${c.labels[i]}: ${fmt(v)} (${(frac * 100).toFixed(1)}%)`;
      const color = PALETTE[i % PALETTE.length];
      if (frac >= 0.9999) {
        const full = inner
          ? `M ${cx - r} ${cx} A ${r} ${r} 0 1 1 ${cx + r} ${cx} A ${r} ${r} 0 1 1 ${cx - r} ${cx} Z M ${cx - inner} ${cx} A ${inner} ${inner} 0 1 0 ${cx + inner} ${cx} A ${inner} ${inner} 0 1 0 ${cx - inner} ${cx} Z`
          : `M ${cx - r} ${cx} A ${r} ${r} 0 1 1 ${cx + r} ${cx} A ${r} ${r} 0 1 1 ${cx - r} ${cx} Z`;
        out.push({ path: full, color, tip });
        return;
      }
      const a0 = angle;
      const a1 = angle + frac * Math.PI * 2;
      angle = a1;
      const large = a1 - a0 > Math.PI ? 1 : 0;
      const p = (a: number, rad: number) => `${cx + rad * Math.cos(a)} ${cx + rad * Math.sin(a)}`;
      const path = inner
        ? `M ${p(a0, r)} A ${r} ${r} 0 ${large} 1 ${p(a1, r)} L ${p(a1, inner)} A ${inner} ${inner} 0 ${large} 0 ${p(a0, inner)} Z`
        : `M ${cx} ${cx} L ${p(a0, r)} A ${r} ${r} 0 ${large} 1 ${p(a1, r)} Z`;
      out.push({ path, color, tip });
    });
    return out;
  });

  legend = computed<LegendItem[]>(() => {
    const c = this.chart();
    if (this.isPie()) {
      const data = c.datasets[0]?.data ?? [];
      const total = data.reduce((a, b) => a + Math.max(b, 0), 0) || 1;
      return c.labels.map((l, i) => ({
        color: PALETTE[i % PALETTE.length],
        label: `${l} · ${((Math.max(data[i] ?? 0, 0) / total) * 100).toFixed(0)}%`
      }));
    }
    return c.datasets.map((d, i) => ({ color: PALETTE[i % PALETTE.length], label: d.label }));
  });
}

function niceCeil(v: number): number {
  const exp = Math.pow(10, Math.floor(Math.log10(v)));
  const f = v / exp;
  const nice = f <= 1 ? 1 : f <= 2 ? 2 : f <= 2.5 ? 2.5 : f <= 5 ? 5 : 10;
  return nice * exp;
}

function compact(v: number): string {
  return new Intl.NumberFormat('en-IN', { notation: 'compact', maximumFractionDigits: 1 }).format(v);
}

function fmt(v: number): string {
  return new Intl.NumberFormat('en-IN', { maximumFractionDigits: 2 }).format(v);
}
