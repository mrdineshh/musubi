import { ChangeDetectionStrategy, Component, DestroyRef, OnInit, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { RouterModule } from '@angular/router';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { forkJoin } from 'rxjs';
import { ContractApiService } from '../../core/services/api/contract-api.service';
import { RbacService } from '../../core/auth/rbac.service';
import { CrmDatePipe } from '../../shared/pipes/crm-date.pipe';
import { ContractStatusPillComponent } from './components/contract-status-pill.component';
import { ContractsSubnavComponent } from './components/contracts-subnav.component';
import { ContractsDashboardComponent } from './components/contracts-dashboard.component';
import { ContractKind, ContractStatus, ContractSummary, StatusCount, formatMoney } from './models/contract.model';
import { LiveUpdatesService, onLiveChanges } from '../../core/services/live-updates.service';

/** Landing page of Contracts: where everything stands and what needs the reader's attention. */
@Component({
  selector: 'crm-contracts-overview-page',
  standalone: true,
  imports: [CommonModule, RouterModule, CrmDatePipe, ContractStatusPillComponent, ContractsSubnavComponent, ContractsDashboardComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  styleUrls: ['../campaigns/ui/campaign-theme.css'],
  template: `
    <div class="page">
      <header class="head">
        <div>
          <h1 class="title">Contracts</h1>
          <p class="subtitle">Orders and NDAs from first draft to the last signature.</p>
        </div>
        <div class="head-actions" *ngIf="rbac.can('contract.create')">
          <a class="cmp-btn" routerLink="/contracts/new" [queryParams]="{ kind: 'NDA' }" id="ov-new-nda">New NDA</a>
          <a class="cmp-btn cmp-btn--primary" routerLink="/contracts/new" [queryParams]="{ kind: 'ORDER' }" id="ov-new-order">New order</a>
        </div>
      </header>

      <ctr-subnav />

      <section class="kpis">
        <article class="kpi cmp-card"><span class="kpi-label">All contracts</span><span class="kpi-value">{{ total() }}</span>
          <span class="kpi-sub">{{ kindTotal('ORDER') }} orders · {{ kindTotal('NDA') }} NDAs</span></article>
        <article class="kpi cmp-card"><span class="kpi-label">In progress</span><span class="kpi-value kpi-blue">{{ inFlight() }}</span>
          <span class="kpi-sub">From draft to signature</span></article>
        <article class="kpi cmp-card"><span class="kpi-label">Waiting for approval</span><span class="kpi-value kpi-warn">{{ count('PENDING_MANAGER_APPROVAL') + count('PENDING_APPROVAL') }}</span>
          <span class="kpi-sub">Manager, then RevOps Admin</span></article>
        <article class="kpi cmp-card"><span class="kpi-label">Out for signature</span><span class="kpi-value kpi-violet">{{ count('INTERNAL_SIGNED') + count('SENT_FOR_SIGNATURE') + count('CHANGES_REQUESTED') }}</span>
          <span class="kpi-sub">Econz or customer to sign</span></article>
        <article class="kpi cmp-card"><span class="kpi-label">Completed</span><span class="kpi-value kpi-good">{{ count('COMPLETED') }}</span>
          <span class="kpi-sub">Signed by both sides</span></article>
      </section>

      <div class="cols">
        <section class="cmp-card block" *ngIf="rbac.can('contract.approve'); else todoTpl">
          <h2 class="sec">Waiting for your approval</h2>
          <div class="scroll">
          <a *ngFor="let c of pending()" class="item" [routerLink]="['/contracts', c.id]">
            <span class="it-main"><span class="num">{{ c.contractNumber }}</span> {{ c.title }}</span>
            <span class="it-sub">{{ c.customerName }}<ng-container *ngIf="c.owner"> · from {{ c.owner.name }}</ng-container></span>
            <span class="it-amt" *ngIf="c.kind === 'ORDER'">{{ money(c) }}</span>
          </a>
          <p class="muted" *ngIf="!pending().length">Nothing is waiting for you.</p>
          </div>
        </section>

        <ng-template #todoTpl>
          <section class="cmp-card block">
            <h2 class="sec">To be completed</h2>
            <div class="scroll">
            <a *ngFor="let c of todo()" class="item" [routerLink]="['/contracts', c.id]">
              <span class="it-main"><span class="num">{{ c.contractNumber }}</span> {{ c.title }}</span>
              <span class="it-sub"><ng-container *ngIf="c.status === 'PENDING_MANAGER_APPROVAL' && c.owner && c.owner.id !== rbac.profile()?.id; else plain">{{ c.owner?.name }} submitted it for your approval · </ng-container><ng-template #plain></ng-template>{{ c.customerName }} · {{ c.kind === 'ORDER' ? 'Order' : 'NDA' }}</span>
              <ctr-status-pill [status]="c.status" />
            </a>
            <p class="muted" *ngIf="!todo().length && !loading()">Nothing is waiting on you. Your open orders and NDAs show here.</p>
            </div>
          </section>
        </ng-template>

        <section class="cmp-card block">
          <h2 class="sec">Recent orders</h2>
          <div class="scroll">
          <a *ngFor="let c of recentOrders()" class="item" [routerLink]="['/contracts', c.id]">
            <span class="it-main"><span class="num">{{ c.contractNumber }}</span> {{ c.title }}</span>
            <span class="it-sub">{{ c.customerName }} · {{ c.updatedAt | crmDate: 'datetime' }}</span>
            <ctr-status-pill [status]="c.status" />
          </a>
          <p class="muted" *ngIf="!recentOrders().length && !loading()">No orders yet. <a *ngIf="rbac.can('contract.create')" routerLink="/contracts/new" [queryParams]="{ kind: 'ORDER' }">Create the first order</a>.</p>
          </div>
        </section>

        <section class="cmp-card block">
          <h2 class="sec">Recent NDAs</h2>
          <div class="scroll">
          <a *ngFor="let c of recentNdas()" class="item" [routerLink]="['/contracts', c.id]">
            <span class="it-main"><span class="num">{{ c.contractNumber }}</span> {{ c.title }}</span>
            <span class="it-sub">{{ c.customerName }} · {{ c.updatedAt | crmDate: 'datetime' }}</span>
            <ctr-status-pill [status]="c.status" />
          </a>
          <p class="muted" *ngIf="!recentNdas().length && !loading()">No NDAs yet.</p>
          </div>
        </section>

        <section class="cmp-card block span">
          <h2 class="sec">By stage</h2>
          <div class="stages scroll">
            <div class="stage" *ngFor="let s of stages()">
              <ctr-status-pill [status]="s.status" />
              <span class="stage-n">{{ s.count }}</span>
            </div>
          </div>
        </section>

        <ctr-dashboard />
      </div>
    </div>
  `,
  styles: [`
    .page { padding: 4px 4px 28px; max-width: 1200px; margin: 0 auto; zoom: 0.8; }
    .head { display: flex; align-items: flex-start; justify-content: space-between; gap: 14px; margin-bottom: 12px; flex-wrap: wrap; }
    .head-actions { display: flex; gap: 8px; }
    .title { margin: 0; font-size: 22px; font-weight: 800; letter-spacing: -0.02em; }
    .subtitle { margin: 3px 0 0; color: var(--c-muted); }
    .kpis { display: grid; grid-template-columns: repeat(auto-fit, minmax(170px, 1fr)); gap: 12px; margin-bottom: 14px; }
    .kpi { padding: 12px 16px; display: flex; flex-direction: column; gap: 3px; }
    .kpi-label { font-size: 12px; color: var(--c-muted); font-weight: 600; }
    .kpi-value { font-size: 26px; font-weight: 800; letter-spacing: -0.02em; }
    .kpi-sub { font-size: 11px; color: var(--c-faint); }
    .kpi-blue { color: var(--c-brand-3); } .kpi-warn { color: var(--c-warn); } .kpi-violet { color: #7c3aed; } .kpi-good { color: #15803d; }
    .cols { display: grid; grid-template-columns: repeat(auto-fit, minmax(340px, 1fr)); gap: 14px; align-items: stretch; }
    .span { grid-column: 1 / -1; }
    .block { padding: 16px 18px; display: flex; flex-direction: column; height: 340px; }
    .scroll { flex: 1; min-height: 0; overflow-y: auto; margin-right: -6px; padding-right: 6px; }
    .block.span { height: auto; max-height: 200px; }
    .sec { margin: 0 0 10px; font-size: 14px; font-weight: 800; }
    .item { display: grid; grid-template-columns: 1fr auto; gap: 2px 10px; padding: 9px 4px; border-top: 1px solid var(--c-line-2); text-decoration: none; color: inherit; }
    .item:first-of-type { border-top: 0; }
    .item:hover { background: var(--c-brand-soft); border-radius: 8px; }
    .it-main { font-weight: 700; } .num { font-family: ui-monospace, Menlo, Consolas, monospace; font-size: 11.5px; color: var(--c-muted); margin-right: 4px; }
    .it-sub { grid-column: 1; font-size: 12px; color: var(--c-muted); }
    .it-amt { grid-row: 1; grid-column: 2; font-weight: 800; }
    .item ctr-status-pill { grid-row: 1 / span 2; grid-column: 2; align-self: center; }
    .stages { display: flex; flex-wrap: wrap; gap: 12px 22px; }
    .stage { display: flex; align-items: center; gap: 8px; } .stage-n { font-weight: 800; font-size: 16px; }
    .muted { color: var(--c-muted); margin: 0; }
  `]
})
export class ContractsOverviewPageComponent implements OnInit {
  private api = inject(ContractApiService);
  private destroyRef = inject(DestroyRef);
  readonly rbac = inject(RbacService);

  readonly byKind = signal<Record<ContractKind, StatusCount[]>>({ ORDER: [], NDA: [] });
  readonly pending = signal<ContractSummary[]>([]);
  readonly recentOrders = signal<ContractSummary[]>([]);
  readonly recentNdas = signal<ContractSummary[]>([]);
  readonly todo = signal<ContractSummary[]>([]);
  readonly loading = signal(true);

  private live = inject(LiveUpdatesService);

  constructor() {
    onLiveChanges(this.live.watchTypes('CONTRACT'), () => this.load());
  }

  ngOnInit(): void {
    this.load();
  }

  private load(): void {
    const me = this.rbac.profile()?.id;
    const calls: Record<string, ReturnType<ContractApiService['list']> | ReturnType<ContractApiService['overview']> | ReturnType<ContractApiService['awaitingManager']>> = {
      overview: this.api.overview(),
      mine: this.api.awaitingManager(),
      orders: this.api.list({ kind: 'ORDER', size: 15, sort: 'updatedAt', direction: 'desc' }),
      ndas: this.api.list({ kind: 'NDA', size: 15, sort: 'updatedAt', direction: 'desc' })
    };
    if (this.rbac.can('contract.approve')) calls['pending'] = this.api.list({ status: 'PENDING_APPROVAL', size: 15, sort: 'updatedAt', direction: 'asc' });
    else if (me) calls['todo'] = this.api.list({ ownerId: me, size: 60, sort: 'updatedAt', direction: 'desc' });
    forkJoin(calls).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: r => {
        const rows = (k: string) => (r[k] as { data: { content: ContractSummary[] } }).data.content;
        this.byKind.set((r['overview'] as { data: { byKind: Record<ContractKind, StatusCount[]> } }).data.byKind);
        this.recentOrders.set(rows('orders'));
        this.recentNdas.set(rows('ndas'));
        const mine = (r['mine'] as { data: ContractSummary[] }).data;
        // Contracts waiting for the person as the company's manager come first, then those waiting for RevOps.
        if (r['pending']) this.pending.set([...mine, ...rows('pending')]);
        // Their own orders and NDAs that are not finished: not completed, rejected or cancelled.
        if (r['todo']) this.todo.set([...mine, ...rows('todo').filter(c => c.status !== 'PENDING_MANAGER_APPROVAL')].filter(c => !['COMPLETED', 'REJECTED', 'CANCELLED'].includes(c.status)).slice(0, 10));
        this.loading.set(false);
      },
      error: () => this.loading.set(false)
    });
  }

  private all(): StatusCount[] {
    return [...(this.byKind().ORDER ?? []), ...(this.byKind().NDA ?? [])];
  }

  count(status: ContractStatus): number {
    return this.all().filter(c => c.status === status).reduce((n, c) => n + c.count, 0);
  }

  kindTotal(kind: ContractKind): number {
    return (this.byKind()[kind] ?? []).reduce((n, c) => n + c.count, 0);
  }

  total(): number { return this.kindTotal('ORDER') + this.kindTotal('NDA'); }

  inFlight(): number {
    return (['DRAFT', 'PENDING_MANAGER_APPROVAL', 'PENDING_APPROVAL', 'APPROVED', 'INTERNAL_SIGNED', 'SENT_FOR_SIGNATURE', 'CHANGES_REQUESTED', 'CUSTOMER_SIGNED'] as ContractStatus[])
      .reduce((n, s) => n + this.count(s), 0);
  }

  stages(): { status: ContractStatus; count: number }[] {
    return (['DRAFT', 'PENDING_MANAGER_APPROVAL', 'PENDING_APPROVAL', 'APPROVED', 'INTERNAL_SIGNED', 'SENT_FOR_SIGNATURE', 'CHANGES_REQUESTED', 'CUSTOMER_SIGNED', 'COMPLETED', 'REJECTED', 'CANCELLED'] as ContractStatus[])
      .map(status => ({ status, count: this.count(status) }));
  }

  money(c: ContractSummary): string { return formatMoney(c.totalValue, c.currency); }
}
