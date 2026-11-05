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
  CONTRACT_KIND_LABELS,
  CURRENCIES,
  Contract,
  ContractCatalog,
  ContractCurrency,
  ContractKind,
  ContractRegion,
  ContractRequest,
  REGIONS,
  formatMoney
} from './models/contract.model';

interface LineDraft { productId: string; productName: string; percentage: number | null; }

interface FormState {
  kind: ContractKind;
  title: string;
  companyId: string;
  companyName: string;
  dealId: string;
  ownerId: string;
  region: ContractRegion;
  dealType: string;
  currency: ContractCurrency;
  totalValue: number | null;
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
          <a class="back" [routerLink]="editingId ? ['/contracts', editingId] : ['/contracts']" [queryParams]="editingId ? null : { kind: f.kind }">← Back</a>
          <h1 class="title">{{ editingId ? 'Edit ' + kindLabel().toLowerCase() : 'New ' + kindLabel().toLowerCase() }}</h1>
          <p class="subtitle">Saved as a draft. Submit it for approval from the contract page.</p>
        </div>
      </header>

      <div *ngIf="loading()" class="cmp-card block"><div class="cmp-skeleton" style="height:16px;width:30%"></div></div>

      <form *ngIf="!loading()" (ngSubmit)="save()" #form="ngForm" novalidate>
        <section class="cmp-card block">
          <h2 class="sec">Basics</h2>
          <div class="grid">
            <label class="fld span2"><span class="lbl">Title *</span>
              <input class="cmp-input" name="title" [(ngModel)]="f.title" required maxlength="255" placeholder="e.g. Annual cloud licence — Acme" id="ctr-title" />
            </label>

            <div class="fld span2 typeahead"><span class="lbl">Company *</span>
              <input class="cmp-input" name="company" [ngModel]="f.companyName" (ngModelChange)="onCompanyText($event)" autocomplete="off"
                     placeholder="Search companies…" id="ctr-company" [disabled]="!!editingId" />
              <ul class="menu cmp-card" *ngIf="companyMatches().length && showCompanyMenu()">
                <li *ngFor="let c of companyMatches()" (mousedown)="pickCompany(c)">{{ c.companyName }}<small *ngIf="c.domain"> · {{ c.domain }}</small></li>
              </ul>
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

        <section class="cmp-card block">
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
            <ng-container *ngIf="f.kind === 'ORDER'">
              <label class="fld"><span class="lbl">Type of deal *</span>
                <select class="cmp-select" name="dealType" [(ngModel)]="f.dealType" id="ctr-deal-type">
                  <option value="">Select…</option>
                  <option *ngFor="let t of dealTypes()" [value]="t.code">{{ t.label }} · {{ t.incentiveRate }}% incentive</option>
                </select>
              </label>
              <label class="fld"><span class="lbl">Contract value ({{ f.currency }}) *</span>
                <input class="cmp-input" type="number" min="0" step="any" name="totalValue" [(ngModel)]="f.totalValue" id="ctr-value" />
              </label>
            </ng-container>
            <label class="fld"><span class="lbl">Start date *</span>
              <crm-date-input class="cmp-input" name="startDate" [(ngModel)]="f.startDate" inputId="ctr-start"></crm-date-input>
            </label>
            <label class="fld"><span class="lbl">End date {{ f.kind === 'ORDER' ? '*' : '' }}</span>
              <crm-date-input class="cmp-input" name="endDate" [(ngModel)]="f.endDate" inputId="ctr-end"></crm-date-input>
            </label>
          </div>
          <p class="hint" *ngIf="incentive() !== null">Sales incentive on this order: <strong>{{ money(incentive()) }}</strong> ({{ selectedRate() }}% of the contract value).</p>
        </section>

        <section class="cmp-card block">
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

        <section class="cmp-card block">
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

        <section class="cmp-card block" *ngIf="f.kind === 'ORDER'">
          <h2 class="sec">Products</h2>
          <p class="hint">What the order is based on and each product's share of the contract value. The shares must add up to 100%.</p>
          <div class="lines">
            <div class="line" *ngFor="let l of lines; let i = index">
              <select class="cmp-select" [name]="'prod' + i" [(ngModel)]="l.productId" (ngModelChange)="onProductPicked(l)">
                <option value="">{{ products().length ? 'Select a product…' : 'No products in the catalogue' }}</option>
                <option *ngFor="let p of products()" [value]="p.id">{{ p.name }}</option>
              </select>
              <input *ngIf="!products().length" class="cmp-input" [name]="'pname' + i" [(ngModel)]="l.productName" placeholder="Product name" />
              <div class="pct"><input class="cmp-input" type="number" min="0" max="100" step="any" [name]="'pct' + i" [(ngModel)]="l.percentage" /><span>%</span></div>
              <span class="amt">{{ lineAmount(l) }}</span>
              <button type="button" class="cmp-btn cmp-btn--ghost cmp-btn--icon cmp-btn--danger" (click)="removeLine(i)" aria-label="Remove product">✕</button>
            </div>
          </div>
          <div class="lines-foot">
            <button type="button" class="cmp-btn cmp-btn--sm" (click)="addLine()" id="ctr-add-line">+ Add product</button>
            <span class="total" [class.total--ok]="percentTotal() === 100" [class.total--bad]="percentTotal() > 100">Total {{ percentTotal() }}%</span>
          </div>
        </section>

        <section class="cmp-card block" *ngIf="f.kind === 'NDA'">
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

        <section class="cmp-card block">
          <h2 class="sec">Internal notes</h2>
          <textarea class="cmp-input area" rows="3" name="description" [(ngModel)]="f.description" placeholder="Anything the approver should know. Not printed on the contract."></textarea>
        </section>

        <div class="actions">
          <a class="cmp-btn" [routerLink]="editingId ? ['/contracts', editingId] : ['/contracts']" [queryParams]="editingId ? null : { kind: f.kind }">Cancel</a>
          <button type="submit" class="cmp-btn cmp-btn--primary" [disabled]="saving() || !canSave()" id="btn-save-contract">
            {{ saving() ? 'Saving…' : (editingId ? 'Save changes' : 'Save draft') }}
          </button>
        </div>
      </form>
    </div>
  `,
  styles: [`
    .page { padding: 18px 22px 60px; max-width: 980px; margin: 0 auto; }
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
    .hint { margin: 0 0 10px; font-size: 12px; color: var(--c-muted); }
    .typeahead .menu { position: absolute; top: 100%; left: 0; right: 0; z-index: 20; list-style: none; margin: 4px 0 0; padding: 4px; max-height: 230px; overflow: auto; }
    .menu li { padding: 7px 10px; border-radius: 7px; cursor: pointer; }
    .menu li:hover { background: var(--c-brand-soft); }
    .menu small { color: var(--c-muted); }
    .lines { display: flex; flex-direction: column; gap: 8px; }
    .line { display: grid; grid-template-columns: 1fr 120px 130px 34px; gap: 8px; align-items: center; }
    .pct { display: flex; align-items: center; gap: 4px; }
    .amt { font-size: 12.5px; color: var(--c-ink-2); font-weight: 700; text-align: right; }
    .lines-foot { display: flex; align-items: center; justify-content: space-between; margin-top: 10px; }
    .total { font-weight: 800; color: var(--c-warn); }
    .total--ok { color: #15803d; } .total--bad { color: var(--c-danger); }
    .actions { display: flex; justify-content: flex-end; gap: 10px; }
    @media (max-width: 720px) { .grid { grid-template-columns: 1fr; } .span2 { grid-column: auto; } .line { grid-template-columns: 1fr 90px 34px; } .amt { display: none; } }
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
  readonly rbac = inject(RbacService);

  readonly regions = REGIONS;
  readonly currencies = CURRENCIES;

  editingId: string | null = null;
  canChangeOwner = false;

  readonly loading = signal(true);
  readonly saving = signal(false);
  readonly users = signal<UserDto[]>([]);
  readonly catalog = signal<ContractCatalog>({ dealTypes: [], products: [] });
  readonly companyMatches = signal<Company[]>([]);
  readonly showCompanyMenu = signal(false);
  readonly contacts = signal<Contact[]>([]);
  readonly deals = signal<Deal[]>([]);
  readonly dealTypes = computed(() => this.catalog().dealTypes.filter(t => t.active));
  readonly products = computed(() => this.catalog().products.filter(p => p.active));
  private readonly companyText$ = new Subject<string>();
  private cdr = inject(ChangeDetectorRef);

  f: FormState = this.emptyForm('ORDER');
  lines: LineDraft[] = [{ productId: '', productName: '', percentage: null }];

  kindLabel(): string { return CONTRACT_KIND_LABELS[this.f.kind]; }

  ngOnInit(): void {
    this.canChangeOwner = this.rbac.isAdmin() || this.rbac.can('contract.manage');
    this.api.catalog().pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: r => this.catalog.set(r.data),
      error: err => this.toast.error(err, 'Could not load deal types and products')
    });
    this.userApi.list(true).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({ next: r => this.users.set(r.data ?? []) });

    this.companyText$.pipe(
      debounceTime(250),
      switchMap(q => q.trim().length < 2 ? of(null) : this.companyApi.list({ search: q.trim(), size: 8 }).pipe(catchError(() => of(null)))),
      takeUntilDestroyed(this.destroyRef)
    ).subscribe(r => { this.companyMatches.set(r?.data.content ?? []); this.cdrTick(); });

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
      this.cdrTick();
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

  private cdrTick(): void { this.cdr.markForCheck(); }

  private emptyForm(kind: ContractKind): FormState {
    return {
      kind, title: '', companyId: '', companyName: '', dealId: '', ownerId: '', region: 'IND', dealType: '', currency: 'INR',
      totalValue: null, startDate: '', endDate: '', customerName: '', customerIndustry: '', customerAddress: '',
      customerTaxId: '', vatPercent: null, signatoryContactId: '', signatoryName: '', signatoryEmail: '', signatoryPhone: '',
      signatoryDesignation: '', signatoryAddress: '', ndaMutual: true, ndaConfidentialityYears: null, ndaGoverningLaw: '',
      ndaPurpose: '', description: ''
    };
  }

  private fillFrom(c: Contract): void {
    const s = c.summary;
    this.f = {
      kind: s.kind, title: s.title, companyId: s.companyId, companyName: s.companyName, dealId: c.dealId ?? '',
      ownerId: s.owner?.id ?? '', region: s.region, dealType: s.dealType ?? '', currency: s.currency,
      totalValue: s.totalValue, startDate: s.startDate ?? '', endDate: s.endDate ?? '', customerName: s.customerName,
      customerIndustry: c.customerIndustry ?? '', customerAddress: c.customerAddress ?? '', customerTaxId: c.customerTaxId ?? '',
      vatPercent: c.vatPercent, signatoryContactId: c.signatoryContactId ?? '', signatoryName: s.signatoryName ?? '',
      signatoryEmail: c.signatoryEmail ?? '', signatoryPhone: c.signatoryPhone ?? '', signatoryDesignation: c.signatoryDesignation ?? '',
      signatoryAddress: c.signatoryAddress ?? '', ndaMutual: c.ndaMutual ?? true, ndaConfidentialityYears: c.ndaConfidentialityYears,
      ndaGoverningLaw: c.ndaGoverningLaw ?? '', ndaPurpose: c.ndaPurpose ?? '', description: c.description ?? ''
    };
    this.lines = c.lineItems.length
      ? c.lineItems.map(l => ({ productId: l.productId ?? '', productName: l.productName, percentage: l.percentage }))
      : [{ productId: '', productName: '', percentage: null }];
    this.loadCompanyData(s.companyId);
    this.cdrTick();
  }

  // ─── Company, contacts, deals ──────────────────────────────────────────────

  onCompanyText(text: string): void {
    this.f.companyName = text;
    if (this.f.companyId) { this.f.companyId = ''; }
    this.showCompanyMenu.set(true);
    this.companyText$.next(text);
  }

  pickCompany(c: Company): void {
    this.f.companyId = c.id;
    this.f.companyName = c.companyName;
    this.showCompanyMenu.set(false);
    this.companyMatches.set([]);
    this.f.dealId = '';
    this.f.signatoryContactId = '';
    this.loadCompanyData(c.id);
    // Fill the customer block from the company's legal profile; the user can still change every field.
    this.api.accountProfile(c.id).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: r => {
        const p = r.data;
        this.f.customerName = p.legalName || c.companyName;
        this.f.customerIndustry = p.industry || c.industry || '';
        this.f.customerAddress = p.legalAddress || '';
        this.f.customerTaxId = (this.f.region === 'IND' ? (p.gstNumber || p.vatNumber) : (p.vatNumber || p.gstNumber)) || '';
        this.f.vatPercent = p.defaultVatPercent;
        if (p.region) this.f.region = p.region;
        if (p.defaultCurrency) this.f.currency = p.defaultCurrency;
        this.cdrTick();
      },
      error: () => {
        this.f.customerName = c.companyName;
        this.f.customerIndustry = c.industry || '';
        this.cdrTick();
      }
    });
    this.cdrTick();
  }

  private loadCompanyData(companyId: string): void {
    this.contactApi.list({ companyId, size: 100 }).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: r => { this.contacts.set(r.data.content); this.cdrTick(); }, error: () => this.contacts.set([])
    });
    if (this.rbac.can('deal.view')) {
      this.dealApi.list({ companyId, size: 100 }).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
        next: r => { this.deals.set(r.data.content); this.cdrTick(); }, error: () => this.deals.set([])
      });
    }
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

  addLine(): void { this.lines = [...this.lines, { productId: '', productName: '', percentage: null }]; }

  removeLine(i: number): void {
    this.lines = this.lines.filter((_, idx) => idx !== i);
    if (!this.lines.length) this.addLine();
  }

  onProductPicked(l: LineDraft): void {
    l.productName = this.products().find(p => p.id === l.productId)?.name ?? '';
  }

  percentTotal(): number {
    return Math.round(this.lines.reduce((n, l) => n + (Number(l.percentage) || 0), 0) * 100) / 100;
  }

  lineAmount(l: LineDraft): string {
    if (!this.f.totalValue || !l.percentage) return '';
    return formatMoney((this.f.totalValue * l.percentage) / 100, this.f.currency);
  }

  selectedRate(): number | null {
    return this.catalog().dealTypes.find(t => t.code === this.f.dealType)?.incentiveRate ?? null;
  }

  incentive(): number | null {
    const rate = this.selectedRate();
    return rate !== null && this.f.totalValue ? (this.f.totalValue * rate) / 100 : null;
  }

  money(v: number | null): string { return formatMoney(v, this.f.currency); }

  // ─── Save ──────────────────────────────────────────────────────────────────

  canSave(): boolean {
    return !!this.f.title.trim() && !!this.f.companyId && this.f.region !== undefined && !!this.f.currency;
  }

  save(): void {
    if (!this.canSave() || this.saving()) return;
    this.saving.set(true);
    const f = this.f;
    const nn = (s: string) => (s && s.trim() ? s.trim() : null);
    const isOrder = f.kind === 'ORDER';
    const body: ContractRequest = {
      kind: f.kind, title: f.title.trim(), companyId: f.companyId, dealId: nn(f.dealId), ownerId: nn(f.ownerId),
      region: f.region, dealType: isOrder ? nn(f.dealType) : null, currency: f.currency,
      totalValue: isOrder ? f.totalValue : null, startDate: nn(f.startDate), endDate: nn(f.endDate), termMonths: null,
      customerName: nn(f.customerName), customerIndustry: nn(f.customerIndustry), customerAddress: nn(f.customerAddress),
      customerTaxId: nn(f.customerTaxId), vatPercent: f.vatPercent, signatoryContactId: nn(f.signatoryContactId),
      signatoryName: nn(f.signatoryName), signatoryEmail: nn(f.signatoryEmail), signatoryPhone: nn(f.signatoryPhone),
      signatoryDesignation: nn(f.signatoryDesignation), signatoryAddress: nn(f.signatoryAddress),
      ndaMutual: isOrder ? null : f.ndaMutual, ndaConfidentialityYears: isOrder ? null : f.ndaConfidentialityYears,
      ndaGoverningLaw: isOrder ? null : nn(f.ndaGoverningLaw), ndaPurpose: isOrder ? null : nn(f.ndaPurpose),
      description: nn(f.description),
      lineItems: isOrder
        ? this.lines.filter(l => (l.productId || l.productName.trim()) && l.percentage)
            .map(l => ({ productId: l.productId || null, productName: l.productName, percentage: Number(l.percentage) }))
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
