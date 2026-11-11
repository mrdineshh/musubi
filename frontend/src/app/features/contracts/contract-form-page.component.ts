import { ChangeDetectionStrategy, ChangeDetectorRef, Component, DestroyRef, OnInit, inject, signal, computed } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router, RouterModule } from '@angular/router';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { Subject, debounceTime, switchMap, of, catchError } from 'rxjs';
import { ContractApiService } from '../../core/services/api/contract-api.service';
import { CompanyApiService, Company } from '../../core/services/api/company-api.service';
import { ContactApiService, Contact } from '../../core/services/api/contact-api.service';
import { DealApiService, Deal } from '../../core/services/api/deal-api.service';
import { UserApiService, UserDto } from '../../core/services/api/user-api.service';
import { RbacService } from '../../core/auth/rbac.service';
import { ToastService } from '../../core/services/toast.service';
import { DateInputComponent } from '../../shared/components/date-input/date-input.component';
import {
  AccountProfile,
  CONTRACT_KIND_LABELS,
  CURRENCIES,
  CompanyDomain,
  Contract,
  ContractCatalog,
  ContractCurrency,
  ContractKind,
  ContractRegion,
  ContractRequest,
  REGIONS,
  Sku,
  formatMoney
} from './models/contract.model';

interface LineDraft { skuId: string; quantity: number | null; discountPercent: number | null; }

interface FormState {
  kind: ContractKind;
  title: string;
  companyId: string;
  companyName: string;
  domainId: string;
  dealId: string;
  ownerId: string;
  region: ContractRegion;
  dealType: string;
  currency: ContractCurrency;
  startDate: string;
  endDate: string;
  customerName: string;
  customerIndustry: string;
  customerAddress: string;
  customerTaxId: string;
  vatPercent: number | null;
  signatoryContactId: string;
  signatoryName: string;
  signatoryEmail: string;
  signatoryPhone: string;
  signatoryDesignation: string;
  signatoryAddress: string;
  ndaMutual: boolean;
  ndaConfidentialityYears: number | null;
  ndaGoverningLaw: string;
  ndaPurpose: string;
  description: string;
}

@Component({
  selector: 'crm-contract-form-page',
  standalone: true,
  imports: [CommonModule, FormsModule, RouterModule, DateInputComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  styleUrls: ['../campaigns/ui/campaign-theme.css'],
  template: `
    <div class="page">
      <header class="head">
        <div>
          <a class="back" [routerLink]="editingId ? ['/contracts', editingId] : ['/contracts', f.kind === 'ORDER' ? 'orders' : 'ndas']">← Back</a>
          <h1 class="title">{{ editingId ? 'Edit ' + kindLabel().toLowerCase() : 'New ' + kindLabel().toLowerCase() }}</h1>
          <p class="subtitle">Saved as a draft. Submit it for approval from the contract page.</p>
        </div>
      </header>

      <ol class="stepper" *ngIf="!loading()" aria-label="Steps">
        <li *ngFor="let st of steps(); let i = index" [class.on]="step() === i + 1" [class.done]="step() > i + 1">
          <button type="button" class="st-btn" (click)="goTo(i + 1)" [disabled]="i + 1 > step() && !canSave()" [id]="'step-' + (i + 1)">
            <span class="st-dot">{{ step() > i + 1 ? '✓' : i + 1 }}</span><span class="st-label">{{ st }}</span>
          </button>
        </li>
      </ol>

      <div *ngIf="loading()" class="cmp-card block"><div class="cmp-skeleton" style="height:16px;width:30%"></div></div>

      <form *ngIf="!loading()" (ngSubmit)="save()" #form="ngForm" novalidate>
        <section class="cmp-card block" [hidden]="step() !== 1">
          <h2 class="sec">Basics</h2>
          <div class="grid">
            <label class="fld span2"><span class="lbl">Title *</span>
              <input class="cmp-input" name="title" [(ngModel)]="f.title" required maxlength="255" placeholder="e.g. Annual Workspace licence — Acme" id="ctr-title" />
            </label>

            <div class="fld span2 typeahead"><span class="lbl">Company *</span>
              <input class="cmp-input" name="company" [ngModel]="f.companyName" (ngModelChange)="onCompanyText($event)" autocomplete="off"
                     placeholder="Search companies…" id="ctr-company" [disabled]="!!editingId" />
              <ul class="menu cmp-card" *ngIf="companyMatches().length && showCompanyMenu()">
                <li *ngFor="let c of companyMatches()" (mousedown)="pickCompany(c)">{{ c.companyName }}<small *ngIf="c.domain"> · {{ c.domain }}</small></li>
              </ul>
              <ul class="menu cmp-card" *ngIf="!companyMatches().length && showCompanyMenu() && canOfferNewCustomer()">
                <li class="menu-new" (mousedown)="openNewCustomer()">+ Create new customer "{{ f.companyName.trim() }}"</li>
              </ul>
              <button type="button" class="newlink" *ngIf="!editingId && !f.companyId && !newCustomerOpen() && rbac.can('company.create')" (click)="openNewCustomer()" id="ctr-new-customer">+ New customer</button>
            </div>

            <div class="span2 newcust cmp-card" *ngIf="newCustomerOpen()">
              <strong>New customer</strong>
              <div class="newcust-row">
                <input class="cmp-input" name="ncName" [(ngModel)]="ncName" placeholder="Company name" maxlength="255" id="ctr-nc-name" />
                <input class="cmp-input" name="ncDomain" [(ngModel)]="ncDomain" placeholder="Main domain, e.g. acme.com" maxlength="255" id="ctr-nc-domain" />
              </div>
              <div class="newcust-actions">
                <button type="button" class="cmp-btn cmp-btn--sm" (click)="newCustomerOpen.set(false)">Cancel</button>
                <button type="button" class="cmp-btn cmp-btn--sm cmp-btn--primary" (click)="createCustomer()" [disabled]="creatingCustomer() || !ncName.trim() || !ncDomain.trim()" id="ctr-nc-create">
                  {{ creatingCustomer() ? 'Creating…' : 'Create customer' }}
                </button>
              </div>
            </div>

            <div class="fld" *ngIf="f.kind === 'ORDER'"><span class="lbl">Customer domain *</span>
              <select class="cmp-select" name="domain" [(ngModel)]="f.domainId" [disabled]="!f.companyId" id="ctr-domain">
                <option value="">{{ !f.companyId ? 'Choose a company first' : (domains().length ? 'Select a domain…' : 'No domains yet — add one below') }}</option>
                <option *ngFor="let d of domains()" [value]="d.id" [disabled]="d.status === 'LOST' && d.id !== f.domainId">{{ d.domain }}{{ d.status === 'LOST' ? ' (lost)' : '' }}</option>
              </select>
              <div class="inline-add" *ngIf="f.companyId && profile()?.canEdit">
                <input class="cmp-input" [(ngModel)]="newDomain" name="newDomain" placeholder="Add a domain, e.g. acme.com" (keydown.enter)="$event.preventDefault(); addDomain()" />
                <button type="button" class="cmp-btn cmp-btn--sm" (click)="addDomain()" [disabled]="!newDomain.trim()" id="ctr-add-domain">Add</button>
              </div>
            </div>

            <label class="fld"><span class="lbl">Owner</span>
              <select class="cmp-select" name="owner" [(ngModel)]="f.ownerId" [disabled]="!canChangeOwner">
                <option value="">Me</option>
                <option *ngFor="let u of users()" [value]="u.id">{{ u.name }}</option>
              </select>
            </label>
            <label class="fld"><span class="lbl">Linked deal (optional)</span>
              <select class="cmp-select" name="deal" [(ngModel)]="f.dealId" [disabled]="!f.companyId">
                <option value="">No deal</option>
                <option *ngFor="let d of deals()" [value]="d.id">{{ d.dealName }}</option>
              </select>
            </label>
          </div>
        </section>

        <section class="cmp-card block" [hidden]="step() !== 1">
          <h2 class="sec">Deal settings</h2>
          <div class="grid">
            <label class="fld"><span class="lbl">Econz region *</span>
              <select class="cmp-select" name="region" [(ngModel)]="f.region" id="ctr-region">
                <option *ngFor="let r of regions" [value]="r.value">{{ r.label }}</option>
              </select>
            </label>
            <label class="fld"><span class="lbl">Currency *</span>
              <select class="cmp-select" name="currency" [(ngModel)]="f.currency" id="ctr-currency">
                <option *ngFor="let c of currencies" [value]="c">{{ c }}</option>
              </select>
            </label>
            <label class="fld" *ngIf="f.kind === 'ORDER'"><span class="lbl">Type of deal *</span>
              <select class="cmp-select" name="dealType" [(ngModel)]="f.dealType" id="ctr-deal-type">
                <option value="">Select…</option>
                <option *ngFor="let t of dealTypes()" [value]="t.code">{{ t.label }} · {{ t.incentiveRate }}% incentive</option>
              </select>
            </label>
            <label class="fld"><span class="lbl">Start date *</span>
              <crm-date-input class="cmp-input" name="startDate" [(ngModel)]="f.startDate" inputId="ctr-start"></crm-date-input>
            </label>
            <label class="fld"><span class="lbl">End date {{ f.kind === 'ORDER' ? '*' : '' }}</span>
              <crm-date-input class="cmp-input" name="endDate" [(ngModel)]="f.endDate" inputId="ctr-end"></crm-date-input>
            </label>
          </div>
        </section>

        <section class="cmp-card block" [hidden]="step() !== 1">
          <h2 class="sec">Customer</h2>
          <p class="hint" *ngIf="!f.companyId">Choose a company and these fill in from its legal profile.</p>
          <div class="grid">
            <label class="fld"><span class="lbl">Company name on the contract</span>
              <input class="cmp-input" name="customerName" [(ngModel)]="f.customerName" maxlength="255" id="ctr-customer-name" />
            </label>
            <label class="fld"><span class="lbl">Industry</span>
              <input class="cmp-input" name="customerIndustry" [(ngModel)]="f.customerIndustry" maxlength="100" />
            </label>
            <label class="fld"><span class="lbl">GST / VAT number</span>
              <input class="cmp-input" name="customerTaxId" [(ngModel)]="f.customerTaxId" maxlength="100" />
            </label>
            <label class="fld"><span class="lbl">VAT %</span>
              <input class="cmp-input" type="number" min="0" max="100" step="any" name="vatPercent" [(ngModel)]="f.vatPercent" />
            </label>
            <label class="fld span2"><span class="lbl">Address</span>
              <textarea class="cmp-input area" rows="2" name="customerAddress" [(ngModel)]="f.customerAddress" maxlength="1000"></textarea>
            </label>
          </div>
        </section>

        <section class="cmp-card block" [hidden]="step() !== 1">
          <h2 class="sec">Customer signing authority</h2>
          <div class="grid">
            <label class="fld span2"><span class="lbl">Pick from the company's contacts</span>
              <select class="cmp-select" name="signatoryContact" [ngModel]="f.signatoryContactId" (ngModelChange)="pickContact($event)" [disabled]="!f.companyId">
                <option value="">Enter manually</option>
                <option *ngFor="let c of contacts()" [value]="c.id">{{ c.firstName }} {{ c.lastName }}<ng-container *ngIf="c.jobTitle"> — {{ c.jobTitle }}</ng-container></option>
              </select>
            </label>
            <label class="fld"><span class="lbl">Name *</span>
              <input class="cmp-input" name="signatoryName" [(ngModel)]="f.signatoryName" maxlength="255" id="ctr-sig-name" />
            </label>
            <label class="fld"><span class="lbl">Email *</span>
              <input class="cmp-input" type="email" name="signatoryEmail" [(ngModel)]="f.signatoryEmail" maxlength="255" id="ctr-sig-email" />
            </label>
            <label class="fld"><span class="lbl">Phone</span>
              <input class="cmp-input" name="signatoryPhone" [(ngModel)]="f.signatoryPhone" maxlength="50" />
            </label>
            <label class="fld"><span class="lbl">Designation</span>
              <input class="cmp-input" name="signatoryDesignation" [(ngModel)]="f.signatoryDesignation" maxlength="255" />
            </label>
            <label class="fld span2"><span class="lbl">Address</span>
              <textarea class="cmp-input area" rows="2" name="signatoryAddress" [(ngModel)]="f.signatoryAddress" maxlength="1000"></textarea>
            </label>
          </div>
        </section>

        <section class="cmp-card block" *ngIf="f.kind === 'ORDER'" [hidden]="step() !== 2">
          <h2 class="sec">Products and commercials</h2>
          <p class="hint" *ngIf="!skuCount()">The catalogue has no SKUs yet. Someone with contract settings access needs to add them first.</p>
          <div class="lines" *ngIf="skuCount()">
            <div class="line line--head"><span>SKU</span><span>Qty</span><span>Discount %</span><span class="r">Unit price</span><span class="r">Total</span><span></span></div>
            <div class="line" *ngFor="let l of lines; let i = index">
              <select class="cmp-select" [name]="'sku' + i" [(ngModel)]="l.skuId" id="ctr-sku-{{ i }}">
                <option value="">Select a SKU…</option>
                <ng-container *ngFor="let g of skuGroups()">
                  <optgroup [label]="g.label">
                    <option *ngFor="let s of g.skus" [value]="s.id" [disabled]="!priceOf(s)">{{ s.code }} · {{ s.name }}{{ priceOf(s) ? '' : ' (no ' + f.currency + ' price)' }}</option>
                  </optgroup>
                </ng-container>
              </select>
              <input class="cmp-input" type="number" min="0" step="any" [name]="'qty' + i" [(ngModel)]="l.quantity" id="ctr-qty-{{ i }}" />
              <input class="cmp-input" type="number" min="0" max="100" step="any" [name]="'disc' + i" [(ngModel)]="l.discountPercent" placeholder="0" />
              <span class="amt">{{ unitPriceText(l) }}</span>
              <span class="amt amt--strong">{{ lineTotalText(l) }}</span>
              <button type="button" class="cmp-btn cmp-btn--ghost cmp-btn--icon cmp-btn--danger" (click)="removeLine(i)" aria-label="Remove product">✕</button>
            </div>
          </div>
          <div class="lines-foot" *ngIf="skuCount()">
            <button type="button" class="cmp-btn cmp-btn--sm" (click)="addLine()" id="ctr-add-line">+ Add product</button>
            <div class="totals">
              <div><span>Contract value</span><strong>{{ money(totalValue()) }}</strong></div>
              <div><span>ACV (per year)</span><strong>{{ money(acv()) }}</strong></div>
              <div *ngIf="incentive() !== null"><span>Sales incentive ({{ selectedRate() }}%)</span><strong>{{ money(incentive()) }}</strong></div>
            </div>
          </div>
          <p class="hint" *ngIf="skuCount()">Prices come from the catalogue in {{ f.currency }}. Final totals are worked out when you save.</p>
        </section>

        <section class="cmp-card block" *ngIf="f.kind === 'NDA'" [hidden]="step() !== 2">
          <h2 class="sec">NDA terms</h2>
          <div class="grid">
            <label class="fld"><span class="lbl">Type *</span>
              <select class="cmp-select" name="ndaMutual" [(ngModel)]="f.ndaMutual" id="ctr-nda-mutual">
                <option [ngValue]="true">Mutual (both parties disclose)</option>
                <option [ngValue]="false">One-way (we disclose / they disclose)</option>
              </select>
            </label>
            <label class="fld"><span class="lbl">Confidentiality period (years) *</span>
              <input class="cmp-input" type="number" min="1" name="ndaYears" [(ngModel)]="f.ndaConfidentialityYears" id="ctr-nda-years" />
            </label>
            <label class="fld span2"><span class="lbl">Governing law / jurisdiction</span>
              <input class="cmp-input" name="ndaLaw" [(ngModel)]="f.ndaGoverningLaw" maxlength="255" />
            </label>
            <label class="fld span2"><span class="lbl">Purpose</span>
              <textarea class="cmp-input area" rows="2" name="ndaPurpose" [(ngModel)]="f.ndaPurpose" maxlength="1000"></textarea>
            </label>
          </div>
        </section>

        <section class="cmp-card block" [hidden]="step() !== 3">
          <h2 class="sec">Review</h2>
          <dl class="rv">
            <div><dt>Kind</dt><dd>{{ kindLabel() }}</dd></div>
            <div><dt>Title</dt><dd>{{ f.title || '—' }}</dd></div>
            <div><dt>Company</dt><dd>{{ f.companyName || '—' }}</dd></div>
            <div *ngIf="f.kind === 'ORDER'"><dt>Domain</dt><dd>{{ domainName() }}</dd></div>
            <div><dt>Region · currency</dt><dd>{{ f.region }} · {{ f.currency }}</dd></div>
            <div *ngIf="f.kind === 'ORDER'"><dt>Type of deal</dt><dd>{{ dealTypeLabel() }}</dd></div>
            <div><dt>Term</dt><dd>{{ f.startDate || '—' }} to {{ f.endDate || '—' }}</dd></div>
            <div><dt>Customer</dt><dd>{{ f.customerName || '—' }}</dd></div>
            <div><dt>Signing authority</dt><dd>{{ f.signatoryName || '—' }}<ng-container *ngIf="f.signatoryEmail"> · {{ f.signatoryEmail }}</ng-container></dd></div>
            <div *ngIf="f.kind === 'ORDER'"><dt>Contract value</dt><dd><strong>{{ money(totalValue()) }}</strong> · ACV {{ money(acv()) }}</dd></div>
            <div *ngIf="f.kind === 'ORDER'"><dt>Products</dt><dd>{{ filledLines() }} line{{ filledLines() === 1 ? '' : 's' }}</dd></div>
            <div *ngIf="f.kind === 'NDA'"><dt>NDA</dt><dd>{{ f.ndaMutual ? 'Mutual' : 'One-way' }}, {{ f.ndaConfidentialityYears || '—' }} years</dd></div>
          </dl>
          <div class="todo" *ngIf="missing().length">
            <strong>Needed before this can be submitted for approval:</strong>
            <ul><li *ngFor="let m of missing()">{{ m }}</li></ul>
            <span class="hint">You can save as a draft now and finish later.</span>
          </div>
          <div class="ok" *ngIf="!missing().length">Everything needed for approval is filled in.</div>
        </section>

        <section class="cmp-card block" [hidden]="step() !== 3">
          <h2 class="sec">Agreement template</h2>
          <select class="cmp-select" disabled aria-label="Agreement template"><option>Standard {{ kindLabel() }} agreement</option></select>
          <p class="hint">The document is generated from the agreement template and previewed here. Templates are added by RevOps Admin; until then the contract is saved without a document.</p>
        </section>

        <section class="cmp-card block" [hidden]="step() !== 3">
          <h2 class="sec">Internal notes</h2>
          <textarea class="cmp-input area" rows="3" name="description" [(ngModel)]="f.description" placeholder="Anything the approver should know. Not printed on the contract."></textarea>
        </section>

        <div class="actions">
          <a class="cmp-btn" [routerLink]="editingId ? ['/contracts', editingId] : ['/contracts', f.kind === 'ORDER' ? 'orders' : 'ndas']">Cancel</a>
          <span class="grow"></span>
          <button type="button" class="cmp-btn" *ngIf="step() > 1" (click)="goTo(step() - 1)" id="btn-step-back">Back</button>
          <button type="button" class="cmp-btn" *ngIf="step() < 3" (click)="save()" [disabled]="saving() || !canSave()" id="btn-save-draft-early">Save draft</button>
          <button type="button" class="cmp-btn cmp-btn--primary" *ngIf="step() < 3" (click)="goTo(step() + 1)" [disabled]="!canSave()" id="btn-step-next">Next</button>
          <button type="submit" class="cmp-btn cmp-btn--primary" *ngIf="step() === 3" [disabled]="saving() || !canSave()" id="btn-save-contract">
            {{ saving() ? 'Saving…' : (editingId ? 'Save changes' : 'Save draft') }}
          </button>
        </div>
      </form>
    </div>
  `,
  styles: [`
    .page { padding: 18px 22px 60px; max-width: 1020px; margin: 0 auto; }
    .back { font-size: 12px; color: var(--c-muted); text-decoration: none; }
    .title { margin: 4px 0 0; font-size: 22px; font-weight: 800; letter-spacing: -0.02em; }
    .subtitle { margin: 3px 0 14px; color: var(--c-muted); }
    .block { padding: 16px 18px; margin-bottom: 14px; }
    .sec { margin: 0 0 12px; font-size: 14px; font-weight: 800; }
    .grid { display: grid; grid-template-columns: 1fr 1fr; gap: 12px 16px; }
    .span2 { grid-column: span 2; }
    .fld { display: flex; flex-direction: column; gap: 5px; position: relative; }
    .lbl { font-size: 12px; font-weight: 700; color: var(--c-ink-2); }
    .cmp-input, .cmp-select { width: 100%; box-sizing: border-box; }
    .area { height: auto; padding: 8px 12px; resize: vertical; }
    .hint { margin: 8px 0 0; font-size: 12px; color: var(--c-muted); }
    .inline-add { display: flex; gap: 6px; margin-top: 4px; }
    .typeahead .menu { position: absolute; top: 100%; left: 0; right: 0; z-index: 20; list-style: none; margin: 4px 0 0; padding: 4px; max-height: 230px; overflow: auto; }
    .menu li { padding: 7px 10px; border-radius: 7px; cursor: pointer; }
    .menu li:hover { background: var(--c-brand-soft); }
    .menu small { color: var(--c-muted); }
    .lines { display: flex; flex-direction: column; gap: 8px; }
    .line { display: grid; grid-template-columns: minmax(200px, 1fr) 80px 90px 110px 120px 34px; gap: 8px; align-items: center; }
    .line--head { font-size: 11px; font-weight: 700; color: var(--c-muted); }
    .r { text-align: right; }
    .amt { font-size: 12.5px; color: var(--c-ink-2); text-align: right; }
    .amt--strong { font-weight: 800; color: var(--c-ink); }
    .lines-foot { display: flex; align-items: flex-start; justify-content: space-between; margin-top: 12px; gap: 16px; flex-wrap: wrap; }
    .totals { display: flex; flex-direction: column; gap: 4px; min-width: 260px; }
    .totals div { display: flex; justify-content: space-between; gap: 18px; font-size: 12.5px; color: var(--c-muted); }
    .totals strong { color: var(--c-ink); font-size: 13.5px; }
    .actions { display: flex; align-items: center; gap: 10px; }
    .grow { flex: 1; }
    .stepper { display: flex; list-style: none; margin: 0 0 16px; padding: 0; gap: 8px; }
    .stepper li { flex: 1; }
    .st-btn { width: 100%; display: flex; align-items: center; gap: 10px; padding: 9px 12px; border: 1px solid var(--c-line); border-radius: 12px; background: var(--c-surface); cursor: pointer; font: inherit; color: var(--c-muted); font-weight: 700; text-align: left; }
    .st-btn:disabled { opacity: .55; cursor: not-allowed; }
    .st-dot { width: 24px; height: 24px; border-radius: 50%; display: grid; place-items: center; background: var(--c-line-2); font-size: 12px; flex: none; }
    .stepper .on .st-btn { border-color: var(--c-brand-3); color: var(--c-brand); box-shadow: 0 0 0 3px var(--c-brand-ring); }
    .stepper .on .st-dot { background: var(--c-brand-3); color: #fff; }
    .stepper .done .st-dot { background: #e7f6ec; color: #15803d; }
    .rv { display: grid; grid-template-columns: repeat(auto-fill, minmax(260px, 1fr)); gap: 10px 18px; margin: 0; }
    .rv dt { font-size: 11.5px; color: var(--c-muted); font-weight: 600; } .rv dd { margin: 0; font-size: 13.5px; }
    .todo { margin-top: 14px; padding: 10px 14px; border-radius: 10px; background: var(--c-warn-soft); color: #92400e; font-size: 12.5px; }
    .todo ul { margin: 6px 0; padding-left: 18px; }
    .ok { margin-top: 14px; padding: 10px 14px; border-radius: 10px; background: #e7f6ec; color: #166534; font-size: 12.5px; font-weight: 600; }
    .menu-new { font-weight: 700; color: var(--c-brand); }
    .newlink { align-self: flex-start; border: 0; background: none; padding: 2px 0; font: inherit; font-size: 12px; font-weight: 700; color: var(--c-brand); cursor: pointer; }
    .newcust { padding: 12px 14px; display: flex; flex-direction: column; gap: 8px; background: var(--c-surface-2); }
    .newcust-row { display: grid; grid-template-columns: 1fr 1fr; gap: 10px; }
    .newcust-actions { display: flex; justify-content: flex-end; gap: 8px; }
    @media (max-width: 760px) { .stepper { flex-direction: column; } .newcust-row { grid-template-columns: 1fr; } .grid { grid-template-columns: 1fr; } .span2 { grid-column: auto; } .line { grid-template-columns: 1fr 70px 70px 34px; } .line--head, .amt { display: none; } }
  `]
})
export class ContractFormPageComponent implements OnInit {
  private api = inject(ContractApiService);
  private companyApi = inject(CompanyApiService);
  private contactApi = inject(ContactApiService);
  private dealApi = inject(DealApiService);
  private userApi = inject(UserApiService);
  private route = inject(ActivatedRoute);
  private router = inject(Router);
  private toast = inject(ToastService);
  private destroyRef = inject(DestroyRef);
  private cdr = inject(ChangeDetectorRef);
  readonly rbac = inject(RbacService);

  readonly regions = REGIONS;
  readonly currencies = CURRENCIES;

  editingId: string | null = null;
  canChangeOwner = false;
  newDomain = '';
  ncName = '';
  ncDomain = '';
  private pickedCompanyDomain = '';

  readonly step = signal(1);
  readonly newCustomerOpen = signal(false);
  readonly creatingCustomer = signal(false);
  readonly loading = signal(true);
  readonly saving = signal(false);
  readonly users = signal<UserDto[]>([]);
  readonly catalog = signal<ContractCatalog>({ dealTypes: [], categories: [], canSeeCosts: false });
  readonly companyMatches = signal<Company[]>([]);
  readonly showCompanyMenu = signal(false);
  readonly contacts = signal<Contact[]>([]);
  readonly deals = signal<Deal[]>([]);
  readonly profile = signal<AccountProfile | null>(null);
  readonly domains = computed<CompanyDomain[]>(() => this.profile()?.domains ?? []);
  readonly dealTypes = computed(() => this.catalog().dealTypes.filter(t => t.active));
  private readonly companyText$ = new Subject<string>();

  f: FormState = this.emptyForm('ORDER');
  lines: LineDraft[] = [{ skuId: '', quantity: 1, discountPercent: null }];

  kindLabel(): string { return CONTRACT_KIND_LABELS[this.f.kind]; }

  // ─── Steps ─────────────────────────────────────────────────────────────────

  steps(): string[] {
    return ['Deal and customer', this.f.kind === 'ORDER' ? 'Products and commercials' : 'NDA terms', 'Review and agreement'];
  }

  goTo(n: number): void {
    if (n < 1 || n > 3) return;
    if (n > this.step() && !this.canSave()) return;
    this.step.set(n);
    if (typeof window !== 'undefined') window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  domainName(): string {
    return this.domains().find(d => d.id === this.f.domainId)?.domain ?? '—';
  }

  dealTypeLabel(): string {
    return this.catalog().dealTypes.find(t => t.code === this.f.dealType)?.label ?? '—';
  }

  filledLines(): number { return this.lines.filter(l => l.skuId && l.quantity).length; }

  /** The same checks the server makes when a contract is submitted for approval. */
  missing(): string[] {
    const f = this.f;
    const out: string[] = [];
    if (!f.signatoryName.trim()) out.push('Signing authority name');
    if (!f.signatoryEmail.trim()) out.push('Signing authority email');
    if (!f.startDate) out.push('Start date');
    if (f.kind === 'ORDER') {
      if (!f.endDate) out.push('End date');
      if (!f.dealType) out.push('Type of deal');
      if (!f.domainId) out.push('Customer domain');
      if (!this.filledLines()) out.push('At least one product');
    } else {
      if (f.ndaMutual === null || f.ndaMutual === undefined) out.push('Mutual or one-way');
      if (!f.ndaConfidentialityYears) out.push('Confidentiality period');
    }
    return out;
  }

  // ─── New customer ──────────────────────────────────────────────────────────

  canOfferNewCustomer(): boolean {
    return !this.editingId && !this.f.companyId && this.f.companyName.trim().length >= 2 && this.rbac.can('company.create');
  }

  openNewCustomer(): void {
    this.ncName = this.f.companyName.trim();
    this.ncDomain = '';
    this.showCompanyMenu.set(false);
    this.newCustomerOpen.set(true);
  }

  /** Creates the company with its main domain, then continues the contract with it selected. */
  createCustomer(): void {
    const name = this.ncName.trim();
    const domain = this.ncDomain.trim();
    if (!name || !domain || this.creatingCustomer()) return;
    this.creatingCustomer.set(true);
    this.companyApi.create({ companyName: name, domain }).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: r => {
        const company = r.data;
        this.api.addDomain(company.id, domain).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
          next: () => this.finishNewCustomer(company),
          error: () => this.finishNewCustomer(company) // the company exists; the domain can be added from the form
        });
      },
      error: err => { this.creatingCustomer.set(false); this.toast.error(err, 'Could not create the customer'); this.cdr.markForCheck(); }
    });
  }

  private finishNewCustomer(company: Company): void {
    this.creatingCustomer.set(false);
    this.newCustomerOpen.set(false);
    this.toast.success(`${company.companyName} created`);
    this.pickCompany(company);
  }

  ngOnInit(): void {
    this.canChangeOwner = this.rbac.isAdmin() || this.rbac.can('contract.manage');
    this.api.catalog().pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: r => { this.catalog.set(r.data); this.cdr.markForCheck(); },
      error: err => this.toast.error(err, 'Could not load deal types and products')
    });
    this.userApi.list(true).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({ next: r => this.users.set(r.data ?? []) });

    this.companyText$.pipe(
      debounceTime(250),
      switchMap(q => q.trim().length < 2 ? of(null) : this.companyApi.list({ search: q.trim(), size: 8 }).pipe(catchError(() => of(null)))),
      takeUntilDestroyed(this.destroyRef)
    ).subscribe(r => { this.companyMatches.set(r?.data.content ?? []); this.cdr.markForCheck(); });

    const id = this.route.snapshot.paramMap.get('id');
    if (id) {
      this.editingId = id;
      this.api.get(id).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
        next: r => { this.fillFrom(r.data); this.loading.set(false); },
        error: err => { this.toast.error(err, 'Could not load the contract'); this.router.navigate(['/contracts']); }
      });
    } else {
      const kind: ContractKind = this.route.snapshot.queryParamMap.get('kind') === 'NDA' ? 'NDA' : 'ORDER';
      this.f = this.emptyForm(kind);
      const companyId = this.route.snapshot.queryParamMap.get('companyId');
      if (companyId) {
        this.companyApi.get(companyId).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
          next: r => this.pickCompany(r.data),
          error: () => { /* the user can pick a company by hand */ }
        });
      }
      this.loading.set(false);
    }
  }

  private emptyForm(kind: ContractKind): FormState {
    return {
      kind, title: '', companyId: '', companyName: '', domainId: '', dealId: '', ownerId: '', region: 'IND', dealType: '', currency: 'INR',
      startDate: '', endDate: '', customerName: '', customerIndustry: '', customerAddress: '',
      customerTaxId: '', vatPercent: null, signatoryContactId: '', signatoryName: '', signatoryEmail: '', signatoryPhone: '',
      signatoryDesignation: '', signatoryAddress: '', ndaMutual: true, ndaConfidentialityYears: null, ndaGoverningLaw: '',
      ndaPurpose: '', description: ''
    };
  }

  private fillFrom(c: Contract): void {
    const s = c.summary;
    this.f = {
      kind: s.kind, title: s.title, companyId: s.companyId, companyName: s.companyName, domainId: c.domainId ?? '', dealId: c.dealId ?? '',
      ownerId: s.owner?.id ?? '', region: s.region, dealType: s.dealType ?? '', currency: s.currency,
      startDate: s.startDate ?? '', endDate: s.endDate ?? '', customerName: s.customerName,
      customerIndustry: c.customerIndustry ?? '', customerAddress: c.customerAddress ?? '', customerTaxId: c.customerTaxId ?? '',
      vatPercent: c.vatPercent, signatoryContactId: c.signatoryContactId ?? '', signatoryName: s.signatoryName ?? '',
      signatoryEmail: c.signatoryEmail ?? '', signatoryPhone: c.signatoryPhone ?? '', signatoryDesignation: c.signatoryDesignation ?? '',
      signatoryAddress: c.signatoryAddress ?? '', ndaMutual: c.ndaMutual ?? true, ndaConfidentialityYears: c.ndaConfidentialityYears,
      ndaGoverningLaw: c.ndaGoverningLaw ?? '', ndaPurpose: c.ndaPurpose ?? '', description: c.description ?? ''
    };
    this.lines = c.lineItems.length
      ? c.lineItems.map(l => ({ skuId: l.skuId ?? '', quantity: l.quantity, discountPercent: l.discountPercent || null }))
      : [{ skuId: '', quantity: 1, discountPercent: null }];
    this.loadCompanyData(s.companyId);
    this.cdr.markForCheck();
  }

  // ─── Company, domains, contacts, deals ─────────────────────────────────────

  onCompanyText(text: string): void {
    this.f.companyName = text;
    if (this.f.companyId) { this.f.companyId = ''; }
    this.showCompanyMenu.set(true);
    this.companyText$.next(text);
  }

  pickCompany(c: Company): void {
    this.f.companyId = c.id;
    this.f.companyName = c.companyName;
    this.pickedCompanyDomain = c.domain ?? '';
    this.showCompanyMenu.set(false);
    this.companyMatches.set([]);
    this.f.dealId = '';
    this.f.domainId = '';
    this.f.signatoryContactId = '';
    this.loadCompanyData(c.id);
    this.cdr.markForCheck();
  }

  private loadCompanyData(companyId: string): void {
    this.api.accountProfile(companyId).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: r => {
        const p = r.data;
        this.profile.set(p);
        if (!p.domains.length && this.pickedCompanyDomain && !this.newDomain) this.newDomain = this.pickedCompanyDomain;
        // A new contract starts from the company's legal profile; the user can still change every field.
        if (!this.editingId) {
          this.f.customerName = p.legalName || this.f.companyName;
          this.f.customerIndustry = p.industry || '';
          this.f.customerAddress = p.legalAddress || '';
          this.f.customerTaxId = (this.f.region === 'IND' ? (p.gstNumber || p.vatNumber) : (p.vatNumber || p.gstNumber)) || '';
          this.f.vatPercent = p.defaultVatPercent;
          if (p.region) this.f.region = p.region;
          if (p.defaultCurrency) this.f.currency = p.defaultCurrency;
          const active = p.domains.filter(d => d.status === 'ACTIVE');
          if (active.length === 1 && !this.f.domainId) this.f.domainId = active[0].id;
        }
        this.cdr.markForCheck();
      },
      error: () => {
        this.profile.set(null);
        if (!this.editingId) this.f.customerName = this.f.companyName;
        this.cdr.markForCheck();
      }
    });
    this.contactApi.list({ companyId, size: 100 }).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: r => { this.contacts.set(r.data.content); this.cdr.markForCheck(); }, error: () => this.contacts.set([])
    });
    if (this.rbac.can('deal.view')) {
      this.dealApi.list({ companyId, size: 100 }).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
        next: r => { this.deals.set(r.data.content); this.cdr.markForCheck(); }, error: () => this.deals.set([])
      });
    }
  }

  addDomain(): void {
    const text = this.newDomain.trim();
    if (!text || !this.f.companyId) return;
    this.api.addDomain(this.f.companyId, text).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: r => {
        this.profile.set(r.data);
        const added = r.data.domains.find(d => text.toLowerCase().includes(d.domain));
        if (added) this.f.domainId = added.id;
        this.newDomain = '';
        this.cdr.markForCheck();
      },
      error: err => this.toast.error(err, 'Could not add the domain')
    });
  }

  pickContact(contactId: string): void {
    this.f.signatoryContactId = contactId;
    const c = this.contacts().find(x => x.id === contactId);
    if (!c) return;
    this.f.signatoryName = `${c.firstName} ${c.lastName}`.trim();
    this.f.signatoryEmail = c.email ?? '';
    this.f.signatoryPhone = c.phone || c.mobilePhone || '';
    this.f.signatoryDesignation = c.jobTitle ?? '';
    this.f.signatoryAddress = c.address ?? '';
  }

  // ─── Products ──────────────────────────────────────────────────────────────

  /** Active SKUs grouped as "Category / Family" for the picker. */
  readonly skuGroups = computed(() => {
    const groups: { label: string; skus: Sku[] }[] = [];
    for (const c of this.catalog().categories) {
      if (!c.active) continue;
      for (const fam of c.families) {
        const skus = fam.skus.filter(s => s.active);
        if (fam.active && skus.length) groups.push({ label: `${c.name} / ${fam.name}`, skus });
      }
    }
    return groups;
  });

  skuCount(): number { return this.skuGroups().reduce((n, g) => n + g.skus.length, 0); }

  private skuById(id: string): Sku | undefined {
    for (const g of this.skuGroups()) {
      const s = g.skus.find(x => x.id === id);
      if (s) return s;
    }
    return undefined;
  }

  priceOf(s: Sku): number | null {
    return s.prices.find(p => p.currency === this.f.currency)?.unitPrice ?? null;
  }

  private unitPrice(l: LineDraft): number | null {
    const s = l.skuId ? this.skuById(l.skuId) : undefined;
    return s ? this.priceOf(s) : null;
  }

  private lineTotal(l: LineDraft): number | null {
    const price = this.unitPrice(l);
    if (price === null || !l.quantity) return null;
    return Math.round(l.quantity * price * (100 - (l.discountPercent ?? 0))) / 100;
  }

  unitPriceText(l: LineDraft): string {
    const p = this.unitPrice(l);
    return p === null ? '' : formatMoney(p, this.f.currency);
  }

  lineTotalText(l: LineDraft): string {
    const t = this.lineTotal(l);
    return t === null ? '' : formatMoney(t, this.f.currency);
  }

  addLine(): void { this.lines = [...this.lines, { skuId: '', quantity: 1, discountPercent: null }]; }

  removeLine(i: number): void {
    this.lines = this.lines.filter((_, idx) => idx !== i);
    if (!this.lines.length) this.addLine();
  }

  totalValue(): number | null {
    const totals = this.lines.map(l => this.lineTotal(l)).filter((t): t is number => t !== null);
    return totals.length ? Math.round(totals.reduce((a, b) => a + b, 0) * 100) / 100 : null;
  }

  /** The total spread over the term in years, at least one year (the server works out the final figure). */
  acv(): number | null {
    const total = this.totalValue();
    if (total === null) return null;
    if (!this.f.startDate || !this.f.endDate) return total;
    const days = (new Date(this.f.endDate).getTime() - new Date(this.f.startDate).getTime()) / 86400000 + 1;
    const years = Math.max(days / 365, 1);
    return Math.round((total / years) * 100) / 100;
  }

  selectedRate(): number | null {
    return this.catalog().dealTypes.find(t => t.code === this.f.dealType)?.incentiveRate ?? null;
  }

  incentive(): number | null {
    const rate = this.selectedRate();
    const total = this.totalValue();
    return rate !== null && total !== null ? Math.round(total * rate) / 100 : null;
  }

  money(v: number | null): string { return formatMoney(v, this.f.currency); }

  // ─── Save ──────────────────────────────────────────────────────────────────

  canSave(): boolean {
    return !!this.f.title.trim() && !!this.f.companyId && !!this.f.currency;
  }

  save(): void {
    if (!this.canSave() || this.saving()) return;
    this.saving.set(true);
    const f = this.f;
    const nn = (s: string) => (s && s.trim() ? s.trim() : null);
    const isOrder = f.kind === 'ORDER';
    const body: ContractRequest = {
      kind: f.kind, title: f.title.trim(), companyId: f.companyId, domainId: isOrder ? nn(f.domainId) : null,
      dealId: nn(f.dealId), ownerId: nn(f.ownerId),
      region: f.region, dealType: isOrder ? nn(f.dealType) : null, currency: f.currency,
      startDate: nn(f.startDate), endDate: nn(f.endDate), termMonths: null,
      customerName: nn(f.customerName), customerIndustry: nn(f.customerIndustry), customerAddress: nn(f.customerAddress),
      customerTaxId: nn(f.customerTaxId), vatPercent: f.vatPercent, signatoryContactId: nn(f.signatoryContactId),
      signatoryName: nn(f.signatoryName), signatoryEmail: nn(f.signatoryEmail), signatoryPhone: nn(f.signatoryPhone),
      signatoryDesignation: nn(f.signatoryDesignation), signatoryAddress: nn(f.signatoryAddress),
      ndaMutual: isOrder ? null : f.ndaMutual, ndaConfidentialityYears: isOrder ? null : f.ndaConfidentialityYears,
      ndaGoverningLaw: isOrder ? null : nn(f.ndaGoverningLaw), ndaPurpose: isOrder ? null : nn(f.ndaPurpose),
      description: nn(f.description),
      lineItems: isOrder
        ? this.lines.filter(l => l.skuId && l.quantity)
            .map(l => ({ skuId: l.skuId, productName: null, quantity: Number(l.quantity), discountPercent: l.discountPercent ?? 0, unitPrice: null }))
        : []
    };
    const call = this.editingId ? this.api.update(this.editingId, body) : this.api.create(body);
    call.pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: r => {
        this.saving.set(false);
        this.toast.success(this.editingId ? 'Contract updated' : 'Draft saved');
        this.router.navigate(['/contracts', r.data.summary.id]);
      },
      error: err => { this.saving.set(false); this.toast.error(err, 'Could not save the contract'); }
    });
  }
}
