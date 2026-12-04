import { ChangeDetectionStrategy, ChangeDetectorRef, Component, DestroyRef, OnInit, inject, signal, computed } from '@angular/core';
import { gstProblem, normalizeTaxId, panProblem, taxMismatch } from '../../shared/utils/tax-ids';
import { STANDARD_INDUSTRY_OPTIONS } from '../../shared/constants/industry-options';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router, RouterModule } from '@angular/router';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { Subject, debounceTime, switchMap, of, catchError } from 'rxjs';
import { ContractApiService, TemplateOption } from '../../core/services/api/contract-api.service';
import { CompanyApiService, Company } from '../../core/services/api/company-api.service';
import { ContactApiService, Contact } from '../../core/services/api/contact-api.service';
import { DealApiService, Deal } from '../../core/services/api/deal-api.service';
import { RbacService } from '../../core/auth/rbac.service';
import { ToastService } from '../../core/services/toast.service';
import { LiveUpdatesService, onLiveChanges } from '../../core/services/live-updates.service';
import { DateInputComponent } from '../../shared/components/date-input/date-input.component';
import { CrmDatePipe } from '../../shared/pipes/crm-date.pipe';
import { LinePrices, endOfPlan, priceLine, renewalOf } from './contract-pricing';
import {
  AccountProfile,
  BILL_TO_OPTIONS,
  BillTo,
  CONTRACT_KIND_LABELS,
  CREDIT_DAYS,
  CompanyDomain,
  Contract,
  ContractCatalog,
  ContractCurrency,
  ContractKind,
  ContractRegion,
  ContractRequest,
  LineItemRequest,
  PAYMENT_PLANS,
  PaymentPlan,
  SUBSCRIPTION_PLANS,
  Sku,
  SubscriptionPlan,
  TaxType,
  formatMoney
} from './models/contract.model';

interface LineDraft {
  skuId: string;
  quantity: number;
  plan: SubscriptionPlan;
  payment: PaymentPlan;
  creditDays: number;
  domainId: string;
  domainText: string;
  startDate: string;
  endDate: string;
  renewalDate: string;
  /** While true, the end and renewal dates follow the plan and the start date; typing a date by hand switches this off. */
  endAuto: boolean;
  renewalAuto: boolean;
  /** Consider this product for renewal: only then is a renewal date asked and a renewal deal made. */
  renew: boolean;
  googlePercent: number | null;
  /** What the customer pays per unit; the line total is this x quantity. */
  unitSell: number | null;
}

interface FormState {
  kind: ContractKind;
  title: string;
  companyId: string;
  companyName: string;
  dealId: string;
  /** Type of business of the deal made with the order (New Business or Existing Business). */
  dealBusiness: string;
  /** The new deal's name; empty means the same as the contract's title. */
  dealName: string;
  /** The new deal's expected close date. */
  dealCloseDate: string;
  region: ContractRegion;
  dealType: string;
  currency: ContractCurrency;
  billTo: BillTo;
  startDate: string; // NDAs: effective from
  customerName: string;
  customerShortName: string;
  customerIndustry: string;
  customerAddress: string;
  customerTaxId: string;
  taxType: TaxType;
  vatPercent: number | null;
  signatoryContactId: string;
  signatoryName: string;
  signatoryEmail: string;
  phoneCode: string;
  phoneNumber: string;
  signatoryDesignation: string;
  ccEmails: string;
  ndaMutual: boolean;
  templateDocId: string;
  ndaConfidentialityYears: number | null;
  ndaGoverningLaw: string;
  ndaPurpose: string;
  description: string;
}

const PHONE_CODES = [
  { code: '+91', label: 'IN +91' }, { code: '+971', label: 'AE +971' }, { code: '+44', label: 'GB +44' }, { code: '+1', label: 'US +1' },
  { code: '+65', label: 'SG +65' }, { code: '+61', label: 'AU +61' }, { code: '+49', label: 'DE +49' }, { code: '+33', label: 'FR +33' },
  { code: '+966', label: 'SA +966' }, { code: '+974', label: 'QA +974' }, { code: '+968', label: 'OM +968' }, { code: '+973', label: 'BH +973' }
];

const REGION_CHIPS: { value: ContractRegion; label: string }[] = [
  { value: 'IND', label: 'India' }, { value: 'UAE', label: 'UAE' }, { value: 'UK', label: 'UK' }, { value: 'US', label: 'US' }
];

const CURRENCY_CHIPS: { value: ContractCurrency; label: string }[] = [
  { value: 'INR', label: '₹ INR' }, { value: 'AED', label: 'AED' }, { value: 'GBP', label: '£ GBP' }, { value: 'USD', label: '$ USD' }
];

const DEFAULT_PHONE_CODE: Record<ContractRegion, string> = { IND: '+91', UAE: '+971', UK: '+44', US: '+1' };
const REGION_CURRENCY: Record<ContractRegion, ContractCurrency> = { IND: 'INR', UAE: 'AED', UK: 'GBP', US: 'USD' };


@Component({
  selector: 'crm-contract-form-page',
  standalone: true,
  imports: [CommonModule, FormsModule, RouterModule, DateInputComponent, CrmDatePipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  styleUrls: ['../campaigns/ui/campaign-theme.css'],
  template: `
    <div class="page">
      <header class="head">
        <div>
          <a class="back" [routerLink]="editingId ? ['/contracts', editingId] : ['/contracts', f.kind === 'ORDER' ? 'orders' : 'ndas']">← Back</a>
          <h1 class="title">{{ editingId ? 'Edit ' : 'New ' }}{{ f.kind === 'NDA' ? 'NDA' : 'order' }}</h1>
          <p class="subtitle">Saved as a draft. Fields marked <span class="req">*</span> are required: every field of a section must be filled before the next one opens, and all of them before it can be sent for approval from the contract page.</p>
        </div>
        <div class="deal-total" *ngIf="f.kind === 'ORDER' && step() === 2">
          <span>Total deal value (ACV)</span>
          <strong id="ctr-acv-top">{{ money(acv()) }}</strong>
        </div>
      </header>

      <div class="banner banner--warn cmp-card" *ngIf="changedElsewhere()" id="ctr-changed-elsewhere" role="status">
        <strong>Someone else changed this contract.</strong> What you see here may be out of date.
        <button type="button" class="cmp-btn cmp-btn--sm" (click)="reloadFromServer()">Load the latest (discards your edits)</button>
      </div>

      <div class="banner banner--info cmp-card" *ngIf="renewalLocked()" id="ctr-renewal-lock" role="status">
        <strong>This is a renewal.</strong> Its products, domains, plans and dates are fixed. You can change the quantity and the prices, remove a product the customer is not renewing, or choose whether a product renews again. New products belong in a new deal.
      </div>

      <div class="banner banner--warn cmp-card" *ngIf="managerWarning() as w" id="ctr-manager-warning"><strong>No manager to approve first.</strong> {{ w }}</div>

      <ol class="stepper" *ngIf="!loading()" aria-label="Steps">
        <li *ngFor="let st of steps(); let i = index" [class.on]="step() === i + 1" [class.done]="step() > i + 1">
          <button type="button" class="st-btn" (click)="goTo(i + 1)" [id]="'step-' + (i + 1)">
            <span class="st-dot">{{ step() > i + 1 ? '✓' : i + 1 }}</span><span class="st-label">{{ st }}</span>
          </button>
        </li>
      </ol>

      <div *ngIf="loading()" class="cmp-card block"><div class="cmp-skeleton" style="height:16px;width:30%"></div></div>

      <form *ngIf="!loading()" (ngSubmit)="save()" #form="ngForm" novalidate [class.show-errors]="errorsShown()">

        <!-- ═══ Step 1: deal settings, customer, signing authority ═══ -->
        <section class="cmp-card block" [hidden]="step() !== 1">
          <div class="sec-head">
            <h2 class="sec">Account</h2>
            <div class="typeahead search">
              <input class="cmp-input" name="company" [ngModel]="f.companyName" (ngModelChange)="onCompanyText($event)" autocomplete="off"
                     placeholder="Search accounts…" id="ctr-company" [class.miss]="isMissing('Account (company)')" [disabled]="!!editingId || newCustomerOpen()" aria-label="Search accounts" />
              <ul class="menu cmp-card" *ngIf="companyMatches().length && showCompanyMenu()">
                <li *ngFor="let c of companyMatches()" (mousedown)="pickCompany(c)">{{ c.companyName }}<small *ngIf="c.domain"> · {{ c.domain }}</small></li>
              </ul>
              <ul class="menu cmp-card" *ngIf="!companyMatches().length && showCompanyMenu() && canOfferNewCustomer()">
                <li class="menu-new" (mousedown)="openNewCustomer()">+ Create new company "{{ f.companyName.trim() }}"</li>
              </ul>
            </div>
          </div>
          <p class="hint tight" *ngIf="!accountChosen() && !newCustomerOpen()">Start by searching for the customer's account. The customer details then fill in from the company record. A new customer is added as a company first.
            <button type="button" class="newlink" *ngIf="rbac.can('company.create')" (click)="openNewCustomer()" id="ctr-new-customer">+ New company</button></p>
          <p class="hint tight" *ngIf="accountChosen() && !editingId">Details below come from the company record, so a contract can never differ from it.
            <a class="newlink" [routerLink]="['/companies', f.companyId]" target="_blank" rel="noopener">Open the company</a></p>

          <div class="newcust cmp-card" *ngIf="newCustomerOpen()">
            <strong>New company</strong>
            <p class="hint tight">The company is created with its legal and tax details, so contracts for it always match the record.</p>
            <div class="chips" role="radiogroup" aria-label="Customer's country">
              <button type="button" class="chip" *ngFor="let r of regionChips" [class.on]="f.region === r.value" (click)="setRegion(r.value)" [id]="'ctr-nc-region-' + r.value" role="radio" [attr.aria-checked]="f.region === r.value">{{ r.label }}</button>
            </div>
            <div class="newcust-row">
              <label class="fld"><span class="lbl">Company name <b class="req">*</b></span><input class="cmp-input" name="ncName" [(ngModel)]="ncName" maxlength="255" id="ctr-nc-name" /></label>
              <label class="fld"><span class="lbl">Main domain <b class="req">*</b></span><input class="cmp-input" name="ncDomain" [(ngModel)]="ncDomain" placeholder="acme.com" maxlength="255" id="ctr-nc-domain" /></label>
              <label class="fld"><span class="lbl">Legal name</span><input class="cmp-input" name="ncLegal" [(ngModel)]="ncLegalName" placeholder="As on the registration (defaults to the company name)" maxlength="255" id="ctr-nc-legal" /></label>
              <label class="fld"><span class="lbl">Company short name <b class="req">*</b></span><input class="cmp-input" name="ncShort" [(ngModel)]="ncShort" maxlength="100" id="ctr-nc-short" /></label>
              <ng-container *ngIf="f.region === 'IND'">
                <label class="fld"><span class="lbl">GST number<b class="req">{{ ncPan.trim() ? '' : ' *' }}</b></span><input class="cmp-input" name="ncGst" [(ngModel)]="ncGst" maxlength="20" placeholder="27AAPFU0939F1ZV" id="ctr-nc-gst" />
                  <span class="warn" *ngIf="ncGstError()">{{ ncGstError() }}</span></label>
                <label class="fld"><span class="lbl">PAN<b class="req">{{ ncGst.trim() ? '' : ' *' }}</b></span><input class="cmp-input" name="ncPan" [(ngModel)]="ncPan" maxlength="12" placeholder="AAPFU0939F" id="ctr-nc-pan" />
                  <span class="warn" *ngIf="ncPanError()">{{ ncPanError() }}</span></label>
                <span class="warn span2" *ngIf="ncMismatch()">{{ ncMismatch() }}</span>
              </ng-container>
              <label class="fld" *ngIf="f.region !== 'IND'"><span class="lbl">VAT / tax number <b class="req">*</b></span><input class="cmp-input" name="ncVat" [(ngModel)]="ncVat" maxlength="50" id="ctr-nc-vat" /></label>
              <label class="fld"><span class="lbl">Industry <b class="req">*</b></span>
                <select class="cmp-select" name="ncIndustry" [(ngModel)]="ncIndustry" id="ctr-nc-industry">
                  <option value="">Select industry…</option>
                  <option *ngFor="let i of industries" [value]="i">{{ i }}</option>
                </select>
              </label>
              <label class="fld span2"><span class="lbl">Registered address <b class="req">*</b></span><input class="cmp-input" name="ncAddress" [(ngModel)]="ncAddress" maxlength="1000" id="ctr-nc-address" /></label>
            </div>
            <div class="newcust-actions">
              <button type="button" class="cmp-btn cmp-btn--sm" (click)="cancelNewCustomer()">Cancel</button>
              <button type="button" class="cmp-btn cmp-btn--sm cmp-btn--primary" (click)="createCustomer()" [disabled]="creatingCustomer() || !newCustomerReady()" id="ctr-nc-create">
                {{ creatingCustomer() ? 'Creating…' : 'Create company' }}
              </button>
            </div>
          </div>
        </section>

        <section class="cmp-card block" [hidden]="step() !== 1 || !accountChosen()">
          <h2 class="sec">{{ f.kind === 'ORDER' ? 'Deal settings' : 'NDA settings' }}</h2>
          <div class="two">
            <div class="fld"><span class="lbl">Econz entity <b class="req">*</b></span>
              <div class="chips" role="radiogroup" aria-label="Econz entity">
                <button type="button" class="chip" *ngFor="let r of regionChips" [class.on]="f.region === r.value" (click)="setRegion(r.value)" [id]="'ctr-region-' + r.value" role="radio" [attr.aria-checked]="f.region === r.value">{{ r.label }}</button>
              </div>
            </div>
            <div class="fld" *ngIf="f.kind === 'ORDER'"><span class="lbl">Deal type <b class="req">*</b></span>
              <div class="chips" role="radiogroup" aria-label="Deal type" [class.miss-box]="isMissing('Deal type')">
                <button type="button" class="chip" *ngFor="let t of dealTypes()" [class.on]="f.dealType === t.code" [disabled]="renewalLocked()" (click)="f.dealType = t.code" [id]="'ctr-deal-type-' + t.code" role="radio" [attr.aria-checked]="f.dealType === t.code">{{ t.label }} ({{ t.partnerDiscount }}%)</button>
              </div>
            </div>
            <div class="fld" *ngIf="f.kind === 'ORDER'"><span class="lbl">Currency <b class="req">*</b></span>
              <div class="chips" role="radiogroup" aria-label="Currency">
                <button type="button" class="chip" *ngFor="let c of currencyChips" [class.on]="f.currency === c.value" (click)="f.currency = c.value" [id]="'ctr-currency-' + c.value" role="radio" [attr.aria-checked]="f.currency === c.value">{{ c.label }}</button>
              </div>
            </div>
            <div class="fld" *ngIf="f.kind === 'ORDER'"><span class="lbl">Bill to <b class="req">*</b></span>
              <div class="chips" role="radiogroup" aria-label="Bill to">
                <button type="button" class="chip" *ngFor="let b of billToOptions" [class.on]="f.billTo === b.value" (click)="f.billTo = b.value" [id]="'ctr-billto-' + b.value" role="radio" [attr.aria-checked]="f.billTo === b.value">{{ b.label }}</button>
              </div>
            </div>
          </div>

          <div class="two more">
            <label class="fld"><span class="lbl">Title</span>
              <input class="cmp-input" name="title" [(ngModel)]="f.title" maxlength="255" [placeholder]="defaultTitle()" id="ctr-title" />
            </label>
          </div>
        </section>

        <section class="cmp-card block" *ngIf="f.kind === 'ORDER'" [hidden]="step() !== 1 || !accountChosen()" id="ctr-deal-section">
          <h2 class="sec">Deal</h2>
          <ng-container *ngIf="f.dealId; else newDeal">
            <div class="deal-box">
              <a class="deal-link" [routerLink]="['/deals', f.dealId]" id="ctr-deal-link">
                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71"/><path d="M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71"/></svg>
                {{ linkedDealName() || 'Open the deal' }}
              </a>
              <span class="hint tight">This order is linked to the deal above. The deal's stage and amounts update automatically from this order.</span>
            </div>
          </ng-container>
          <ng-template #newDeal>
            <p class="hint tight">A deal is created with this order. You are its owner, and its stage and amounts follow the contract.</p>
            <div class="two">
              <label class="fld"><span class="lbl">Deal name</span>
                <input class="cmp-input" name="dealName" [ngModel]="dealNameValue()" (ngModelChange)="setDealName($event)" maxlength="255" id="ctr-deal-name" />
                <span class="hint tight">The same as the contract's name unless you change it. It can be renamed on the deal later.</span>
              </label>
              <label class="fld"><span class="lbl">Expected close date <b class="req">*</b></span>
                <crm-date-input class="cmp-input" name="dealClose" [(ngModel)]="f.dealCloseDate" inputId="ctr-deal-close" [class.miss]="isMissing('Expected close date')"></crm-date-input>
              </label>
            </div>
            <div class="fld"><span class="lbl">Type of business <b class="req">*</b></span>
              <div class="chips" role="radiogroup" aria-label="Type of business">
                <button type="button" class="chip" *ngFor="let t of businessTypes" [class.on]="effectiveBusinessType() === t.value"
                        [disabled]="f.dealType === 'RENEWAL'" (click)="f.dealBusiness = t.value" [id]="'ctr-deal-biz-' + t.key" role="radio" [attr.aria-checked]="effectiveBusinessType() === t.value">{{ t.label }}</button>
              </div>
              <span class="hint tight" *ngIf="f.dealType === 'RENEWAL'">A renewal is always existing business.</span>
            </div>
          </ng-template>
        </section>

        <section class="cmp-card block" [hidden]="step() !== 1 || !accountChosen()">
          <h2 class="sec">Customer</h2>
          <p class="warn" *ngIf="lockedMissing().length">The company record has no {{ lockedMissing().join(', ') }}. <a [routerLink]="['/companies', f.companyId]" target="_blank" rel="noopener">Add it on the company</a>, then pick the account again.</p>
          <div class="two">
            <label class="fld"><span class="lbl">Customer company name <b class="req">*</b></span>
              <input class="cmp-input" name="customerName" [(ngModel)]="f.customerName" maxlength="255" id="ctr-customer-name" [class.miss]="isMissing('Customer company name')" [readOnly]="locked()" [class.locked]="locked()" />
            </label>
            <label class="fld"><span class="lbl">Company short name<b class="req">{{ star() }}</b></span>
              <input class="cmp-input" name="customerShortName" [(ngModel)]="f.customerShortName" maxlength="100" id="ctr-short-name" [class.miss]="isMissing('Company short name')" [readOnly]="locked()" [class.locked]="locked()" />
            </label>
            <div class="fld"><span class="lbl">{{ f.region === 'IND' ? 'Tax number' : 'VAT / tax number' }}<b class="req">{{ star() }}</b></span>
              <div class="taxrow">
                <div class="radios" *ngIf="f.region === 'IND'" role="radiogroup" aria-label="Tax number type">
                  <label><input type="radio" name="taxType" value="PAN" [ngModel]="f.taxType" (ngModelChange)="setTaxType($event)" /> PAN</label>
                  <label><input type="radio" name="taxType" value="GST" [ngModel]="f.taxType" (ngModelChange)="setTaxType($event)" /> GST</label>
                </div>
                <input class="cmp-input" name="customerTaxId" [(ngModel)]="f.customerTaxId" maxlength="100" id="ctr-tax-id" [class.miss]="isMissing(f.region === 'IND' ? 'Tax number (PAN or GST)' : 'VAT / tax number')" [readOnly]="locked()" [class.locked]="locked()"
                       [placeholder]="f.region !== 'IND' ? 'VAT / tax number' : (f.taxType === 'PAN' ? 'ABCDE1234F' : '27AAPFU0939F1ZV')" />
              </div>
              <span class="warn" *ngIf="taxFormatWarning()">{{ taxFormatWarning() }}</span>
            </div>
            <label class="fld"><span class="lbl">Industry<b class="req">{{ star() }}</b></span>
              <input class="cmp-input" name="customerIndustry" [(ngModel)]="f.customerIndustry" maxlength="100" id="ctr-industry" [class.miss]="isMissing('Industry')" [readOnly]="locked()" [class.locked]="locked()" />
            </label>
            <label class="fld span2"><span class="lbl">Customer company address<b class="req">{{ star() }}</b></span>
              <input class="cmp-input" name="customerAddress" [(ngModel)]="f.customerAddress" maxlength="1000" id="ctr-address" [class.miss]="isMissing('Customer company address')" [readOnly]="locked()" [class.locked]="locked()" />
            </label>
            <label class="fld" *ngIf="f.kind === 'ORDER'"><span class="lbl">VAT / GST %</span>
              <input class="cmp-input" type="number" min="0" max="100" step="any" name="vatPercent" [(ngModel)]="f.vatPercent" />
            </label>
          </div>
        </section>

        <section class="cmp-card block" [hidden]="step() !== 1 || !accountChosen()">
          <h2 class="sec">Signing authority</h2>
          <div class="two">
            <label class="fld span2"><span class="lbl">{{ f.dealId ? "Pick from the deal's contacts" : "Pick from the company's contacts" }}</span>
              <select class="cmp-select" name="signatoryContact" [ngModel]="f.signatoryContactId" (ngModelChange)="pickContact($event)" [disabled]="!f.companyId">
                <option value="">Enter manually</option>
                <option *ngFor="let c of contacts()" [value]="c.id">{{ c.firstName }} {{ c.lastName }}<ng-container *ngIf="c.jobTitle"> — {{ c.jobTitle }}</ng-container></option>
              </select>
            </label>
            <label class="fld"><span class="lbl">POC name <b class="req">*</b></span>
              <input class="cmp-input" name="signatoryName" [(ngModel)]="f.signatoryName" maxlength="255" id="ctr-sig-name" [class.miss]="isMissing('POC name')" />
            </label>
            <label class="fld"><span class="lbl">POC email <b class="req">*</b></span>
              <input class="cmp-input" type="email" name="signatoryEmail" [(ngModel)]="f.signatoryEmail" maxlength="255" id="ctr-sig-email" [class.miss]="isMissing('POC email')" />
            </label>
            <div class="fld"><span class="lbl">POC mobile number <b class="req">*</b></span>
              <div class="phone">
                <select class="cmp-select" name="phoneCode" [(ngModel)]="f.phoneCode" aria-label="Country code">
                  <option *ngFor="let p of phoneCodes" [value]="p.code">{{ p.label }}</option>
                </select>
                <input class="cmp-input" name="phoneNumber" [(ngModel)]="f.phoneNumber" maxlength="30" inputmode="tel" id="ctr-sig-phone" [class.miss]="isMissing('POC mobile number')" />
              </div>
            </div>
            <label class="fld"><span class="lbl">Designation <b class="req">*</b></span>
              <input class="cmp-input" name="signatoryDesignation" [(ngModel)]="f.signatoryDesignation" maxlength="255" id="ctr-sig-designation" [class.miss]="isMissing('Designation')" />
            </label>
            <label class="fld span2"><span class="lbl">CC email</span>
              <input class="cmp-input" name="ccEmails" [(ngModel)]="f.ccEmails" maxlength="1000" placeholder="Up to 5 addresses, separated by commas" id="ctr-cc" />
              <span class="hint tight">They get a copy of the document and of the signed contract, never the signing link or code.</span>
            </label>
          </div>
        </section>

        <!-- ═══ Step 2: products (orders) or NDA terms ═══ -->
        <section *ngIf="f.kind === 'ORDER'" [hidden]="step() !== 2">
          <h2 class="step-title">Commercials &amp; SKUs</h2>
          <p class="sample-note" id="ctr-price-notice" *ngIf="catalog().priceNotice.needsUpdate">The catalogue prices are due for an update and may be out of date. Check them before relying on this order, and contact your administrator if you are unsure.</p>
          <p class="hint" *ngIf="!skuCount()">The catalogue has no SKUs yet. Someone with contract settings access needs to add them first.</p>

          <div class="cmp-card block product" *ngFor="let l of lines; let i = index" [attr.data-line]="i">
            <div class="product-head">
              <h3>Financial terms · Product {{ i + 1 }}</h3>
              <button type="button" class="cmp-btn cmp-btn--ghost cmp-btn--icon cmp-btn--danger" *ngIf="!renewalLocked() || lines.length > 1" (click)="removeLine(i)" aria-label="Remove product" [id]="'ctr-remove-line-' + i">✕</button>
            </div>

            <div class="three">
              <label class="fld"><span class="lbl">Subscription plan</span>
                <select class="cmp-select" [name]="'plan' + i" [ngModel]="l.plan" (ngModelChange)="onPlan(l, $event)" [id]="'ctr-plan-' + i" [disabled]="renewalLocked()">
                  <option *ngFor="let p of plans" [value]="p.value">{{ p.label }}</option>
                </select>
              </label>
              <label class="fld"><span class="lbl">Payment plan</span>
                <select class="cmp-select" [name]="'pay' + i" [(ngModel)]="l.payment" [id]="'ctr-pay-' + i">
                  <option *ngFor="let p of paymentPlans" [value]="p.value">{{ p.label }}</option>
                </select>
              </label>
              <label class="fld"><span class="lbl">Credit limit</span>
                <select class="cmp-select" [name]="'credit' + i" [(ngModel)]="l.creditDays" [id]="'ctr-credit-' + i">
                  <option *ngFor="let d of creditDays" [ngValue]="d">{{ d === 0 ? 'No credit' : d + ' days' }}</option>
                </select>
              </label>
            </div>
            <p class="note" *ngIf="l.plan === 'ONE_TIME'" [id]="'ctr-onetime-note-' + i">One-time purchase: no renewal deal is created for it, and it is not counted in ARR.</p>
            <p class="note" *ngIf="l.plan === 'FLEX'">Flex: month to month. An end date is optional.</p>

            <div class="sku-row">
              <div class="fld typeahead"><span class="lbl">Domain <b class="req">*</b></span>
                <input class="cmp-input" [name]="'domain' + i" [ngModel]="l.domainText" (ngModelChange)="onDomainText(l, $event)" autocomplete="off"
                       placeholder="Start typing…" (focus)="domainMenu.set(i)" (blur)="closeDomainMenu(i)" [id]="'ctr-domain-' + i" [class.miss]="lineBad(i, 'Domain')" [disabled]="!f.companyId || renewalLocked()" />
                <ul class="menu cmp-card" *ngIf="domainMenu() === i && (domainMatches(l).length || canAddDomain(l))">
                  <li *ngFor="let d of domainMatches(l)" (mousedown)="pickDomain(l, d)" [class.lost]="d.status === 'LOST'">{{ d.domain }}<small *ngIf="d.status === 'LOST'"> · lost</small></li>
                  <li class="menu-new" *ngIf="canAddDomain(l)" (mousedown)="addDomainFor(l)">+ Add "{{ l.domainText.trim() }}" as a new domain</li>
                </ul>
              </div>
              <label class="fld"><span class="lbl">SKU <b class="req">*</b></span>
                <select class="cmp-select" [name]="'sku' + i" [(ngModel)]="l.skuId" [id]="'ctr-sku-' + i" [class.miss]="lineBad(i, 'SKU')" [disabled]="renewalLocked()">
                  <option value="">Select a SKU…</option>
                  <ng-container *ngFor="let g of skuGroups()">
                    <optgroup [label]="g.label">
                      <option *ngFor="let s of g.skus" [value]="s.id" [disabled]="!soldIn(s)">{{ s.code ? s.code + ' · ' : '' }}{{ s.name }}{{ soldIn(s) ? '' : ' (no ' + f.currency + ' price)' }}</option>
                    </optgroup>
                  </ng-container>
                </select>
              </label>
              <div class="fld"><span class="lbl">Quantity <b class="req">*</b></span>
                <div class="stepper-qty">
                  <button type="button" (click)="bump(l, -1)" aria-label="Fewer" [disabled]="l.quantity <= 1">−</button>
                  <input type="number" min="1" step="1" [name]="'qty' + i" [(ngModel)]="l.quantity" [id]="'ctr-qty-' + i" [class.miss]="lineBad(i, 'Quantity')" aria-label="Quantity" />
                  <button type="button" (click)="bump(l, 1)" aria-label="More">+</button>
                </div>
              </div>
            </div>

            <div class="two">
              <div class="fld"><span class="lbl">List price</span>
                <div class="ro" [id]="'ctr-list-' + i">{{ amount(calc(l)?.unitList) }}</div>
                <span class="warn tight" *ngIf="skuOf(l) && listPrice(l) === null" [id]="'ctr-noprice-' + i">No {{ planName(l.plan) }} price in {{ f.currency }} for this SKU. Choose another plan, or add the price in Products &amp; rates.</span>
              </div>
              <div class="fld"><span class="lbl">Partner discount</span>
                <div class="ro ro--split" [id]="'ctr-partner-' + i"><span>{{ amount(calc(l)?.unitPartner) }}</span><em>{{ partnerNote(l) }}</em></div>
              </div>
            </div>

            <label class="fld narrow"><span class="lbl">Google discount (%)</span>
              <input class="cmp-input" type="number" min="0" max="99.99" step="any" [name]="'google' + i" [(ngModel)]="l.googlePercent" placeholder="Type here…" [id]="'ctr-google-' + i" />
              <span class="hint tight">Enter extra discount % to calculate the buy price</span>
            </label>

            <div class="calc">
              <div class="fld"><span class="lbl">Buy price / net</span><div class="ro ro--plain" [id]="'ctr-buy-' + i">{{ amount(calc(l)?.unitBuy) }}</div></div>
              <div class="fld"><span class="lbl lbl--sell">Selling price <b class="req">*</b></span>
                <input class="cmp-input" type="number" min="0" step="any" [name]="'sell' + i" [(ngModel)]="l.unitSell" placeholder="Type here…" [id]="'ctr-sell-' + i" [class.miss]="lineBad(i, 'Selling price')" />
                <span class="hint tight">Per unit · {{ l.quantity || 0 }} × = {{ amount(calc(l)?.sell) || money(0) }}</span>
              </div>
              <div class="fld"><span class="lbl lbl--profit">Total profit</span>
                <div class="ro ro--profit" [class.loss]="(calc(l)?.profit ?? 0) < 0" [id]="'ctr-profit-' + i">{{ amount(calc(l)?.profit) }}</div>
              </div>
            </div>
            <div class="two calc-foot">
              <div class="fld"><span class="lbl">Margin %</span><strong [id]="'ctr-margin-' + i" [class.loss]="(calc(l)?.marginPercent ?? 0) < 0">{{ percent(calc(l)?.marginPercent) }}</strong></div>
              <div class="fld"><span class="lbl">Customer discount</span><strong [id]="'ctr-cust-discount-' + i">{{ percent(calc(l)?.customerDiscountPercent) }}</strong></div>
            </div>
            <p class="warn" *ngIf="(calc(l)?.profit ?? 0) < 0" [id]="'ctr-below-cost-' + i">Selling below the buy price. The approver will see this.</p>

            <div class="three dates">
              <label class="fld"><span class="lbl">Start date <b class="req">*</b></span>
                <crm-date-input class="cmp-input" [name]="'start' + i" [ngModel]="l.startDate" (ngModelChange)="onStart(l, $event)" [inputId]="'ctr-start-' + i" [class.miss]="lineBad(i, 'Start date')" [readonly]="renewalLocked()"></crm-date-input>
              </label>
              <label class="fld" *ngIf="l.plan !== 'ONE_TIME'"><span class="lbl">End date<ng-container *ngIf="l.plan === 'FLEX'"> (optional)</ng-container><b class="req" *ngIf="l.plan !== 'FLEX'"> *</b></span>
                <crm-date-input class="cmp-input" [name]="'end' + i" [ngModel]="l.endDate" (ngModelChange)="onEnd(l, $event)" [inputId]="'ctr-end-' + i" [class.miss]="lineBad(i, 'End date')" [readonly]="renewalLocked()"></crm-date-input>
              </label>
              <label class="fld" *ngIf="l.plan !== 'ONE_TIME' && l.renew"><span class="lbl">Renewal date <b class="req">*</b></span>
                <crm-date-input class="cmp-input" [name]="'renew' + i" [ngModel]="l.renewalDate" (ngModelChange)="onRenewal(l, $event)" [inputId]="'ctr-renew-' + i" [class.miss]="lineBad(i, 'Renewal date')"></crm-date-input>
              </label>
            </div>
            <div class="renew-row" *ngIf="l.plan !== 'ONE_TIME'">
              <label class="renew-chk"><input type="checkbox" [name]="'renews' + i" [ngModel]="l.renew" (ngModelChange)="onRenewToggle(l, $event)" [id]="'ctr-renews-' + i" /> Consider this product for renewal</label>
              <span class="hint tight" *ngIf="l.renew">A renewal deal and its draft contract are made {{ renewLeadDays }} days before the renewal date.</span>
              <span class="hint tight" *ngIf="!l.renew">No renewal deal is made for this product.</span>
            </div>
            
          </div>

          <button type="button" class="add-product" (click)="addLine()" id="ctr-add-line" *ngIf="skuCount() && !renewalLocked()">⊕ Add another product</button>

          <div class="cmp-card block totals" *ngIf="skuCount()">
            <div><span>Contract value</span><strong>{{ money(totalValue()) }}</strong></div>
            <div><span>ACV (per year)</span><strong>{{ money(acv()) }}</strong></div>
            <div><span>Total buy price</span><strong>{{ money(totalBuy()) }}</strong></div>
            <div><span>Total profit</span><strong [class.loss]="totalProfit() < 0">{{ money(totalProfit()) }}</strong></div>
          </div>
        </section>

        <section *ngIf="f.kind === 'NDA'" [hidden]="step() !== 2">
          <h2 class="step-title">Agreement terms</h2>
          <div class="cmp-card block product">
            <div class="product-head"><h3>Non-disclosure terms</h3></div>

            <p class="note" id="ctr-nda-mutual-note">Econz NDAs are mutual: both sides share confidential information.</p>

            <div class="fld" style="margin-top:16px"><span class="lbl">Confidentiality period <b class="req">*</b></span>
              <div class="chips" role="radiogroup" aria-label="Confidentiality period">
                <button type="button" class="chip" *ngFor="let y of ndaYears" [class.on]="f.ndaConfidentialityYears === y" (click)="f.ndaConfidentialityYears = y" [id]="'ctr-nda-years-' + y" role="radio" [attr.aria-checked]="f.ndaConfidentialityYears === y">{{ y }} year{{ y === 1 ? '' : 's' }}</button>
                <input class="cmp-input years-other" type="number" min="1" max="99" name="ndaYears" [(ngModel)]="f.ndaConfidentialityYears" placeholder="Other" aria-label="Other number of years" id="ctr-nda-years" [class.miss]="isMissing('Confidentiality period')" />
              </div>
            </div>

            <div class="two dates">
              <label class="fld"><span class="lbl">Effective from <b class="req">*</b></span>
                <crm-date-input class="cmp-input" name="ndaStart" [(ngModel)]="f.startDate" inputId="ctr-start" [class.miss]="isMissing('Effective from')"></crm-date-input>
              </label>
              <label class="fld"><span class="lbl">Governing law <b class="req">*</b></span>
                <input class="cmp-input" name="ndaLaw" [(ngModel)]="f.ndaGoverningLaw" maxlength="255" placeholder="India" [class.miss]="isMissing('Governing law')" />
                <span class="hint tight">Whose laws apply, for example India (disputes then go to the courts in Bangalore).</span>
              </label>
            </div>
            

            <label class="fld" style="margin-top:14px"><span class="lbl">Purpose <b class="req">*</b></span>
              <textarea class="cmp-input area" rows="3" name="ndaPurpose" [(ngModel)]="f.ndaPurpose" maxlength="1000" placeholder="sharing business leads between the Parties" [class.miss]="isMissing('Purpose')"></textarea>
              <span class="hint tight">Completes the sentence "…disclose confidential information during the course of ___", for example "sharing business leads between the Parties".</span>
            </label>
          </div>
        </section>

        <!-- ═══ Step 3: review ═══ -->
        <section class="cmp-card block" [hidden]="step() !== 3">
          <h2 class="sec">Review</h2>
          <dl class="rv">
            <div><dt>Kind</dt><dd>{{ kindLabel() }}</dd></div>
            <div><dt>Title</dt><dd>{{ f.title.trim() || defaultTitle() }}</dd></div>
            <div><dt>Customer</dt><dd>{{ f.customerName || f.companyName || '—' }}<ng-container *ngIf="f.customerShortName"> ({{ f.customerShortName }})</ng-container></dd></div>
            <div><dt>Entity · currency</dt><dd>{{ regionLabel() }} · {{ f.currency }}</dd></div>
            <div *ngIf="f.kind === 'ORDER'"><dt>Deal type · bill to</dt><dd>{{ dealTypeLabel() }} · {{ billToLabel() }}</dd></div>
            <div><dt>Signing authority</dt><dd>{{ f.signatoryName || '—' }}<ng-container *ngIf="f.signatoryEmail"> · {{ f.signatoryEmail }}</ng-container></dd></div>
            <div *ngIf="f.ccEmails.trim()"><dt>CC</dt><dd>{{ f.ccEmails }}</dd></div>
            <div *ngIf="f.kind === 'ORDER'"><dt>Contract value</dt><dd><strong>{{ money(totalValue()) }}</strong> · ACV {{ money(acv()) }}</dd></div>
            <div *ngIf="f.kind === 'ORDER'"><dt>Profit</dt><dd><strong [class.loss]="totalProfit() < 0">{{ money(totalProfit()) }}</strong> on a buy price of {{ money(totalBuy()) }}</dd></div>
            <div *ngIf="f.kind === 'NDA'"><dt>NDA</dt><dd>Mutual, {{ f.ndaConfidentialityYears || '—' }} years, from {{ f.startDate | crmDate }}</dd></div>
          </dl>

          <table class="rv-lines" *ngIf="f.kind === 'ORDER' && filledLines().length">
            <thead><tr><th>Product</th><th>Domain</th><th>Plan</th><th class="r">Qty</th><th>Period</th><th class="r">Unit price</th><th class="r">Sell</th></tr></thead>
            <tbody>
              <tr *ngFor="let l of filledLines()">
                <td>{{ skuOf(l)?.name }}</td>
                <td>{{ l.domainText || '—' }}</td>
                <td>{{ planName(l.plan) }} · {{ paymentName(l.payment) }}</td>
                <td class="r">{{ l.quantity }}</td>
                <td>{{ l.startDate | crmDate }}<ng-container *ngIf="l.endDate"> to {{ l.endDate | crmDate }}</ng-container></td>
                <td class="r">{{ money(l.unitSell) }}</td>
                <td class="r">{{ amount(calc(l)?.sell) }}</td>
              </tr>
            </tbody>
          </table>
        </section>

        <section class="cmp-card block" [hidden]="step() !== 3">
          <h2 class="sec">Agreement template</h2>
          <select class="cmp-select" [(ngModel)]="f.templateDocId" name="templateDocId" aria-label="Agreement template" id="ctr-template">
            <option *ngFor="let t of templateOptions()" [value]="t.id">{{ t.name }}{{ t.isDefault ? ' (default)' : '' }}</option>
          </select>
          <p class="hint" *ngIf="chosenTemplate() as t">{{ t.description || 'The document is drawn from this template when the contract is submitted.' }}</p>
          <p class="hint">The document is made from this template when the contract goes for approval; preview it from the contract page.</p>
        </section>

        <section class="cmp-card block" [hidden]="step() !== 3">
          <h2 class="sec">Internal notes</h2>
          <textarea class="cmp-input area" rows="3" name="description" [(ngModel)]="f.description" placeholder="Anything the approver should know. Not printed on the contract."></textarea>
        </section>

        <div class="banner banner--err cmp-card" *ngIf="formError() && (missing(step()).length || draftBlockers().length)" role="alert" id="ctr-form-error">{{ formError() }}</div>

        <div class="actions">
          <a class="cmp-btn" [routerLink]="editingId ? ['/contracts', editingId] : ['/contracts', f.kind === 'ORDER' ? 'orders' : 'ndas']">Cancel</a>
          <span class="grow"></span>
          <button type="button" class="cmp-btn" *ngIf="step() > 1" (click)="goTo(step() - 1)" id="btn-step-back">Back</button>
          <button type="button" class="cmp-btn" *ngIf="step() < 3" (click)="save()" [disabled]="saving()" id="btn-save-draft-early">Save draft</button>
          <button type="button" class="cmp-btn cmp-btn--primary" *ngIf="step() < 3" (click)="goTo(step() + 1)" id="btn-step-next">Next step →</button>
          <button type="submit" class="cmp-btn cmp-btn--primary" *ngIf="step() === 3" [disabled]="saving()" id="btn-save-contract">
            {{ saving() ? 'Saving…' : (editingId ? 'Save changes' : 'Save draft') }}
          </button>
        </div>
      </form>
    </div>
  `,
  styles: [`
    .page { padding: 0 0 28px; zoom: 0.8; }
    .banner { padding: 10px 14px; margin-bottom: 12px; font-size: 13px; }
    .banner--warn { background: var(--warning-bg); border-color: var(--warning-border); color: var(--warning); }
    .banner--info { background: var(--c-info-soft, var(--primary-50)); border-color: var(--primary-200); color: var(--brand-text); }
    .head { display: flex; justify-content: space-between; align-items: flex-start; gap: 16px; flex-wrap: wrap; }
    .back { font-size: 12px; color: var(--c-muted); text-decoration: none; }
    .title { margin: 4px 0 0; font-size: 22px; font-weight: 800; letter-spacing: -0.02em; }
    .subtitle { margin: 3px 0 14px; color: var(--c-muted); }
    .deal-total { text-align: right; display: flex; flex-direction: column; gap: 2px; } .deal-total span { font-size: 11.5px; color: var(--c-muted); font-weight: 600; }
    .deal-total strong { font-size: 24px; color: var(--c-brand-3); font-variant-numeric: tabular-nums; }
    .block { padding: 16px 18px; margin-bottom: 14px; }
    .sec { margin: 0 0 12px; font-size: 14px; font-weight: 800; }
    .sec-head { display: flex; justify-content: space-between; align-items: center; gap: 14px; margin-bottom: 4px; flex-wrap: wrap; } .sec-head .sec { margin: 0; }
    .step-title { margin: 6px 0 12px; font-size: 20px; font-weight: 800; }
    .typeahead { position: relative; }
    .search { width: 260px; max-width: 100%; }
    .search .menu { left: auto; right: 0; min-width: 340px; max-width: 90vw; }
    .two { display: grid; grid-template-columns: 1fr 1fr; gap: 14px 18px; margin-top: 12px; }
    .three { display: grid; grid-template-columns: repeat(3, 1fr); gap: 14px 18px; margin-top: 10px; }
    .more { border-top: 1px solid var(--c-line-2); padding-top: 12px; margin-top: 16px; grid-template-columns: repeat(3, 1fr); }
    .span2 { grid-column: span 2; }
    .fld { display: flex; flex-direction: column; gap: 5px; position: relative; min-width: 0; }
    .lbl { font-size: 11.5px; font-weight: 700; color: var(--c-ink-2); text-transform: uppercase; letter-spacing: .02em; }
    .lbl--sell { color: var(--c-brand-3); } .lbl--profit { color: var(--warning); }
    .cmp-input, .cmp-select { width: 100%; box-sizing: border-box; }
    .area { height: auto; padding: 8px 12px; resize: vertical; }
    .hint { margin: 8px 0 0; font-size: 12px; color: var(--c-muted); } .hint.tight { margin: 2px 0 0; font-size: 11.5px; }
    .warn { margin: 4px 0 0; font-size: 12px; color: var(--c-danger); font-weight: 600; }
    .sample-note { margin: 0 0 10px; padding: 6px 12px; border-radius: 9px; font-size: 12px; background: var(--warning-bg); border: 1px solid var(--warning-border); color: var(--warning); }
    .note { margin: 10px 0 0; padding: 8px 12px; border-radius: 9px; background: var(--c-info-soft); color: var(--brand-text); font-size: 12.5px; }
    .chips { display: flex; flex-wrap: wrap; gap: 8px; }
    .deal-fld { display: flex; flex-direction: column; gap: 6px; }
    .deal-fld .chips.deal-type { margin-top: 2px; }
    .chip:disabled { opacity: .55; cursor: not-allowed; }
    .renew-row { display: flex; align-items: center; gap: 12px; flex-wrap: wrap; margin-top: 8px; }
    .renew-chk { display: inline-flex; align-items: center; gap: 8px; font-size: 12.5px; font-weight: 700; color: var(--c-ink-2); cursor: pointer; }
    .renew-chk input { width: 16px; height: 16px; accent-color: var(--c-brand-3, var(--brand-text)); }
    /* A required field that is still empty after a failed Next or Save. */
    .miss, .show-errors .miss { border-color: var(--danger) !important; box-shadow: 0 0 0 2px rgba(185, 28, 28, .16) !important; }
    .miss-box { outline: 2px solid color-mix(in srgb, var(--danger) 45%, transparent); outline-offset: 3px; border-radius: 10px; }
    .banner--err { background: var(--danger-light); border-color: var(--danger); color: var(--danger-hover); font-weight: 600; margin: 4px 0 10px; }
    .deal-box { display: flex; flex-direction: column; align-items: flex-start; gap: 6px; }
    .deal-link { display: inline-flex; align-items: center; gap: 7px; max-width: 100%; padding: 6px 14px; border-radius: 999px; font-size: 13px; font-weight: 700; color: var(--accent-text); background: color-mix(in srgb, var(--accent) 10%, var(--bg-surface)); border: 1px solid color-mix(in srgb, var(--accent) 30%, var(--border)); text-decoration: none; transition: background .2s, border-color .2s; }
    .deal-link:hover { background: color-mix(in srgb, var(--accent) 18%, var(--bg-surface)); border-color: var(--accent); text-decoration: none; }
    .deal-error { font-size: 12px; font-weight: 600; color: var(--danger); }
    .chip { border: 1px solid var(--c-line); background: var(--c-surface); border-radius: 999px; padding: 6px 14px; font: inherit; font-size: 12.5px; font-weight: 600; color: var(--c-ink-2); cursor: pointer; transition: background .12s, border-color .12s; }
    .chip:hover { border-color: var(--c-brand-3); }
    .chip.on { background: var(--c-brand-soft); border-color: var(--c-brand-3); color: var(--c-brand); font-weight: 800; box-shadow: 0 0 0 2px var(--c-brand-ring); }
    .taxrow { display: flex; align-items: center; gap: 12px; } .taxrow .cmp-input { flex: 1; }
    .radios { display: flex; gap: 12px; font-size: 12.5px; font-weight: 600; flex: none; } .radios label { display: flex; align-items: center; gap: 4px; cursor: pointer; }
    .phone { display: grid; grid-template-columns: 112px 1fr; gap: 8px; }
    .typeahead .menu { position: absolute; top: 100%; left: 0; right: 0; z-index: 20; list-style: none; margin: 4px 0 0; padding: 4px; max-height: 230px; overflow: auto; }
    .menu li { padding: 7px 10px; border-radius: 7px; cursor: pointer; font-size: 13px; }
    .menu li:hover { background: var(--c-brand-soft); } .menu li.lost { color: var(--c-muted); } .menu small { color: var(--c-muted); }
    .menu-new { font-weight: 700; color: var(--c-brand); }
    .locked { background: var(--c-surface-2); color: var(--c-ink-2); cursor: not-allowed; }
    .newlink { border: 0; background: none; padding: 0 0 0 6px; font: inherit; font-size: 12px; font-weight: 700; color: var(--c-brand); cursor: pointer; }
    .newcust { padding: 12px 14px; display: flex; flex-direction: column; gap: 8px; background: var(--c-surface-2); margin-top: 10px; }
    .newcust-row { display: grid; grid-template-columns: 1fr 1fr; gap: 10px 14px; }
    .newcust-actions { display: flex; justify-content: flex-end; gap: 8px; }
    .product { border-radius: 16px; }
    .product-head { display: flex; justify-content: space-between; align-items: center; border-bottom: 1px solid var(--c-line-2); padding-bottom: 10px; margin-bottom: 4px; }
    .product-head h3 { margin: 0; font-size: 14px; font-weight: 800; }
    .sku-row { display: grid; grid-template-columns: 1fr 1.6fr 150px; gap: 14px 18px; margin-top: 12px; }
    .stepper-qty { display: flex; align-items: center; border: 1px solid var(--c-line); border-radius: 10px; overflow: hidden; height: 38px; background: var(--c-surface); }
    .stepper-qty button { width: 34px; height: 100%; border: 0; background: var(--c-brand-soft); color: var(--c-brand); font-size: 16px; font-weight: 800; cursor: pointer; }
    .stepper-qty button:disabled { opacity: .45; cursor: default; }
    .stepper-qty input { flex: 1; min-width: 0; width: 100%; border: 0; text-align: center; font: inherit; background: transparent; color: inherit; -moz-appearance: textfield; outline: none; }
    .stepper-qty input::-webkit-outer-spin-button, .stepper-qty input::-webkit-inner-spin-button { -webkit-appearance: none; margin: 0; }
    .ro { min-height: 38px; box-sizing: border-box; display: flex; align-items: center; padding: 0 12px; border-radius: 10px; background: var(--c-brand-soft); font-weight: 700; font-variant-numeric: tabular-nums; color: var(--c-ink); }
    .ro--split { justify-content: space-between; } .ro--split em { font-style: normal; font-size: 12px; color: var(--c-muted); font-weight: 600; }
    .ro--plain { background: transparent; padding-left: 0; }
    .ro--profit { background: var(--success-bg); color: var(--success); } .ro--profit.loss { background: var(--c-danger-soft); color: var(--danger-hover); }
    .narrow { max-width: 320px; margin-top: 14px; }
    .calc { margin-top: 14px; padding: 12px 14px; border-radius: 14px; background: var(--c-brand-soft); display: grid; grid-template-columns: repeat(3, 1fr); gap: 14px 18px; }
    .calc-foot { margin-top: 12px; } .calc-foot strong { font-size: 15px; }
    .dates { border-top: 1px solid var(--c-line-2); margin-top: 16px; padding-top: 14px; }
    .loss { color: var(--danger); }
    .years-other { width: 100px; border-radius: 999px; text-align: center; }
    .add-product { width: 100%; padding: 12px; border: 1.5px dashed var(--c-line); border-radius: 14px; background: transparent; font: inherit; font-weight: 700; color: var(--c-muted); cursor: pointer; margin-bottom: 14px; }
    .add-product:hover { border-color: var(--c-brand-3); color: var(--c-brand); }
    .totals { display: grid; grid-template-columns: repeat(4, 1fr); gap: 12px; }
    .totals div { display: flex; flex-direction: column; gap: 3px; } .totals span { font-size: 11.5px; color: var(--c-muted); font-weight: 600; } .totals strong { font-size: 16px; font-variant-numeric: tabular-nums; }
    .actions { display: flex; align-items: center; gap: 10px; }
    .grow { flex: 1; }
    .stepper { display: flex; list-style: none; margin: 0 0 16px; padding: 0; gap: 8px; }
    .stepper li { flex: 1; }
    .st-btn { width: 100%; display: flex; align-items: center; gap: 10px; padding: 9px 12px; border: 1px solid var(--c-line); border-radius: 12px; background: var(--c-surface); cursor: pointer; font: inherit; color: var(--c-muted); font-weight: 700; text-align: left; }
    .st-btn:disabled { opacity: .55; cursor: not-allowed; }
    .st-dot { width: 24px; height: 24px; border-radius: 50%; display: grid; place-items: center; background: var(--c-line-2); font-size: 12px; flex: none; }
    .stepper .on .st-btn { border-color: var(--c-brand-3); color: var(--c-brand); box-shadow: 0 0 0 3px var(--c-brand-ring); }
    .stepper .on .st-dot { background: var(--c-brand-3); color: var(--text-on-primary); }
    .stepper .done .st-dot { background: var(--success-bg); color: var(--success); }
    .rv { display: grid; grid-template-columns: repeat(auto-fill, minmax(260px, 1fr)); gap: 10px 18px; margin: 0; }
    .rv dt { font-size: 11.5px; color: var(--c-muted); font-weight: 600; } .rv dd { margin: 0; font-size: 13.5px; }
    .rv-lines { width: 100%; border-collapse: collapse; margin-top: 16px; font-size: 12.5px; }
    .rv-lines th { text-align: left; font-size: 11px; color: var(--c-muted); padding: 6px 8px; border-bottom: 1px solid var(--c-line); } .rv-lines td { padding: 7px 8px; border-bottom: 1px solid var(--c-line-2); }
    .rv-lines .r { text-align: right; }
    .req { color: var(--danger); font-weight: 800; }
    @media (max-width: 760px) {
      .stepper { flex-direction: column; } .newcust-row, .two, .three, .more, .sku-row, .calc, .totals { grid-template-columns: 1fr; } .span2 { grid-column: auto; }
      .search { width: 100%; } .taxrow { flex-direction: column; align-items: stretch; }
    }
  `]
})
export class ContractFormPageComponent implements OnInit {
  private api = inject(ContractApiService);
  private companyApi = inject(CompanyApiService);
  private contactApi = inject(ContactApiService);
  private dealApi = inject(DealApiService);
  private route = inject(ActivatedRoute);
  private router = inject(Router);
  private toast = inject(ToastService);
  private destroyRef = inject(DestroyRef);
  private cdr = inject(ChangeDetectorRef);
  readonly rbac = inject(RbacService);

  readonly regionChips = REGION_CHIPS;
  readonly currencyChips = CURRENCY_CHIPS;
  readonly billToOptions = BILL_TO_OPTIONS;
  readonly plans = SUBSCRIPTION_PLANS;
  readonly paymentPlans = PAYMENT_PLANS;
  readonly creditDays = CREDIT_DAYS;
  readonly phoneCodes = PHONE_CODES;
  readonly ndaYears = [1, 2, 3, 5, 7, 10];

  editingId: string | null = null;
  /** The contract's updatedAt when this page loaded it; a different value on the server means someone else saved. */
  private loadedUpdatedAt: string | null = null;
  readonly changedElsewhere = signal(false);
  private live = inject(LiveUpdatesService);

  constructor() {
    // Price list and templates stay current; an open contract is never overwritten under the person editing it,
    // they get a notice instead.
    onLiveChanges(this.live.watch(c => c.type === 'CATALOG' || c.type === 'TEMPLATE'), () => {
      this.api.catalog().pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
        next: r => { this.catalog.set(r.data); this.cdr.markForCheck(); }, error: () => {}
      });
      this.loadTemplates(this.f.kind);
    });
    onLiveChanges(this.live.watch(c => c.type === 'CONTRACT' && !!this.editingId && c.recordId === this.editingId), () => {
      if (!this.editingId || this.saving()) return;
      this.api.get(this.editingId).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
        next: r => {
          if (this.loadedUpdatedAt && r.data.summary.updatedAt !== this.loadedUpdatedAt) {
            this.changedElsewhere.set(true);
            this.cdr.markForCheck();
          }
        },
        error: () => {}
      });
    });
  }

  /** Throws away the edits on screen and loads what is saved now. */
  reloadFromServer(): void {
    if (!this.editingId) return;
    this.api.get(this.editingId).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: r => {
        this.fillFrom(r.data);
        this.loadedUpdatedAt = r.data.summary.updatedAt;
        this.changedElsewhere.set(false);
        this.cdr.markForCheck();
      },
      error: err => this.toast.error(err, 'Could not load the contract')
    });
  }
  ncName = '';
  ncDomain = '';
  ncLegalName = '';
  ncShort = '';
  ncGst = '';
  ncPan = '';
  ncVat = '';
  ncIndustry = '';
  ncAddress = '';
  readonly industries = STANDARD_INDUSTRY_OPTIONS;
  /** The GST number and the PAN of the company, so switching between them shows the right one. */
  private taxStash: Record<string, string> = { GST: '', PAN: '' };
  private pickedCompanyDomain = '';

  readonly step = signal(1);
  readonly newCustomerOpen = signal(false);
  readonly creatingCustomer = signal(false);
  readonly loading = signal(true);
  readonly saving = signal(false);
  readonly catalog = signal<ContractCatalog>({ dealTypes: [], categories: [], priceNotice: { needsUpdate: false, changedAt: null, changedByName: null } });
  readonly templateOptions = signal<TemplateOption[]>([]);
  readonly companyMatches = signal<Company[]>([]);
  readonly showCompanyMenu = signal(false);
  readonly domainMenu = signal<number | null>(null);
  readonly contacts = signal<Contact[]>([]);
  readonly profile = signal<AccountProfile | null>(null);
  readonly domains = computed<CompanyDomain[]>(() => this.profile()?.domains ?? []);

  /** Shown once a company is chosen: who approves before RevOps is its account manager. */
  managerWarning(): string | null {
    const p = this.profile();
    if (!p || !this.f.companyId) return null;
    if (p.team.some(m => m.role === 'ACCOUNT_MANAGER')) return null;
    return `This company has no account manager, so this ${this.f.kind === 'NDA' ? 'NDA' : 'order'} goes straight to RevOps for approval. Add an account manager on the company page to have them approve it first.`;
  }
  readonly dealTypes = computed(() => this.catalog().dealTypes.filter(t => t.active));
  private readonly companyText$ = new Subject<string>();

  f: FormState = this.emptyForm('ORDER');
  lines: LineDraft[] = [this.blankLine()];

  kindLabel(): string { return CONTRACT_KIND_LABELS[this.f.kind]; }

  /** The asterisk of a required field: orders and NDAs need the same company and signing details. */
  star(): string { return ' *'; }

  // ─── Steps ─────────────────────────────────────────────────────────────────

  steps(): string[] {
    return this.f.kind === 'ORDER'
      ? ['Deal and customer', 'Products and commercials', 'Review and agreement']
      : ['Parties and signatory', 'NDA terms', 'Review and agreement'];
  }

  /** Going back is always possible; going forward needs every section before the target to be complete. */
  canGoTo(n: number): boolean {
    if (n <= this.step()) return true;
    for (let k = 1; k < n; k++) if (this.missing(k).length) return false;
    return true;
  }

  goTo(n: number): void {
    if (n < 1 || n > 3) return;
    if (n > this.step()) {
      for (let k = 1; k < n; k++) {
        const gaps = this.missing(k);
        if (gaps.length) {
          // stop in the first section that is not complete, and say what is missing
          this.step.set(k);
          this.showMissing(gaps);
          return;
        }
      }
    }
    this.formError.set('');
    this.errorsShown.set(false);
    this.step.set(n);
    if (typeof window !== 'undefined') window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  // ─── Required fields ───────────────────────────────────────────────────────

  /** After a failed Next / Save: the fields to mark in red and the line that lists them. */
  readonly errorsShown = signal(false);
  readonly formError = signal('');

  private showMissing(gaps: string[]): void {
    this.errorsShown.set(true);
    this.formError.set('These fields are required: ' + gaps.join(', ') + '.');
    if (typeof window !== 'undefined') setTimeout(() => document.querySelector('.show-errors .ng-invalid, .show-errors .miss')?.scrollIntoView({ behavior: 'smooth', block: 'center' }), 0);
    this.cdr.markForCheck();
  }

  /** What a section still lacks, by the name on the form. Section 3 is only a review. */
  missing(step: number): string[] {
    const f = this.f, out: string[] = [];
    const blank = (v: string | null | undefined) => !v || !v.trim();
    if (step === 1) {
      if (!f.companyId) out.push('Account (company)');
      if (f.kind === 'ORDER') {
        if (blank(f.dealType)) out.push('Deal type');
        if (!f.dealId && !this.editingId && blank(f.dealCloseDate)) out.push('Expected close date');
      }
      if (blank(f.customerName)) out.push('Customer company name');
      if (blank(f.customerShortName)) out.push('Company short name');
      if (blank(f.customerTaxId)) out.push(f.region === 'IND' ? 'Tax number (PAN or GST)' : 'VAT / tax number');
      if (blank(f.customerIndustry)) out.push('Industry');
      if (blank(f.customerAddress)) out.push('Customer company address');
      if (blank(f.signatoryName)) out.push('POC name');
      if (blank(f.signatoryEmail)) out.push('POC email');
      if (blank(f.phoneNumber)) out.push('POC mobile number');
      if (blank(f.signatoryDesignation)) out.push('Designation');
    } else if (step === 2) {
      if (f.kind === 'NDA') {
        if (!f.ndaConfidentialityYears) out.push('Confidentiality period');
        if (blank(f.startDate)) out.push('Effective from');
        if (blank(f.ndaGoverningLaw)) out.push('Governing law');
        if (blank(f.ndaPurpose)) out.push('Purpose');
      } else {
        const started = this.lines.filter(l => this.lineStarted(l));
        if (!started.length) out.push('At least one product');
        this.lines.forEach((l, i) => { if (this.lineStarted(l)) for (const g of this.lineGaps(l)) out.push(`${g} (product ${i + 1})`); });
      }
    }
    return out;
  }

  /** A product line the user has begun, by anything beyond what a blank line already holds. */
  lineStarted(l: LineDraft): boolean {
    return !!(l.skuId || l.domainText.trim() || l.startDate || l.endDate || l.renewalDate || l.unitSell !== null || l.googlePercent);
  }

  lineGaps(l: LineDraft): string[] {
    const out: string[] = [];
    if (!l.skuId) out.push('SKU');
    if (!(l.quantity > 0)) out.push('Quantity');
    if (!l.domainId) out.push('Domain');
    if (!l.startDate) out.push('Start date');
    if (l.plan !== 'ONE_TIME' && l.plan !== 'FLEX' && !l.endDate) out.push('End date');
    if (l.plan !== 'ONE_TIME' && l.renew && !l.renewalDate) out.push('Renewal date');
    if (!(l.unitSell !== null && Number(l.unitSell) > 0)) out.push('Selling price');
    return out;
  }

  /** Marks a product field red after a failed Next or Save. With no product started at all, the first one is what is missing. */
  lineBad(i: number, gap: string): boolean {
    if (!this.errorsShown() || this.step() !== 2) return false;
    const l = this.lines[i];
    if (l && this.lineStarted(l)) return this.lineGaps(l).includes(gap);
    return i === 0 && !this.lines.some(x => this.lineStarted(x)) && ['SKU', 'Domain', 'Start date', 'Selling price'].includes(gap);
  }

  /** Whether any field of the section has been touched (a blank section may be left empty in a first draft). */
  private sectionStarted(step: number): boolean {
    const f = this.f;
    if (step !== 2) return true;
    if (f.kind === 'NDA') return !!(f.ndaConfidentialityYears || f.startDate || f.ndaGoverningLaw.trim() || f.ndaPurpose.trim());
    return this.lines.some(l => this.lineStarted(l));
  }

  /**
   * A first draft saved by hand needs the first section complete, and a later section either complete or untouched.
   * Saving changes to a draft that exists (including one the system made) is always allowed.
   */
  draftBlockers(): string[] {
    if (this.editingId) return [];
    const first = this.missing(1);
    if (first.length) return first;
    if (this.sectionStarted(2)) return this.f.kind === 'ORDER' ? this.missing(2).filter(m => m !== 'At least one product') : this.missing(2);
    return [];
  }

  /** Required fields in red: bound to the form so a field turns red as soon as it is filled. */
  isMissing(label: string): boolean {
    return this.errorsShown() && this.missing(this.step()).some(m => m === label || m.startsWith(label + ' ('));
  }

  regionLabel(): string { return REGION_CHIPS.find(r => r.value === this.f.region)?.label ?? this.f.region; }

  dealTypeLabel(): string {
    const t = this.catalog().dealTypes.find(x => x.code === this.f.dealType);
    return t ? `${t.label} (${t.partnerDiscount}%)` : '—';
  }

  billToLabel(): string { return BILL_TO_OPTIONS.find(b => b.value === this.f.billTo)?.label ?? '—'; }

  /** What the contract is called when no title is typed: the customer and the deal type. */
  defaultTitle(): string {
    const who = this.f.customerShortName.trim() || this.f.customerName.trim() || this.f.companyName.trim() || 'Customer';
    const t = this.catalog().dealTypes.find(x => x.code === this.f.dealType);
    return this.f.kind === 'NDA' ? `NDA - ${who}` : `${who} - ${t ? t.label : 'Order'}`;
  }

  /** A soft hint, never a block: the same checks the company record makes on Indian PAN and GST numbers. */
  taxFormatWarning(): string {
    const v = this.f.customerTaxId;
    if (!v.trim() || this.f.region !== 'IND') return '';
    if (this.f.taxType === 'GST') { const p = gstProblem(v); return p ? p + ' Please check it.' : ''; }
    if (this.f.taxType === 'PAN') { const p = panProblem(v); return p ? p + ' Please check it.' : ''; }
    return '';
  }

  filledLines(): LineDraft[] { return this.lines.filter(l => l.skuId && l.quantity > 0); }

  // ─── New customer ──────────────────────────────────────────────────────────

  /** Nothing but the account search is open until a company is chosen (or a contract is being edited). */
  accountChosen(): boolean { return !!this.f.companyId || !!this.editingId; }

  /** A new contract copies the company record and cannot change it, so the two can never differ. */
  locked(): boolean { return !!this.f.companyId; }

  /** Which of the required details the company record lacks, for a contract that cannot fix them itself. */
  lockedMissing(): string[] {
    if (!this.locked() || !this.profile()) return [];
    const f = this.f, out: string[] = [];
    if (!f.customerShortName.trim()) out.push('short name');
    if (!f.customerTaxId.trim()) out.push(f.region === 'IND' ? 'GST number or PAN' : 'VAT / tax number');
    if (!f.customerIndustry.trim()) out.push('industry');
    if (!f.customerAddress.trim()) out.push('address');
    return out;
  }

  setTaxType(t: string): void {
    if (t === this.f.taxType) return;
    this.taxStash[this.f.taxType] = this.f.customerTaxId;
    this.f.taxType = t as TaxType;
    this.f.customerTaxId = this.taxStash[t] ?? '';
  }

  ncGstError(): string { return gstProblem(this.ncGst); }
  ncPanError(): string { return panProblem(this.ncPan); }
  ncMismatch(): string { return this.ncGstError() || this.ncPanError() ? '' : taxMismatch(this.ncGst, this.ncPan); }

  newCustomerReady(): boolean {
    const india = this.f.region === 'IND';
    const tax = india ? !!(this.ncGst.trim() || this.ncPan.trim()) && !this.ncGstError() && !this.ncPanError() && !this.ncMismatch() : !!this.ncVat.trim();
    return !!(this.ncName.trim() && this.ncDomain.trim() && this.ncShort.trim() && this.ncIndustry && this.ncAddress.trim() && tax);
  }

  cancelNewCustomer(): void { this.newCustomerOpen.set(false); }

  canOfferNewCustomer(): boolean {
    return !this.editingId && !this.f.companyId && this.f.companyName.trim().length >= 2 && this.rbac.can('company.create');
  }

  openNewCustomer(): void {
    this.ncName = this.f.companyName.trim();
    this.ncDomain = '';
    this.ncShort = this.ncName.split(/\s+/)[0] ?? '';
    this.showCompanyMenu.set(false);
    this.newCustomerOpen.set(true);
  }

  /** Creates the company with its main domain, then continues the contract with it selected. */
  createCustomer(): void {
    if (this.creatingCustomer() || !this.newCustomerReady()) return;
    const name = this.ncName.trim();
    const domain = this.ncDomain.trim();
    const india = this.f.region === 'IND';
    const gst = india ? normalizeTaxId(this.ncGst) : '';
    const pan = india ? normalizeTaxId(this.ncPan) : '';
    const vat = india ? '' : this.ncVat.trim();
    this.creatingCustomer.set(true);
    this.companyApi.create({
      companyName: name, domain, industry: this.ncIndustry, address: this.ncAddress.trim(),
      gstNumber: gst || undefined, panNumber: pan || undefined, vatNumber: vat || undefined
    }).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: r => {
        const company = r.data;
        // The legal profile is what contracts copy from, so it gets the rest of the details right away.
        const profile = {
          legalName: this.ncLegalName.trim() || name, shortName: this.ncShort.trim(), gstNumber: gst || null, vatNumber: vat || null, panNumber: pan || null,
          taxNotes: null, legalAddress: this.ncAddress.trim(), industry: this.ncIndustry, region: this.f.region,
          defaultCurrency: REGION_CURRENCY[this.f.region], defaultVatPercent: india ? 18 : null
        };
        this.api.saveAccountProfile(company.id, profile).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
          next: () => this.addDomainThenFinish(company, domain),
          error: err => { this.toast.error(err, 'The company was created, but its legal details were not saved. Add them on the company.'); this.addDomainThenFinish(company, domain); }
        });
      },
      error: err => { this.creatingCustomer.set(false); this.toast.error(err, 'Could not create the company'); this.cdr.markForCheck(); }
    });
  }

  private addDomainThenFinish(company: Company, domain: string): void {
    this.api.addDomain(company.id, domain).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: () => this.finishNewCustomer(company),
      error: () => this.finishNewCustomer(company) // the company exists; a domain can be added on the product
    });
  }

  private finishNewCustomer(company: Company): void {
    this.creatingCustomer.set(false);
    this.newCustomerOpen.set(false);
    this.toast.success(`${company.companyName} created`);
    this.ncName = this.ncDomain = this.ncLegalName = this.ncShort = this.ncGst = this.ncPan = this.ncVat = this.ncIndustry = this.ncAddress = '';
    this.pickCompany(company);
  }

  ngOnInit(): void {
    this.api.catalog().pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: r => {
        this.catalog.set(r.data);
        this.applyDefaultDealType();
        this.cdr.markForCheck();
      },
      error: err => this.toast.error(err, 'Could not load deal types and products')
    });

    this.companyText$.pipe(
      debounceTime(250),
      switchMap(q => q.trim().length < 2 ? of(null) : this.companyApi.list({ search: q.trim(), size: 8 }).pipe(catchError(() => of(null)))),
      takeUntilDestroyed(this.destroyRef)
    ).subscribe(r => { this.companyMatches.set(r?.data.content ?? []); this.cdr.markForCheck(); });

    const id = this.route.snapshot.paramMap.get('id');
    if (id) {
      this.editingId = id;
      this.api.get(id).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
        next: r => { this.fillFrom(r.data); this.loadedUpdatedAt = r.data.summary.updatedAt; this.loadTemplates(r.data.summary.kind); this.loading.set(false); },
        error: err => { this.toast.error(err, 'Could not load the contract'); this.router.navigate(['/contracts']); }
      });
    } else {
      const kind: ContractKind = this.route.snapshot.queryParamMap.get('kind') === 'NDA' ? 'NDA' : 'ORDER';
      this.f = this.emptyForm(kind);
      this.applyDefaultDealType();
      this.loadTemplates(kind);
      const companyId = this.route.snapshot.queryParamMap.get('companyId');
      const fromDeal = kind === 'ORDER' ? this.route.snapshot.queryParamMap.get('dealId') : null;
      if (fromDeal) {
        // "Create order" on a deal page: the order starts from the deal's company and name, linked to the deal
        this.dealApi.get(fromDeal).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
          next: d => {
            const deal = d.data;
            this.companyApi.get(deal.companyId).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
              next: r => {
                this.pickCompany(r.data);
                this.f.dealId = deal.id;
                this.linkedDealName.set(deal.dealName);
                this.loadContactsFor(deal.companyId);
                if (!this.f.title) this.f.title = deal.dealName;
                this.cdr.markForCheck();
              },
              error: () => { /* the user can pick a company by hand */ }
            });
          },
          error: () => { /* the user can pick the deal by hand */ }
        });
      } else if (companyId) {
        this.companyApi.get(companyId).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
          next: r => this.pickCompany(r.data),
          error: () => { /* the user can pick a company by hand */ }
        });
      }
      this.loading.set(false);
    }
  }

  /** The agreement templates the contract can use; the default is chosen unless the contract already names one. */
  private loadTemplates(kind: ContractKind): void {
    this.api.templateOptions(kind).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: r => {
        this.templateOptions.set(r.data);
        if (!this.f.templateDocId || !r.data.some(t => t.id === this.f.templateDocId)) {
          this.f.templateDocId = r.data.find(t => t.isDefault)?.id ?? r.data[0]?.id ?? '';
        }
        this.cdr.markForCheck();
      },
      error: () => this.templateOptions.set([])
    });
  }

  chosenTemplate(): TemplateOption | undefined {
    return this.templateOptions().find(t => t.id === this.f.templateDocId);
  }

  /** Like the Orbit form, a new order starts with the first deal type (PSNB) selected. */
  private applyDefaultDealType(): void {
    if (this.editingId || this.f.dealType) return;
    this.f.dealType = this.catalog().dealTypes.find(t => t.active)?.code ?? '';
  }

  private emptyForm(kind: ContractKind): FormState {
    return {
      kind, title: '', companyId: '', companyName: '', dealId: '', dealBusiness: 'New Business', dealName: '', dealCloseDate: '', region: 'IND', dealType: '', currency: 'INR', billTo: 'DIRECT',
      startDate: '', customerName: '', customerShortName: '', customerIndustry: '', customerAddress: '', customerTaxId: '', taxType: 'GST',
      vatPercent: null, signatoryContactId: '', signatoryName: '', signatoryEmail: '', phoneCode: '+91', phoneNumber: '',
      signatoryDesignation: '', ccEmails: '', templateDocId: '', ndaMutual: true, ndaConfidentialityYears: null, ndaGoverningLaw: '', ndaPurpose: '', description: ''
    };
  }

  private blankLine(): LineDraft {
    return {
      skuId: '', quantity: 1, plan: 'M12', payment: 'YEARLY', creditDays: 0, domainId: '', domainText: '', startDate: '', endDate: '', renewalDate: '',
      endAuto: true, renewalAuto: true, renew: true, googlePercent: null, unitSell: null
    };
  }

  private fillFrom(c: Contract): void {
    const s = c.summary;
    this.linkedDealName.set(c.dealName ?? "");
    this.renewalLocked.set(!!c.renewalLocked);
    const phone = this.splitPhone(c.signatoryPhone ?? '', s.region);
    this.f = {
      kind: s.kind, title: s.title, companyId: s.companyId, companyName: s.companyName, dealId: c.dealId ?? '', dealBusiness: 'New Business', dealName: '', dealCloseDate: '',
      region: s.region, dealType: s.dealType ?? '', currency: s.currency, billTo: c.billTo ?? 'DIRECT',
      startDate: s.startDate ?? '', customerName: s.customerName, customerShortName: c.customerShortName ?? '',
      customerIndustry: c.customerIndustry ?? '', customerAddress: c.customerAddress ?? '', customerTaxId: c.customerTaxId ?? '',
      taxType: c.customerTaxType ?? (s.region === 'IND' ? 'GST' : 'VAT'), vatPercent: c.vatPercent,
      signatoryContactId: c.signatoryContactId ?? '', signatoryName: s.signatoryName ?? '', signatoryEmail: c.signatoryEmail ?? '',
      phoneCode: phone.code, phoneNumber: phone.number, signatoryDesignation: c.signatoryDesignation ?? '', ccEmails: (c.ccEmails ?? '').split(',').join(', '),
      ndaMutual: c.ndaMutual ?? true, ndaConfidentialityYears: c.ndaConfidentialityYears,
      ndaGoverningLaw: c.ndaGoverningLaw ?? '', ndaPurpose: c.ndaPurpose ?? '', description: c.description ?? '',
      templateDocId: c.templateDocId ?? ''
    };
    this.lines = c.lineItems.length
      ? c.lineItems.map(l => ({
          skuId: l.skuId ?? '', quantity: l.quantity, plan: l.subscriptionPlan, payment: l.paymentPlan, creditDays: l.creditDays,
          domainId: l.domainId ?? '', domainText: l.domain ?? '', startDate: l.startDate ?? '', endDate: l.endDate ?? '', renewalDate: l.renewalDate ?? '',
          endAuto: false, renewalAuto: false, renew: l.renewalEnabled ?? !!l.renewalDate, googlePercent: l.googleDiscountPercent || null, unitSell: l.unitSellPrice
        }))
      : [this.blankLine()];
    this.taxStash = { GST: '', PAN: '' };
    this.taxStash[this.f.taxType] = this.f.customerTaxId;
    this.loadCompanyData(s.companyId);
    this.cdr.markForCheck();
  }

  private splitPhone(phone: string, region: ContractRegion): { code: string; number: string } {
    const p = phone.trim();
    for (const c of [...PHONE_CODES].sort((a, b) => b.code.length - a.code.length)) {
      if (p.startsWith(c.code)) return { code: c.code, number: p.slice(c.code.length).trim() };
    }
    return { code: DEFAULT_PHONE_CODE[region], number: p };
  }

  setRegion(region: ContractRegion): void {
    const previous = this.f.region;
    this.f.region = region;
    if (this.f.kind === 'NDA') this.f.currency = REGION_CURRENCY[region]; // an NDA has no money: its currency just follows the entity
    if (!this.f.phoneNumber.trim() || this.f.phoneCode === DEFAULT_PHONE_CODE[previous]) this.f.phoneCode = DEFAULT_PHONE_CODE[region];
    if (region !== 'IND') this.f.taxType = 'VAT'; else if (this.f.taxType === 'VAT') this.f.taxType = 'GST';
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
    this.f.signatoryContactId = '';
    this.lines.forEach(l => { l.domainId = ''; l.domainText = ''; });
    this.loadCompanyData(c.id);
    this.cdr.markForCheck();
  }

  private loadCompanyData(companyId: string): void {
    this.api.accountProfile(companyId).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: r => {
        const p = r.data;
        this.profile.set(p);
        // A new contract starts from the company's legal profile; the user can still change every field.
        if (!this.editingId) {
          this.f.customerName = p.legalName || this.f.companyName;
          this.f.customerShortName = p.shortName || '';
          this.f.customerIndustry = p.industry || '';
          this.f.customerAddress = p.legalAddress || '';
          if (p.region) this.setRegion(p.region);
          const gst = p.gstNumber, pan = p.panNumber, vat = p.vatNumber;
          this.taxStash = { GST: gst || '', PAN: pan || '' };
          if (this.f.region === 'IND') {
            this.f.taxType = gst || !pan ? 'GST' : 'PAN';
            this.f.customerTaxId = (this.f.taxType === 'GST' ? gst : pan) || vat || '';
          } else {
            this.f.taxType = 'VAT';
            this.f.customerTaxId = vat || gst || '';
          }
          this.f.vatPercent = p.defaultVatPercent;
          if (p.defaultCurrency) this.f.currency = p.defaultCurrency;
          const active = p.domains.filter(d => d.status === 'ACTIVE');
          const only = active.length === 1 ? active[0] : null;
          if (only) this.lines.forEach(l => { if (!l.domainId) { l.domainId = only.id; l.domainText = only.domain; } });
        } else {
          // Editing a draft: the legal details follow the company record (the server copies them again on save), and the
          // company's other number is there if the type is switched.
          if (p.gstNumber && !this.taxStash['GST']) this.taxStash['GST'] = p.gstNumber;
          if (p.panNumber && !this.taxStash['PAN']) this.taxStash['PAN'] = p.panNumber;
          this.f.customerName = p.legalName || this.f.customerName;
          this.f.customerShortName = p.shortName || this.f.customerShortName;
          this.f.customerIndustry = p.industry || this.f.customerIndustry;
          this.f.customerAddress = p.legalAddress || this.f.customerAddress;
          const own = this.f.taxType === 'PAN' ? p.panNumber : this.f.taxType === 'GST' ? p.gstNumber : p.vatNumber;
          if (own) this.f.customerTaxId = own;
        }
        this.cdr.markForCheck();
      },
      error: () => {
        this.profile.set(null);
        if (!this.editingId) this.f.customerName = this.f.companyName;
        this.cdr.markForCheck();
      }
    });
    this.loadContactsFor(companyId);
  }

  /** The people the signing authority can be picked from: the deal's contacts when the contract belongs to a deal, otherwise the company's. */
  private loadContactsFor(companyId: string): void {
    if (this.f.dealId) {
      this.dealApi.getContacts(this.f.dealId).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
        next: r => { this.contacts.set(r.data as Contact[]); this.cdr.markForCheck(); }, error: () => this.contacts.set([])
      });
      return;
    }
    this.contactApi.list({ companyId, size: 100 }).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: r => { this.contacts.set(r.data.content); this.cdr.markForCheck(); }, error: () => this.contacts.set([])
    });
  }

  pickContact(contactId: string): void {
    this.f.signatoryContactId = contactId;
    const c = this.contacts().find(x => x.id === contactId);
    if (!c) return;
    this.f.signatoryName = `${c.firstName} ${c.lastName}`.trim();
    this.f.signatoryEmail = c.email ?? '';
    const phone = this.splitPhone(c.phone || c.mobilePhone || '', this.f.region);
    this.f.phoneCode = phone.code;
    this.f.phoneNumber = phone.number;
    this.f.signatoryDesignation = c.jobTitle ?? '';
  }

  // ─── A product's domain ────────────────────────────────────────────────────

  domainMatches(l: LineDraft): CompanyDomain[] {
    const q = l.domainText.trim().toLowerCase();
    return this.domains().filter(d => !q || d.domain.includes(q));
  }

  /** The typed text is a new domain when it looks like one and the company does not have it yet. */
  canAddDomain(l: LineDraft): boolean {
    const q = l.domainText.trim().toLowerCase();
    return !!this.f.companyId && !!this.profile()?.canEdit && /^[a-z0-9-]+(\.[a-z0-9-]+)+$/.test(q) && !this.domains().some(d => d.domain === q);
  }

  onDomainText(l: LineDraft, text: string): void {
    l.domainText = text;
    const exact = this.domains().find(d => d.domain === text.trim().toLowerCase());
    l.domainId = exact && exact.status !== 'LOST' ? exact.id : '';
  }

  pickDomain(l: LineDraft, d: CompanyDomain): void {
    if (d.status === 'LOST') { this.toast.error(`${d.domain} is marked as lost. Mark it active on the company page first.`); return; }
    l.domainId = d.id;
    l.domainText = d.domain;
    this.domainMenu.set(null);
    this.cdr.markForCheck();
  }

  closeDomainMenu(i: number): void {
    setTimeout(() => { if (this.domainMenu() === i) { this.domainMenu.set(null); this.cdr.markForCheck(); } }, 150);
  }

  addDomainFor(l: LineDraft): void {
    const text = l.domainText.trim();
    if (!text || !this.f.companyId) return;
    this.api.addDomain(this.f.companyId, text).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: r => {
        this.profile.set(r.data);
        const added = r.data.domains.find(d => text.toLowerCase().includes(d.domain));
        if (added) { l.domainId = added.id; l.domainText = added.domain; }
        this.domainMenu.set(null);
        this.cdr.markForCheck();
      },
      error: err => this.toast.error(err, 'Could not add the domain')
    });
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

  skuOf(l: LineDraft): Sku | undefined {
    if (!l.skuId) return undefined;
    for (const g of this.skuGroups()) {
      const s = g.skus.find(x => x.id === l.skuId);
      if (s) return s;
    }
    return undefined;
  }

  /** True when the SKU has a price in the contract's currency on at least one plan. */
  soldIn(s: Sku): boolean {
    return s.prices.some(p => p.currency === this.f.currency);
  }

  /** The catalogue list price of the line's SKU for its plan, or null when it is not sold on that plan. */
  listPrice(l: LineDraft): number | null {
    const s = this.skuOf(l);
    return s?.prices.find(p => p.currency === this.f.currency && p.plan === l.plan)?.unitPrice ?? null;
  }

  private partnerPercent(l: LineDraft): number {
    const s = this.skuOf(l);
    const t = this.catalog().dealTypes.find(x => x.code === this.f.dealType);
    return s && s.partnerDiscount && t ? t.partnerDiscount : 0;
  }

  partnerNote(l: LineDraft): string {
    const s = this.skuOf(l);
    if (!s) return '';
    if (!s.partnerDiscount) return 'no partner discount';
    const t = this.catalog().dealTypes.find(x => x.code === this.f.dealType);
    return t ? `${t.partnerDiscount}% * ${t.code}` : 'choose a deal type';
  }

  /** The price chain of a line, or null until it has a SKU with a price in the contract's currency. */
  calc(l: LineDraft): LinePrices | null {
    const s = this.skuOf(l);
    const list = this.listPrice(l);
    if (!s || list === null || !l.quantity || l.quantity <= 0) return null;
    return priceLine(list, l.plan, Number(l.quantity), this.partnerPercent(l), l.googlePercent, Number(l.unitSell ?? 0));
  }

  addLine(): void {
    const last = this.lines[this.lines.length - 1];
    const next = this.blankLine();
    if (last) { next.domainId = last.domainId; next.domainText = last.domainText; next.startDate = last.startDate; }
    this.lines = [...this.lines, next];
    this.recompute(next);
  }

  removeLine(i: number): void {
    this.lines = this.lines.filter((_, idx) => idx !== i);
    if (!this.lines.length) this.lines = [this.blankLine()];
  }

  bump(l: LineDraft, by: number): void {
    l.quantity = Math.max(1, Math.round(Number(l.quantity || 1)) + by);
  }

  // Dates follow the plan until the seller types one: 12 or 24 months from 1 Apr 2026 end on 31 Mar 2027 or 2028, and, as in
  // Orbit, every recurring line renews the day before its first anniversary (31 Mar 2027). Flex has no end date unless typed.

  onPlan(l: LineDraft, plan: SubscriptionPlan): void {
    l.plan = plan;
    if (plan === 'ONE_TIME') { l.endDate = ''; l.renewalDate = ''; l.payment = 'ONE_TIME'; l.renew = false; }
    else if (l.payment === 'ONE_TIME') { l.payment = 'YEARLY'; l.renew = true; }
    l.endAuto = true;
    l.renewalAuto = true;
    this.recompute(l);
  }

  onStart(l: LineDraft, v: string): void { l.startDate = v ?? ''; this.recompute(l); }

  onEnd(l: LineDraft, v: string): void { l.endDate = v ?? ''; l.endAuto = false; this.recompute(l); }

  onRenewal(l: LineDraft, v: string): void { l.renewalDate = v ?? ''; l.renewalAuto = false; }

  /** Renewal on: a date is needed, suggested a year after the start; renewal off: no date and no renewal deal. */
  onRenewToggle(l: LineDraft, on: boolean): void {
    l.renew = on;
    if (!on) { l.renewalDate = ''; return; }
    l.renewalAuto = true;
    this.recompute(l);
  }

  private recompute(l: LineDraft): void {
    if (l.plan === 'ONE_TIME') return;
    const months = SUBSCRIPTION_PLANS.find(p => p.value === l.plan)?.months ?? null;
    if (l.endAuto) l.endDate = months && l.startDate ? endOfPlan(l.startDate, months) ?? l.endDate : (months ? l.endDate : '');
    if (l.renewalAuto && l.startDate) l.renewalDate = renewalOf(l.startDate) ?? l.renewalDate;
  }

  planName(p: SubscriptionPlan): string { return SUBSCRIPTION_PLANS.find(x => x.value === p)?.label ?? p; }

  paymentName(p: PaymentPlan): string { return PAYMENT_PLANS.find(x => x.value === p)?.label ?? p; }

  private sum(pick: (c: LinePrices) => number): number {
    return Math.round(this.lines.map(l => this.calc(l)).filter((c): c is LinePrices => !!c).reduce((n, c) => n + pick(c), 0) * 100) / 100;
  }

  totalValue(): number | null {
    const rows = this.lines.filter(l => this.calc(l));
    return rows.length ? this.sum(c => c.sell) : null;
  }

  acv(): number | null { return this.lines.some(l => this.calc(l)) ? this.sum(c => c.acv) : null; }

  totalBuy(): number | null { return this.lines.some(l => this.calc(l)) ? this.sum(c => c.buyPrice) : null; }

  totalProfit(): number { return this.sum(c => c.profit); }

  money(v: number | null | undefined): string { return formatMoney(v ?? null, this.f.currency); }

  amount(v: number | null | undefined): string { return v === null || v === undefined ? '' : this.money(v); }

  percent(v: number | null | undefined): string { return v === null || v === undefined ? '0' : `${v.toFixed(2)}%`; }

  // ─── Save ──────────────────────────────────────────────────────────────────

  canSave(): boolean {
    return !!this.f.companyId && !!this.f.currency;
  }

  /** A renewal deal is made this many days before the renewal date (the server decides; this is only for the hint). */
  readonly renewLeadDays = 60;

  readonly businessTypes = [
    { key: 'new', value: 'New Business', label: 'New business' },
    { key: 'existing', value: 'Existing Business', label: 'Existing business' }
  ];
  readonly linkedDealName = signal('');
  /** A renewal contract being prepared: its products, domains, plans and dates cannot be changed. */
  readonly renewalLocked = signal(false);
  /** Once the user types a name of their own the deal stops following the contract's name. */
  private dealNameTyped = false;

  /** The deal's name: the contract's name until the user changes it. */
  dealNameValue(): string {
    return this.dealNameTyped ? this.f.dealName : (this.f.title.trim() || this.defaultTitle());
  }

  setDealName(v: string): void {
    this.dealNameTyped = true;
    this.f.dealName = v;
  }

  /** A renewal is always existing business, whatever was clicked. */
  effectiveBusinessType(): string {
    return this.f.dealType === 'RENEWAL' ? 'Existing Business' : this.f.dealBusiness;
  }


  private phone(): string | null {
    const n = this.f.phoneNumber.trim();
    return n ? `${this.f.phoneCode} ${n}` : null;
  }

  save(): void {
    if (!this.canSave() || this.saving()) return;
    const blockers = this.draftBlockers();
    if (blockers.length) {
      // stay in the section: this one when it is the incomplete one, otherwise the first section that lacks something
      if (this.missing(this.step()).length === 0 && this.missing(1).length) this.step.set(1);
      this.showMissing(blockers);
      return;
    }
    this.saving.set(true);
    const f = this.f;
    const nn = (s: string) => (s && s.trim() ? s.trim() : null);
    const isOrder = f.kind === 'ORDER';
    const lineItems: LineItemRequest[] = isOrder
      ? this.filledLines().map(l => ({
          skuId: l.skuId, quantity: Number(l.quantity), subscriptionPlan: l.plan, paymentPlan: l.payment, creditDays: l.creditDays,
          domainId: nn(l.domainId), startDate: nn(l.startDate), endDate: l.plan === 'ONE_TIME' ? null : nn(l.endDate),
          renewalEnabled: l.plan !== 'ONE_TIME' && l.renew,
          renewalDate: l.plan === 'ONE_TIME' || !l.renew ? null : nn(l.renewalDate), googleDiscountPercent: l.googlePercent ? Number(l.googlePercent) : null,
          unitSellPrice: Number(l.unitSell ?? 0)
        }))
      : [];
    const body: ContractRequest = {
      kind: f.kind, title: f.title.trim() || this.defaultTitle(), companyId: f.companyId,
      dealId: isOrder ? nn(f.dealId) : null,
      dealBusinessType: isOrder && !nn(f.dealId) ? this.effectiveBusinessType() : null,
      dealName: isOrder && !nn(f.dealId) ? nn(this.dealNameValue()) : null,
      dealCloseDate: isOrder && !nn(f.dealId) ? nn(f.dealCloseDate) : null,
      region: f.region, dealType: isOrder ? nn(f.dealType) : null, currency: f.currency,
      startDate: isOrder ? null : nn(f.startDate), endDate: null, termMonths: null,
      customerName: nn(f.customerName), customerIndustry: nn(f.customerIndustry), customerAddress: nn(f.customerAddress),
      customerTaxId: nn(f.customerTaxId), vatPercent: f.vatPercent, signatoryContactId: nn(f.signatoryContactId),
      signatoryName: nn(f.signatoryName), signatoryEmail: nn(f.signatoryEmail), signatoryPhone: this.phone(),
      signatoryDesignation: nn(f.signatoryDesignation), signatoryAddress: null,
      ndaMutual: isOrder ? null : true, ndaConfidentialityYears: isOrder ? null : f.ndaConfidentialityYears,
      ndaGoverningLaw: isOrder ? null : nn(f.ndaGoverningLaw), ndaPurpose: isOrder ? null : nn(f.ndaPurpose),
      description: nn(f.description),
      customerShortName: nn(f.customerShortName), customerTaxType: nn(f.customerTaxId) ? f.taxType : null,
      billTo: isOrder ? f.billTo : null, ccEmails: nn(f.ccEmails), templateDocId: nn(f.templateDocId),
      lineItems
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
