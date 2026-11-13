import { ChangeDetectionStrategy, ChangeDetectorRef, Component, DestroyRef, OnInit, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { RouterModule } from '@angular/router';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { ContractApiService } from '../../core/services/api/contract-api.service';
import { ToastService } from '../../core/services/toast.service';
import { RbacService } from '../../core/auth/rbac.service';
import { CrmDatePipe } from '../../shared/pipes/crm-date.pipe';
import { ContractsSubnavComponent } from './components/contracts-subnav.component';
import { CURRENCIES, ContractCurrency, DealType, FxRate, PRODUCT_SCHEDULES, ProductCategory, ProductFamily, ProductSchedule, SUBSCRIPTION_PLANS, Sku, SkuPrice, SubscriptionPlan } from './models/contract.model';

interface PriceDraft { price: number | null; }

interface SkuDraft {
  id: string | null;
  familyId: string;
  code: string;
  name: string;
  unit: string;
  active: boolean;
  schedule: ProductSchedule;
  partnerDiscount: boolean;
  /** A list price per plan and currency, as in Orbit; blank means the SKU is not sold that way. */
  prices: Record<SubscriptionPlan, Record<ContractCurrency, PriceDraft>>;
  open: boolean;
}

/** Partner discount per deal type, exchange rates, and the product catalogue (category > family > SKU) that orders are built from. */
@Component({
  selector: 'crm-contract-settings-page',
  standalone: true,
  imports: [CommonModule, FormsModule, RouterModule, CrmDatePipe, ContractsSubnavComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  styleUrls: ['../campaigns/ui/campaign-theme.css'],
  template: `
    <div class="page">
      <h1 class="title">Products &amp; rates</h1>
      <p class="subtitle">Changing a discount or a price applies to contracts made or edited afterwards. Contracts already out keep the values they were made with.</p>
      <ctr-subnav />

      <div class="top">
        <section class="cmp-card box">
          <h2 class="sec">Deal types and partner discount</h2>
          <p class="hint">The percentage a deal type takes off the list price. It applies to the products marked "partner discount".</p>
          <div class="scroll">
            <div class="line" *ngFor="let t of dealTypes()">
              <strong class="line-name">{{ t.label }}</strong>
              <label class="rate"><input class="cmp-input" type="number" min="0" max="100" step="any" [(ngModel)]="t.partnerDiscount" [id]="'rate-' + t.code" /><span>%</span></label>
              <label class="chk"><input type="checkbox" [(ngModel)]="t.active" /> In use</label>
              <button class="cmp-btn cmp-btn--sm" (click)="saveType(t)" [disabled]="busy()" [id]="'save-rate-' + t.code">Save</button>
            </div>
          </div>
        </section>

        <section class="cmp-card box" id="exchange-rates">
          <h2 class="sec">Exchange rates to INR</h2>
          <p class="hint">Refreshed once a day. A rate set by hand stays until switched back to automatic. A contract keeps the rate of the day it was completed.</p>
          <div class="scroll">
            <div class="fx" *ngFor="let r of otherRates()">
              <div class="fx-top">
                <strong class="line-name">{{ r.currency }}</strong>
                <span class="fx-now" *ngIf="r.rateToInr !== null">1 {{ r.currency }} = {{ r.rateToInr }} INR</span>
                <span class="fx-now fx-none" *ngIf="r.rateToInr === null">No rate yet</span>
                <span class="fx-src" *ngIf="r.source">{{ r.source === 'MANUAL' ? 'Set by hand' : 'Automatic' }}<ng-container *ngIf="r.updatedAt"> · {{ r.updatedAt | crmDate: 'datetime' }}</ng-container></span>
              </div>
              <div class="fx-edit" *ngIf="canManage()">
                <input class="cmp-input fx-in" type="number" min="0" step="any" [(ngModel)]="fxDraft[r.currency]" placeholder="INR per 1 {{ r.currency }}" [attr.aria-label]="r.currency + ' rate'" />
                <button class="cmp-btn cmp-btn--sm" (click)="setRate(r.currency)" [disabled]="busy() || !fxDraft[r.currency]" [id]="'fx-set-' + r.currency">Set rate</button>
                <button class="cmp-btn cmp-btn--ghost cmp-btn--sm" (click)="useAutomatic(r.currency)" [disabled]="busy() || r.source === 'AUTO'" [id]="'fx-auto-' + r.currency">Use automatic</button>
              </div>
            </div>
          </div>
          <div class="foot" *ngIf="canManage()">
            <button class="cmp-btn cmp-btn--sm" (click)="refreshRates()" [disabled]="busy()" id="fx-refresh">Refresh now</button>
            <span class="hint">Fetches today's rates for every currency not set by hand.</span>
          </div>
        </section>
      </div>

      <section class="cmp-card box catalogue">
        <div class="cat-top">
          <div>
            <h2 class="sec">Product catalogue</h2>
            <p class="hint">Category, then family, then SKU. Each SKU has a list price of one unit for each plan it is sold on (12, 24, 36 months, Flex, One-time), as in Orbit. What a product costs Econz is worked out on each order: list price, less the partner discount, less the Google discount. The schedule says where the product is listed in the agreement.</p>
            <p class="sample-note" id="sample-prices-note"><strong>Sample prices.</strong> The prices here are examples so orders can be tried out; they are not Econz's real prices. Replace them with the real list prices before go-live.</p>
          </div>
          <div class="add-inline">
            <input class="cmp-input" [(ngModel)]="newCategory" maxlength="200" placeholder="New category name" (keyup.enter)="addCategory()" id="new-category" />
            <button class="cmp-btn cmp-btn--primary cmp-btn--sm" (click)="addCategory()" [disabled]="busy() || !newCategory.trim()" id="add-category">Add category</button>
          </div>
        </div>

        <p class="hint" *ngIf="!categories().length">The catalogue is empty. Start with a category (for example Google Workspace), then add a family and its SKUs.</p>

        <div class="scroll cat-scroll">
          <div class="cat" *ngFor="let c of categories()">
            <div class="cat-head">
              <span class="tag">Category</span>
              <input class="cmp-input name-in" [(ngModel)]="c.name" maxlength="200" aria-label="Category name" />
              <label class="chk"><input type="checkbox" [(ngModel)]="c.active" /> In use</label>
              <button class="cmp-btn cmp-btn--sm" (click)="saveCategory(c)" [disabled]="busy() || !c.name.trim()">Save</button>
            </div>

            <div class="fam" *ngFor="let fam of c.families">
              <div class="fam-head">
                <span class="tag tag--fam">Family</span>
                <input class="cmp-input name-in" [(ngModel)]="fam.name" maxlength="200" aria-label="Family name" />
                <label class="chk"><input type="checkbox" [(ngModel)]="fam.active" /> In use</label>
                <button class="cmp-btn cmp-btn--sm" (click)="saveFamily(fam)" [disabled]="busy() || !fam.name.trim()">Save</button>
              </div>

              <div class="tbl-wrap">
                <div class="sku-grid sku-h" *ngIf="(skuDrafts()[fam.id] ?? []).length">
                  <span>SKU name</span><span>Code (optional)</span><span>Schedule</span><span>Partner disc.</span><span>List prices</span><span>In use</span><span></span>
                </div>
                <ng-container *ngFor="let s of skuDrafts()[fam.id] ?? []">
                  <div class="sku-grid sku-r">
                    <input class="cmp-input" [(ngModel)]="s.name" maxlength="255" placeholder="SKU name" aria-label="SKU name" />
                    <input class="cmp-input" [(ngModel)]="s.code" maxlength="80" placeholder="—" aria-label="SKU code" />
                    <select class="cmp-select" [(ngModel)]="s.schedule" [attr.aria-label]="'Schedule of ' + s.name">
                      <option *ngFor="let o of schedules" [value]="o.value">{{ o.label }}</option>
                    </select>
                    <label class="chk c"><input type="checkbox" [(ngModel)]="s.partnerDiscount" aria-label="Partner discount applies" /></label>
                    <button type="button" class="price-sum" (click)="s.open = !s.open" [attr.aria-expanded]="s.open">{{ priceSummary(s) }} <span aria-hidden="true">{{ s.open ? '▴' : '▾' }}</span></button>
                    <label class="chk c"><input type="checkbox" [(ngModel)]="s.active" aria-label="In use" /></label>
                    <button class="cmp-btn cmp-btn--sm cmp-btn--primary" (click)="saveSku(s)" [disabled]="busy() || !s.name.trim()">{{ s.id ? 'Save' : 'Add' }}</button>
                  </div>
                  <div class="price-grid" *ngIf="s.open">
                    <span class="pg-h">Plan</span><span class="pg-h r" *ngFor="let cur of currencies">{{ cur }} list price</span>
                    <ng-container *ngFor="let p of plans">
                      <span class="pg-plan">{{ p.label }}</span>
                      <input class="cmp-input r" *ngFor="let cur of currencies" type="number" min="0" step="any" [(ngModel)]="s.prices[p.value][cur].price" placeholder="not sold" [attr.aria-label]="cur + ' ' + p.label + ' list price of ' + s.name" />
                    </ng-container>
                    <p class="pg-note">The list price of one unit, as Orbit has it for each plan. Leave a plan blank if the SKU is not sold on it. Save the SKU to keep the prices.</p>
                  </div>
                </ng-container>
              </div>
              <div class="fam-foot"><button class="cmp-btn cmp-btn--ghost cmp-btn--sm" (click)="newSku(fam.id)">+ Add SKU to {{ fam.name }}</button></div>
            </div>

            <div class="fam-add">
              <input class="cmp-input name-in" [(ngModel)]="newFamily[c.id]" maxlength="200" placeholder="New family in {{ c.name }}" (keyup.enter)="addFamily(c)" />
              <button class="cmp-btn cmp-btn--sm" (click)="addFamily(c)" [disabled]="busy() || !(newFamily[c.id] || '').trim()">Add family</button>
            </div>
          </div>
        </div>
      </section>
    </div>
  `,
  styles: [`
    .page { padding: 4px 4px 28px; max-width: 1200px; margin: 0 auto; zoom: 0.8; }
    .title { margin: 4px 0 0; font-size: 22px; font-weight: 800; letter-spacing: -0.02em; }
    .subtitle { margin: 3px 0 14px; color: var(--c-muted); }
    .top { display: grid; grid-template-columns: repeat(auto-fit, minmax(420px, 1fr)); gap: 14px; margin-bottom: 14px; }
    .box { padding: 16px 18px; display: flex; flex-direction: column; }
    .top .box { height: 330px; }
    .catalogue { height: 640px; }
    .scroll { flex: 1; min-height: 0; overflow-y: auto; padding-right: 6px; }
    .sec { margin: 0 0 4px; font-size: 14px; font-weight: 800; }
    .hint { color: var(--c-muted); margin: 0 0 10px; font-size: 12px; }
    .line { display: flex; align-items: center; gap: 12px; padding: 8px 0; border-top: 1px solid var(--c-line-2); flex-wrap: wrap; }
    .line:first-child { border-top: 0; }
    .line-name { width: 120px; }
    .rate { display: flex; align-items: center; gap: 5px; } .rate .cmp-input { width: 90px; }
    .chk { display: flex; align-items: center; gap: 6px; font-size: 12.5px; color: var(--c-ink-2); white-space: nowrap; }
    .chk.c { justify-content: center; }
    .fx { padding: 9px 0; border-top: 1px solid var(--c-line-2); } .fx:first-child { border-top: 0; }
    .fx-top { display: flex; align-items: baseline; gap: 12px; flex-wrap: wrap; }
    .fx-now { font-weight: 700; } .fx-none { color: var(--c-warn); }
    .fx-src { font-size: 12px; color: var(--c-muted); }
    .fx-edit { display: flex; gap: 8px; align-items: center; margin-top: 6px; flex-wrap: wrap; } .fx-in { width: 160px; }
    .foot { display: flex; align-items: center; gap: 10px; border-top: 1px solid var(--c-line-2); padding-top: 10px; margin-top: 6px; }
    .foot .hint { margin: 0; }
    .cat-top { display: flex; justify-content: space-between; align-items: flex-start; gap: 16px; flex-wrap: wrap; }
    .cat-top .hint { max-width: 640px; }
    .sample-note { margin: 0 0 10px; max-width: 640px; padding: 8px 12px; border-radius: 9px; font-size: 12.5px; background: #fff7e6; border: 1px solid #f5d9a8; color: #92400e; }
    .add-inline { display: flex; gap: 8px; align-items: center; }
    .add-inline .cmp-input { width: 220px; }
    .cat-scroll { border-top: 1px solid var(--c-line-2); padding-top: 12px; }
    .cat { border: 1px solid var(--c-line-2); border-radius: 12px; padding: 12px 14px; margin-bottom: 14px; }
    .cat-head, .fam-head, .fam-add { display: flex; align-items: center; gap: 10px; flex-wrap: wrap; }
    .cat-head .cmp-input { font-weight: 800; }
    .name-in { flex: 1; min-width: 200px; max-width: 420px; }
    .tag { width: 64px; font-size: 10.5px; font-weight: 800; letter-spacing: .06em; text-transform: uppercase; color: var(--c-brand); }
    .tag--fam { color: var(--c-muted); }
    .fam { margin: 12px 0 0 10px; padding: 10px 0 0 14px; border-left: 2px solid var(--c-line); }
    .fam-add { margin: 12px 0 0 10px; padding-left: 14px; }
    .fam-foot { margin-top: 8px; }
    .tbl-wrap { margin-top: 10px; overflow-x: auto; padding-bottom: 4px; }
    .sku-grid { display: grid; gap: 8px; align-items: center; min-width: 1040px;
      grid-template-columns: minmax(240px, 2fr) 110px 190px 80px minmax(200px, 1.2fr) 56px 64px; min-width: 960px; }
    .price-sum { text-align: left; font: inherit; font-size: 12px; color: var(--c-text, inherit); background: var(--c-surface-2, transparent); border: 1px solid var(--c-line-2); border-radius: 8px; padding: 6px 9px; cursor: pointer; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
    .price-grid { display: grid; grid-template-columns: 120px repeat(4, minmax(90px, 140px)); gap: 6px 8px; align-items: center; margin: 4px 0 10px 12px; padding: 10px 12px; border: 1px dashed var(--c-line-2); border-radius: 10px; }
    .pg-h { font-size: 10.5px; font-weight: 800; letter-spacing: .04em; text-transform: uppercase; color: var(--c-muted); }
    .pg-plan { font-size: 12.5px; font-weight: 600; }
    .pg-note { grid-column: 1 / -1; margin: 4px 0 0; font-size: 11.5px; color: var(--c-muted); }
    .sku-h { font-size: 10.5px; font-weight: 800; letter-spacing: .04em; text-transform: uppercase; color: var(--c-muted); padding: 0 0 6px; }
    .sku-r { padding: 4px 0; border-top: 1px solid var(--c-line-2); }
    .sku-h .r, .sku-r .r { text-align: right; }
    .sku-r .cmp-input, .sku-r .cmp-select { min-width: 0; width: 100%; }
  `]
})
export class ContractSettingsPageComponent implements OnInit {
  private api = inject(ContractApiService);
  private toast = inject(ToastService);
  private destroyRef = inject(DestroyRef);
  private cdr = inject(ChangeDetectorRef);
  private rbac = inject(RbacService);

  readonly currencies = CURRENCIES;
  readonly dealTypes = signal<DealType[]>([]);
  readonly categories = signal<ProductCategory[]>([]);
  readonly skuDrafts = signal<Record<string, SkuDraft[] | undefined>>({});
  readonly schedules = PRODUCT_SCHEDULES;
  readonly plans = SUBSCRIPTION_PLANS;
  readonly busy = signal(false);
  readonly rates = signal<FxRate[]>([]);
  fxDraft: Record<string, number | null> = {};

  readonly canManage = () => this.rbac.can('contract.manage');
  readonly otherRates = () => this.rates().filter(r => r.currency !== 'INR');

  newCategory = '';
  newFamily: Record<string, string> = {};

  ngOnInit(): void { this.load(); this.loadRates(); }

  private load(): void {
    this.api.catalog().pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: r => {
        // Copies, so editing a field does not change the saved state until Save is pressed.
        this.dealTypes.set(r.data.dealTypes.map(t => ({ ...t })));
        this.categories.set(r.data.categories.map(c => ({ ...c, families: c.families.map(f => ({ ...f, skus: [] })) })));
        const drafts: Record<string, SkuDraft[]> = {};
        for (const c of r.data.categories) for (const f of c.families) drafts[f.id] = f.skus.map(s => this.toDraft(s));
        this.skuDrafts.set(drafts);
        this.cdr.markForCheck();
      },
      error: err => this.toast.error(err, 'Could not load the settings')
    });
  }

  private loadRates(): void {
    this.api.fxRates().pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: r => { this.rates.set(r.data); this.cdr.markForCheck(); },
      error: err => this.toast.error(err, 'Could not load the exchange rates')
    });
  }

  setRate(currency: ContractCurrency): void {
    const v = Number(this.fxDraft[currency]);
    if (!v || v <= 0) return;
    this.run(this.api.setFxRate(currency, v), `${currency} rate saved`, () => { this.fxDraft[currency] = null; this.loadRates(); });
  }

  useAutomatic(currency: ContractCurrency): void {
    this.run(this.api.useAutomaticFxRate(currency), `${currency} is automatic again`, () => this.loadRates());
  }

  refreshRates(): void {
    this.run(this.api.refreshFxRates(), 'Rates refreshed', () => this.loadRates());
  }

  private blankPrices(): Record<SubscriptionPlan, Record<ContractCurrency, PriceDraft>> {
    const row = (): Record<ContractCurrency, PriceDraft> => ({ INR: { price: null }, USD: { price: null }, AED: { price: null }, GBP: { price: null } });
    return { M12: row(), M24: row(), M36: row(), FLEX: row(), ONE_TIME: row() };
  }

  private toDraft(s: Sku): SkuDraft {
    const prices = this.blankPrices();
    for (const p of s.prices) prices[p.plan][p.currency] = { price: p.unitPrice };
    return { id: s.id, familyId: s.familyId, code: s.code ?? '', name: s.name, unit: s.unit ?? '', active: s.active, schedule: s.schedule,
      partnerDiscount: s.partnerDiscount, prices, open: false };
  }

  /** "INR · 12 Months 3,240 · Flex 325", or a prompt when no price is set yet. */
  priceSummary(s: SkuDraft): string {
    const parts: string[] = [];
    for (const cur of this.currencies) {
      const set = this.plans.filter(p => this.filled(s.prices[p.value][cur].price)).map(p => `${p.label} ${Number(s.prices[p.value][cur].price).toLocaleString('en-IN')}`);
      if (set.length) parts.push(`${cur} · ${set.join(' · ')}`);
    }
    return parts.length ? parts.join('  |  ') : 'No prices yet: set them';
  }

  private filled(v: number | null | undefined): boolean {
    return v !== null && v !== undefined && `${v}` !== '';
  }

  // ─── Deal types ────────────────────────────────────────────────────────────

  saveType(t: DealType): void {
    this.run(this.api.updateDealType(t.code, Number(t.partnerDiscount), t.active), `${t.label} discount saved`);
  }

  // ─── Categories and families ───────────────────────────────────────────────

  addCategory(): void {
    const name = this.newCategory.trim();
    if (!name) return;
    this.run(this.api.saveCategory(null, name, true), 'Category added', () => { this.newCategory = ''; this.load(); });
  }

  saveCategory(c: ProductCategory): void {
    this.run(this.api.saveCategory(c.id, c.name.trim(), c.active), 'Category saved');
  }

  addFamily(c: ProductCategory): void {
    const name = (this.newFamily[c.id] ?? '').trim();
    if (!name) return;
    this.run(this.api.saveFamily(null, c.id, name, true), 'Family added', () => { this.newFamily[c.id] = ''; this.load(); });
  }

  saveFamily(f: ProductFamily): void {
    this.run(this.api.saveFamily(f.id, f.categoryId, f.name.trim(), f.active), 'Family saved');
  }

  // ─── SKUs ──────────────────────────────────────────────────────────────────

  newSku(familyId: string): void {
    const drafts = { ...this.skuDrafts() };
    drafts[familyId] = [...(drafts[familyId] ?? []), { id: null, familyId, code: '', name: '', unit: '', active: true, schedule: 'LICENCE', partnerDiscount: true, prices: this.blankPrices(), open: true }];
    this.skuDrafts.set(drafts);
  }

  saveSku(s: SkuDraft): void {
    const prices: SkuPrice[] = [];
    for (const p of this.plans) {
      for (const cur of this.currencies) {
        const v = s.prices[p.value][cur].price;
        if (this.filled(v)) prices.push({ currency: cur, plan: p.value, unitPrice: Number(v) });
      }
    }
    this.run(this.api.saveSku(s.id, {
      familyId: s.familyId, code: s.code.trim() || null, name: s.name.trim(), unit: s.unit.trim() || null, active: s.active,
      schedule: s.schedule, partnerDiscount: s.partnerDiscount, prices
    }), s.id ? 'SKU saved' : 'SKU added', () => this.load());
  }

  private run(call: import('rxjs').Observable<unknown>, message: string, after?: () => void): void {
    this.busy.set(true);
    call.pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: () => { this.busy.set(false); this.toast.success(message); after?.(); this.cdr.markForCheck(); },
      error: err => { this.busy.set(false); this.toast.error(err, 'That did not work'); this.cdr.markForCheck(); }
    });
  }
}
