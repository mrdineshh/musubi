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
import { ContractKind, ContractStatus, ContractSummary, ContractsDashboard, StatusCount, formatMoney } from './models/contract.model';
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
        <section class="cmp-card block" id="ov-in-progress">
          <h2 class="sec">In progress <span class="sec-n" *ngIf="inProgressTotal() > 0">{{ inProgressTotal() }}</span></h2>
          <div class="scroll">
          <a *ngFor="let c of inProgress()" class="item" [routerLink]="['/contracts', c.id]">
            <span class="it-main"><span class="num">{{ c.contractNumber }}</span> {{ c.title }}</span>
            <span class="it-sub">{{ c.customerName }}<ng-container *ngIf="c.owner"> · {{ c.owner.name }}</ng-container></span>
            <span class="it-turn" *ngIf="yourTurn(c) as turn">{{ turn }}</span>
            <ctr-status-pill [status]="c.status" />
          </a>
          <p class="muted" *ngIf="!inProgress().length && !loading()">Nothing is in progress. Contracts that are not completed yet show here.</p>
          </div>
        </section>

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

        <section class="cmp-card block" id="ov-renewals">
          <h2 class="sec">Renewals due <span class="sec-n" *ngIf="dash()?.expiring?.length">{{ dash()!.expiring.length }}</span></h2>
          <div class="scroll">
            <a *ngFor="let e of dash()?.expiring ?? []" class="item" [routerLink]="['/contracts', e.id]">
              <span class="it-main"><span class="num">{{ e.contractNumber }}</span> {{ e.customerName }}</span>
              <span class="it-sub">{{ e.product }} · ends {{ e.endDate | crmDate }}</span>
              <span class="it-amt">{{ inr(e.acv) }}</span>
              <span class="it-flag" *ngIf="e.nonRenewing">Will not renew</span>
            </a>
            <p class="muted" *ngIf="dash() && !dash()!.expiring.length">Nothing ends in the next 60 days.</p>
            <p class="muted" *ngIf="!dash()">Loading renewals…</p>
          </div>
        </section>

        <ctr-dashboard [stages]="stages()" (loaded)="dash.set($event)" />
      </div>
    </div>
  `,
  styles: [`
    .page { padding: 0 0 28px; zoom: 0.8; }
    .head { display: flex; align-items: flex-start; justify-content: space-between; gap: 14px; margin-bottom: 12px; flex-wrap: wrap; }
    .head-actions { display: flex; gap: 8px; }
    .title { margin: 0; font-size: 22px; font-weight: 800; letter-spacing: -0.02em; }
    .subtitle { margin: 3px 0 0; color: var(--c-muted); }
    .kpis { display: grid; grid-template-columns: repeat(auto-fit, minmax(170px, 1fr)); gap: 12px; margin-bottom: 14px; }
    .kpi { padding: 12px 16px; display: flex; flex-direction: column; gap: 3px; }
    .kpi-label { font-size: 12px; color: var(--c-muted); font-weight: 600; }
    .kpi-value { font-size: 26px; font-weight: 800; letter-spacing: -0.02em; }
    .kpi-sub { font-size: 11px; color: var(--c-faint); }
    .kpi-blue { color: var(--c-brand-3); } .kpi-warn { color: var(--c-warn); } .kpi-violet { color: var(--viz-violet); } .kpi-good { color: var(--success); }
    .cols { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 14px; align-items: stretch; }
    @media (max-width: 1150px) { .cols { grid-template-columns: repeat(2, minmax(0, 1fr)); } }
    @media (max-width: 800px) { .cols { grid-template-columns: 1fr; } }
    .span { grid-column: 1 / -1; }
    .block { padding: 16px 14px 14px 18px; display: flex; flex-direction: column; height: 340px; animation: ovRise 0.5s var(--ease-out, cubic-bezier(0.16, 1, 0.3, 1)) backwards; }
    .cols > .block:nth-child(2) { animation-delay: 60ms; } .cols > .block:nth-child(3) { animation-delay: 120ms; } .cols > .block:nth-child(4) { animation-delay: 180ms; }
    @keyframes ovRise { from { opacity: 0; transform: translateY(14px); } to { opacity: 1; transform: none; } }
    .kpi { animation: ovRise 0.45s var(--ease-out, ease) backwards; } .kpi:nth-child(2) { animation-delay: 50ms; } .kpi:nth-child(3) { animation-delay: 100ms; } .kpi:nth-child(4) { animation-delay: 150ms; } .kpi:nth-child(5) { animation-delay: 200ms; }
    .kpi, .block { transition: box-shadow 0.25s, transform 0.25s; } .kpi:hover, .block:hover { box-shadow: var(--shadow-card-hover); }
    .scroll { flex: 1; min-height: 0; overflow-y: auto; margin-right: -6px; padding-right: 6px; }
    .block.span { height: auto; max-height: 200px; }
    .sec { margin: 0 0 8px; font-size: 14px; font-weight: 800; line-height: 1.2; flex: none; }
    .item { display: grid; grid-template-columns: minmax(0, 1fr) auto; gap: 3px 12px; padding: 10px 8px; border-top: 1px solid var(--c-line-2); text-decoration: none; color: inherit; }
    .item:first-of-type { border-top: 0; }
    .item { border-radius: 12px; transition: background 0.15s; }
    .item:hover { background: var(--bg-surface-hover); }
    .item:hover + .item, .item:hover { border-top-color: transparent; }
    .block.cmp-card:hover, .kpi.cmp-card:hover { transform: none; border-color: var(--border); }
    .it-main { min-width: 0; overflow-wrap: anywhere; line-height: 1.3; }
    .it-sub { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
    .item ctr-status-pill { white-space: nowrap; }
    .scroll { scrollbar-width: thin; scrollbar-color: var(--border-dark) transparent; }
    .it-main { font-weight: 700; } .num { font-family: ui-monospace, Menlo, Consolas, monospace; font-size: 11.5px; color: var(--c-muted); margin-right: 4px; }
    .it-sub { grid-column: 1; font-size: 12px; color: var(--c-muted); }
    .it-turn { grid-column: 1; font-size: 11.5px; font-weight: 700; color: var(--c-warn); }
    .sec-n { font-size: 11px; font-weight: 700; padding: 1px 8px; border-radius: 99px; background: var(--c-surface-2); color: var(--c-muted); margin-left: 4px; }
    .it-amt { grid-row: 1; grid-column: 2; font-weight: 800; }
    .it-flag { grid-column: 2; grid-row: 2; justify-self: end; font-size: 10.5px; font-weight: 700; padding: 1px 8px; border-radius: 99px; background: var(--danger-light); color: var(--danger-hover); }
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
  readonly inProgress = signal<ContractSummary[]>([]);
  readonly inProgressTotal = signal(0);
  private readonly mineIds = signal<Set<string>>(new Set());
  readonly recentOrders = signal<ContractSummary[]>([]);
  readonly recentNdas = signal<ContractSummary[]>([]);
  readonly loading = signal(true);
  /** What the analytics loaded (the renewals box reads it). */
  readonly dash = signal<ContractsDashboard | null>(null);
  inr(v: number): string { return new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: 0 }).format(v); }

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
    // every contract that is not finished (not completed, rejected or cancelled), whatever stage it is at
    calls['open'] = this.api.list({ open: 'true', size: 60, sort: 'updatedAt', direction: 'desc' });
    forkJoin(calls).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: r => {
        const rows = (k: string) => (r[k] as { data: { content: ContractSummary[] } }).data.content;
        this.byKind.set((r['overview'] as { data: { byKind: Record<ContractKind, StatusCount[]> } }).data.byKind);
        this.recentOrders.set(rows('orders'));
        this.recentNdas.set(rows('ndas'));
        const mine = (r['mine'] as { data: ContractSummary[] }).data;
        this.mineIds.set(new Set(mine.map(c => c.id)));
        const page = (r['open'] as { data: { content: ContractSummary[]; totalElements?: number } }).data;
        // What needs this person comes first (their approval, their signature, sending it), then the rest, newest change first.
        const open = page.content.filter(c => !['COMPLETED', 'REJECTED', 'CANCELLED'].includes(c.status));
        const byId = new Map(open.map(c => [c.id, c]));
        for (const c of mine) if (!byId.has(c.id)) byId.set(c.id, c);
        const rank = (c: ContractSummary) => this.yourTurn(c) ? 0 : 1;
        this.inProgress.set([...byId.values()].sort((a, b) => rank(a) - rank(b)));
        this.inProgressTotal.set(page.totalElements ?? byId.size);
        this.loading.set(false);
      },
      error: () => this.loading.set(false)
    });
  }

  /** What the person looking at the list has to do next on a contract, or empty when it is not their turn. */
  yourTurn(c: ContractSummary): string {
    const me = this.rbac.profile()?.id;
    const approver = this.rbac.can('contract.approve');
    const mine = c.owner?.id === me;
    switch (c.status) {
      case 'PENDING_MANAGER_APPROVAL': return this.mineIds().has(c.id) ? 'Needs your approval as manager' : (approver ? 'Waiting for the manager' : '');
      case 'PENDING_APPROVAL': return approver ? 'Needs your approval' : '';
      case 'APPROVED': return approver ? 'Ready for you to sign for Econz' : '';
      case 'INTERNAL_SIGNED': return mine || approver ? 'Signed by Econz, ready to send to the customer' : '';
      case 'CHANGES_REQUESTED': return mine || approver ? 'The customer asked for changes' : '';
      case 'DRAFT': return mine ? 'Your draft' : '';
      default: return '';
    }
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
