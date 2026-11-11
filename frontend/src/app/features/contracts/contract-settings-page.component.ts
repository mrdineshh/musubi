import { ChangeDetectionStrategy, ChangeDetectorRef, Component, DestroyRef, OnInit, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { RouterModule } from '@angular/router';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { ContractApiService } from '../../core/services/api/contract-api.service';
import { ToastService } from '../../core/services/toast.service';
import { ContractsSubnavComponent } from './components/contracts-subnav.component';
import { CURRENCIES, ContractCurrency, DealType, ProductCategory, ProductFamily, Sku } from './models/contract.model';

interface PriceDraft { price: number | null; cost: number | null; }

interface SkuDraft {
  id: string | null;
  familyId: string;
  code: string;
  name: string;
  unit: string;
  active: boolean;
  prices: Record<ContractCurrency, PriceDraft>;
}

/** Incentive rate per deal type and the product catalogue (category > family > SKU) that orders are built from. */
@Component({
  selector: 'crm-contract-settings-page',
  standalone: true,
  imports: [CommonModule, FormsModule, RouterModule, ContractsSubnavComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  styleUrls: ['../campaigns/ui/campaign-theme.css'],
  template: `
    <div class="page">
      <h1 class="title">Products &amp; incentive rates</h1>
      <p class="subtitle">Changing a rate or a price applies to contracts made or edited afterwards. Contracts already out keep the values they were made with.</p>
      <ctr-subnav />

      <section class="cmp-card block">
        <h2 class="sec">Deal types and sales incentive</h2>
        <div class="row" *ngFor="let t of dealTypes()">
          <strong class="name">{{ t.label }}</strong>
          <label class="rate"><input class="cmp-input" type="number" min="0" max="100" step="any" [(ngModel)]="t.incentiveRate" [id]="'rate-' + t.code" /><span>%</span></label>
          <label class="chk"><input type="checkbox" [(ngModel)]="t.active" /> In use</label>
          <button class="cmp-btn cmp-btn--sm" (click)="saveType(t)" [disabled]="busy()" [id]="'save-rate-' + t.code">Save</button>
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
              <div class="prices">
                <div class="price" *ngFor="let cur of currencies">
                  <span class="cur">{{ cur }}</span>
                  <input class="cmp-input" type="number" min="0" step="any" [(ngModel)]="s.prices[cur].price" placeholder="Price" [attr.aria-label]="cur + ' price'" />
                  <input *ngIf="canSeeCosts()" class="cmp-input" type="number" min="0" step="any" [(ngModel)]="s.prices[cur].cost" placeholder="Cost" [attr.aria-label]="cur + ' cost'" />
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
        <p class="hint" *ngIf="!canSeeCosts()">Costs are visible only to people who approve or manage contracts.</p>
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
    .cur { font-size: 11px; font-weight: 800; color: var(--c-muted); }
  `]
})
export class ContractSettingsPageComponent implements OnInit {
  private api = inject(ContractApiService);
  private toast = inject(ToastService);
  private destroyRef = inject(DestroyRef);
  private cdr = inject(ChangeDetectorRef);

  readonly currencies = CURRENCIES;
  readonly dealTypes = signal<DealType[]>([]);
  readonly categories = signal<ProductCategory[]>([]);
  readonly skuDrafts = signal<Record<string, SkuDraft[] | undefined>>({});
  readonly canSeeCosts = signal(false);
  readonly busy = signal(false);

  newCategory = '';
  newFamily: Record<string, string> = {};

  ngOnInit(): void { this.load(); }

  private load(): void {
    this.api.catalog().pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: r => {
        // Copies, so editing a field does not change the saved state until Save is pressed.
        this.dealTypes.set(r.data.dealTypes.map(t => ({ ...t })));
        this.categories.set(r.data.categories.map(c => ({ ...c, families: c.families.map(f => ({ ...f, skus: [] })) })));
        const drafts: Record<string, SkuDraft[]> = {};
        for (const c of r.data.categories) for (const f of c.families) drafts[f.id] = f.skus.map(s => this.toDraft(s));
        this.skuDrafts.set(drafts);
        this.canSeeCosts.set(r.data.canSeeCosts);
        this.cdr.markForCheck();
      },
      error: err => this.toast.error(err, 'Could not load the settings')
    });
  }

  private blankPrices(): Record<ContractCurrency, PriceDraft> {
    return { INR: { price: null, cost: null }, USD: { price: null, cost: null }, AED: { price: null, cost: null }, GBP: { price: null, cost: null } };
  }

  private toDraft(s: Sku): SkuDraft {
    const prices = this.blankPrices();
    for (const p of s.prices) prices[p.currency] = { price: p.unitPrice, cost: p.unitCost };
    return { id: s.id, familyId: s.familyId, code: s.code, name: s.name, unit: s.unit ?? '', active: s.active, prices };
  }

  // ─── Deal types ────────────────────────────────────────────────────────────

  saveType(t: DealType): void {
    this.run(this.api.updateDealType(t.code, Number(t.incentiveRate), t.active), `${t.label} rate saved`);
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
    drafts[familyId] = [...(drafts[familyId] ?? []), { id: null, familyId, code: '', name: '', unit: '', active: true, prices: this.blankPrices() }];
    this.skuDrafts.set(drafts);
  }

  saveSku(s: SkuDraft): void {
    const prices = this.currencies
      .filter(cur => s.prices[cur].price !== null && s.prices[cur].price !== undefined && `${s.prices[cur].price}` !== '')
      .map(cur => ({ currency: cur, unitPrice: Number(s.prices[cur].price), unitCost: s.prices[cur].cost === null || `${s.prices[cur].cost}` === '' ? null : Number(s.prices[cur].cost) }));
    this.run(this.api.saveSku(s.id, {
      familyId: s.familyId, code: s.code.trim(), name: s.name.trim(), unit: s.unit.trim() || null, active: s.active, prices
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
