import { ChangeDetectionStrategy, Component, DestroyRef, OnInit, inject, signal, computed } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router, RouterModule } from '@angular/router';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { Subject, combineLatest, debounceTime, forkJoin } from 'rxjs';
import { ContractApiService } from '../../core/services/api/contract-api.service';
import { UserApiService, UserDto } from '../../core/services/api/user-api.service';
import { RbacService } from '../../core/auth/rbac.service';
import { ToastService } from '../../core/services/toast.service';
import { PaginationComponent } from '../../shared/components/pagination/pagination.component';
import { CrmDatePipe } from '../../shared/pipes/crm-date.pipe';
import { AvatarComponent } from '../campaigns/ui/avatar.component';
import { ContractStatusPillComponent } from './components/contract-status-pill.component';
import { ContractsSubnavComponent } from './components/contracts-subnav.component';
import {
  BOARD_STATUSES,
  CONTRACT_KIND_LABELS,
  CONTRACT_KIND_PLURALS,
  CONTRACT_STATUSES,
  CONTRACT_STATUS_LABELS,
  ContractKind,
  ContractRegion,
  ContractStatus,
  ContractSummary,
  REGIONS,
  StatusCount,
  formatMoney
} from './models/contract.model';
import { LiveUpdatesService, onLiveChanges } from '../../core/services/live-updates.service';

type ViewMode = 'list' | 'board';

@Component({
  selector: 'crm-contracts-page',
  standalone: true,
  imports: [CommonModule, FormsModule, RouterModule, PaginationComponent, CrmDatePipe, AvatarComponent, ContractStatusPillComponent, ContractsSubnavComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  styleUrls: ['../campaigns/ui/campaign-theme.css'],
  template: `
    <div class="page">
      <header class="head fade-up">
        <div>
          <h1 class="title">{{ kindPlural() }}</h1>
          <p class="subtitle">{{ kind() === 'ORDER' ? 'Customer orders from first draft to the last signature.' : 'Non-disclosure agreements from first draft to the last signature.' }}</p>
        </div>
        <div class="head-actions">
          <a *ngIf="rbac.can('contract.create')" class="cmp-btn cmp-btn--primary" routerLink="/contracts/new" [queryParams]="{ kind: kind() }" id="btn-new-contract">
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round"><path d="M12 5v14M5 12h14"/></svg>
            New {{ kindLabel() }}
          </a>
        </div>
      </header>

      <ctr-subnav />

      <section class="kpis">
        <article class="kpi cmp-card fade-up" style="--i: 2">
          <span class="kpi-label">All {{ kindPlural() }}</span>
          <span class="kpi-value">{{ total(kind()) }}</span>
        </article>
        <article class="kpi cmp-card fade-up" style="--i: 3">
          <span class="kpi-label">Waiting for approval</span>
          <span class="kpi-value kpi-warn">{{ count('PENDING_MANAGER_APPROVAL') + count('PENDING_APPROVAL') }}</span>
        </article>
        <article class="kpi cmp-card fade-up" style="--i: 4">
          <span class="kpi-label">Out for signature</span>
          <span class="kpi-value kpi-violet">{{ count('INTERNAL_SIGNED') + count('SENT_FOR_SIGNATURE') + count('CHANGES_REQUESTED') }}</span>
        </article>
        <article class="kpi cmp-card fade-up" style="--i: 5">
          <span class="kpi-label">Completed</span>
          <span class="kpi-value kpi-good">{{ count('COMPLETED') }}</span>
        </article>
      </section>

      <section class="toolbar fade-up" style="--i: 6">
        <label class="search">
          <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/></svg>
          <input type="text" class="search-input" placeholder="Search by number, title or customer…" [(ngModel)]="searchQuery" (ngModelChange)="search$.next($event)" aria-label="Search contracts" />
          <button *ngIf="searchQuery" type="button" class="search-clear" (click)="searchQuery = ''; applyFilters()" aria-label="Clear search">✕</button>
        </label>
        <select class="cmp-select" [(ngModel)]="regionFilter" (change)="applyFilters()" aria-label="Filter by region">
          <option value="">All regions</option>
          <option *ngFor="let r of regions" [value]="r.value">{{ r.label }}</option>
        </select>
        <select *ngIf="users().length" class="cmp-select" [(ngModel)]="ownerFilter" (change)="applyFilters()" aria-label="Filter by owner">
          <option value="">All owners</option>
          <option *ngFor="let u of users()" [value]="u.id">{{ u.name }}</option>
        </select>
        <div class="seg" role="group" aria-label="View">
          <button type="button" class="seg-b" [class.seg-on]="view() === 'list'" (click)="setView('list')" id="view-list">List</button>
          <button type="button" class="seg-b" [class.seg-on]="view() === 'board'" (click)="setView('board')" id="view-board">Board</button>
        </div>
      </section>

      <div class="chips fade-up" style="--i: 7" role="group" aria-label="Filter by status" *ngIf="view() === 'list'">
        <button type="button" class="fchip" [class.fchip--on]="!statusFilter && !autoOnly" (click)="autoOnly = false; setStatus('')">All</button>
        <button type="button" *ngFor="let s of statuses" class="fchip" [class.fchip--on]="statusFilter === s" (click)="setStatus(s)">
          {{ statusLabels[s] }} <span class="fchip-n">{{ count(s) }}</span>
        </button>
        <button *ngIf="kind() === 'ORDER'" type="button" class="fchip" [class.fchip--on]="autoOnly" (click)="toggleAuto()" id="filter-auto-created"
                title="Drafts the system made for deals, not yet started by anyone">Auto-created</button>
      </div>

      <!-- List -->
      <section class="list" *ngIf="view() === 'list'" aria-live="polite">
        <ng-container *ngIf="loading() && rows().length === 0">
          <div *ngFor="let n of [1, 2, 3]" class="row cmp-card" aria-hidden="true">
            <div class="cmp-skeleton" style="height: 16px; width: 34%"></div>
            <div class="cmp-skeleton" style="height: 12px; width: 22%; margin-top: 10px"></div>
          </div>
        </ng-container>

        <a *ngFor="let c of rows(); let i = index; trackBy: trackById" class="row cmp-card cmp-card--hover fade-up" [style.--i]="i"
           [routerLink]="['/contracts', c.id]" [attr.data-status]="c.status">
          <div class="r-main">
            <div class="r-name">
              <span class="r-number">{{ c.contractNumber }}</span>
              <span class="r-title">{{ c.title }}</span>
              <ctr-status-pill [status]="c.status" />
              <span *ngIf="c.autoCreated" class="cmp-chip" title="Made by the system when its deal was created">Auto-created</span>
              <span *ngIf="c.lifecycle === 'EXPIRING_SOON'" class="cmp-chip cmp-chip--amber">Expiring soon</span>
              <span *ngIf="c.lifecycle === 'EXPIRED'" class="cmp-chip cmp-chip--red">Expired</span>
            </div>
            <div class="r-meta">
              <span class="meta"><strong>{{ c.customerName }}</strong></span>
              <span class="meta" *ngIf="c.domain">{{ c.domain }}</span>
              <span class="meta" *ngIf="c.dealType"><span class="cmp-chip cmp-chip--indigo">{{ c.dealType }}</span></span>
              <span class="meta">{{ regionLabel(c.region) }}</span>
              <span class="meta" *ngIf="c.startDate || c.endDate">{{ c.startDate ? (c.startDate | crmDate) : '—' }} – {{ c.endDate ? (c.endDate | crmDate) : '—' }}</span>
              <span class="meta" *ngIf="c.owner"><cmp-avatar [name]="c.owner.name" [picture]="c.owner.profilePicture" [size]="20" />{{ c.owner.name }}</span>
            </div>
          </div>
          <div class="r-value" *ngIf="c.kind === 'ORDER'">
            <span class="r-amount">{{ money(c.totalValue, c.currency) }}</span>
            <span class="stat-l">Contract value</span>
          </div>
        </a>

        <div *ngIf="!loading() && rows().length === 0" class="cmp-card empty">
          <div class="cmp-empty">
            <h3 class="cmp-empty-title">{{ loadError() ? 'Could not load contracts' : (hasFilters() ? 'No contracts match' : 'No ' + kindPlural() + ' yet') }}</h3>
            <p class="cmp-empty-text">{{ loadError() ? 'Something went wrong. Try again in a moment.' : (hasFilters() ? 'Try a different search or clear the filters.' : 'Create the first one to start tracking it through approval and signature.') }}</p>
            <a *ngIf="!loadError() && !hasFilters() && rbac.can('contract.create')" class="cmp-btn cmp-btn--primary" routerLink="/contracts/new" [queryParams]="{ kind: kind() }">New {{ kindLabel() }}</a>
            <button *ngIf="loadError()" class="cmp-btn" (click)="load()">Try again</button>
            <button *ngIf="!loadError() && hasFilters()" class="cmp-btn" (click)="clearFilters()">Clear filters</button>
          </div>
        </div>
      </section>

      <crm-pagination *ngIf="view() === 'list'" [page]="page()" [size]="size" [totalElements]="totalElements()" [totalPages]="totalPages()" (pageChange)="onPageChange($event)" />

      <!-- Board -->
      <section class="board" *ngIf="view() === 'board'" aria-live="polite">
        <div class="col" *ngFor="let s of boardStatuses" [attr.data-status]="s">
          <header class="col-head">
            <ctr-status-pill [status]="s" />
            <span class="col-n">{{ count(s) }}</span>
          </header>
          <div class="col-body">
            <a *ngFor="let c of columnRows(s)" class="card cmp-card cmp-card--hover" [routerLink]="['/contracts', c.id]">
              <span class="card-number">{{ c.contractNumber }}</span>
              <span class="card-title">{{ c.title }}</span>
              <span class="card-cust">{{ c.customerName }}</span>
              <span class="card-foot">
                <span *ngIf="c.kind === 'ORDER'" class="card-amount">{{ money(c.totalValue, c.currency) }}</span>
                <span *ngIf="c.dealType" class="cmp-chip cmp-chip--indigo">{{ c.dealType }}</span>
                <cmp-avatar *ngIf="c.owner" [name]="c.owner.name" [picture]="c.owner.profilePicture" [size]="20" />
              </span>
            </a>
            <div class="col-empty" *ngIf="!columnRows(s).length">{{ loading() ? '…' : 'Nothing here' }}</div>
            <div class="col-more" *ngIf="count(s) > columnRows(s).length">Showing {{ columnRows(s).length }} of {{ count(s) }}. Use the list to see more.</div>
          </div>
        </div>
      </section>
    </div>
  `,
  styles: [`
    .page { padding: 4px 4px 28px; max-width: 1400px; margin: 0 auto; zoom: 0.8; }
    .head { display: flex; align-items: flex-start; justify-content: space-between; gap: 14px; margin-bottom: 14px; flex-wrap: wrap; }
    .head-actions { display: flex; gap: 8px; }
    .title { margin: 0; font-size: 22px; font-weight: 800; letter-spacing: -0.02em; }
    .subtitle { margin: 3px 0 0; color: var(--c-muted); font-size: 13px; }
    .tabs { display: flex; gap: 4px; border-bottom: 1px solid var(--c-line); margin-bottom: 14px; }
    .tab { background: none; border: 0; padding: 9px 14px; font: inherit; font-weight: 700; color: var(--c-muted); cursor: pointer; border-bottom: 2px solid transparent; margin-bottom: -1px; }
    .tab--on { color: var(--c-brand); border-bottom-color: var(--c-brand-3); }
    .tab-n { margin-left: 4px; font-size: 11px; background: var(--c-line-2); border-radius: 999px; padding: 1px 7px; color: var(--c-ink-2); }
    .kpis { display: grid; grid-template-columns: repeat(auto-fit, minmax(170px, 1fr)); gap: 12px; margin-bottom: 14px; }
    .kpi { padding: 12px 16px; display: flex; flex-direction: column; gap: 4px; }
    .kpi-label { font-size: 12px; color: var(--c-muted); font-weight: 600; }
    .kpi-value { font-size: 24px; font-weight: 800; letter-spacing: -0.02em; }
    .kpi-warn { color: var(--c-warn); } .kpi-violet { color: var(--viz-violet); } .kpi-good { color: var(--success); }
    .toolbar { display: flex; gap: 10px; align-items: center; flex-wrap: wrap; margin-bottom: 10px; }
    .search { flex: 1 1 260px; display: flex; align-items: center; gap: 8px; height: 34px; padding: 0 12px; background: var(--c-surface); border: 1px solid var(--c-line); border-radius: 9px; color: var(--c-muted); }
    .search:focus-within { border-color: var(--c-brand-3); box-shadow: 0 0 0 3px var(--c-brand-ring); }
    .search-input { flex: 1; border: 0; outline: 0; background: transparent; font: inherit; color: var(--c-ink); min-width: 0; }
    .search-clear { border: 0; background: none; color: var(--c-faint); cursor: pointer; }
    .seg { display: inline-flex; border: 1px solid var(--c-line); border-radius: 9px; overflow: hidden; }
    .seg-b { border: 0; background: var(--c-surface); padding: 0 14px; height: 32px; font: inherit; font-weight: 600; color: var(--c-ink-2); cursor: pointer; }
    .seg-on { background: var(--c-brand-soft); color: var(--c-brand); }
    .chips { display: flex; gap: 6px; flex-wrap: wrap; margin-bottom: 12px; }
    .fchip { border: 1px solid var(--c-line); background: var(--c-surface); border-radius: 999px; padding: 4px 11px; font: inherit; font-size: 12px; font-weight: 600; color: var(--c-ink-2); cursor: pointer; }
    .fchip--on { background: var(--c-brand-soft); border-color: var(--c-brand-3); color: var(--c-brand); }
    .fchip-n { margin-left: 3px; color: var(--c-faint); font-weight: 700; }
    .list { display: flex; flex-direction: column; gap: 8px; max-height: 620px; overflow-y: auto; padding: 2px 4px 2px 2px; }
    .row { display: flex; align-items: center; gap: 16px; padding: 12px 16px; text-decoration: none; color: inherit; }
    .r-main { flex: 1; min-width: 0; }
    .r-name { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }
    .r-number { font-family: ui-monospace, Menlo, Consolas, monospace; font-size: 12px; color: var(--c-muted); }
    .r-title { font-weight: 700; font-size: 14px; }
    .r-meta { display: flex; align-items: center; gap: 14px; flex-wrap: wrap; margin-top: 6px; color: var(--c-muted); font-size: 12px; }
    .meta { display: inline-flex; align-items: center; gap: 6px; }
    .r-value { text-align: right; display: flex; flex-direction: column; }
    .r-amount { font-weight: 800; font-size: 15px; }
    .stat-l { font-size: 11px; color: var(--c-faint); }
    .empty { padding: 28px; }
    .board { display: grid; grid-auto-flow: column; grid-auto-columns: minmax(235px, 1fr); gap: 12px; overflow-x: auto; padding-bottom: 10px; align-items: stretch; }
    .col { background: var(--c-surface-2); border: 1px solid var(--c-line-2); border-radius: 12px; padding: 10px; height: 560px; display: flex; flex-direction: column; }
    .col-head { display: flex; align-items: center; justify-content: space-between; margin-bottom: 8px; }
    .col-n { font-weight: 800; color: var(--c-muted); font-size: 12px; }
    .col-body { display: flex; flex-direction: column; gap: 8px; flex: 1; min-height: 0; overflow-y: auto; }
    .card { display: flex; flex-direction: column; gap: 3px; padding: 10px 12px; text-decoration: none; color: inherit; }
    .card-number { font-family: ui-monospace, Menlo, Consolas, monospace; font-size: 11px; color: var(--c-muted); }
    .card-title { font-weight: 700; font-size: 13px; }
    .card-cust { font-size: 12px; color: var(--c-muted); }
    .card-foot { display: flex; align-items: center; gap: 8px; margin-top: 6px; }
    .card-amount { font-weight: 800; font-size: 12.5px; margin-right: auto; }
    .col-empty, .col-more { font-size: 12px; color: var(--c-faint); text-align: center; padding: 8px 4px; }
  `]
})
export class ContractsPageComponent implements OnInit {
  private api = inject(ContractApiService);
  private userApi = inject(UserApiService);
  private route = inject(ActivatedRoute);
  private router = inject(Router);
  private toast = inject(ToastService);
  private destroyRef = inject(DestroyRef);
  readonly rbac = inject(RbacService);

  readonly regions = REGIONS;
  readonly statuses = CONTRACT_STATUSES;
  readonly boardStatuses = BOARD_STATUSES;
  readonly statusLabels = CONTRACT_STATUS_LABELS;
  readonly size = 20;

  readonly kind = signal<ContractKind>('ORDER');
  readonly view = signal<ViewMode>('list');
  readonly rows = signal<ContractSummary[]>([]);
  readonly columns = signal<Partial<Record<ContractStatus, ContractSummary[]>>>({});
  readonly counts = signal<StatusCount[]>([]);
  readonly totals = signal<Record<ContractKind, number>>({ ORDER: 0, NDA: 0 });
  readonly users = signal<UserDto[]>([]);
  readonly loading = signal(false);
  readonly loadError = signal(false);
  readonly page = signal(0);
  readonly totalElements = signal(0);
  readonly totalPages = signal(0);

  readonly kindLabel = computed(() => CONTRACT_KIND_LABELS[this.kind()]);
  readonly kindPlural = computed(() => CONTRACT_KIND_PLURALS[this.kind()]);

  searchQuery = '';
  statusFilter: ContractStatus | '' = '';
  regionFilter: ContractRegion | '' = '';
  ownerFilter = '';
  readonly search$ = new Subject<string>();
  private allCounts: Record<string, StatusCount[]> = {};

  private live = inject(LiveUpdatesService);

  constructor() {
    // Board columns and list rows follow status changes made by others.
    onLiveChanges(this.live.watchTypes('CONTRACT'), () => {
      this.loadOverview();
      this.load(true);
    });
  }

  ngOnInit(): void {
    this.search$.pipe(debounceTime(300), takeUntilDestroyed(this.destroyRef)).subscribe(() => this.applyFilters());
    // The path decides the view (orders, NDAs or board); on the board the kind comes from the address.
    combineLatest([this.route.data, this.route.queryParamMap]).pipe(takeUntilDestroyed(this.destroyRef)).subscribe(([data, q]) => {
      const v: ViewMode = data['view'] === 'board' ? 'board' : 'list';
      const k: ContractKind = (data['kind'] ?? q.get('kind')) === 'NDA' ? 'NDA' : 'ORDER';
      const changed = k !== this.kind() || v !== this.view();
      this.kind.set(k);
      this.view.set(v);
      if (changed || !this.rows().length) this.reload();
    });
    this.userApi.list().pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      // Marketing people never work on contracts, so they are not offered as owners
      next: r => this.users.set((r.data ?? []).filter(u => u.roleName !== 'MARKETING')),
      error: () => this.users.set([])
    });
  }

  total(kind: ContractKind): number { return this.totals()[kind]; }

  count(status: ContractStatus): number {
    return this.counts().find(c => c.status === status)?.count ?? 0;
  }

  columnRows(status: ContractStatus): ContractSummary[] { return this.columns()[status] ?? []; }

  regionLabel(r: ContractRegion): string { return REGIONS.find(x => x.value === r)?.label ?? r; }

  money(v: number | null, currency: string): string { return formatMoney(v, currency); }

  trackById = (_: number, c: ContractSummary) => c.id;

  /** Show only the drafts the system made for deals. */
  autoOnly = false;

  toggleAuto(): void {
    this.autoOnly = !this.autoOnly;
    this.applyFilters();
  }

  hasFilters(): boolean { return !!(this.searchQuery || this.statusFilter || this.regionFilter || this.ownerFilter || this.autoOnly); }

  setKind(k: ContractKind): void { this.go(k, this.view()); }

  setView(v: ViewMode): void { this.go(this.kind(), v); }

  private go(kind: ContractKind, view: ViewMode): void {
    if (view === 'board') this.router.navigate(['/contracts', 'board'], { queryParams: { kind } });
    else this.router.navigate(['/contracts', kind === 'ORDER' ? 'orders' : 'ndas']);
  }

  setStatus(s: ContractStatus | ''): void {
    this.statusFilter = s;
    this.applyFilters();
  }

  applyFilters(): void {
    this.page.set(0);
    this.load();
  }

  clearFilters(): void {
    this.searchQuery = '';
    this.statusFilter = '';
    this.regionFilter = '';
    this.ownerFilter = '';
    this.autoOnly = false;
    this.applyFilters();
  }

  onPageChange(p: number): void {
    this.page.set(p);
    this.load();
  }

  private reload(): void {
    this.page.set(0);
    this.loadOverview();
    this.load();
  }

  private loadOverview(): void {
    this.api.overview().pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: r => {
        this.allCounts = r.data.byKind;
        const sum = (k: ContractKind) => (r.data.byKind[k] ?? []).reduce((n, c) => n + c.count, 0);
        this.totals.set({ ORDER: sum('ORDER'), NDA: sum('NDA') });
        this.counts.set(this.allCounts[this.kind()] ?? []);
      },
      error: () => { /* counts stay as they were; the list reports its own error */ }
    });
  }

  /** @param quiet live update: keep the current rows on screen while reloading, no error toast */
  load(quiet = false): void {
    if (quiet && this.loading()) return;
    this.counts.set(this.allCounts[this.kind()] ?? this.counts());
    if (!quiet) {
      this.loading.set(true);
      this.loadError.set(false);
    }
    const base = {
      kind: this.kind(),
      search: this.searchQuery.trim() || undefined,
      region: this.regionFilter || undefined,
      ownerId: this.ownerFilter || undefined,
      autoCreated: this.autoOnly ? 'true' as const : undefined
    };
    if (this.view() === 'board') {
      const calls = this.boardStatuses.map(s => this.api.list({ ...base, status: s, page: 0, size: 25 }));
      forkJoin(calls).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
        next: results => {
          const cols: Partial<Record<ContractStatus, ContractSummary[]>> = {};
          results.forEach((r, i) => { cols[this.boardStatuses[i]] = r.data.content; });
          this.columns.set(cols);
          this.loading.set(false);
        },
        error: err => { this.loading.set(false); if (quiet) return; this.loadError.set(true); this.toast.error(err, 'Could not load contracts'); }
      });
      return;
    }
    this.api.list({ ...base, status: this.statusFilter || undefined, page: this.page(), size: this.size })
      .pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
        next: r => {
          this.rows.set(r.data.content);
          this.totalElements.set(r.data.totalElements);
          this.totalPages.set(r.data.totalPages);
          this.loading.set(false);
        },
        error: err => { this.loading.set(false); if (quiet) return; this.loadError.set(true); this.toast.error(err, 'Could not load contracts'); }
      });
  }
}
