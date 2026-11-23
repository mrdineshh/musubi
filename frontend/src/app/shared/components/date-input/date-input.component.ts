import { booleanAttribute, ChangeDetectionStrategy, ChangeDetectorRef, Component, ElementRef, Input, ViewChild, forwardRef, inject } from '@angular/core';
import { ControlValueAccessor, NG_VALUE_ACCESSOR } from '@angular/forms';

/**
 * Date input that always shows dd/mm/yyyy (or dd/mm/yyyy HH:mm), whatever the browser's language is.
 * Native type="date" inputs follow the OS/browser locale and cannot be forced, so this renders a text
 * field and uses a hidden native input only to open the calendar. The model value is the same as the
 * native input's: "YYYY-MM-DD" (or "YYYY-MM-DDTHH:mm" in datetime mode), "" when empty.
 */
@Component({
  selector: 'crm-date-input',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  providers: [{ provide: NG_VALUE_ACCESSOR, useExisting: forwardRef(() => DateInputComponent), multi: true }],
  template: `
    <input #text type="text" inputmode="numeric" autocomplete="off"
           class="di-text" [id]="inputId || ''" [placeholder]="placeholder"
           [attr.maxlength]="datetime ? 16 : 10" [attr.aria-label]="ariaLabel || null"
           [value]="display" [disabled]="disabled" [readOnly]="readonly" [required]="required"
           (input)="onType($event)" (blur)="onBlur()" />
    <button type="button" class="di-btn" tabindex="-1" aria-label="Open calendar"
            [disabled]="disabled || readonly" (click)="openPicker()">
      <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="3" y="4" width="18" height="18" rx="2" ry="2"></rect><line x1="16" y1="2" x2="16" y2="6"></line><line x1="8" y1="2" x2="8" y2="6"></line><line x1="3" y1="10" x2="21" y2="10"></line></svg>
    </button>
    <input #native class="di-native" tabindex="-1" aria-hidden="true"
           [type]="datetime ? 'datetime-local' : 'date'" [min]="min || ''" [max]="max || ''"
           [value]="value" (change)="onNativeChange($event)" />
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
    .di-native { position: absolute; right: 0; bottom: 0; width: 1px; height: 1px; opacity: 0; pointer-events: none; border: 0; padding: 0; }
  `]
})
export class DateInputComponent implements ControlValueAccessor {
  private cdr = inject(ChangeDetectorRef);

  @Input() inputId = '';
  @Input() ariaLabel = '';
  @Input() min: string | null = '';
  @Input() max: string | null = '';
  @Input({ transform: booleanAttribute }) datetime = false;
  @Input({ transform: booleanAttribute }) required = false;
  @Input({ transform: booleanAttribute }) readonly = false;

  @ViewChild('text') textEl!: ElementRef<HTMLInputElement>;
  @ViewChild('native') nativeEl!: ElementRef<HTMLInputElement>;

  value = '';
  display = '';
  disabled = false;

  private onChange: (v: string) => void = () => {};
  private onTouched: () => void = () => {};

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
  setDisabledState(d: boolean): void { this.disabled = d; this.cdr.markForCheck(); }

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

  openPicker(): void {
    const n = this.nativeEl.nativeElement;
    try { n.showPicker(); } catch { n.focus(); n.click(); }
  }

  onNativeChange(ev: Event): void {
    const v = (ev.target as HTMLInputElement).value;
    this.display = this.toDisplay(v);
    this.commit(v);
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
