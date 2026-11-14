import { ChangeDetectionStrategy, ChangeDetectorRef, Component, DestroyRef, OnInit, computed, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router, RouterModule } from '@angular/router';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { Observable } from 'rxjs';
import { ContractApiService } from '../../core/services/api/contract-api.service';
import { ToastService } from '../../core/services/toast.service';
import { RbacService } from '../../core/auth/rbac.service';
import { CrmDatePipe } from '../../shared/pipes/crm-date.pipe';
import { formatIndianNumber } from '../../shared/utils/currency.utils';
import { ContractsSubnavComponent } from './components/contracts-subnav.component';
import {
  CURRENCIES, ContractCurrency, DealType, FxRate, PRODUCT_SCHEDULES, ProductCategory, ProductFamily, ProductSchedule,
  SUBSCRIPTION_PLANS, Sku, SkuPrice, SubscriptionPlan
} from './models/contract.model';

type Tab = 'catalogue' | 'deal-types' | 'rates';
type PriceGrid = Record<SubscriptionPlan, Record<ContractCurrency, string>>;

interface SkuEdit {
  id: string | null;
  familyId: string;
  name: string;
  code: string;
  schedule: ProductSchedule;
  partnerDiscount: boolean;
  active: boolean;
  prices: PriceGrid;
}

interface CategoryEdit { id: string | null; name: string; active: boolean; annexureText: string; }
interface FamilyEdit { id: string | null; categoryId: string; name: string; active: boolean; }

/**
 * Contracts > Products & rates. The catalogue is browsed as cards: categories, then their families, then the SKUs of a
 * family in a table. A SKU is edited in a side panel with its list price for each plan and currency. Deal types and
 * exchange rates have their own tabs.
 */
@Component({
  selector: 'crm-contract-settings-page',
  standalone: true,
  imports: [CommonModule, FormsModule, RouterModule, CrmDatePipe, ContractsSubnavComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  styleUrls: ['../campaigns/ui/campaign-theme.css'],
  template: `
    <div class="page">
      <ctr-subnav />
      <header class="head">
        <div>
          <h1 class="title">Products &amp; rates</h1>
          <p class="subtitle">The catalogue orders are built from, the partner discount per deal type, and exchange rates.
            Changes apply to contracts made or edited afterwards; contracts already out keep their values.</p>
        </div>
      </header>

      <nav class="tabs" role="tablist" aria-label="Products and rates">
        <button type="button" role="tab" [class.on]="tab() === 'catalogue'" [attr.aria-selected]="tab() === 'catalogue'" (click)="setTab('catalogue')" id="pr-tab-catalogue">Product catalogue</button>
        <button type="button" role="tab" [class.on]="tab() === 'deal-types'" [attr.aria-selected]="tab() === 'deal-types'" (click)="setTab('deal-types')" id="pr-tab-deal-types">Deal types</button>
        <button type="button" role="tab" [class.on]="tab() === 'rates'" [attr.aria-selected]="tab() === 'rates'" (click)="setTab('rates')" id="pr-tab-rates">Exchange rates</button>
      </nav>

      <!-- ═══ Catalogue ═══ -->
      <section *ngIf="tab() === 'catalogue'">
        <p class="sample" id="sample-prices-note"><strong>Sample prices.</strong> The list prices here are examples so orders can be tried out; they are not Econz's real prices. Replace them before go-live.</p>

        <div class="crumbs" aria-label="Where you are">
          <button type="button" class="crumb" (click)="openCategory(null)" [class.here]="!category()">Catalogue</button>
          <ng-container *ngIf="category() as c">
            <span class="sep" aria-hidden="true">›</span>
            <button type="button" class="crumb" (click)="openFamily(null)" [class.here]="!family()">{{ c.name }}</button>
          </ng-container>
          <ng-container *ngIf="family() as f">
            <span class="sep" aria-hidden="true">›</span>
            <span class="crumb here">{{ f.name }}</span>
          </ng-container>
        </div>

        <!-- level 1: categories -->
        <ng-container *ngIf="!category()">
          <div class="level-head">
            <div><h2 class="level-title">Categories</h2><p class="level-sub">{{ categories().length }} categories · {{ totalSkus() }} SKUs</p></div>
            <button class="cmp-btn cmp-btn--primary" *ngIf="canManage()" (click)="editCategory(null)" id="pr-new-category">+ New category</button>
          </div>
          <div class="cards">
            <button type="button" class="card cmp-card" *ngFor="let c of categories()" (click)="openCategory(c.id)" [class.off]="!c.active" [id]="'pr-category-' + c.id">
              <span class="avatar" aria-hidden="true">{{ initials(c.name) }}</span>
              <span class="card-name">{{ c.name }}</span>
              <span class="card-meta">{{ c.families.length }} {{ c.families.length === 1 ? 'family' : 'families' }} · {{ skuCount(c) }} SKUs</span>
              <span class="bar" aria-hidden="true"><span [style.width.%]="pricedPercent(c)"></span></span>
              <span class="card-foot">{{ pricedCount(c) }} of {{ skuCount(c) }} priced<span class="tag tag--off" *ngIf="!c.active">Not in use</span>
                <span class="tag" *ngIf="c.annexureText">Has annexures</span></span>
            </button>
            <p class="empty" *ngIf="!categories().length">No categories yet.</p>
          </div>
        </ng-container>

        <!-- level 2: families of a category -->
        <ng-container *ngIf="category() as c">
          <ng-container *ngIf="!family()">
            <div class="level-head">
              <div><h2 class="level-title">{{ c.name }} <span class="tag tag--off" *ngIf="!c.active">Not in use</span></h2>
                <p class="level-sub">{{ c.families.length }} {{ c.families.length === 1 ? 'family' : 'families' }} · {{ skuCount(c) }} SKUs ·
                  {{ c.annexureText ? 'adds annexures to order agreements' : 'no agreement annexures' }}</p></div>
              <div class="actions" *ngIf="canManage()">
                <button class="cmp-btn" (click)="editCategory(c)" id="pr-edit-category">Edit category</button>
                <button class="cmp-btn cmp-btn--primary" (click)="editFamily(null, c.id)" id="pr-new-family">+ New family</button>
              </div>
            </div>
            <div class="cards">
              <button type="button" class="card cmp-card" *ngFor="let f of c.families" (click)="openFamily(f.id)" [class.off]="!f.active" [id]="'pr-family-' + f.id">
                <span class="card-name">{{ f.name }}</span>
                <span class="card-meta">{{ f.skus.length }} SKUs<ng-container *ngIf="scheduleMix(f) as mix"> · {{ mix }}</ng-container></span>
                <span class="bar" aria-hidden="true"><span [style.width.%]="familyPricedPercent(f)"></span></span>
                <span class="card-foot">{{ familyPriced(f) }} of {{ f.skus.length }} priced<span class="tag tag--off" *ngIf="!f.active">Not in use</span></span>
              </button>
              <p class="empty" *ngIf="!c.families.length">No families in {{ c.name }} yet.</p>
            </div>
          </ng-container>

          <!-- level 3: SKUs of a family -->
          <ng-container *ngIf="family() as f">
            <div class="level-head">
              <div><h2 class="level-title">{{ f.name }} <span class="tag tag--off" *ngIf="!f.active">Not in use</span></h2>
                <p class="level-sub">{{ f.skus.length }} SKUs in {{ c.name }}</p></div>
              <div class="actions" *ngIf="canManage()">
                <button class="cmp-btn" (click)="editFamily(f, c.id)" id="pr-edit-family">Edit family</button>
                <button class="cmp-btn cmp-btn--primary" (click)="editSku(null, f.id)" id="pr-new-sku">+ New SKU</button>
              </div>
            </div>

            <div class="table-tools">
              <input class="cmp-input search" [(ngModel)]="skuSearch" placeholder="Search SKUs" aria-label="Search SKUs" id="pr-sku-search" />
              <select class="cmp-select" [(ngModel)]="scheduleFilter" aria-label="Filter by schedule">
                <option value="">All schedules</option>
                <option *ngFor="let s of schedules" [value]="s.value">{{ s.label }}</option>
              </select>
              <label class="chk"><input type="checkbox" [(ngModel)]="showRetired" /> Show SKUs not in use</label>
            </div>

            <div class="cmp-card table-card">
              <table class="tbl">
                <thead><tr>
                  <th>SKU</th><th>Schedule</th><th>Partner discount</th><th>List prices (INR)</th><th>Status</th><th class="r"></th>
                </tr></thead>
                <tbody>
                  <tr *ngFor="let s of visibleSkus(f)" (click)="editSku(s, f.id)" class="row" [id]="'pr-sku-' + s.id">
                    <td><div class="sku-name">{{ s.name }}</div><div class="sku-code" *ngIf="s.code">{{ s.code }}</div></td>
                    <td><span class="sched" [attr.data-s]="s.schedule">{{ scheduleLabel(s.schedule) }}</span></td>
                    <td>{{ s.partnerDiscount ? 'Applies' : 'No' }}</td>
                    <td>
                      <div class="price-chips" *ngIf="inrPrices(s).length; else noPrice">
                        <span class="pchip" *ngFor="let p of inrPrices(s)"><em>{{ planShort(p.plan) }}</em> ₹{{ fmt(p.unitPrice, 'INR') }}</span>
                      </div>
                      <ng-template #noPrice><span class="warn-text">No INR price</span></ng-template>
                      <div class="sku-code" *ngIf="otherCurrencies(s) as o">{{ o }}</div>
                    </td>
                    <td><span class="status" [class.status--off]="!s.active">{{ s.active ? 'In use' : 'Not in use' }}</span></td>
                    <td class="r"><button type="button" class="cmp-btn cmp-btn--sm" (click)="editSku(s, f.id); $event.stopPropagation()">{{ canManage() ? 'Edit' : 'View' }}</button></td>
                  </tr>
                  <tr *ngIf="!visibleSkus(f).length"><td colspan="6" class="empty-row">No SKUs match.</td></tr>
                </tbody>
              </table>
            </div>
          </ng-container>
        </ng-container>
      </section>

      <!-- ═══ Deal types ═══ -->
      <section *ngIf="tab() === 'deal-types'" class="cmp-card panel">
        <h2 class="level-title">Deal types and partner discount</h2>
        <p class="level-sub">The percentage a deal type takes off the list price, for products where the partner discount applies.</p>
        <div class="dt-row" *ngFor="let t of dealTypes()">
          <strong class="dt-name">{{ t.label }}</strong>
          <label class="pct"><input class="cmp-input" type="number" min="0" max="100" step="any" [(ngModel)]="t.partnerDiscount" [id]="'rate-' + t.code" [disabled]="!canManage()" /><span>%</span></label>
          <label class="chk"><input type="checkbox" [(ngModel)]="t.active" [disabled]="!canManage()" /> In use</label>
          <button class="cmp-btn cmp-btn--sm" *ngIf="canManage()" (click)="saveType(t)" [disabled]="busy()" [id]="'save-rate-' + t.code">Save</button>
        </div>
      </section>

      <!-- ═══ Exchange rates ═══ -->
      <section *ngIf="tab() === 'rates'" class="cmp-card panel" id="exchange-rates">
        <div class="level-head">
          <div><h2 class="level-title">Exchange rates to INR</h2>
            <p class="level-sub">Refreshed once a day. A rate set by hand stays until switched back to automatic. A contract keeps the rate of the day it was completed.</p></div>
          <button class="cmp-btn" *ngIf="canManage()" (click)="refreshRates()" [disabled]="busy()" id="fx-refresh">Refresh now</button>
        </div>
        <div class="fx-grid">
          <div class="fx cmp-card" *ngFor="let r of otherRates()">
            <div class="fx-cur">{{ r.currency }}</div>
            <div class="fx-now" *ngIf="r.rateToInr !== null">1 {{ r.currency }} = ₹{{ fmt(r.rateToInr, 'INR', 4) }}</div>
            <div class="fx-now warn-text" *ngIf="r.rateToInr === null">No rate yet</div>
            <div class="fx-src">{{ r.source === 'MANUAL' ? 'Set by hand' : 'Automatic' }}<ng-container *ngIf="r.updatedAt"> · {{ r.updatedAt | crmDate: 'datetime' }}</ng-container></div>
            <div class="fx-edit" *ngIf="canManage()">
              <input class="cmp-input" type="number" min="0" step="any" [(ngModel)]="fxDraft[r.currency]" placeholder="INR per 1 {{ r.currency }}" [attr.aria-label]="r.currency + ' rate'" />
              <button class="cmp-btn cmp-btn--sm" (click)="setRate(r.currency)" [disabled]="busy() || !fxDraft[r.currency]" [id]="'fx-set-' + r.currency">Set</button>
              <button class="cmp-btn cmp-btn--ghost cmp-btn--sm" (click)="useAutomatic(r.currency)" [disabled]="busy() || r.source === 'AUTO'" [id]="'fx-auto-' + r.currency">Automatic</button>
            </div>
          </div>
        </div>
      </section>
    </div>

    <!-- ═══ SKU side panel ═══ -->
    <div class="scrim" *ngIf="sku() as s" (click)="closeSku()"></div>
    <aside class="drawer" *ngIf="sku() as s" role="dialog" aria-modal="true" [attr.aria-label]="s.id ? 'Edit SKU' : 'New SKU'">
      <header class="drawer-head">
        <div><p class="eyebrow">{{ s.id ? 'Edit SKU' : 'New SKU' }}</p><h2 class="drawer-title">{{ s.name || 'Untitled SKU' }}</h2></div>
        <button type="button" class="cmp-btn cmp-btn--ghost cmp-btn--icon" (click)="closeSku()" aria-label="Close">✕</button>
      </header>
      <div class="drawer-body">
        <fieldset [disabled]="!canManage()">
          <h3 class="group">Details</h3>
          <label class="fld"><span>SKU name *</span><input class="cmp-input" [(ngModel)]="s.name" maxlength="255" id="sku-name" /></label>
          <div class="two">
            <label class="fld"><span>Code (optional)</span><input class="cmp-input" [(ngModel)]="s.code" maxlength="80" placeholder="—" id="sku-code" /></label>
            <label class="fld"><span>Family</span>
              <select class="cmp-select" [(ngModel)]="s.familyId" id="sku-family">
                <option *ngFor="let fam of category()?.families ?? []" [value]="fam.id">{{ fam.name }}</option>
              </select></label>
          </div>
          <div class="fld"><span>Schedule in the agreement</span>
            <div class="seg" role="radiogroup" aria-label="Schedule">
              <button type="button" *ngFor="let o of schedules" [class.on]="s.schedule === o.value" (click)="s.schedule = o.value" role="radio" [attr.aria-checked]="s.schedule === o.value">{{ o.label }}</button>
            </div></div>
          <div class="toggles">
            <label class="chk"><input type="checkbox" [(ngModel)]="s.partnerDiscount" id="sku-partner" /> Partner discount applies</label>
            <label class="chk"><input type="checkbox" [(ngModel)]="s.active" id="sku-active" /> In use (offered on new orders)</label>
          </div>

          <h3 class="group">List prices <span class="muted">per unit, for each plan the SKU is sold on</span></h3>
          <div class="grid-wrap">
            <table class="pgrid">
              <thead><tr><th>Plan</th><th *ngFor="let cur of currencies">{{ cur }}</th></tr></thead>
              <tbody>
                <tr *ngFor="let p of plans">
                  <th>{{ p.label }}</th>
                  <td *ngFor="let cur of currencies"><input class="cmp-input" type="number" min="0" step="any" [(ngModel)]="s.prices[p.value][cur]" placeholder="—"
                         [attr.aria-label]="cur + ' ' + p.label + ' list price'" /></td>
                </tr>
              </tbody>
            </table>
          </div>
          <div class="grid-tools" *ngIf="canManage()">
            <button type="button" class="cmp-btn cmp-btn--sm" (click)="copyTwelve(s)">Copy 12 Months to 24 and 36 Months</button>
            <span class="muted">Empty means the SKU is not sold on that plan.</span>
          </div>
        </fieldset>
      </div>
      <footer class="drawer-foot" *ngIf="canManage()">
        <button type="button" class="cmp-btn cmp-btn--danger" *ngIf="s.id" (click)="deleteSku(s)" [disabled]="busy()" id="sku-delete">Delete</button>
        <span class="spacer"></span>
        <button type="button" class="cmp-btn" (click)="closeSku()">Cancel</button>
        <button type="button" class="cmp-btn cmp-btn--primary" (click)="saveSku(s)" [disabled]="busy() || !s.name.trim()" id="sku-save">{{ s.id ? 'Save' : 'Add SKU' }}</button>
      </footer>
    </aside>

    <!-- ═══ Category and family dialogs ═══ -->
    <div class="scrim" *ngIf="cat() || fam()" (click)="cat.set(null); fam.set(null)"></div>
    <div class="modal cmp-card" *ngIf="cat() as c" role="dialog" aria-modal="true" aria-label="Category">
      <h2 class="drawer-title">{{ c.id ? 'Edit category' : 'New category' }}</h2>
      <label class="fld"><span>Name *</span><input class="cmp-input" [(ngModel)]="c.name" maxlength="200" id="cat-name" /></label>
      <label class="chk"><input type="checkbox" [(ngModel)]="c.active" /> In use</label>
      <label class="fld"><span>Agreement annexures</span>
        <textarea class="cmp-input mono" rows="9" [(ngModel)]="c.annexureText" placeholder="Nothing is added to the agreement for these products" id="cat-annex"></textarea>
        <small class="muted">Added to an order agreement for each category on the order, in the template language (### headings, links...). Google Workspace adds its support guidelines, SLA, terms and features.</small></label>
      <div class="modal-foot">
        <button type="button" class="cmp-btn cmp-btn--danger" *ngIf="c.id" (click)="deleteCategory(c)" [disabled]="busy()">Delete</button>
        <span class="spacer"></span>
        <button type="button" class="cmp-btn" (click)="cat.set(null)">Cancel</button>
        <button type="button" class="cmp-btn cmp-btn--primary" (click)="saveCategory(c)" [disabled]="busy() || !c.name.trim()" id="cat-save">Save</button>
      </div>
    </div>
    <div class="modal cmp-card" *ngIf="fam() as f" role="dialog" aria-modal="true" aria-label="Family">
      <h2 class="drawer-title">{{ f.id ? 'Edit family' : 'New family' }}</h2>
      <label class="fld"><span>Name *</span><input class="cmp-input" [(ngModel)]="f.name" maxlength="200" id="fam-name" /></label>
      <label class="chk"><input type="checkbox" [(ngModel)]="f.active" /> In use</label>
      <div class="modal-foot">
        <button type="button" class="cmp-btn cmp-btn--danger" *ngIf="f.id" (click)="deleteFamily(f)" [disabled]="busy()">Delete</button>
        <span class="spacer"></span>
        <button type="button" class="cmp-btn" (click)="fam.set(null)">Cancel</button>
        <button type="button" class="cmp-btn cmp-btn--primary" (click)="saveFamily(f)" [disabled]="busy() || !f.name.trim()" id="fam-save">Save</button>
      </div>
    </div>
  `,
  styles: [`
    .page { padding: 4px 4px 28px; max-width: 1200px; margin: 0 auto; zoom: 0.8; }
    .head { display: flex; justify-content: space-between; align-items: flex-end; gap: 16px; margin-top: 4px; }
    .title { margin: 0; font-size: 22px; font-weight: 800; letter-spacing: -0.02em; color: var(--c-ink); }
    .subtitle { margin: 3px 0 0; color: var(--c-muted); max-width: 820px; }
    .tabs { display: flex; gap: 4px; margin: 16px 0 14px; border-bottom: 1px solid var(--c-line); }
    .tabs button { font: inherit; font-weight: 700; font-size: 13.5px; color: var(--c-muted); background: none; border: 0; border-bottom: 2px solid transparent;
      padding: 9px 14px; margin-bottom: -1px; cursor: pointer; }
    .tabs button.on { color: var(--c-brand-3); border-bottom-color: var(--c-brand-3); }
    .tabs button:focus-visible { outline: none; box-shadow: 0 0 0 3px var(--c-brand-ring); border-radius: 6px; }
    .sample { margin: 0 0 12px; padding: 8px 12px; border-radius: 10px; font-size: 12.5px; background: var(--c-warn-soft); color: var(--c-warn);
      border: 1px solid color-mix(in srgb, var(--c-warn) 30%, transparent); }
    .crumbs { display: flex; align-items: center; gap: 6px; margin-bottom: 12px; font-size: 13px; flex-wrap: wrap; }
    .crumb { font: inherit; background: none; border: 0; padding: 2px 4px; border-radius: 6px; color: var(--c-brand-3); font-weight: 600; cursor: pointer; }
    .crumb.here { color: var(--c-ink); cursor: default; font-weight: 800; }
    .crumb:not(.here):hover { background: var(--c-brand-soft); }
    .sep { color: var(--c-faint); }
    .level-head { display: flex; justify-content: space-between; align-items: flex-end; gap: 12px; margin-bottom: 12px; flex-wrap: wrap; }
    .level-title { margin: 0; font-size: 17px; font-weight: 800; color: var(--c-ink); display: flex; align-items: center; gap: 8px; }
    .level-sub { margin: 3px 0 0; color: var(--c-muted); font-size: 12.5px; }
    .actions { display: flex; gap: 8px; }
    .cards { display: grid; grid-template-columns: repeat(auto-fill, minmax(250px, 1fr)); gap: 14px; }
    .card { text-align: left; font: inherit; color: inherit; cursor: pointer; padding: 16px; display: flex; flex-direction: column; gap: 6px;
      transition: transform 160ms var(--c-ease), box-shadow 160ms, border-color 160ms; }
    .card:hover { transform: translateY(-2px); box-shadow: var(--c-shadow-hover); border-color: var(--c-brand-3); }
    .card:focus-visible { outline: none; box-shadow: 0 0 0 3px var(--c-brand-ring); }
    .card.off { opacity: .72; }
    .avatar { width: 38px; height: 38px; border-radius: 11px; display: grid; place-items: center; font-weight: 800; font-size: 14px;
      background: var(--c-brand-soft); color: var(--c-brand-3); }
    .card-name { font-size: 15px; font-weight: 800; color: var(--c-ink); }
    .card-meta { font-size: 12.5px; color: var(--c-muted); }
    .bar { height: 5px; border-radius: 99px; background: var(--c-line-2); overflow: hidden; margin-top: 6px; }
    .bar span { display: block; height: 100%; background: var(--c-brand-3); border-radius: 99px; }
    .card-foot { font-size: 11.5px; color: var(--c-muted); display: flex; gap: 6px; align-items: center; flex-wrap: wrap; }
    .tag { font-size: 10.5px; font-weight: 700; padding: 1px 7px; border-radius: 99px; background: var(--c-brand-soft); color: var(--c-brand-3); }
    .tag--off { background: var(--c-end-soft); color: var(--c-muted); }
    .empty { color: var(--c-muted); }
    .table-tools { display: flex; gap: 10px; align-items: center; margin-bottom: 10px; flex-wrap: wrap; }
    .search { width: 280px; }
    .chk { display: inline-flex; align-items: center; gap: 7px; font-size: 13px; color: var(--c-ink-2); cursor: pointer; }
    .table-card { padding: 0; overflow: hidden; }
    .tbl { width: 100%; border-collapse: collapse; font-size: 13px; }
    .tbl th { text-align: left; font-size: 11px; text-transform: uppercase; letter-spacing: .04em; color: var(--c-muted); font-weight: 800;
      padding: 10px 14px; background: var(--c-surface-2); border-bottom: 1px solid var(--c-line); }
    .tbl td { padding: 11px 14px; border-bottom: 1px solid var(--c-line-2); vertical-align: middle; }
    .tbl .r { text-align: right; }
    .row { cursor: pointer; }
    .row:hover td { background: var(--c-brand-soft); }
    .sku-name { font-weight: 700; color: var(--c-ink); }
    .sku-code { font-size: 11.5px; color: var(--c-muted); margin-top: 2px; }
    .sched { font-size: 11px; font-weight: 700; padding: 2px 8px; border-radius: 99px; background: var(--c-info-soft); color: var(--c-info); white-space: nowrap; }
    .sched[data-s='PROFESSIONAL_SERVICE'] { background: var(--c-cond-soft); color: var(--c-cond); }
    .sched[data-s='SUPPORT'] { background: var(--c-wait-soft); color: var(--c-wait); }
    .price-chips { display: flex; gap: 5px; flex-wrap: wrap; }
    .pchip { font-size: 11.5px; padding: 2px 7px; border-radius: 7px; background: var(--c-surface-2); border: 1px solid var(--c-line-2); white-space: nowrap; }
    .pchip em { font-style: normal; color: var(--c-muted); margin-right: 3px; }
    .warn-text { color: var(--c-warn); font-weight: 600; }
    .status { font-size: 11.5px; font-weight: 700; color: var(--c-send); }
    .status--off { color: var(--c-muted); }
    .empty-row { text-align: center; color: var(--c-muted); padding: 22px; }
    .panel { padding: 18px 20px; }
    .dt-row { display: flex; align-items: center; gap: 16px; padding: 12px 0; border-top: 1px solid var(--c-line-2); }
    .dt-row:first-of-type { margin-top: 12px; }
    .dt-name { width: 140px; color: var(--c-ink); }
    .pct { display: flex; align-items: center; gap: 6px; } .pct .cmp-input { width: 96px; }
    .fx-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(260px, 1fr)); gap: 12px; margin-top: 10px; }
    .fx { padding: 14px; display: flex; flex-direction: column; gap: 4px; }
    .fx-cur { font-size: 12px; font-weight: 800; color: var(--c-muted); letter-spacing: .05em; }
    .fx-now { font-size: 17px; font-weight: 800; color: var(--c-ink); }
    .fx-src { font-size: 12px; color: var(--c-muted); }
    .fx-edit { display: flex; gap: 6px; margin-top: 8px; } .fx-edit .cmp-input { flex: 1; min-width: 0; }
    .scrim { position: fixed; inset: 0; background: rgba(10, 35, 66, .32); z-index: 900; }
    .drawer { position: fixed; top: 0; right: 0; bottom: 0; width: min(620px, 100vw); background: var(--c-surface); z-index: 901;
      display: flex; flex-direction: column; box-shadow: -18px 0 40px -20px rgba(0, 32, 63, .35); border-left: 1px solid var(--c-line); }
    .drawer-head { display: flex; justify-content: space-between; align-items: flex-start; gap: 12px; padding: 18px 22px 12px; border-bottom: 1px solid var(--c-line-2); }
    .eyebrow { margin: 0; font-size: 11px; font-weight: 800; letter-spacing: .06em; text-transform: uppercase; color: var(--c-muted); }
    .drawer-title { margin: 2px 0 0; font-size: 18px; font-weight: 800; color: var(--c-ink); }
    .drawer-body { flex: 1; overflow-y: auto; padding: 8px 22px 18px; }
    .drawer-body fieldset { border: 0; padding: 0; margin: 0; min-width: 0; }
    .group { margin: 16px 0 8px; font-size: 13px; font-weight: 800; color: var(--c-ink); }
    .muted { color: var(--c-muted); font-weight: 500; font-size: 12px; }
    .fld { display: flex; flex-direction: column; gap: 5px; margin-bottom: 12px; font-size: 12.5px; font-weight: 700; color: var(--c-ink-2); }
    .two { display: grid; grid-template-columns: 1fr 1fr; gap: 12px; }
    .seg { display: flex; gap: 6px; flex-wrap: wrap; }
    .seg button { font: inherit; font-size: 12.5px; font-weight: 600; padding: 7px 12px; border-radius: 9px; border: 1px solid var(--c-line);
      background: var(--c-surface); color: var(--c-ink-2); cursor: pointer; }
    .seg button.on { border-color: var(--c-brand-3); background: var(--c-brand-soft); color: var(--c-brand-3); }
    .toggles { display: flex; flex-direction: column; gap: 8px; }
    .grid-wrap { overflow-x: auto; border: 1px solid var(--c-line); border-radius: 12px; }
    .pgrid { width: 100%; border-collapse: collapse; }
    .pgrid th { font-size: 11.5px; font-weight: 800; color: var(--c-muted); text-align: left; padding: 8px 10px; background: var(--c-surface-2); }
    .pgrid tbody th { color: var(--c-ink-2); white-space: nowrap; background: none; }
    .pgrid td { padding: 6px 8px; border-top: 1px solid var(--c-line-2); }
    .pgrid tbody tr th { border-top: 1px solid var(--c-line-2); }
    .pgrid .cmp-input { width: 100%; min-width: 86px; text-align: right; }
    .grid-tools { display: flex; align-items: center; gap: 10px; margin-top: 10px; flex-wrap: wrap; }
    .drawer-foot, .modal-foot { display: flex; align-items: center; gap: 8px; padding: 14px 22px; border-top: 1px solid var(--c-line-2); }
    .modal-foot { padding: 14px 0 0; margin-top: 4px; }
    .spacer { flex: 1; }
    .modal { position: fixed; z-index: 901; top: 50%; left: 50%; transform: translate(-50%, -50%); width: min(620px, calc(100vw - 32px));
      max-height: calc(100vh - 64px); overflow-y: auto; padding: 20px 22px; display: flex; flex-direction: column; gap: 10px; }
    .mono { font-family: ui-monospace, SFMono-Regular, Consolas, monospace; font-size: 12px; resize: vertical; }
    @media (max-width: 720px) { .two { grid-template-columns: 1fr; } .search { width: 100%; } }
  `]
})
export class ContractSettingsPageComponent implements OnInit {
  private api = inject(ContractApiService);
  private toast = inject(ToastService);
  private rbac = inject(RbacService);
  private destroyRef = inject(DestroyRef);
  private cdr = inject(ChangeDetectorRef);
  private route = inject(ActivatedRoute);
  private router = inject(Router);

  readonly currencies = CURRENCIES;
  readonly plans = SUBSCRIPTION_PLANS;
  readonly schedules = PRODUCT_SCHEDULES;

  readonly tab = signal<Tab>('catalogue');
  readonly categories = signal<ProductCategory[]>([]);
  readonly dealTypes = signal<DealType[]>([]);
  readonly rates = signal<FxRate[]>([]);
  readonly busy = signal(false);
  readonly categoryId = signal<string | null>(null);
  readonly familyId = signal<string | null>(null);
  readonly sku = signal<SkuEdit | null>(null);
  readonly cat = signal<CategoryEdit | null>(null);
  readonly fam = signal<FamilyEdit | null>(null);

  readonly category = computed(() => this.categories().find(c => c.id === this.categoryId()) ?? null);
  readonly family = computed(() => this.category()?.families.find(f => f.id === this.familyId()) ?? null);
  readonly totalSkus = computed(() => this.categories().reduce((n, c) => n + this.skuCount(c), 0));

  skuSearch = '';
  scheduleFilter = '';
  showRetired = false;
  fxDraft: Record<string, number | null> = {};

  readonly canManage = () => this.rbac.can('contract.manage');
  readonly otherRates = () => this.rates().filter(r => r.currency !== 'INR');

  ngOnInit(): void {
    const q = this.route.snapshot.queryParamMap;
    const tab = q.get('tab') as Tab | null;
    if (tab === 'deal-types' || tab === 'rates') this.tab.set(tab);
    if (this.route.snapshot.fragment === 'exchange-rates') this.tab.set('rates');
    this.categoryId.set(q.get('category'));
    this.familyId.set(q.get('family'));
    this.load();
    this.loadRates();
  }

  // ─── Navigation (kept in the address, so the back button works) ────────────

  setTab(t: Tab): void { this.tab.set(t); this.syncUrl(); }

  openCategory(id: string | null): void {
    this.categoryId.set(id);
    this.familyId.set(null);
    this.syncUrl();
  }

  openFamily(id: string | null): void {
    this.familyId.set(id);
    this.skuSearch = '';
    this.scheduleFilter = '';
    this.syncUrl();
  }

  private syncUrl(): void {
    this.router.navigate([], {
      relativeTo: this.route, replaceUrl: true,
      queryParams: { tab: this.tab() === 'catalogue' ? null : this.tab(), category: this.categoryId(), family: this.familyId() }
    });
  }

  // ─── Loading ───────────────────────────────────────────────────────────────

  private load(): void {
    this.api.catalog().pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: r => {
        this.dealTypes.set(r.data.dealTypes.map(t => ({ ...t })));
        this.categories.set(r.data.categories);
        this.cdr.markForCheck();
      },
      error: err => this.toast.error(err, 'Could not load the catalogue')
    });
  }

  private loadRates(): void {
    this.api.fxRates().pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: r => { this.rates.set(r.data); this.cdr.markForCheck(); },
      error: err => this.toast.error(err, 'Could not load the exchange rates')
    });
  }

  // ─── Display helpers ───────────────────────────────────────────────────────

  initials(name: string): string {
    return name.split(/\s+/).filter(Boolean).slice(0, 2).map(w => w[0].toUpperCase()).join('');
  }

  skuCount(c: ProductCategory): number { return c.families.reduce((n, f) => n + f.skus.length, 0); }

  private priced(s: Sku): boolean { return s.prices.length > 0; }

  pricedCount(c: ProductCategory): number { return c.families.reduce((n, f) => n + this.familyPriced(f), 0); }

  pricedPercent(c: ProductCategory): number { const t = this.skuCount(c); return t ? (this.pricedCount(c) * 100) / t : 0; }

  familyPriced(f: ProductFamily): number { return f.skus.filter(s => this.priced(s)).length; }

  familyPricedPercent(f: ProductFamily): number { return f.skus.length ? (this.familyPriced(f) * 100) / f.skus.length : 0; }

  scheduleMix(f: ProductFamily): string {
    const counts = new Map<ProductSchedule, number>();
    for (const s of f.skus) counts.set(s.schedule, (counts.get(s.schedule) ?? 0) + 1);
    const words: Record<ProductSchedule, string> = { LICENCE: 'licences', PROFESSIONAL_SERVICE: 'services', SUPPORT: 'support plans' };
    return [...counts.entries()].map(([k, n]) => `${n} ${words[k]}`).join(', ');
  }

  scheduleLabel(s: ProductSchedule): string { return this.schedules.find(o => o.value === s)?.label ?? s; }

  planShort(p: SubscriptionPlan): string {
    return ({ M12: '12M', M24: '24M', M36: '36M', FLEX: 'Flex', ONE_TIME: 'Once' } as Record<SubscriptionPlan, string>)[p];
  }

  inrPrices(s: Sku): SkuPrice[] {
    const order = this.plans.map(p => p.value);
    return s.prices.filter(p => p.currency === 'INR').sort((a, b) => order.indexOf(a.plan) - order.indexOf(b.plan));
  }

  otherCurrencies(s: Sku): string {
    const set = [...new Set(s.prices.filter(p => p.currency !== 'INR').map(p => p.currency))];
    return set.length ? 'Also priced in ' + set.join(', ') : '';
  }

  visibleSkus(f: ProductFamily): Sku[] {
    const q = this.skuSearch.trim().toLowerCase();
    return f.skus.filter(s => (this.showRetired || s.active)
      && (!this.scheduleFilter || s.schedule === this.scheduleFilter)
      && (!q || s.name.toLowerCase().includes(q) || (s.code ?? '').toLowerCase().includes(q)));
  }

  /** Indian grouping for rupees, the usual grouping for other currencies. */
  fmt(v: number | null, currency: string, decimals = 2): string {
    if (v === null || v === undefined) return '—';
    if (currency === 'INR') return formatIndianNumber(v, decimals);
    return v.toLocaleString('en-US', { maximumFractionDigits: decimals });
  }

  // ─── SKU panel ─────────────────────────────────────────────────────────────

  private blankGrid(): PriceGrid {
    const row = (): Record<ContractCurrency, string> => ({ INR: '', USD: '', AED: '', GBP: '' });
    return { M12: row(), M24: row(), M36: row(), FLEX: row(), ONE_TIME: row() };
  }

  editSku(s: Sku | null, familyId: string): void {
    const prices = this.blankGrid();
    if (s) for (const p of s.prices) prices[p.plan][p.currency] = String(p.unitPrice);
    this.sku.set(s
      ? { id: s.id, familyId: s.familyId, name: s.name, code: s.code ?? '', schedule: s.schedule, partnerDiscount: s.partnerDiscount, active: s.active, prices }
      : { id: null, familyId, name: '', code: '', schedule: 'LICENCE', partnerDiscount: true, active: true, prices });
  }

  closeSku(): void { this.sku.set(null); }

  copyTwelve(s: SkuEdit): void {
    for (const cur of this.currencies) {
      const v = s.prices.M12[cur];
      if (v !== '' && v !== null) { s.prices.M24[cur] = v; s.prices.M36[cur] = v; }
    }
  }

  saveSku(s: SkuEdit): void {
    const prices: SkuPrice[] = [];
    for (const p of this.plans) {
      for (const cur of this.currencies) {
        const v = s.prices[p.value][cur];
        if (v !== '' && v !== null && v !== undefined) prices.push({ currency: cur, plan: p.value, unitPrice: Number(v) });
      }
    }
    this.run(this.api.saveSku(s.id, {
      familyId: s.familyId, code: s.code.trim() || null, name: s.name.trim(), unit: null, active: s.active,
      schedule: s.schedule, partnerDiscount: s.partnerDiscount, prices
    }), s.id ? 'SKU saved' : 'SKU added', () => { this.sku.set(null); this.load(); });
  }

  deleteSku(s: SkuEdit): void {
    if (!s.id || !confirm(`Delete "${s.name}"? Orders that already use it keep their own copy.`)) return;
    this.run(this.api.deleteSku(s.id), 'SKU deleted', () => { this.sku.set(null); this.load(); });
  }

  // ─── Categories and families ───────────────────────────────────────────────

  editCategory(c: ProductCategory | null): void {
    this.cat.set(c ? { id: c.id, name: c.name, active: c.active, annexureText: c.annexureText ?? '' } : { id: null, name: '', active: true, annexureText: '' });
  }

  saveCategory(c: CategoryEdit): void {
    this.run(this.api.saveCategory(c.id, c.name.trim(), c.active, c.annexureText), c.id ? 'Category saved' : 'Category added', () => { this.cat.set(null); this.load(); });
  }

  deleteCategory(c: CategoryEdit): void {
    if (!c.id || !confirm(`Delete the category "${c.name}"? It must have no families.`)) return;
    this.run(this.api.deleteCategory(c.id), 'Category deleted', () => { this.cat.set(null); this.openCategory(null); this.load(); });
  }

  editFamily(f: ProductFamily | null, categoryId: string): void {
    this.fam.set(f ? { id: f.id, categoryId, name: f.name, active: f.active } : { id: null, categoryId, name: '', active: true });
  }

  saveFamily(f: FamilyEdit): void {
    this.run(this.api.saveFamily(f.id, f.categoryId, f.name.trim(), f.active), f.id ? 'Family saved' : 'Family added', () => { this.fam.set(null); this.load(); });
  }

  deleteFamily(f: FamilyEdit): void {
    if (!f.id || !confirm(`Delete the family "${f.name}"? It must have no SKUs.`)) return;
    this.run(this.api.deleteFamily(f.id), 'Family deleted', () => { this.fam.set(null); this.openFamily(null); this.load(); });
  }

  // ─── Deal types and rates ──────────────────────────────────────────────────

  saveType(t: DealType): void {
    this.run(this.api.updateDealType(t.code, Number(t.partnerDiscount), t.active), `${t.label} discount saved`);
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

  private run(call: Observable<unknown>, message: string, after?: () => void): void {
    this.busy.set(true);
    call.pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: () => { this.busy.set(false); this.toast.success(message); after?.(); this.cdr.markForCheck(); },
      error: err => { this.busy.set(false); this.toast.error(err, 'That did not work'); this.cdr.markForCheck(); }
    });
  }
}
