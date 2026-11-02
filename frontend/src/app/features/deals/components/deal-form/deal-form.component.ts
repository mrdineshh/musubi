import { Component, Input, Output, EventEmitter, OnInit, inject, ViewChild, ChangeDetectionStrategy, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormBuilder, FormGroup, Validators, ReactiveFormsModule } from '@angular/forms';
import { Deal, DealCreateRequest } from '../../../../core/services/api/deal-api.service';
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
  imports: [DateInputComponent, CommonModule, ReactiveFormsModule, CompanyFormComponent, ContactFormComponent, CustomPropertyFormFieldsComponent, OwnerPickerComponent, TeamPickerComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <form [formGroup]="form" (ngSubmit)="onSubmit()" class="crm-form" *ngIf="!showCompanyForm() && !showContactForm()">
      <!-- ── Section 1: Deal Information ── -->
      <div class="crm-form-section">
        <div class="crm-section-header">
          <span class="crm-section-title">Deal Information</span>
          <span class="crm-section-line"></span>
        </div>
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

          <div class="form-group">
            <label class="form-label" for="dealStage">Deal Stage <span class="required-star">*</span></label>
            <select id="dealStage" formControlName="dealStage" class="filter-select">
              <option value="">Select stage...</option>
              <option *ngFor="let st of dealStages" [value]="st">{{ st }}</option>
            </select>
            <div *ngIf="form.get('dealStage')?.invalid && form.get('dealStage')?.touched" class="form-error">
              Deal stage is required.
            </div>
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
      </div>

      <!-- ── Section 2: Financial Details ── -->
      <div class="crm-form-section">
        <div class="crm-section-header">
          <span class="crm-section-title">Financial Details</span>
          <span class="crm-section-line"></span>
        </div>
        <div class="form-grid">
          <div class="form-group">
            <label class="form-label" for="amount">Amount <span class="required-star">*</span></label>
            <input id="amount" type="number" formControlName="amount" class="input" min="0" placeholder="e.g. 50000" />
            <div *ngIf="form.get('amount')?.invalid && form.get('amount')?.touched" class="form-error">
              Amount is required.
            </div>
          </div>

          <div class="form-group">
            <label class="form-label" for="currency">Currency</label>
            <select id="currency" formControlName="currency" class="filter-select">
              <option value="USD">USD ($)</option>
              <option value="EUR">EUR (€)</option>
              <option value="GBP">GBP (£)</option>
              <option value="INR">INR (₹)</option>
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
      </div>

      <!-- ── Section 3: Associations & Ownership ── -->
      <div class="crm-form-section">
        <div class="crm-section-header">
          <span class="crm-section-title">Associations & Ownership</span>
          <span class="crm-section-line"></span>
        </div>
        <div class="form-grid">
          <!-- Company Selection -->
          <div class="form-group" style="display: flex; flex-direction: column;">
            <label class="form-label" for="companyId">Company <span class="required-star">*</span></label>
            <div style="display: flex; gap: 6px;">
              <select id="companyId" formControlName="companyId" class="filter-select" style="flex: 1;" (change)="onCompanyChange()">
                <option value="">Select Company...</option>
                <option *ngFor="let company of companies()" [value]="company.id">
                  {{ company.companyName }}
                </option>
              </select>
              <button type="button" class="btn btn-ghost" (click)="openCompanyForm()" style="white-space: nowrap; height: 28px;">+ New</button>
            </div>
            <div *ngIf="form.get('companyId')?.invalid && form.get('companyId')?.touched" class="form-error">
              Company is required.
            </div>
          </div>

          <!-- Contact Selection (Depends on Company) -->
          <div class="form-group" style="display: flex; flex-direction: column;">
            <label class="form-label" for="contactIds">Contacts <span class="required-star">*</span></label>
            <div style="display: flex; gap: 6px;">
              <select id="contactIds" formControlName="contactIds" class="filter-select" style="flex: 1; min-height: 65px;" multiple>
                <option *ngIf="!form.get('companyId')?.value" value="" disabled>Select a company first</option>
                <option *ngFor="let contact of availableContacts()" [value]="contact.id">
                  {{ contact.firstName }} {{ contact.lastName }}
                </option>
              </select>
              <button type="button" class="btn btn-ghost" (click)="openContactForm()" [disabled]="!form.get('companyId')?.value" style="white-space: nowrap; height: 28px;">
                + New
              </button>
            </div>
            <div style="font-size: 10px; color: var(--text-muted); margin-top: 2px;">Hold Ctrl/Cmd to select multiple.</div>
            <div *ngIf="form.get('contactIds')?.invalid && form.get('contactIds')?.touched" class="form-error">
              At least one contact is required.
            </div>
          </div>

          <div class="form-group">
            <label class="form-label">Deal Owner</label>
            <app-owner-picker
              formControlName="dealOwnerId"
              [allowUnassigned]="true"
              unassignedLabel="Current User (Default)"
              placeholder="Select deal owner..."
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
      </div>

      <!-- ── Section 4: Additional Information ── -->
      <div class="crm-form-section">
        <div class="crm-section-header">
          <span class="crm-section-title">Additional Information</span>
          <span class="crm-section-line"></span>
        </div>
        <div class="form-grid">
          <div class="form-group form-group--full">
            <label class="form-label" for="description">Description</label>
            <textarea id="description" formControlName="description" class="input" rows="3" placeholder="Brief deal summary or strategic notes..."></textarea>
          </div>
        </div>
      </div>

      <!-- ── Section 5: Dynamic Custom Properties ── -->
      <div class="crm-form-section">
        <div class="crm-section-header">
          <span class="crm-section-title">Custom Properties</span>
          <span class="crm-section-line"></span>
        </div>
        <crm-custom-property-form-fields
          entityType="DEAL"
          [entityId]="initialData?.id"
          #customFields>
        </crm-custom-property-form-fields>
      </div>

      <div class="form-actions">
        <button type="button" class="btn btn-ghost" (click)="cancel.emit()" [disabled]="submitting">Cancel</button>
        <button type="submit" class="btn btn-primary" [disabled]="form.invalid || submitting">
          {{ submitting ? 'Saving...' : 'Save Deal' }}
        </button>
      </div>
    </form>

    <!-- Inline Company Form -->
    <div *ngIf="showCompanyForm()" class="inline-form-wrapper">
      <div class="inline-form-header">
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
    <div *ngIf="showContactForm()" class="inline-form-wrapper">
      <div class="inline-form-header">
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
    .inline-form-wrapper {
      background: var(--bg-surface-hover);
      padding: 8px 10px;
      border-radius: var(--radius-sm, 4px);
      border: 1px dashed var(--border);
    }
    .inline-form-header { margin-bottom: 8px; border-bottom: 1px solid var(--border); padding-bottom: 6px; }
    .inline-form-header h3 { font-size: 11.5px; margin-bottom: 2px; font-weight: 600; }
    .inline-form-header p { font-size: 9.5px; color: var(--text-secondary); }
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
  availableContacts = signal<Contact[]>([]);
  
  showCompanyForm = signal(false);
  showContactForm = signal(false);
  submittingInline = signal(false);
  
  contactPreFillData?: any;

  form: FormGroup = this.fb.group({
    dealName: ['', Validators.required],
    amount: [null, [Validators.required, Validators.min(0)]],
    pipeline: [''],
    dealStage: ['', Validators.required],
    closeDate: ['', Validators.required],
    dealOwnerId: [null],
    assignedTeamId: [null],
    dealType: [''],
    topLine: [null, [Validators.min(0)]],
    bottomLine: [null, [Validators.min(0)]],
    currency: ['USD'],
    description: [''],
    companyId: ['', Validators.required],
    contactIds: [[], Validators.required],
  });

  ngOnInit(): void {
    this.loadCompanies();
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
        this.toast.error(err.error?.message || 'Failed to create company');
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
        this.toast.error(err.error?.message || 'Failed to create contact');
        this.submittingInline.set(false);
      }
    });
  }
}
