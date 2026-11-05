import { ChangeDetectionStrategy, Component, DestroyRef, OnInit, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { RouterModule } from '@angular/router';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { ContractApiService } from '../../core/services/api/contract-api.service';
import { ToastService } from '../../core/services/toast.service';
import { ContractCatalog, ContractProduct, DealType } from './models/contract.model';

/** Incentive rate per deal type and the product catalogue that orders are built from. */
@Component({
  selector: 'crm-contract-settings-page',
  standalone: true,
  imports: [CommonModule, FormsModule, RouterModule],
  changeDetection: ChangeDetectionStrategy.OnPush,
  styleUrls: ['../campaigns/ui/campaign-theme.css'],
  template: `
    <div class="page">
      <a class="back" routerLink="/contracts">← Contracts</a>
      <h1 class="title">Products &amp; incentive rates</h1>
      <p class="subtitle">Changing a rate applies to contracts made or edited afterwards. Contracts already out keep the rate they were made with.</p>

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
        <h2 class="sec">Products</h2>
        <p class="hint" *ngIf="!products().length">No products yet. Add the products your orders are based on.</p>
        <div class="row" *ngFor="let p of products()">
          <input class="cmp-input name-in" [(ngModel)]="p.name" maxlength="200" />
          <label class="chk"><input type="checkbox" [(ngModel)]="p.active" /> In use</label>
          <button class="cmp-btn cmp-btn--sm" (click)="saveProduct(p)" [disabled]="busy() || !p.name.trim()">Save</button>
        </div>
        <div class="row add">
          <input class="cmp-input name-in" [(ngModel)]="newName" maxlength="200" placeholder="New product name" (keyup.enter)="addProduct()" id="new-product" />
          <button class="cmp-btn cmp-btn--primary cmp-btn--sm" (click)="addProduct()" [disabled]="busy() || !newName.trim()" id="add-product">Add product</button>
        </div>
      </section>
    </div>
  `,
  styles: [`
    .page { padding: 18px 22px 60px; max-width: 760px; margin: 0 auto; }
    .back { font-size: 12px; color: var(--c-muted); text-decoration: none; }
    .title { margin: 4px 0 0; font-size: 22px; font-weight: 800; letter-spacing: -0.02em; }
    .subtitle { margin: 3px 0 14px; color: var(--c-muted); }
    .block { padding: 16px 18px; margin-bottom: 14px; }
    .sec { margin: 0 0 12px; font-size: 14px; font-weight: 800; }
    .hint { color: var(--c-muted); margin: 0 0 10px; }
    .row { display: flex; align-items: center; gap: 12px; padding: 6px 0; flex-wrap: wrap; }
    .name { width: 110px; }
    .name-in { flex: 1; min-width: 200px; }
    .rate { display: flex; align-items: center; gap: 5px; } .rate .cmp-input { width: 90px; }
    .chk { display: flex; align-items: center; gap: 6px; font-size: 12.5px; color: var(--c-ink-2); }
    .add { border-top: 1px solid var(--c-line-2); margin-top: 8px; padding-top: 12px; }
  `]
})
export class ContractSettingsPageComponent implements OnInit {
  private api = inject(ContractApiService);
  private toast = inject(ToastService);
  private destroyRef = inject(DestroyRef);

  readonly dealTypes = signal<DealType[]>([]);
  readonly products = signal<ContractProduct[]>([]);
  readonly busy = signal(false);
  newName = '';

  ngOnInit(): void {
    this.api.catalog().pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: r => this.apply(r.data),
      error: err => this.toast.error(err, 'Could not load the settings')
    });
  }

  private apply(c: ContractCatalog): void {
    // Copies, so editing a field does not change the saved state until Save is pressed.
    this.dealTypes.set(c.dealTypes.map(t => ({ ...t })));
    this.products.set(c.products.map(p => ({ ...p })));
  }

  saveType(t: DealType): void {
    this.busy.set(true);
    this.api.updateDealType(t.code, Number(t.incentiveRate), t.active).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: () => { this.busy.set(false); this.toast.success(`${t.label} rate saved`); },
      error: err => { this.busy.set(false); this.toast.error(err, 'Could not save the rate'); }
    });
  }

  saveProduct(p: ContractProduct): void {
    this.busy.set(true);
    this.api.updateProduct(p.id, p.name.trim(), p.active).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: () => { this.busy.set(false); this.toast.success('Product saved'); },
      error: err => { this.busy.set(false); this.toast.error(err, 'Could not save the product'); }
    });
  }

  addProduct(): void {
    const name = this.newName.trim();
    if (!name) return;
    this.busy.set(true);
    this.api.createProduct(name).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: r => { this.busy.set(false); this.newName = ''; this.products.update(l => [...l, { ...r.data }]); this.toast.success('Product added'); },
      error: err => { this.busy.set(false); this.toast.error(err, 'Could not add the product'); }
    });
  }
}
