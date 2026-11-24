import { Component, Input, Output, EventEmitter, OnInit, inject, ViewChild, ChangeDetectionStrategy, signal, computed } from '@angular/core';
import { SelectMenuComponent, SelectMenuOption } from '../../../../shared/components/select-menu/select-menu.component';
import { MultiSelectComponent } from '../../../../shared/components/multi-select/multi-select.component';
import { CommonModule } from '@angular/common';
import { FormBuilder, FormGroup, Validators, ReactiveFormsModule } from '@angular/forms';
import { Deal, DealCreateRequest, LinkedOrder } from '../../../../core/services/api/deal-api.service';
import { Company, CompanyApiService, CompanyCreateRequest } from '../../../../core/services/api/company-api.service';
import { Contact, ContactApiService, ContactCreateRequest } from '../../../../core/services/api/contact-api.service';
import { CompanyFormComponent } from '../../../companies/components/company-form/company-form.component';
import { ContactFormComponent } from '../../../contacts/components/contact-form/contact-form.component';
import { ToastService } from '../../../../core/services/toast.service';
import { RbacService } from '../../../../core/auth/rbac.service';
import { CustomPropertyFormFieldsComponent } from '../../../../shared/components/custom-properties/custom-property-form-fields.component';
import { STANDARD_DEAL_STAGES } from '../../../../shared/constants/deal-stage-options';
import { OwnerPickerComponent } from '../../../../shared/components/owner-picker/owner-picker.component';
import { TeamPickerComponent } from '../../../../shared/components/team-picker/team-picker.component';
import { DateInputComponent } from '../../../../shared/components/date-input/date-input.component';

export interface DealFormPayload extends DealCreateRequest {
  customProperties?: Record<string, unknown>;
}

@Component({
  selector: 'crm-deal-form',
  standalone: true,
  imports: [DateInputComponent, CommonModule, ReactiveFormsModule, CompanyFormComponent, ContactFormComponent, CustomPropertyFormFieldsComponent, OwnerPickerComponent, TeamPickerComponent, SelectMenuComponent, MultiSelectComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <form [formGroup]="form" (ngSubmit)="onSubmit()" class="crm-form rf-form" *ngIf="!showCompanyForm() && !showContactForm()">
      <section class="rf-section">
        <header class="rf-section-head">
          <span class="rf-section-icon"><svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="2" y="7" width="20" height="14" rx="2" ry="2"/><path d="M16 21V5a2 2 0 0 0-2-2h-4a2 2 0 0 0-2 2v16"/></svg></span>
          <div class="rf-section-text">
            <h4 class="rf-section-title">Deal details</h4>
            <p class="rf-section-sub">What is being sold and how far along it is</p>
          </div>
        </header>
        <div class="form-grid">
          <div class="form-group form-group--full">
            <label class="form-label" for="dealName">Deal Name <span class="required-star">*</span></label>
            <input id="dealName" type="text" formControlName="dealName" class="input" placeholder="e.g. Acme Enterprise License" />
            <div *ngIf="form.get('dealName')?.invalid && form.get('dealName')?.touched" class="form-error">
              Deal name is required.
            </div>
          </div>

          <div class="form-group">
            <label class="form-label" for="pipeline">Pipeline</label>
            <select id="pipeline" formControlName="pipeline" class="filter-select">
              <option value="">Select pipeline...</option>
              <option value="Sales Pipeline">Sales Pipeline</option>
              <option value="Renewals">Renewals</option>
            </select>
          </div>

          <!-- A new deal always starts at Lead, so the stage is only asked when editing -->
          <div class="form-group" *ngIf="initialData">
            <label class="form-label" for="dealStage">Deal Stage</label>
            <select id="dealStage" formControlName="dealStage" class="filter-select">
              <option *ngFor="let st of dealStages" [value]="st" [disabled]="stageLocked(st)">{{ st }}{{ stageNote(st) }}</option>
            </select>
            <p class="rf-hint" *ngIf="linked as o">
              Follows the contract <strong>{{ o.contractNumber }}</strong> ({{ o.statusLabel }}): Negotiation, Contract Sent, Closed Won and Closed Lost are set by the contract{{ o.status === 'COMPLETED' ? ', and a won deal keeps its stage' : '. Until it is sent to the customer you can still close the deal as lost, which cancels the draft' }}.
            </p>
          </div>

          <div class="form-group">
            <label class="form-label" for="dealType">Deal Type</label>
            <select id="dealType" formControlName="dealType" class="filter-select">
              <option value="">Select type...</option>
              <option value="New Business">New Business</option>
              <option value="Existing Business">Existing Business</option>
            </select>
          </div>

          <div class="form-group">
            <label class="form-label" for="closeDate">Close Date <span class="required-star">*</span></label>
            <crm-date-input inputId="closeDate" formControlName="closeDate" class="input"></crm-date-input>
            <div *ngIf="form.get('closeDate')?.invalid && form.get('closeDate')?.touched" class="form-error">
              Close date is required.
            </div>
          </div>
        </div>
      </section>
      <!-- The value comes from the deal's contract: it is not asked for a new deal, nor for one that has a contract -->
      <section class="rf-section" *ngIf="initialData && !linked">
        <header class="rf-section-head">
          <span class="rf-section-icon"><svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><line x1="12" y1="1" x2="12" y2="23"/><path d="M17 5H9.5a3.5 3.5 0 0 0 0 7h5a3.5 3.5 0 0 1 0 7H6"/></svg></span>
          <div class="rf-section-text">
            <h4 class="rf-section-title">Value</h4>
            <p class="rf-section-sub">This deal has no contract, so its value is entered here</p>
          </div>
        </header>
        <div class="form-grid">
          <div class="form-group">
            <label class="form-label" for="amount">Amount</label>
            <input id="amount" type="number" formControlName="amount" class="input" min="0" placeholder="e.g. 50000" />
          </div>

          <div class="form-group">
            <label class="form-label" for="currency">Currency</label>
            <select id="currency" formControlName="currency" class="filter-select">
              <option value="INR">INR (₹)</option>
              <option value="USD">USD ($)</option>
              <option value="AED">AED (د.إ)</option>
              <option value="GBP">GBP (£)</option>
              <!-- older deals in euros keep their currency until it is changed -->
              <option *ngIf="initialData.currency === 'EUR'" value="EUR">EUR (€)</option>
            </select>
          </div>

          <div class="form-group">
            <label class="form-label" for="topLine">Top Line (Revenue)</label>
            <input id="topLine" type="number" formControlName="topLine" class="input" min="0" placeholder="e.g. 1000000" />
          </div>

          <div class="form-group">
            <label class="form-label" for="bottomLine">Bottom Line (Profit)</label>
            <input id="bottomLine" type="number" formControlName="bottomLine" class="input" min="0" placeholder="e.g. 200000" />
          </div>
        </div>
      </section>
      <section class="rf-section">
        <header class="rf-section-head">
          <span class="rf-section-icon"><svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M23 21v-2a4 4 0 0 0-3-3.87"/><path d="M16 3.13a4 4 0 0 1 0 7.75"/></svg></span>
          <div class="rf-section-text">
            <h4 class="rf-section-title">Company & contacts</h4>
            <p class="rf-section-sub">Who the deal is with</p>
          </div>
        </header>
        <div class="form-grid">
          <div class="form-group">
            <label class="form-label" for="companyId">Company <span class="required-star">*</span></label>
            <div class="rf-inline">
              <app-select-menu class="rf-company-pick" formControlName="companyId" [options]="companyOptions()" placeholder="Select Company..." searchPlaceholder="Type to find a company…" emptyText="No company matches" (picked)="onCompanyChange()"></app-select-menu>
              <button type="button" class="btn btn-ghost" (click)="openCompanyForm()">+ New</button>
            </div>
            <div *ngIf="form.get('companyId')?.invalid && form.get('companyId')?.touched" class="form-error">
              Company is required.
            </div>
          </div>

          <div class="form-group">
            <label class="form-label" for="contactIds">Contacts <span class="required-star">*</span></label>
            <div class="rf-inline">
              <app-multi-select class="rf-contacts-pick" formControlName="contactIds" [options]="contactOptions()" placeholder="Select contacts…" disabledText="Select a company first" searchPlaceholder="Type to find a contact…" emptyText="This company has no contacts yet"></app-multi-select>
              <button type="button" class="btn btn-ghost" (click)="openContactForm()" [disabled]="!form.get('companyId')?.value">+ New</button>
            </div>
            <div class="form-hint">Tick as many contacts as you need.</div>
            <div *ngIf="form.get('contactIds')?.invalid && form.get('contactIds')?.touched" class="form-error">
              At least one contact is required.
            </div>
          </div>
        </div>
      </section>
      <section class="rf-section">
        <header class="rf-section-head">
          <span class="rf-section-icon"><svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2"/><circle cx="12" cy="7" r="4"/></svg></span>
          <div class="rf-section-text">
            <h4 class="rf-section-title">Ownership</h4>
            <p class="rf-section-sub">Who is working this deal</p>
          </div>
        </header>
        <div class="form-grid">
          <div class="form-group">
            <label class="form-label">Primary Owner</label>
            <app-owner-picker
              formControlName="dealOwnerId"
              [allowUnassigned]="true"
              unassignedLabel="Current User (Default)"
              placeholder="Select owner..."
            ></app-owner-picker>
          </div>

          <div class="form-group" *ngIf="!rbac.isSalesRepresentative()">
            <label class="form-label">Assigned Team</label>
            <app-team-picker
              formControlName="assignedTeamId"
              [allowUnassigned]="true"
              unassignedLabel="No Team Assigned"
            ></app-team-picker>
          </div>
        </div>
      </section>
      <section class="rf-section">
        <header class="rf-section-head">
          <span class="rf-section-icon"><svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><line x1="17" y1="10" x2="3" y2="10"/><line x1="21" y1="6" x2="3" y2="6"/><line x1="21" y1="14" x2="3" y2="14"/><line x1="17" y1="18" x2="3" y2="18"/></svg></span>
          <div class="rf-section-text">
            <h4 class="rf-section-title">Notes</h4>
            <p class="rf-section-sub">Summary or strategy for this deal</p>
          </div>
        </header>
        <div class="form-grid">
          <div class="form-group form-group--full">
            <label class="form-label" for="description">Description</label>
            <textarea id="description" formControlName="description" class="input" rows="3" placeholder="Brief deal summary or strategic notes..."></textarea>
          </div>
        </div>
      </section>
      <!-- Custom properties: draws its own card, and nothing at all when there are none -->
      <crm-custom-property-form-fields
        entityType="DEAL"
        [entityId]="initialData?.id"
        [card]="true"
        #customFields>
      </crm-custom-property-form-fields>
      <div class="rf-actions">
        <span class="rf-actions-hint"><span class="required-star">*</span> Required</span>
        <button type="button" class="btn btn-ghost" (click)="cancel.emit()" [disabled]="submitting">Cancel</button>
        <button type="submit" class="btn btn-primary" [disabled]="form.invalid || submitting">
          {{ submitting ? 'Saving...' : 'Save Deal' }}
        </button>
      </div>
    </form>

    <!-- Inline Company Form -->
    <div *ngIf="showCompanyForm()" class="rf-inline-create">
      <div class="rf-inline-create-head">
        <h3>Create New Company</h3>
        <p>Create a company for this deal.</p>
      </div>
      <crm-company-form
        [submitting]="submittingInline()"
        (save)="createCompany($event)"
        (cancel)="closeInlineForms()">
      </crm-company-form>
    </div>

    <!-- Inline Contact Form -->
    <div *ngIf="showContactForm()" class="rf-inline-create">
      <div class="rf-inline-create-head">
        <h3>Create New Contact</h3>
        <p>Create a contact under the selected company.</p>
      </div>
      <crm-contact-form
        [initialData]="contactPreFillData"
        [submitting]="submittingInline()"
        (save)="createContact($event)"
        (cancel)="closeInlineForms()">
      </crm-contact-form>
    </div>
  `,
  styles: [`
    .rf-multi { min-height: 72px; }
    /* Same type size as the form's other notes (.rf-note), under the field it explains. */
    .rf-hint { font-size: 10px; line-height: 1.4; color: var(--text-secondary); margin: 4px 0 0; }
    .rf-hint strong { color: var(--text-primary); font-weight: 650; }
    .rf-hint--wide { grid-column: 1 / -1; margin-top: -2px; padding: 6px 8px; border-radius: 6px;
                     background: var(--info-bg); border: 1px solid var(--info-border); }
  `]
})
export class DealFormComponent implements OnInit {
  @Input() initialData?: Deal;
  @Input() submitting = false;
  
  @Output() save = new EventEmitter<DealFormPayload>();
  @Output() cancel = new EventEmitter<void>();

  @ViewChild('customFields') customFieldsComponent?: CustomPropertyFormFieldsComponent;

  private fb = inject(FormBuilder);
  private companyApi = inject(CompanyApiService);
  private contactApi = inject(ContactApiService);
  private toast = inject(ToastService);
  rbac = inject(RbacService);

  readonly dealStages = STANDARD_DEAL_STAGES;

  companies = signal<Company[]>([]);
  /** The companies as options for the searchable picker: typing narrows the list. */
  /** The chosen company's contacts as options for the multi-picker. */
  contactOptions = computed<SelectMenuOption[]>(() => this.availableContacts().map(c => ({ value: c.id, label: `${c.firstName} ${c.lastName}`.trim(), sub: c.email || c.jobTitle || undefined })));
  companyOptions = computed<SelectMenuOption[]>(() => this.companies().map(c => ({ value: c.id, label: c.companyName, sub: c.domain || c.industry || undefined })));
  availableContacts = signal<Contact[]>([]);
  
  showCompanyForm = signal(false);
  showContactForm = signal(false);
  submittingInline = signal(false);
  
  contactPreFillData?: any;

  form: FormGroup = this.fb.group({
    dealName: ['', Validators.required],
    amount: [null, [Validators.min(0)]],
    pipeline: [''],
    dealStage: ['Lead'],
    closeDate: ['', Validators.required],
    dealOwnerId: [null],
    assignedTeamId: [null],
    dealType: [''],
    topLine: [null, [Validators.min(0)]],
    bottomLine: [null, [Validators.min(0)]],
    currency: [''],
    description: [''],
    companyId: ['', Validators.required],
    contactIds: [[], Validators.required],
  });

  /** The order this deal follows, when editing a deal that has one. */
  linked: LinkedOrder | null = null;

  private readonly automaticStages = ['Negotiation', 'Contract Sent', 'Closed Won', 'Closed Lost'];

  /**
   * While the deal has a contract, the contract sets Negotiation, Contract Sent, Closed Won and Closed Lost. The one thing
   * done by hand is closing the deal as lost, until the contract has gone to the customer. A deal that is itself in one of
   * those stages cannot be moved by hand. The current stage always stays selectable.
   */
  stageLocked(stage: string): boolean {
    const o = this.linked;
    const current = this.initialData?.dealStage ?? '';
    if (!o || stage === current) return false;
    if (o.status === 'COMPLETED') return true;
    if (stage === 'Closed Lost') return ['SENT_FOR_SIGNATURE', 'CHANGES_REQUESTED', 'CUSTOMER_SIGNED'].includes(o.status);
    if (this.automaticStages.includes(stage)) return true;
    return this.automaticStages.includes(current);
  }

  /** Why a stage cannot be picked, next to its name. */
  stageNote(stage: string): string {
    if (!this.stageLocked(stage)) return '';
    return this.automaticStages.includes(stage) ? ' (set by the contract)' : ' (follows the contract)';
  }

  ngOnInit(): void {
    this.loadCompanies();
    this.linked = this.initialData?.linkedOrder ?? null;
    if (this.linked) {
      // the order decides these; disabled controls are not sent, so the deal keeps the order's values
      this.form.get('companyId')?.disable();
      if (this.linked.status === 'COMPLETED') this.form.get('dealStage')?.disable();
      // the contract decides these, so they are not asked (and not sent)
      ['amount', 'currency', 'topLine', 'bottomLine'].forEach(k => this.form.get(k)?.disable());
    }
    if (this.initialData) {
      const companyId = this.initialData.company?.id || this.initialData.companyId || '';
      this.form.patchValue({
        ...this.initialData,
        companyId,
        contactIds: this.initialData.contacts?.map((c: any) => c.id) || this.initialData.contactIds || [],
        dealOwnerId: this.initialData.owner?.id || this.initialData.dealOwnerId || null,
        assignedTeamId: this.initialData.assignedTeam?.id || null
      });
      if (companyId) {
        this.loadContactsForCompany(companyId);
      } else {
        this.form.get('contactIds')?.disable();
      }
    } else {
      this.form.get('contactIds')?.disable();
    }
  }

  loadCompanies() {
    this.companyApi.list({ size: 1000, sort: 'createdAt,desc' }).subscribe({
      next: (res) => this.companies.set(res.data.content)
    });
  }

  onCompanyChange() {
    const companyId = this.form.get('companyId')?.value;
    this.form.patchValue({ contactIds: [] });
    if (companyId) {
      this.form.get('contactIds')?.enable();
      this.loadContactsForCompany(companyId);
    } else {
      this.form.get('contactIds')?.disable();
      this.availableContacts.set([]);
    }
  }

  loadContactsForCompany(companyId: string) {
    this.contactApi.list({ size: 1000, companyId }).subscribe({
      next: (res) => {
        const filtered = res.data.content.filter(c => 
          c.companyId === companyId || c.company?.id === companyId
        );
        this.availableContacts.set(filtered);
      }
    });
  }

  onSubmit(): void {
    if (this.form.valid) {
      const raw = this.form.value;
      const cleaned: any = {};
      Object.keys(raw).forEach(k => {
        if (raw[k] !== null && raw[k] !== '') {
          cleaned[k] = raw[k];
        }
      });
      const customProperties = this.customFieldsComponent?.getValues() || {};
      this.save.emit({
        ...cleaned,
        customProperties
      });
    } else {
      this.form.markAllAsTouched();
    }
  }

  openCompanyForm() {
    this.showCompanyForm.set(true);
  }

  openContactForm() {
    const companyId = this.form.get('companyId')?.value;
    if (!companyId) return;
    this.contactPreFillData = { company: { id: companyId } };
    this.showContactForm.set(true);
  }

  closeInlineForms() {
    this.showCompanyForm.set(false);
    this.showContactForm.set(false);
  }

  createCompany(data: CompanyCreateRequest) {
    this.submittingInline.set(true);
    this.companyApi.create(data).subscribe({
      next: (res) => {
        this.toast.success('Company created successfully');
        this.submittingInline.set(false);
        this.closeInlineForms();
        this.loadCompanies();
        this.form.patchValue({ companyId: res.data.id });
        this.onCompanyChange();
      },
      error: (err) => {
        this.toast.error(err, 'Failed to create company');
        this.submittingInline.set(false);
      }
    });
  }

  createContact(data: ContactCreateRequest) {
    this.submittingInline.set(true);
    this.contactApi.create(data).subscribe({
      next: (res) => {
        this.toast.success('Contact created successfully');
        this.submittingInline.set(false);
        this.closeInlineForms();
        
        const companyId = this.form.get('companyId')?.value;
        this.loadContactsForCompany(companyId);
        
        const currentContacts = this.form.get('contactIds')?.value || [];
        this.form.patchValue({ contactIds: [...currentContacts, res.data.id] });
      },
      error: (err) => {
        this.toast.error(err, 'Failed to create contact');
        this.submittingInline.set(false);
      }
    });
  }
}
