import { DestroyRef as __DestroyRef, inject as __inject } from '@angular/core';
import { ChangeDetectionStrategy, Component, ElementRef, EventEmitter, HostListener, Input, OnChanges, Output, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { TableColumn } from '../data-table/data-table.component';

/**
 * "Columns" button for a list: a drop-down of check boxes, one per column. Unticked columns disappear from the table.
 * The choice is remembered in this browser per list (storageKey). Emits the set of hidden column keys.
 */
@Component({
  selector: 'crm-column-picker',
  standalone: true,
  imports: [CommonModule],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="cp">
      <button type="button" class="btn btn-ghost cp-btn" [class.open]="open()" (click)="toggle($event)" title="Choose the columns to show">
        <svg class="btn-icon-svg" width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="3" width="18" height="18" rx="2"/><path d="M9 3v18M15 3v18"/></svg>
        Columns
        <span class="cp-count" *ngIf="hidden().size > 0">{{ columns.length - hidden().size }}/{{ columns.length }}</span>
      </button>
      <div class="cp-pop" *ngIf="open()" (click)="$event.stopPropagation()">
        <div class="cp-head">
          <span>Columns to show</span>
          <span class="cp-actions"><button type="button" (click)="showAll()">All</button><button type="button" (click)="onlyDefault()">Reset</button></span>
        </div>
        <div class="cp-list">
          <label class="cp-row" *ngFor="let c of columns">
            <input type="checkbox" [checked]="!hidden().has(c.key)" (change)="set(c.key, $any($event.target).checked)" />
            <span>{{ c.label }}</span>
          </label>
        </div>
      </div>
    </div>
  `,
  styles: [`
    :host { position: relative; display: inline-block; }
    .cp { position: relative; }
    .cp-count { margin-left: 4px; font-size: 9px; font-weight: 700; color: var(--accent-text); background: var(--accent-soft); border-radius: 8px; padding: 0 5px; }
    .cp-pop { position: absolute; top: calc(100% + 6px); left: 0; z-index: 60; width: 220px; background: var(--bg-surface); border: 1px solid var(--border); border-radius: 10px; box-shadow: var(--shadow-pop); animation: cp-in 0.16s ease-out; }
    @keyframes cp-in { from { opacity: 0; transform: translateY(-4px) scale(0.98); } to { opacity: 1; transform: none; } }
    .cp-head { display: flex; align-items: center; justify-content: space-between; padding: 8px 10px; border-bottom: 1px solid var(--border-light); font-size: 10px; font-weight: 700; letter-spacing: 0.03em; text-transform: uppercase; color: var(--text-muted); }
    .cp-actions button { background: none; border: 0; font-size: 10px; font-weight: 700; color: var(--brand-text); cursor: pointer; margin-left: 8px; text-transform: none; letter-spacing: 0; }
    .cp-list { max-height: 300px; overflow-y: auto; padding: 4px; }
    .cp-row { display: flex; align-items: center; gap: 8px; padding: 5px 8px; border-radius: 6px; font-size: 11.5px; color: var(--text-primary); cursor: pointer; transition: background 0.12s; }
    .cp-row:hover { background: var(--bg-surface-hover); }
    .cp-row input { accent-color: var(--accent-text); margin: 0; }
  `]
})
export class ColumnPickerComponent implements OnChanges {
  /** Closes on a click anywhere else: capture phase, so a dialog that stops click propagation cannot swallow it. */
  private readonly _outsideClick = (() => { const fn = (e: MouseEvent) => (this as any).outside(e); document.addEventListener('click', fn, true); __inject(__DestroyRef).onDestroy(() => document.removeEventListener('click', fn, true)); return fn; })();

  private host = inject(ElementRef);
  @Input() columns: TableColumn[] = [];
  @Input({ required: true }) storageKey = '';
  @Output() hiddenChange = new EventEmitter<ReadonlySet<string>>();

  open = signal(false);
  hidden = signal<ReadonlySet<string>>(new Set());
  private loaded = false;

  ngOnChanges(): void {
    if (this.loaded) return;
    this.loaded = true;
    try { this.hidden.set(new Set(JSON.parse(localStorage.getItem('crm-cols:' + this.storageKey) || '[]'))); } catch { /* ignore */ }
    const initial = this.hidden();
    Promise.resolve().then(() => this.hiddenChange.emit(initial));   // after this change-detection pass
  }

  toggle(e: MouseEvent) { e.stopPropagation(); this.open.update(v => !v); }
  outside(e: MouseEvent) { if (this.open() && !this.host.nativeElement.contains(e.target)) this.open.set(false); }

  set(key: string, shown: boolean) {
    const next = new Set(this.hidden());
    if (shown) next.delete(key); else if (this.columns.length - next.size > 1) next.add(key);   // keep at least one column
    this.commit(next);
  }
  showAll() { this.commit(new Set()); }
  onlyDefault() { this.commit(new Set()); }
  private commit(next: Set<string>) {
    this.hidden.set(next);
    try { localStorage.setItem('crm-cols:' + this.storageKey, JSON.stringify([...next])); } catch { /* ignore */ }
    this.hiddenChange.emit(next);
  }
}
