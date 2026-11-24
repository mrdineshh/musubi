import {
  ChangeDetectionStrategy, Component, ContentChild, EventEmitter, Input, OnChanges,
  Output, SimpleChanges, TemplateRef, computed, inject, signal
} from '@angular/core';
import { CommonModule } from '@angular/common';
import { LoadingStateComponent } from '../states/states.component';
import { CdkDrag, CdkDragDrop, CdkDropList, CdkDropListGroup } from '@angular/cdk/drag-drop';
import { Observable } from 'rxjs';
import { finalize } from 'rxjs/operators';
import { ToastService } from '../../../core/services/toast.service';

export interface BoardColumnDef {
  value: string;
  label: string;
}

interface BoardRecord {
  id: string;
  canEdit?: boolean;
  canDelete?: boolean;
  [key: string]: any;
}

interface ColumnState extends BoardColumnDef {
  cards: BoardRecord[];
  total: number;
  page: number;
  loading: boolean;
  loadingMore: boolean;
  error: boolean;
  collapsed: boolean;
}

interface PageResult {
  data: { content: any[]; totalElements: number; totalPages: number };
}

const PAGE_SIZE = 20;

/**
 * Records grouped by one property. Each column runs the page's own list query with the
 * grouping value added, so filters, saved views, search, sort and record visibility are
 * exactly what the table applies. Cards load a page at a time per column.
 */
@Component({
  selector: 'crm-board-view',
  standalone: true,
  imports: [CommonModule, CdkDropListGroup, CdkDropList, CdkDrag, LoadingStateComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <crm-loading-state *ngIf="!ready()" message="Loading the board..."></crm-loading-state>
    <div class="board" cdkDropListGroup *ngIf="ready()">
      <section *ngFor="let col of columns(); trackBy: trackCol; let ci = index" class="board-col" [style.--c]="ci" [class.collapsed]="col.collapsed">
        <header class="board-col-head" (click)="toggle(col.value)" [title]="col.collapsed ? 'Expand column' : 'Collapse column'">
          <span class="board-col-ic" [ngSwitch]="iconFor(col.label)" aria-hidden="true">
            <svg *ngSwitchCase="'spark'" viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M12 3v4M12 17v4M3 12h4M17 12h4M5.6 5.6l2.8 2.8M15.6 15.6l2.8 2.8M18.4 5.6l-2.8 2.8M8.4 15.6l-2.8 2.8"/></svg>
            <svg *ngSwitchCase="'horn'" viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 11v3a1 1 0 0 0 1 1h2l5 4V7L6 11H4a1 1 0 0 0-1 0z"/><path d="M15.5 8.5a5 5 0 0 1 0 7"/><path d="M18.5 6a9 9 0 0 1 0 12"/></svg>
            <svg *ngSwitchCase="'chart'" viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 20V10M10 20V4M16 20v-8M22 20H2"/></svg>
            <svg *ngSwitchCase="'target'" viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="5"/><circle cx="12" cy="12" r="1.5"/></svg>
            <svg *ngSwitchCase="'users'" viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M22 21v-2a4 4 0 0 0-3-3.87M16 3.13a4 4 0 0 1 0 7.75"/></svg>
            <svg *ngSwitchCase="'lost'" viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><circle cx="12" cy="12" r="9"/><path d="M15 9l-6 6M9 9l6 6"/></svg>
            <svg *ngSwitchCase="'star'" viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"><polygon points="12 2 15.1 8.3 22 9.3 17 14.1 18.2 21 12 17.8 5.8 21 7 14.1 2 9.3 8.9 8.3"/></svg>
            <svg *ngSwitchDefault viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="3" fill="currentColor"/></svg>
          </span>
          <span class="board-col-title">{{ col.label }}</span>
          <span class="board-col-count">{{ col.loading && !col.cards.length ? '…' : col.total }}</span>
          <svg class="board-col-chevron" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><polyline points="15 18 9 12 15 6"></polyline></svg>
        </header>

        <!-- Collapsed columns stay in the DOM (hidden) so they remain valid drop targets' siblings and keep their cards. -->
        <div class="board-col-body"
             [hidden]="col.collapsed"
             cdkDropList
             [cdkDropListData]="col.value"
             [cdkDropListSortingDisabled]="true"
             (cdkDropListDropped)="onDrop($event)"
             (scroll)="onScroll($event, col)">
          <div *ngIf="col.loading && !col.cards.length" class="board-note">Loading…</div>
          <div *ngIf="col.error" class="board-note board-note-error">
            Couldn't load this column. <a (click)="loadColumn(col.value, 0)">Retry</a>
          </div>
          <div *ngIf="!col.loading && !col.error && !col.cards.length" class="board-note">No records</div>

          <article *ngFor="let card of col.cards; trackBy: trackCard; let ri = index"
                   class="board-card" [style.--r]="ri"
                   cdkDrag
                   [cdkDragData]="card"
                   [cdkDragDisabled]="!canMove(card)"
                   [class.movable]="canMove(card)"
                   (cdkDragStarted)="dragging = true"
                   (cdkDragEnded)="dragEnded()"
                   (click)="onCardClick(card)">
            <ng-container *ngTemplateOutlet="cardTpl; context: { $implicit: card }"></ng-container>
            <footer class="board-card-foot" (click)="$event.stopPropagation()">
              <select *ngIf="canMove(card)" class="board-move" aria-label="Move to"
                      (change)="onMoveSelect(card, col.value, $any($event.target).value)">
                <option *ngFor="let c of allColumns" [value]="c.value" [selected]="c.value === col.value">{{ c.label }}</option>
              </select>
              <span class="board-card-actions">
                <button *ngIf="card.canEdit !== false" type="button" class="board-icon-btn" title="Edit" (click)="edit.emit(card)">
                  <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M12 20h9"></path><path d="M16.5 3.5a2.121 2.121 0 0 1 3 3L7 19l-4 1 1-4L16.5 3.5z"></path></svg>
                </button>
                <button *ngIf="card.canDelete !== false" type="button" class="board-icon-btn danger" title="Delete" (click)="remove.emit(card)">
                  <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="3 6 5 6 21 6"></polyline><path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6"></path></svg>
                </button>
              </span>
            </footer>
          </article>

          <button *ngIf="col.cards.length < col.total" type="button" class="board-more" [disabled]="col.loadingMore" (click)="loadMore(col)">
            {{ col.loadingMore ? 'Loading…' : 'Show more (' + (col.total - col.cards.length) + ' left)' }}
          </button>
        </div>
      </section>
    </div>
  `,
  styles: [`
    :host { display: block; }
    .board { display: flex; gap: 10px; overflow-x: auto; padding: 2px 2px 10px; align-items: flex-start; min-height: 320px; }
    .board-col {
      flex: 0 0 260px; width: 260px; background: var(--bg-surface-subtle); border: 1px solid var(--border-light);
      border-radius: var(--radius-lg); display: flex; flex-direction: column; max-height: calc(100vh - 230px);
      transition: flex-basis var(--transition), width var(--transition);
    }
    .board-col.collapsed { flex-basis: 44px; width: 44px; }
    .board-col-head {
      display: flex; align-items: center; gap: 6px; padding: 8px 10px; cursor: pointer; user-select: none;
      border-bottom: 1px solid var(--border-light); flex-shrink: 0;
    }
    .board-col.collapsed .board-col-head { flex-direction: column; border-bottom: 0; padding: 10px 0; gap: 8px; }
    .board-col.collapsed .board-col-title { writing-mode: vertical-rl; flex: 0 1 auto; }
    .board-col-title { font-size: 12px; font-weight: 600; color: var(--text-heading); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; flex: 1; }
    .board-col-ic { flex: none; width: 26px; height: 26px; border-radius: 50%; display: inline-flex; align-items: center; justify-content: center; color: var(--accent-text); background: color-mix(in srgb, var(--accent) 20%, transparent); }
    .board-col.collapsed .board-col-ic { margin: 0 auto; }
    .board-col-count { font-size: 11px; font-weight: 600; color: var(--brand-text); background: var(--primary-light); border-radius: var(--radius-pill); padding: 1px 7px; }
    .board-col-chevron { color: var(--text-muted); transition: transform var(--transition); }
    .board-col.collapsed .board-col-chevron { transform: rotate(180deg); }
    .board-col-body { padding: 8px; overflow-y: auto; display: flex; flex-direction: column; gap: 6px; min-height: 60px; }
    .board-col-body[hidden] { display: none; }
    .board-note { font-size: 11px; color: var(--text-muted); text-align: center; padding: 10px 4px; }
    .board-note-error { color: var(--danger); }
    .board-note a { text-decoration: underline; cursor: pointer; }
    /* the wave: columns first, then the cards of each column one after another */
    .board-col { animation: bvWave 0.55s var(--ease-out, cubic-bezier(0.16, 1, 0.3, 1)) backwards; animation-delay: calc(var(--c, 0) * 70ms); }
    .board-card { animation: bvWave 0.5s var(--ease-out, cubic-bezier(0.16, 1, 0.3, 1)) backwards; animation-delay: calc(var(--c, 0) * 70ms + min(var(--r, 0), 9) * 45ms + 120ms); }
    @keyframes bvWave { from { opacity: 0; transform: translateY(18px) scale(0.97); } to { opacity: 1; transform: none; } }
    @media (prefers-reduced-motion: reduce) { .board-col, .board-card { animation: none; } }
    .board-card {
      background: var(--bg-surface); border: 1px solid var(--border); border-radius: var(--radius-lg, 11px);
      padding: 8px 9px 6px; box-shadow: var(--shadow-xs); cursor: pointer;
      transition: box-shadow var(--transition), border-color var(--transition);
    }
    .board-card:hover { border-color: var(--info); box-shadow: var(--shadow-sm); }
    .board-card.movable { cursor: grab; }
    .board-card-foot { display: flex; align-items: center; justify-content: space-between; gap: 6px; margin-top: 6px; padding-top: 5px; border-top: 1px solid var(--border-light); }
    .board-move { font-size: 10.5px; max-width: 140px; border: 1px solid var(--border-light); border-radius: var(--radius-sm); background: var(--bg-surface-subtle); color: var(--text-secondary); padding: 1px 3px; }
    .board-card-actions { display: flex; gap: 2px; margin-left: auto; }
    .board-icon-btn { border: 0; background: transparent; color: var(--text-muted); padding: 3px; border-radius: var(--radius-sm); cursor: pointer; display: inline-flex; }
    .board-icon-btn:hover { background: var(--bg-surface-hover); color: var(--brand-text); }
    .board-icon-btn.danger:hover { background: var(--danger-light); color: var(--danger); }
    .board-more { border: 1px dashed var(--border-dark); background: transparent; color: var(--text-secondary); font-size: 11px; padding: 6px; border-radius: var(--radius-md); cursor: pointer; }
    .board-more:hover:not(:disabled) { background: var(--bg-surface-hover); }
    .cdk-drag-preview { box-shadow: var(--shadow-lg); border-radius: var(--radius-md); background: var(--bg-surface); border: 1px solid var(--info); padding: 8px 9px; }
    .cdk-drag-placeholder { opacity: 0.35; }
    .cdk-drag-animating { transition: transform 180ms cubic-bezier(0, 0, 0.2, 1); }
    .board-col-body.cdk-drop-list-dragging, .board-col-body.cdk-drop-list-receiving { background: var(--primary-subtle); }
  `]
})
export class BoardViewComponent implements OnChanges {
  private toast = inject(ToastService);

  /** Every column the grouping property can take. */
  /** One small icon per column, picked from the column's name. */
  iconFor(label: string): string {
    const t = (label || '').toLowerCase();
    if (/lost|cancel|dead|reject/.test(t)) return 'lost';
    if (/market/.test(t)) return 'horn';
    if (/sales|qualif/.test(t)) return 'chart';
    if (/opportun|proposal|negoti|present|appoint/.test(t)) return 'target';
    if (/customer|won|partner/.test(t)) return 'users';
    if (/evangel|reseller|other|vip/.test(t)) return 'star';
    if (/new|lead|open|prospect/.test(t)) return 'spark';
    return 'dot';
  }

  @Input({ required: true }) allColumns: BoardColumnDef[] = [];
  /** Columns shown right now (a filter on the grouping property narrows this). */
  @Input({ required: true }) visibleColumns: BoardColumnDef[] = [];
  /** Query parameter that carries the grouping value, e.g. `dealStage`. */
  @Input({ required: true }) groupKey = '';
  /** Search, sort, saved view and filters shared with the table. Pass a new object to reload. */
  @Input() params: Record<string, string> = {};
  /** Bump to force a reload with the same params. */
  @Input() reloadKey = 0;
  @Input({ required: true }) fetchPage!: (params: Record<string, string | number>) => Observable<PageResult>;
  @Input() fetchOne?: (id: string) => Observable<{ data: any }>;
  /** Persists a move; resolves with the updated record. */
  @Input({ required: true }) moveCard!: (card: any, toValue: string) => Observable<{ data: any }>;
  /** Whether the grouping property can be edited at all (e.g. RBAC edit permission). */
  @Input() movable = true;
  /** Column value that stands for records whose grouping property is empty. */
  @Input() emptyValue?: string;

  @Output() open = new EventEmitter<any>();
  @Output() edit = new EventEmitter<any>();
  @Output() remove = new EventEmitter<any>();

  @ContentChild('card', { read: TemplateRef }) cardTpl!: TemplateRef<unknown>;

  columns = signal<ColumnState[]>([]);
  /** True once every column has its first records (or failed): only then is the board shown, all at once, as a wave. */
  ready = computed(() => this.columns().length > 0 && this.columns().every(c => !c.loading));
  dragging = false;
  private generation = 0;
  private collapsed = new Set<string>();

  ngOnChanges(changes: SimpleChanges) {
    if (changes['visibleColumns'] || changes['params'] || changes['reloadKey'] || changes['groupKey']) {
      this.reloadAll();
    }
  }

  trackCol = (_: number, c: ColumnState) => c.value;
  trackCard = (_: number, c: BoardRecord) => c.id;

  canMove(card: BoardRecord): boolean {
    return this.movable && card.canEdit !== false;
  }

  // ── Loading ────────────────────────────────────────────────────────────────

  private reloadAll() {
    this.generation++;
    this.queue = [];
    // Cards already on the board stay until the new ones arrive, so a reload never blanks the columns.
    const previous = new Map(this.columns().map(c => [c.value, c]));
    this.columns.set(this.visibleColumns.map(c => {
      const old = previous.get(c.value);
      return {
        ...c, cards: old?.cards ?? [], total: old?.total ?? 0, page: 0, loading: true, loadingMore: false, error: false,
        collapsed: this.collapsed.has(c.value)
      };
    }));
    this.visibleColumns.forEach(c => this.loadColumn(c.value, 0));
  }

  // The columns are fetched a few at a time: eleven list queries at once made the server (one small instance) slow
  // and start extra cold instances, and the columns then popped in at random.
  private queue: Array<() => void> = [];
  private inFlight = 0;
  private static readonly MAX_PARALLEL = 3;

  private enqueue(task: () => void) {
    this.queue.push(task);
    this.pump();
  }

  private pump() {
    while (this.inFlight < BoardViewComponent.MAX_PARALLEL && this.queue.length) {
      this.inFlight++;
      this.queue.shift()!();
    }
  }

  private finished() {
    this.inFlight = Math.max(0, this.inFlight - 1);
    this.pump();
  }

  loadColumn(value: string, page: number) {
    const gen = this.generation;
    this.patch(value, c => ({ ...c, error: false, loading: page === 0, loadingMore: page > 0 }));
    this.enqueue(() => this.fetchPage({ ...this.params, [this.groupKey]: value, page, size: PAGE_SIZE }).pipe(finalize(() => this.finished())).subscribe({
      next: res => {
        if (gen !== this.generation) return;
        this.patch(value, c => {
          const seen = new Set(page === 0 ? [] : c.cards.map(x => x.id));
          const incoming = res.data.content.filter(x => !seen.has(x.id));
          return {
            ...c, cards: page === 0 ? incoming : [...c.cards, ...incoming],
            total: res.data.totalElements, page, loading: false, loadingMore: false
          };
        });
      },
      error: () => {
        if (gen !== this.generation) return;
        this.patch(value, c => ({ ...c, loading: false, loadingMore: false, error: true }));
      }
    }));
  }

  loadMore(col: ColumnState) {
    if (col.loadingMore || col.loading || col.cards.length >= col.total) return;
    this.loadColumn(col.value, col.page + 1);
  }

  onScroll(e: Event, col: ColumnState) {
    const el = e.target as HTMLElement;
    if (el.scrollHeight - el.scrollTop - el.clientHeight < 120) this.loadMore(col);
  }

  // ── Single-card updates, so edits and deletes don't reload the board ───────

  refreshCard(id: string) {
    if (!this.fetchOne) { this.reloadAll(); return; }
    this.fetchOne(id).subscribe({
      next: res => {
        const rec = res.data;
        const stage = ((rec?.[this.groupKey] || this.emptyValue) ?? '') as string;
        const current = this.columns().find(c => c.cards.some(x => x.id === id));
        if (current && current.value === stage) {
          this.patch(current.value, c => ({ ...c, cards: c.cards.map(x => (x.id === id ? rec : x)) }));
        } else {
          // The edit changed the grouping value, so the card belongs elsewhere now.
          if (current) this.removeCard(id);
          if (this.columns().some(c => c.value === stage)) {
            this.patch(stage, c => ({ ...c, cards: [rec, ...c.cards], total: c.total + 1 }));
          }
        }
      },
      error: () => this.reloadAll()
    });
  }

  /** Whether the card is on the board right now. */
  hasCard(id: string): boolean {
    return this.columns().some(c => c.cards.some(x => x.id === id));
  }

  removeCard(id: string) {
    const current = this.columns().find(c => c.cards.some(x => x.id === id));
    if (current) {
      this.patch(current.value, c => ({ ...c, cards: c.cards.filter(x => x.id !== id), total: Math.max(0, c.total - 1) }));
    }
  }

  // ── Interaction ────────────────────────────────────────────────────────────

  toggle(value: string) {
    if (this.collapsed.has(value)) this.collapsed.delete(value); else this.collapsed.add(value);
    this.patch(value, c => ({ ...c, collapsed: this.collapsed.has(value) }));
  }

  onCardClick(card: BoardRecord) {
    if (!this.dragging) this.open.emit(card);
  }

  dragEnded() {
    // The click that ends a drag must not open the record.
    setTimeout(() => (this.dragging = false));
  }

  onDrop(e: CdkDragDrop<string>) {
    const from = e.previousContainer.data;
    const to = e.container.data;
    if (from === to) return;
    this.move(e.item.data as BoardRecord, from, to);
  }

  onMoveSelect(card: BoardRecord, from: string, to: string) {
    if (from !== to) this.move(card, from, to);
  }

  /** Optimistic move; put the card back if the server refuses. */
  private move(card: BoardRecord, from: string, to: string) {
    const index = this.columns().find(c => c.value === from)?.cards.findIndex(x => x.id === card.id) ?? 0;
    this.patch(from, c => ({ ...c, cards: c.cards.filter(x => x.id !== card.id), total: Math.max(0, c.total - 1) }));
    // A target column hidden by a filter has nowhere to show the card; the patch is then a no-op.
    this.patch(to, c => ({ ...c, cards: [{ ...card, [this.groupKey]: to === this.emptyValue ? '' : to }, ...c.cards], total: c.total + 1 }));

    this.moveCard(card, to).subscribe({
      next: res => {
        if (res?.data) this.patch(to, c => ({ ...c, cards: c.cards.map(x => (x.id === card.id ? res.data : x)) }));
      },
      error: err => {
        this.patch(to, c => ({ ...c, cards: c.cards.filter(x => x.id !== card.id), total: Math.max(0, c.total - 1) }));
        this.patch(from, c => {
          const cards = [...c.cards];
          cards.splice(Math.min(Math.max(index, 0), cards.length), 0, card);
          return { ...c, cards, total: c.total + 1 };
        });
        this.toast.error(err?.error?.error?.message || err?.error?.message || 'Could not move the record. It was put back.');
      }
    });
  }

  private patch(value: string, fn: (c: ColumnState) => ColumnState) {
    this.columns.update(cols => cols.map(c => (c.value === value ? fn(c) : c)));
  }
}
