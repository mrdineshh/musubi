import { DestroyRef as __DestroyRef, inject as __inject } from '@angular/core';
import {
  ChangeDetectionStrategy, ChangeDetectorRef, Component, ElementRef, HostListener, Input, ViewChild, forwardRef, inject
} from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule, ControlValueAccessor, NG_VALUE_ACCESSOR } from '@angular/forms';
import { SelectMenuOption } from '../select-menu/select-menu.component';

/**
 * Pick several options from a searchable list (check boxes), shown as chips. Replaces the browser's native
 * multi-select, which needs Ctrl-click and cannot be themed. Bind with formControlName / ngModel; the value is an array of ids.
 * The list is position:fixed and measured from the trigger so a scrolling dialog never clips it.
 */
@Component({
  selector: 'app-multi-select',
  standalone: true,
  imports: [CommonModule, FormsModule],
  changeDetection: ChangeDetectionStrategy.OnPush,
  providers: [{ provide: NG_VALUE_ACCESSOR, useExisting: forwardRef(() => MultiSelectComponent), multi: true }],
  template: `
    <div class="sm" [class.open]="open" [class.disabled]="disabled">
      <button #trigger type="button" class="trigger" (click)="toggle()" [disabled]="disabled" [attr.aria-expanded]="open" aria-haspopup="listbox">
        <span class="text" *ngIf="selectedOptions().length; else ph"><span class="label">{{ summary() }}</span></span>
        <ng-template #ph><span class="text"><span class="placeholder">{{ disabled ? disabledText : placeholder }}</span></span></ng-template>
        <svg class="chev" width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><polyline points="6 9 12 15 18 9"/></svg>
      </button>

      <div class="panel" *ngIf="open" [style.left.px]="box.left" [style.width.px]="box.width" [style.top.px]="box.top" [style.bottom.px]="box.bottom" [style.max-height.px]="box.maxHeight" (click)="$event.stopPropagation()">
        <div class="search">
          <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><circle cx="11" cy="11" r="8"/><line x1="21" y1="21" x2="16.65" y2="16.65"/></svg>
          <input type="text" [(ngModel)]="query" [ngModelOptions]="{ standalone: true }" [placeholder]="searchPlaceholder" autocomplete="off" />
        </div>
        <div class="list" role="listbox" aria-multiselectable="true">
          <button type="button" class="opt" *ngFor="let o of filtered()" [class.sel]="isSel(o.value)" role="option" [attr.aria-selected]="isSel(o.value)" (click)="toggleValue(o.value)">
            <span class="text"><span class="label">{{ o.label }}</span><span class="sub" *ngIf="o.sub">{{ o.sub }}</span></span>
            <svg *ngIf="isSel(o.value)" class="tick" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.8" stroke-linecap="round" stroke-linejoin="round"><polyline points="20 6 9 17 4 12"/></svg>
          </button>
          <div class="none" *ngIf="!filtered().length">{{ options.length ? 'No match' : emptyText }}</div>
        </div>
      </div>
    </div>
  `,
  styles: [`
    :host { display: block; min-width: 0; }
    .sm { position: relative; }
    .trigger {
      width: 100%; min-height: 25.5px; display: flex; align-items: center; gap: 6.5px; box-sizing: border-box;
      padding: 4px 7.5px; text-align: left; font: inherit; cursor: pointer;
      background: var(--bg-surface); color: var(--text-primary);
      border: 1px solid var(--border-dark, var(--border)); border-radius: 6.5px;
      transition: border-color .15s ease, box-shadow .15s ease, background .15s ease;
    }
    .trigger:hover:not(:disabled) { border-color: var(--primary); }
    .open .trigger, .trigger:focus-visible { border-color: var(--primary); box-shadow: var(--ring-focus); outline: none; }
    .disabled .trigger { opacity: .6; cursor: not-allowed; background: var(--bg-surface-subtle); }
    .text { flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 1px; }
    .label { font-size: 9px; font-weight: 600; color: var(--text-primary); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
    .sub { font-size: 9px; color: var(--text-muted); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
    .placeholder { font-size: 9px; color: var(--text-muted); }
    .chev { flex-shrink: 0; color: var(--text-muted); transition: transform .2s ease; }
    .open .chev { transform: rotate(180deg); color: var(--brand-text); }
    .panel {
      position: fixed; z-index: 10000; box-sizing: border-box; display: flex; flex-direction: column; overflow: hidden; padding: 4px;
      background: var(--bg-surface); border: 1px solid var(--border-dark, var(--border)); border-radius: 7.5px;
      box-shadow: 0 11.5px 25.5px -12px rgba(0, 20, 45, .35), 0 3px 7.5px -4px rgba(0, 20, 45, .2);
      animation: sm-in .14s cubic-bezier(.16, 1, .3, 1);
    }
    @keyframes sm-in { from { opacity: 0; transform: translateY(-4px) scale(.99); } }
    .search { display: flex; align-items: center; gap: 5px; padding: 0 6.5px; height: 23px; margin-bottom: 4px; flex-shrink: 0; background: var(--bg-surface-subtle); border: 1px solid var(--border); border-radius: 5px; color: var(--text-muted); }
    .search:focus-within { border-color: var(--primary); }
    .search input { flex: 1; min-width: 0; border: 0; outline: 0; background: transparent; color: var(--text-primary); font: inherit; font-size: 9px; }
    .list { overflow-y: auto; min-height: 0; max-height: 160px; flex: 1 1 auto; display: flex; flex-direction: column; gap: 2px; padding-right: 2px; scrollbar-width: thin; scrollbar-color: var(--border-dark) transparent; overscroll-behavior: contain; }
    .opt { display: flex; align-items: center; gap: 6.5px; width: 100%; padding: 5px 6.5px; border: 0; border-radius: 5px; text-align: left; font: inherit; background: transparent; color: var(--text-primary); cursor: pointer; transition: background .12s ease; }
    .opt:hover, .opt:focus-visible { background: var(--bg-surface-hover); outline: none; }
    .opt.sel { background: var(--primary-subtle, var(--bg-surface-subtle)); }
    .opt.sel .label { color: var(--brand-text); }
    .tick { color: var(--brand-text); flex-shrink: 0; }
    .none { padding: 11.5px 6.5px; text-align: center; font-size: 9px; color: var(--text-muted); }
  `]
})
export class MultiSelectComponent implements ControlValueAccessor {
  /** Closes on a click anywhere else: capture phase, so a dialog that stops click propagation cannot swallow it. */
  private readonly _outsideClick = (() => { const fn = (e: MouseEvent) => (this as any).outside(e); document.addEventListener('click', fn, true); __inject(__DestroyRef).onDestroy(() => document.removeEventListener('click', fn, true)); return fn; })();

  private cdr = inject(ChangeDetectorRef);
  private host = inject(ElementRef);
  @ViewChild('trigger') trigger?: ElementRef<HTMLElement>;

  @Input() options: SelectMenuOption[] = [];
  @Input() placeholder = 'Select…';
  @Input() disabledText = 'Not available yet';
  @Input() searchPlaceholder = 'Search…';
  @Input() emptyText = 'Nothing to choose from';

  value: string[] = [];
  disabled = false;
  open = false;
  query = '';
  box: { left: number; width: number; top: number | null; bottom: number | null; maxHeight: number } = { left: 0, width: 0, top: 0, bottom: null, maxHeight: 280 };

  private onChange: (v: string[]) => void = () => {};
  private onTouched: () => void = () => {};

  writeValue(v: string[] | null): void { this.value = Array.isArray(v) ? [...v] : []; this.cdr.markForCheck(); }
  registerOnChange(fn: (v: string[]) => void): void { this.onChange = fn; }
  registerOnTouched(fn: () => void): void { this.onTouched = fn; }
  setDisabledState(d: boolean): void { this.disabled = d; if (d) this.open = false; this.cdr.markForCheck(); }

  selectedOptions(): SelectMenuOption[] {
    const byId = new Map(this.options.map(o => [o.value, o]));
    return this.value.map(v => byId.get(v)).filter((o): o is SelectMenuOption => !!o);
  }
  filtered(): SelectMenuOption[] {
    const q = this.query.trim().toLowerCase();
    return q ? this.options.filter(o => o.label.toLowerCase().includes(q) || (o.sub || '').toLowerCase().includes(q)) : this.options;
  }
  isSel(v: string): boolean { return this.value.includes(v); }
  /** The trigger text: the name when one is chosen, "First, Second" for two, "First +2 more" for more. */
  summary(): string {
    const n = this.selectedOptions().map(o => o.label);
    if (n.length <= 2) return n.join(', ');
    return n[0] + ', ' + n[1] + ' +' + (n.length - 2) + ' more';
  }

  toggle(): void {
    if (this.disabled) return;
    if (this.open) { this.close(); return; }
    const r = this.trigger?.nativeElement.getBoundingClientRect();
    if (r) {
      const below = window.innerHeight - r.bottom - 12, above = r.top - 12;
      const up = below < 200 && above > below;
      this.box = { left: r.left, width: Math.max(r.width, 200), top: up ? null : r.bottom + 4, bottom: up ? window.innerHeight - r.top + 4 : null, maxHeight: Math.max(150, Math.min(240, up ? above : below)) };
    }
    this.query = '';
    this.open = true;
  }
  close(): void { this.open = false; this.onTouched(); this.cdr.markForCheck(); }

  toggleValue(v: string): void {
    this.value = this.value.includes(v) ? this.value.filter(x => x !== v) : [...this.value, v];
    this.onChange(this.value);
  }
  remove(v: string, e: Event): void {
    e.stopPropagation();
    this.value = this.value.filter(x => x !== v);
    this.onChange(this.value);
  }

  outside(e: MouseEvent) { if (this.open && !this.host.nativeElement.contains(e.target)) this.close(); }
  @HostListener('document:keydown.escape') esc() { if (this.open) this.close(); }
  @HostListener('window:resize') resized() { if (this.open) this.close(); }
}
