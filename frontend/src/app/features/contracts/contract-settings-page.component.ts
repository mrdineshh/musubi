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
import { CURRENCIES, ContractCurrency, DealType, FxRate, PricePeriod, ProductCategory, ProductFamily, Sku } from './models/contract.model';

interface PriceDraft { price: number | null; }

interface SkuDraft {
  id: string | null;
  familyId: string;
  code: string;
  name: string;
  unit: string;
  active: boolean;
  pricePeriod: PricePeriod;
  partnerDiscount: boolean;
  prices: Record<ContractCurrency, PriceDraft>;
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

      <section class="cmp-card block">
        <h2 class="sec">Deal types and partner discount</h2>
        <p class="hint">The percentage a deal type takes off the list price, which gives the partner price on an order. It applies to the products marked "partner discount applies".</p>
        <div class="row" *ngFor="let t of dealTypes()">
          <strong class="name">{{ t.label }}</strong>
          <label class="rate"><input class="cmp-input" type="number" min="0" max="100" step="any" [(ngModel)]="t.partnerDiscount" [id]="'rate-' + t.code" /><span>%</span></label>
          <label class="chk"><input type="checkbox" [(ngModel)]="t.active" /> In use</label>
          <button class="cmp-btn cmp-btn--sm" (click)="saveType(t)" [disabled]="busy()" [id]="'save-rate-' + t.code">Save</button>
        </div>
      </section>

      <section class="cmp-card block" id="exchange-rates">
        <h2 class="sec">Exchange rates to INR</h2>
        <p class="hint">The dashboard shows everything in INR. Rates refresh by themselves once a day. A rate you set by hand is kept until you switch it back to automatic. A contract keeps the rate of the day it was completed.</p>
        <div class="row" *ngFor="let r of otherRates()">
          <strong class="name">{{ r.currency }}</strong>
          <span class="fx-now" *ngIf="r.rateToInr !== null">1 {{ r.currency }} = {{ r.rateToInr }} INR</span>
          <span class="fx-now fx-none" *ngIf="r.rateToInr === null">No rate yet</span>
          <span class="fx-src" *ngIf="r.source">{{ r.source === 'MANUAL' ? 'Set by hand' : 'Automatic' }}<ng-container *ngIf="r.updatedAt"> · {{ r.updatedAt | crmDate: 'datetime' }}</ng-container></span>
          <ng-container *ngIf="canManage()">
            <input class="cmp-input fx-in" type="number" min="0" step="any" [(ngModel)]="fxDraft[r.currency]" placeholder="INR per 1 {{ r.currency }}" [attr.aria-label]="r.currency + ' rate'" />
            <button class="cmp-btn cmp-btn--sm" (click)="setRate(r.currency)" [disabled]="busy() || !fxDraft[r.currency]" [id]="'fx-set-' + r.currency">Set rate</button>
            <button class="cmp-btn cmp-btn--ghost cmp-btn--sm" (click)="useAutomatic(r.currency)" [disabled]="busy() || r.source === 'AUTO'" [id]="'fx-auto-' + r.currency">Use automatic</button>
          </ng-container>
        </div>
        <div class="row add" *ngIf="canManage()">
          <button class="cmp-btn cmp-btn--sm" (click)="refreshRates()" [disabled]="busy()" id="fx-refresh">Refresh now</button>
          <span class="hint">Fetches today's rates for every currency that is not set by hand.</span>
        </div>
      </section>

      <section class="cmp-card block">
        <h2 class="sec">Product catalogue</h2>
        <p class="hint" *ngIf="!categories().length">The catalogue is empty. Start with a category (for example Google Workspace), then add a family and its SKUs.</p>

        <div class="cat" *ngFor="let c of categories()">
          <div class="row cat-head">
            <input class="cmp-input name-in" [(ngModel)]="c.name" maxlength="200" aria-label="Category name" />
            <label class="chk"><input type="checkbox" [(ngModel)]="c.active" /> In use</label>
            <button class="cmp-btn cmp-btn--sm" (click)="saveCategory(c)" [disabled]="busy() || !c.name.trim()">Save category</button>
          </div>

          <div class="fam" *ngFor="let fam of c.families">
            <div class="row">
              <input class="cmp-input name-in" [(ngModel)]="fam.name" maxlength="200" aria-label="Family name" />
              <label class="chk"><input type="checkbox" [(ngModel)]="fam.active" /> In use</label>
              <button class="cmp-btn cmp-btn--sm" (click)="saveFamily(fam)" [disabled]="busy() || !fam.name.trim()">Save family</button>
            </div>

            <div class="sku" *ngFor="let s of skuDrafts()[fam.id] ?? []">
              <div class="sku-top">
                <input class="cmp-input code" [(ngModel)]="s.code" maxlength="80" placeholder="SKU code" aria-label="SKU code" />
                <input class="cmp-input sku-name" [(ngModel)]="s.name" maxlength="255" placeholder="SKU name" aria-label="SKU name" />
                <input class="cmp-input unit" [(ngModel)]="s.unit" maxlength="40" placeholder="Unit (user/yr)" aria-label="Unit" />
                <label class="chk"><input type="checkbox" [(ngModel)]="s.active" /> In use</label>
              </div>
              <div class="sku-top sku-terms">
                <label class="chk-col"><span class="cur">The prices below are</span>
                  <select class="cmp-select" [(ngModel)]="s.pricePeriod" [attr.aria-label]="'What the price of ' + s.name + ' covers'">
                    <option *ngFor="let p of pricePeriods" [value]="p.value">{{ p.label }}</option>
                  </select>
                </label>
                <label class="chk"><input type="checkbox" [(ngModel)]="s.partnerDiscount" /> Partner discount applies</label>
              </div>
              <div class="prices">
                <div class="price" *ngFor="let cur of currencies">
                  <span class="cur">{{ cur }}</span>
                  <input class="cmp-input" type="number" min="0" step="any" [(ngModel)]="s.prices[cur].price" placeholder="List price" [attr.aria-label]="cur + ' list price'" />
                </div>
                <button class="cmp-btn cmp-btn--sm cmp-btn--primary" (click)="saveSku(s)" [disabled]="busy() || !s.code.trim() || !s.name.trim()">{{ s.id ? 'Save SKU' : 'Add SKU' }}</button>
              </div>
            </div>
            <button class="cmp-btn cmp-btn--ghost cmp-btn--sm" (click)="newSku(fam.id)">+ Add SKU to {{ fam.name }}</button>
          </div>

          <div class="row add">
            <input class="cmp-input name-in" [(ngModel)]="newFamily[c.id]" maxlength="200" placeholder="New family in {{ c.name }}" (keyup.enter)="addFamily(c)" />
            <button class="cmp-btn cmp-btn--sm" (click)="addFamily(c)" [disabled]="busy() || !(newFamily[c.id] || '').trim()">Add family</button>
          </div>
        </div>

        <div class="row add">
          <input class="cmp-input name-in" [(ngModel)]="newCategory" maxlength="200" placeholder="New category name" (keyup.enter)="addCategory()" id="new-category" />
          <button class="cmp-btn cmp-btn--primary cmp-btn--sm" (click)="addCategory()" [disabled]="busy() || !newCategory.trim()" id="add-category">Add category</button>
        </div>
        <p class="hint">Prices are the list price of one unit for the period chosen above. What a product costs Econz is worked out on each order: list price, less the partner discount, less the Google discount.</p>
      </section>
    </div>
  `,
  styles: [`
    .page { padding: 18px 22px 60px; max-width: 980px; margin: 0 auto; }
    .back { font-size: 12px; color: var(--c-muted); text-decoration: none; }
    .title { margin: 4px 0 0; font-size: 22px; font-weight: 800; letter-spacing: -0.02em; }
    .subtitle { margin: 3px 0 14px; color: var(--c-muted); }
    .block { padding: 16px 18px; margin-bottom: 14px; }
    .sec { margin: 0 0 12px; font-size: 14px; font-weight: 800; }
    .hint { color: var(--c-muted); margin: 0 0 10px; font-size: 12px; }
    .row { display: flex; align-items: center; gap: 12px; padding: 6px 0; flex-wrap: wrap; }
    .name { width: 110px; }
    .name-in { flex: 1; min-width: 200px; }
    .rate { display: flex; align-items: center; gap: 5px; } .rate .cmp-input { width: 90px; }
    .chk { display: flex; align-items: center; gap: 6px; font-size: 12.5px; color: var(--c-ink-2); }
    .add { border-top: 1px solid var(--c-line-2); margin-top: 8px; padding-top: 12px; }
    .cat { border: 1px solid var(--c-line-2); border-radius: 12px; padding: 10px 12px; margin-bottom: 12px; }
    .cat-head .cmp-input { font-weight: 700; }
    .fam { margin: 8px 0 0 14px; padding-left: 12px; border-left: 2px solid var(--c-line); }
    .sku { margin: 8px 0; padding: 10px; background: var(--c-surface-2); border-radius: 10px; }
    .sku-top { display: flex; gap: 8px; align-items: center; flex-wrap: wrap; margin-bottom: 8px; }
    .code { width: 130px; } .sku-name { flex: 1; min-width: 180px; } .unit { width: 130px; }
    .prices { display: flex; gap: 10px; align-items: flex-end; flex-wrap: wrap; }
    .price { display: flex; flex-direction: column; gap: 3px; width: 112px; }
    .sku-terms { align-items: flex-end; } .chk-col { display: flex; flex-direction: column; gap: 3px; min-width: 190px; }
    .cur { font-size: 11px; font-weight: 800; color: var(--c-muted); }
    .fx-now { min-width: 190px; font-weight: 700; } .fx-none { color: var(--c-warn); }
    .fx-src { font-size: 12px; color: var(--c-muted); min-width: 190px; } .fx-in { width: 150px; }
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
  readonly pricePeriods: { value: PricePeriod; label: string }[] = [
    { value: 'YEAR', label: 'per unit per year' }, { value: 'MONTH', label: 'per unit per month' }, { value: 'ONE_TIME', label: 'a one-time price' }
  ];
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

  private blankPrices(): Record<ContractCurrency, PriceDraft> {
    return { INR: { price: null }, USD: { price: null }, AED: { price: null }, GBP: { price: null } };
  }

  private toDraft(s: Sku): SkuDraft {
    const prices = this.blankPrices();
    for (const p of s.prices) prices[p.currency] = { price: p.unitPrice };
    return { id: s.id, familyId: s.familyId, code: s.code, name: s.name, unit: s.unit ?? '', active: s.active, pricePeriod: s.pricePeriod, partnerDiscount: s.partnerDiscount, prices };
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
    drafts[familyId] = [...(drafts[familyId] ?? []), { id: null, familyId, code: '', name: '', unit: '', active: true, pricePeriod: 'YEAR', partnerDiscount: true, prices: this.blankPrices() }];
    this.skuDrafts.set(drafts);
  }

  saveSku(s: SkuDraft): void {
    const prices = this.currencies
      .filter(cur => s.prices[cur].price !== null && s.prices[cur].price !== undefined && `${s.prices[cur].price}` !== '')
      .map(cur => ({ currency: cur, unitPrice: Number(s.prices[cur].price) }));
    this.run(this.api.saveSku(s.id, {
      familyId: s.familyId, code: s.code.trim(), name: s.name.trim(), unit: s.unit.trim() || null, active: s.active,
      pricePeriod: s.pricePeriod, partnerDiscount: s.partnerDiscount, prices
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
