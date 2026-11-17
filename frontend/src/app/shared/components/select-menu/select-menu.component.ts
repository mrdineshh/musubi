import {
  ChangeDetectionStrategy, ChangeDetectorRef, Component, ElementRef, HostListener, Input, ViewChild, forwardRef, inject
} from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule, ControlValueAccessor, NG_VALUE_ACCESSOR } from '@angular/forms';

export interface SelectMenuOption {
  value: string;
  label: string;
  /** Second line (for example an email address). */
  sub?: string;
}

/**
 * Searchable dropdown used in dialogs instead of the browser's native select (which cannot be themed).
 * The list is position:fixed and measured from the trigger, so a scrolling dialog never clips it, and it
 * flips above the trigger when there is no room below. Bind with ngModel; values are strings.
 */
@Component({
  selector: 'app-select-menu',
  standalone: true,
  imports: [CommonModule, FormsModule],
  changeDetection: ChangeDetectionStrategy.OnPush,
  providers: [{ provide: NG_VALUE_ACCESSOR, useExisting: forwardRef(() => SelectMenuComponent), multi: true }],
  template: `
    <div class="sm" [class.open]="open" [class.disabled]="disabled || loading">
      <button #trigger type="button" class="trigger" (click)="toggle()" [disabled]="disabled || loading"
              [attr.aria-expanded]="open" aria-haspopup="listbox">
        @if (selected; as s) {
          @if (avatars) { <span class="avatar" [style.background]="tint(s.label)">{{ initials(s.label) }}</span> }
          <span class="text">
            <span class="label">{{ s.label }}</span>
            @if (s.sub) { <span class="sub">{{ s.sub }}</span> }
          </span>
        } @else {
          <span class="text"><span class="placeholder">{{ loading ? 'Loading…' : placeholder }}</span></span>
        }
        <svg class="chev" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M6 9l6 6 6-6"/></svg>
      </button>

      @if (open) {
        <div class="panel" role="listbox"
             [style.top.px]="top" [style.bottom.px]="bottom" [style.left.px]="left" [style.width.px]="width" [style.max-height.px]="maxH">
          @if (searchable) {
            <div class="search">
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><circle cx="11" cy="11" r="7"/><path d="M21 21l-4.3-4.3"/></svg>
              <input #q type="text" [(ngModel)]="term" (ngModelChange)="filter()" [placeholder]="searchPlaceholder"
                     (keydown.escape)="close()" autocomplete="off" />
            </div>
          }
          <div class="list">
            @for (o of shown; track o.value) {
              <button type="button" class="opt" role="option" [class.sel]="o.value === value" [attr.aria-selected]="o.value === value" (click)="pick(o)">
                @if (avatars) { <span class="avatar" [style.background]="tint(o.label)">{{ initials(o.label) }}</span> }
                <span class="text">
                  <span class="label">{{ o.label }}</span>
                  @if (o.sub) { <span class="sub">{{ o.sub }}</span> }
                </span>
                @if (o.value === value) {
                  <svg class="tick" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"><path d="M20 6L9 17l-5-5"/></svg>
                }
              </button>
            } @empty {
              <div class="none">{{ term ? 'No matches for "' + term + '"' : emptyText }}</div>
            }
          </div>
        </div>
      }
    </div>
  `,
  styles: [`
    :host { display: block; }
    .sm { position: relative; }
    .trigger {
      width: 100%; min-height: 32px; display: flex; align-items: center; gap: 8px; box-sizing: border-box;
      padding: 5px 9.5px; text-align: left; font: inherit; cursor: pointer;
      background: var(--bg-surface); color: var(--text-primary);
      border: 1px solid var(--border-dark, var(--border)); border-radius: 8px;
      transition: border-color .15s ease, box-shadow .15s ease, background .15s ease;
    }
    .trigger:hover:not(:disabled) { border-color: var(--primary); }
    .open .trigger, .trigger:focus-visible { border-color: var(--primary); box-shadow: 0 0 0 3px color-mix(in srgb, var(--primary) 22%, transparent); outline: none; }
    .disabled .trigger { opacity: .6; cursor: not-allowed; background: var(--bg-surface-subtle); }
    .text { flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 1px; }
    .label { font-size: 10.5px; font-weight: 600; color: var(--text-primary); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
    .sub { font-size: 9px; color: var(--text-muted); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
    .placeholder { font-size: 10.5px; color: var(--text-muted); }
    .chev { flex-shrink: 0; color: var(--text-muted); transition: transform .2s ease; }
    .open .chev { transform: rotate(180deg); color: var(--primary); }
    .avatar {
      width: 22.5px; height: 22.5px; border-radius: 50%; flex-shrink: 0; display: inline-flex; align-items: center; justify-content: center;
      font-size: 9px; font-weight: 700; color: #fff; letter-spacing: .02em;
    }

    .panel {
      position: fixed; z-index: 10000; box-sizing: border-box; display: flex; flex-direction: column; overflow: hidden; padding: 5px;
      background: var(--bg-surface); border: 1px solid var(--border-dark, var(--border)); border-radius: 9.5px;
      box-shadow: 0 14.5px 32px -12px rgba(0, 20, 45, .35), 0 3px 9.5px -4px rgba(0, 20, 45, .2);
      animation: sm-in .14s cubic-bezier(.16, 1, .3, 1);
    }
    @keyframes sm-in { from { opacity: 0; transform: translateY(-4px) scale(.99); } }
    .search {
      display: flex; align-items: center; gap: 6.5px; padding: 0 8px; height: 29px; margin-bottom: 5px; flex-shrink: 0;
      background: var(--bg-surface-subtle); border: 1px solid var(--border); border-radius: 6.5px; color: var(--text-muted);
      transition: border-color .15s ease;
    }
    .search:focus-within { border-color: var(--primary); }
    .search input { flex: 1; min-width: 0; border: 0; outline: 0; background: transparent; color: var(--text-primary); font: inherit; font-size: 10px; }
    .search input::placeholder { color: var(--text-muted); }
    /* Shows about five people, then scrolls. */
    .list { overflow-y: auto; min-height: 0; max-height: 200px; flex: 1 1 auto; display: flex; flex-direction: column; gap: 2px; padding-right: 2px;
            scrollbar-width: thin; scrollbar-color: var(--border-dark, #9ba6b3) transparent; overscroll-behavior: contain; }
    .list::-webkit-scrollbar { width: 6px; }
    .list::-webkit-scrollbar-thumb { background: var(--border-dark, #9ba6b3); border-radius: 6px; }
    .list::-webkit-scrollbar-track { background: transparent; }
    .opt {
      display: flex; align-items: center; gap: 8px; width: 100%; padding: 6.5px 8px; border: 0; border-radius: 6.5px; text-align: left; font: inherit;
      background: transparent; color: var(--text-primary); cursor: pointer; transition: background .12s ease;
    }
    .opt:hover, .opt:focus-visible { background: var(--bg-surface-hover); outline: none; }
    .opt.sel { background: var(--primary-subtle, var(--bg-surface-subtle)); }
    .opt.sel .label { color: var(--primary); }
    .tick { color: var(--primary); flex-shrink: 0; }
    .none { padding: 14.5px 8px; text-align: center; font-size: 10px; color: var(--text-muted); }
  `]
})
export class SelectMenuComponent implements ControlValueAccessor {
  private cdr = inject(ChangeDetectorRef);
  private host = inject(ElementRef<HTMLElement>);

  @Input() options: SelectMenuOption[] = [];
  @Input() placeholder = 'Select…';
  @Input() searchPlaceholder = 'Search…';
  @Input() emptyText = 'Nothing to choose from';
  @Input() searchable = true;
  @Input() avatars = false;
  @Input() loading = false;
  @Input() disabled = false;

  @ViewChild('trigger') private triggerRef?: ElementRef<HTMLElement>;
  @ViewChild('q') private queryRef?: ElementRef<HTMLInputElement>;

  value = '';
  open = false;
  term = '';
  shown: SelectMenuOption[] = [];
  top: number | null = null;
  bottom: number | null = null;
  left = 0;
  width = 0;
  maxH = 320;

  private onChange: (v: string) => void = () => {};
  private onTouched: () => void = () => {};

  get selected(): SelectMenuOption | null {
    return this.options.find(o => o.value === this.value) ?? null;
  }

  toggle(): void {
    if (this.disabled || this.loading) return;
    this.open ? this.close() : this.show();
  }

  private show(): void {
    this.term = '';
    this.shown = [...this.options];
    this.place();
    this.open = true;
    this.cdr.markForCheck();
    setTimeout(() => this.queryRef?.nativeElement.focus(), 0);
  }

  close(): void {
    if (!this.open) return;
    this.open = false;
    this.onTouched();
    this.cdr.markForCheck();
  }

  filter(): void {
    const t = this.term.trim().toLowerCase();
    this.shown = t ? this.options.filter(o => o.label.toLowerCase().includes(t) || (o.sub ?? '').toLowerCase().includes(t)) : [...this.options];
    this.cdr.markForCheck();
  }

  pick(o: SelectMenuOption): void {
    this.value = o.value;
    this.onChange(o.value);
    this.close();
  }

  private place(): void {
    const el = this.triggerRef?.nativeElement;
    if (!el) return;
    const r = el.getBoundingClientRect();
    const gap = 4, margin = 12;
    const below = window.innerHeight - r.bottom - margin;
    const above = r.top - margin;
    const flip = below < 220 && above > below;
    this.left = r.left;
    this.width = r.width;
    this.maxH = Math.max(160, Math.min(340, flip ? above : below) - gap);
    this.top = flip ? null : r.bottom + gap;
    this.bottom = flip ? window.innerHeight - r.top + gap : null;
  }

  @HostListener('window:resize') onResize(): void { if (this.open) { this.place(); this.cdr.markForCheck(); } }

  @HostListener('document:click', ['$event'])
  onDocClick(e: MouseEvent): void {
    if (this.open && !this.host.nativeElement.contains(e.target)) this.close();
  }

  initials(name: string): string {
    const p = (name || '?').trim().split(/\s+/);
    return (p.length > 1 ? p[0][0] + p[1][0] : name.slice(0, 2)).toUpperCase();
  }

  tint(name: string): string {
    const colors = ['#3b82f6', '#8b5cf6', '#ec4899', '#f97316', '#0e9f87', '#2080bb', '#6366f1', '#d98a14', '#ef4444'];
    let h = 0;
    for (let i = 0; i < name.length; i++) h = name.charCodeAt(i) + ((h << 5) - h);
    return colors[Math.abs(h) % colors.length];
  }

  writeValue(v: string | null): void { this.value = v ?? ''; this.cdr.markForCheck(); }
  registerOnChange(fn: (v: string) => void): void { this.onChange = fn; }
  registerOnTouched(fn: () => void): void { this.onTouched = fn; }
  setDisabledState(d: boolean): void { this.disabled = d; this.cdr.markForCheck(); }
}
