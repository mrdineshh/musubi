import { AfterViewInit, booleanAttribute, ChangeDetectionStrategy, ChangeDetectorRef, Component, DestroyRef, ElementRef, HostListener, Input, ViewChild, forwardRef, inject } from '@angular/core';
import { CommonModule } from '@angular/common';
import { ControlValueAccessor, NG_VALUE_ACCESSOR } from '@angular/forms';

interface DayCell { y: number; m: number; d: number; iso: string; other: boolean; today: boolean; sel: boolean; off: boolean; }

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

/**
 * Date input that always shows dd/mm/yyyy (or dd/mm/yyyy HH:mm), whatever the browser's language is, with the app's own
 * calendar (not the browser's) to pick from. The model value is "YYYY-MM-DD" (or "YYYY-MM-DDTHH:mm" in datetime mode),
 * "" when empty. The calendar is attached to the page body while it is open, so no card or dialog can clip or shift it.
 */
@Component({
  selector: 'crm-date-input',
  standalone: true,
  imports: [CommonModule],
  changeDetection: ChangeDetectionStrategy.OnPush,
  providers: [{ provide: NG_VALUE_ACCESSOR, useExisting: forwardRef(() => DateInputComponent), multi: true }],
  template: `
    <input #text type="text" inputmode="numeric" autocomplete="off"
           class="di-text" [id]="inputId || ''" [placeholder]="placeholder"
           [attr.maxlength]="datetime ? 16 : 10" [attr.aria-label]="ariaLabel || null"
           [value]="display" [disabled]="disabled" [readOnly]="readonly" [required]="required"
           (input)="onType($event)" (blur)="onBlur()" />
    <button type="button" class="di-btn" tabindex="-1" aria-label="Open calendar" aria-haspopup="dialog" [attr.aria-expanded]="open"
            [disabled]="disabled || readonly" (click)="toggle()">
      <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="3" y="4" width="18" height="18" rx="2" ry="2"></rect><line x1="16" y1="2" x2="16" y2="6"></line><line x1="8" y1="2" x2="8" y2="6"></line><line x1="3" y1="10" x2="21" y2="10"></line></svg>
    </button>

    <div #panel class="dp" role="dialog" aria-label="Choose a date" [style.display]="open ? 'block' : 'none'"
         [style.left.px]="pos.left" [style.top.px]="pos.top">
      <div class="dp-head">
        <button type="button" class="dp-nav" (click)="step(-1)" aria-label="Previous">
          <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"><polyline points="15 18 9 12 15 6"/></svg>
        </button>
        <button type="button" class="dp-title" (click)="cycleView()">{{ title() }}</button>
        <button type="button" class="dp-nav" (click)="step(1)" aria-label="Next">
          <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"><polyline points="9 18 15 12 9 6"/></svg>
        </button>
      </div>

      <ng-container *ngIf="mode === 'days'">
        <div class="dp-week"><span *ngFor="let w of weekdays">{{ w }}</span></div>
        <div class="dp-grid">
          <button type="button" *ngFor="let c of cells(); trackBy: trackIso" class="dp-day"
                  [class.other]="c.other" [class.today]="c.today" [class.sel]="c.sel" [disabled]="c.off" (click)="pickDay(c)">{{ c.d }}</button>
        </div>
      </ng-container>

      <div class="dp-grid dp-grid--months" *ngIf="mode === 'months'">
        <button type="button" *ngFor="let n of months; let i = index" class="dp-cell" [class.sel]="i === viewM && viewY === selY" (click)="pickMonth(i)">{{ n.slice(0, 3) }}</button>
      </div>
      <div class="dp-grid dp-grid--months" *ngIf="mode === 'years'">
        <button type="button" *ngFor="let y of years()" class="dp-cell" [class.sel]="y === selY" (click)="pickYear(y)">{{ y }}</button>
      </div>

      <div class="dp-time" *ngIf="datetime && mode === 'days'">
        <span>Time</span>
        <select class="dp-sel" [value]="hh" (change)="setTime($any($event.target).value, mm)" aria-label="Hour">
          <option *ngFor="let h of hours" [value]="h" [selected]="h === hh">{{ h }}</option>
        </select>
        <b>:</b>
        <select class="dp-sel" [value]="mm" (change)="setTime(hh, $any($event.target).value)" aria-label="Minute">
          <option *ngFor="let m of minutes" [value]="m" [selected]="m === mm">{{ m }}</option>
        </select>
      </div>

      <div class="dp-foot">
        <button type="button" class="dp-link" (click)="today()">Today</button>
        <button type="button" class="dp-link dp-link--clear" (click)="clear()">Clear</button>
        <button type="button" class="dp-done" *ngIf="datetime" (click)="close()">Done</button>
      </div>
    </div>
  `,
  styles: [`
    /* The host carries the caller's own classes (border, padding, height...); the inner field just fills it. */
    :host { display: flex; align-items: center; gap: 4px; position: relative; box-sizing: border-box; }
    :host(:focus-within) { outline: 2px solid color-mix(in srgb, var(--primary) 35%, transparent); outline-offset: -1px; }
    .di-text { flex: 1; min-width: 0; width: 100%; height: 100%; border: 0; outline: 0; background: transparent;
      padding: 0; margin: 0; font: inherit; color: inherit; }
    .di-btn { display: flex; align-items: center; justify-content: center; padding: 2px; border: 0; background: transparent;
      color: inherit; opacity: .65; cursor: pointer; flex: none; }
    .di-btn:hover:not(:disabled) { opacity: 1; }
    .di-btn:disabled { cursor: default; opacity: .35; }

    /* The calendar (moved to the page body while the component lives, so its colours come from the theme tokens) */
    .dp { position: fixed; z-index: 20000; width: 248px; box-sizing: border-box; padding: 10px; border-radius: 18px; font-family: inherit; font-size: 12px; color: var(--text-primary);
      background: var(--bg-surface); border: 1px solid color-mix(in srgb, var(--accent) 30%, var(--border-dark)); box-shadow: var(--shadow-pop); animation: dpIn 0.18s cubic-bezier(0.16, 1, 0.3, 1); }
    @keyframes dpIn { from { opacity: 0; transform: translateY(-6px) scale(0.98); } }
    .dp-head { display: flex; align-items: center; justify-content: space-between; gap: 4px; margin-bottom: 6px; }
    .dp-nav { width: 24px; height: 24px; border-radius: 50%; border: 1px solid var(--border-dark); background: var(--bg-surface-subtle); color: var(--text-primary); display: inline-flex; align-items: center; justify-content: center; cursor: pointer; padding: 0; transition: background 0.15s, border-color 0.15s, transform 0.15s; }
    .dp-nav:hover { background: color-mix(in srgb, var(--accent) 16%, var(--bg-surface)); border-color: var(--accent); transform: scale(1.06); }
    .dp-title { flex: 1; border: 0; background: transparent; color: var(--text-heading); font: inherit; font-size: 12px; font-weight: 800; cursor: pointer; padding: 3px 8px; border-radius: 999px; transition: background 0.15s; }
    .dp-title:hover { background: var(--bg-surface-hover); }
    .dp-week { display: grid; grid-template-columns: repeat(7, 1fr); text-align: center; margin-bottom: 4px; }
    .dp-week span { font-size: 9.5px; font-weight: 800; letter-spacing: 0.04em; color: var(--text-secondary); padding: 2px 0; }
    .dp-grid { display: grid; grid-template-columns: repeat(7, 1fr); gap: 1px; }
    .dp-grid--months { grid-template-columns: repeat(3, 1fr); gap: 4px; padding: 2px 0; }
    .dp-day, .dp-cell { border: 0; background: transparent; color: var(--text-primary); font: inherit; font-weight: 600; cursor: pointer; border-radius: 50%; transition: background 0.12s, color 0.12s, transform 0.12s; }
    .dp-day { height: 28px; font-size: 11px; font-variant-numeric: tabular-nums; }
    .dp-cell { height: 32px; border-radius: 999px; font-size: 11.5px; }
    .dp-day.other { color: var(--text-muted); font-weight: 500; }
    .dp-day:hover:not(:disabled):not(.sel), .dp-cell:hover:not(.sel) { background: color-mix(in srgb, var(--accent) 16%, var(--bg-surface)); transform: scale(1.06); }
    .dp-day.today { box-shadow: inset 0 0 0 1.5px color-mix(in srgb, var(--accent) 70%, transparent); color: var(--accent-text); font-weight: 800; }
    .dp-day.sel, .dp-cell.sel { background: var(--gradient-primary); color: var(--text-on-primary); font-weight: 800; box-shadow: none; }
    .dp-day:disabled { opacity: 0.3; cursor: not-allowed; }
    .dp-time { display: flex; align-items: center; gap: 6px; margin-top: 6px; padding-top: 6px; border-top: 1px solid var(--border); }
    .dp-time span { font-size: 11px; font-weight: 700; color: var(--text-secondary); margin-right: auto; }
    .dp-sel { height: 26px; border-radius: 8px; border: 1px solid var(--border-dark); background: var(--bg-surface); color: var(--text-primary); font: inherit; font-size: 12px; font-weight: 700; padding: 0 8px; }
    .dp-foot { display: flex; align-items: center; gap: 4px; margin-top: 6px; padding-top: 4px; border-top: 1px solid var(--border); }
    .dp-link { border: 0; background: transparent; color: var(--accent-text); font: inherit; font-size: 11px; font-weight: 700; cursor: pointer; padding: 3px 9px; border-radius: 999px; }
    .dp-link:hover { background: color-mix(in srgb, var(--accent) 14%, transparent); }
    .dp-link--clear { color: var(--text-secondary); }
    .dp-done { margin-left: auto; border: 0; border-radius: 999px; background: var(--gradient-primary); color: var(--text-on-primary); font: inherit; font-size: 11px; font-weight: 800; padding: 4px 14px; cursor: pointer; }
    @media (prefers-reduced-motion: reduce) { .dp { animation: none; } }
  `]
})
export class DateInputComponent implements ControlValueAccessor, AfterViewInit {
  private cdr = inject(ChangeDetectorRef);
  private host = inject(ElementRef<HTMLElement>);
  private destroyRef = inject(DestroyRef);

  @Input() inputId = '';
  @Input() ariaLabel = '';
  @Input() min: string | null = '';
  @Input() max: string | null = '';
  @Input({ transform: booleanAttribute }) datetime = false;
  @Input({ transform: booleanAttribute }) required = false;
  @Input({ transform: booleanAttribute }) readonly = false;

  @ViewChild('text') textEl!: ElementRef<HTMLInputElement>;
  @ViewChild('panel') panelEl!: ElementRef<HTMLElement>;

  value = '';
  display = '';
  disabled = false;

  // ─── Calendar state ──────────────────────────────────────────────────────
  open = false;
  mode: 'days' | 'months' | 'years' = 'days';
  viewY = new Date().getFullYear();
  viewM = new Date().getMonth();
  hh = '00';
  mm = '00';
  pos = { left: 0, top: 0 };
  readonly months = MONTHS;
  readonly weekdays = ['Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa', 'Su'];
  readonly hours = Array.from({ length: 24 }, (_, i) => String(i).padStart(2, '0'));
  readonly minutes = Array.from({ length: 12 }, (_, i) => String(i * 5).padStart(2, '0'));

  private onChange: (v: string) => void = () => {};
  private onTouched: () => void = () => {};
  private readonly outside = (e: MouseEvent) => {
    if (!this.open) return;
    const t = e.target as Node;
    if (this.host.nativeElement.contains(t) || this.panelEl?.nativeElement.contains(t)) return;
    this.close();
  };
  private readonly reposition = () => { if (this.open) { this.place(); this.cdr.markForCheck(); } };

  constructor() {
    document.addEventListener('click', this.outside, true);
    window.addEventListener('scroll', this.reposition, true);
    window.addEventListener('resize', this.reposition);
    this.destroyRef.onDestroy(() => {
      document.removeEventListener('click', this.outside, true);
      window.removeEventListener('scroll', this.reposition, true);
      window.removeEventListener('resize', this.reposition);
      this.panelEl?.nativeElement.remove();
    });
  }

  ngAfterViewInit(): void {
    // The calendar lives on the page body, so a card or dialog with a transform, blur or overflow can never move or clip it.
    document.body.appendChild(this.panelEl.nativeElement);
  }

  get placeholder(): string {
    return this.datetime ? 'dd/mm/yyyy hh:mm' : 'dd/mm/yyyy';
  }

  writeValue(v: string | null): void {
    this.value = v || '';
    this.display = this.toDisplay(this.value);
    this.cdr.markForCheck();
  }

  registerOnChange(fn: (v: string) => void): void { this.onChange = fn; }
  registerOnTouched(fn: () => void): void { this.onTouched = fn; }
  setDisabledState(d: boolean): void { this.disabled = d; if (d) this.open = false; this.cdr.markForCheck(); }

  onType(ev: Event): void {
    const el = ev.target as HTMLInputElement;
    const digits = el.value.replace(/\D/g, '').slice(0, this.datetime ? 12 : 8);
    // Insert separators as the user types: dd/mm/yyyy hh:mm
    let out = digits.slice(0, 2);
    if (digits.length > 2) out += '/' + digits.slice(2, 4);
    if (digits.length > 4) out += '/' + digits.slice(4, 8);
    if (digits.length > 8) out += ' ' + digits.slice(8, 10);
    if (digits.length > 10) out += ':' + digits.slice(10, 12);
    el.value = out;
    this.display = out;

    if (!out) { this.commit(''); return; }
    const iso = this.toIso(out);
    if (iso) this.commit(iso);
  }

  onBlur(): void {
    // Snap back to the last valid value when the typed text is incomplete or not a real date.
    this.display = this.toDisplay(this.value);
    if (this.textEl) this.textEl.nativeElement.value = this.display;
    this.onTouched();
  }

  // ─── Calendar ────────────────────────────────────────────────────────────

  toggle(): void {
    if (this.disabled || this.readonly) return;
    if (this.open) { this.close(); return; }
    const m = /^(\d{4})-(\d{2})-(\d{2})(?:[T ](\d{2}):(\d{2}))?/.exec(this.value || '');
    const now = new Date();
    this.viewY = m ? +m[1] : now.getFullYear();
    this.viewM = m ? +m[2] - 1 : now.getMonth();
    this.hh = m?.[4] ?? '09';
    this.mm = m?.[5] ? String(Math.round(+m[5] / 5) * 5 % 60).padStart(2, '0') : '00';
    this.mode = 'days';
    this.place();
    this.open = true;
    this.cdr.markForCheck();
  }

  close(): void {
    if (!this.open) return;
    this.open = false;
    this.onTouched();
    this.cdr.markForCheck();
  }

  @HostListener('document:keydown.escape') esc(): void { this.close(); }

  private place(): void {
    const r = (this.host.nativeElement as HTMLElement).getBoundingClientRect();
    const h = this.datetime ? 308 : 270, w = 248;
    const below = window.innerHeight - r.bottom;
    const top = below >= h + 12 || below >= r.top ? r.bottom + 6 : Math.max(8, r.top - h - 6);
    this.pos = { left: Math.max(8, Math.min(r.left, window.innerWidth - w - 8)), top };
  }

  get selY(): number { const m = /^(\d{4})/.exec(this.value); return m ? +m[1] : -1; }

  title(): string {
    if (this.mode === 'months') return String(this.viewY);
    if (this.mode === 'years') { const s = Math.floor(this.viewY / 12) * 12; return s + ' – ' + (s + 11); }
    return MONTHS[this.viewM] + ' ' + this.viewY;
  }

  cycleView(): void { this.mode = this.mode === 'days' ? 'months' : this.mode === 'months' ? 'years' : 'days'; }

  step(dir: number): void {
    if (this.mode === 'days') {
      const d = new Date(this.viewY, this.viewM + dir, 1);
      this.viewY = d.getFullYear(); this.viewM = d.getMonth();
    } else if (this.mode === 'months') this.viewY += dir;
    else this.viewY += dir * 12;
  }

  years(): number[] { const s = Math.floor(this.viewY / 12) * 12; return Array.from({ length: 12 }, (_, i) => s + i); }
  pickMonth(i: number): void { this.viewM = i; this.mode = 'days'; }
  pickYear(y: number): void { this.viewY = y; this.mode = 'months'; }
  trackIso = (_: number, c: DayCell) => c.iso;

  /** The 6 weeks of the viewed month, Monday first. */
  cells(): DayCell[] {
    const first = new Date(this.viewY, this.viewM, 1);
    const lead = (first.getDay() + 6) % 7;
    const start = new Date(this.viewY, this.viewM, 1 - lead);
    const now = new Date();
    const todayIso = this.fmt(now.getFullYear(), now.getMonth(), now.getDate());
    const sel = (/^(\d{4}-\d{2}-\d{2})/.exec(this.value || '') ?? [])[1] ?? '';
    const min = (this.min || '').slice(0, 10), max = (this.max || '').slice(0, 10);
    const out: DayCell[] = [];
    for (let i = 0; i < 42; i++) {
      const d = new Date(start.getFullYear(), start.getMonth(), start.getDate() + i);
      const iso = this.fmt(d.getFullYear(), d.getMonth(), d.getDate());
      out.push({ y: d.getFullYear(), m: d.getMonth(), d: d.getDate(), iso, other: d.getMonth() !== this.viewM, today: iso === todayIso, sel: iso === sel, off: (!!min && iso < min) || (!!max && iso > max) });
    }
    return out;
  }

  pickDay(c: DayCell): void {
    const iso = this.datetime ? `${c.iso}T${this.hh}:${this.mm}` : c.iso;
    this.display = this.toDisplay(iso);
    this.commit(iso);
    if (c.other) { this.viewY = c.y; this.viewM = c.m; }
    if (!this.datetime) this.close();
  }

  setTime(h: string, m: string): void {
    this.hh = h; this.mm = m;
    const d = /^(\d{4}-\d{2}-\d{2})/.exec(this.value || '');
    if (d) { const iso = `${d[1]}T${h}:${m}`; this.display = this.toDisplay(iso); this.commit(iso); }
  }

  today(): void {
    const n = new Date();
    this.viewY = n.getFullYear(); this.viewM = n.getMonth();
    const iso0 = this.fmt(n.getFullYear(), n.getMonth(), n.getDate());
    const min = (this.min || '').slice(0, 10), max = (this.max || '').slice(0, 10);
    if ((min && iso0 < min) || (max && iso0 > max)) { this.mode = 'days'; return; }
    const iso = this.datetime ? `${iso0}T${this.hh}:${this.mm}` : iso0;
    this.display = this.toDisplay(iso);
    this.commit(iso);
    if (!this.datetime) this.close();
  }

  clear(): void {
    this.display = '';
    this.commit('');
    this.close();
  }

  private fmt(y: number, m: number, d: number): string {
    return `${y}-${String(m + 1).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
  }

  private commit(v: string): void {
    this.value = v;
    this.onChange(v);
    this.cdr.markForCheck();
  }

  private toDisplay(iso: string): string {
    const m = /^(\d{4})-(\d{2})-(\d{2})(?:[T ](\d{2}):(\d{2}))?/.exec(iso || '');
    if (!m) return '';
    const date = `${m[3]}/${m[2]}/${m[1]}`;
    return this.datetime ? `${date} ${m[4] ?? '00'}:${m[5] ?? '00'}` : date;
  }

  /** Parses the typed text, returning ISO only for a complete, real calendar date (and a valid time). */
  private toIso(text: string): string | null {
    const m = /^(\d{2})\/(\d{2})\/(\d{4})(?: (\d{2}):(\d{2}))?$/.exec(text);
    if (!m) return null;
    const [d, mo, y] = [+m[1], +m[2], +m[3]];
    if (y < 1000) return null;
    const dt = new Date(y, mo - 1, d);
    if (dt.getFullYear() !== y || dt.getMonth() !== mo - 1 || dt.getDate() !== d) return null;
    const iso = `${m[3]}-${m[2]}-${m[1]}`;
    if (!this.datetime) return iso;
    if (m[4] === undefined) return null;
    if (+m[4] > 23 || +m[5] > 59) return null;
    return `${iso}T${m[4]}:${m[5]}`;
  }
}
