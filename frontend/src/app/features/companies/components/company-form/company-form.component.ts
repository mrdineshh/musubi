import { Component, Input, Output, EventEmitter, OnInit, inject, signal, ViewChild, ChangeDetectionStrategy, ChangeDetectorRef } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormBuilder, FormGroup, Validators, ReactiveFormsModule } from '@angular/forms';
import { Company, CompanyCreateRequest } from '../../../../core/services/api/company-api.service';
import { ContractApiService } from '../../../../core/services/api/contract-api.service';
import { gstProblem, normalizeTaxId, panProblem, taxMismatch } from '../../../../shared/utils/tax-ids';
import { STANDARD_INDUSTRY_OPTIONS } from '../../../../shared/constants/industry-options';
import { CustomPropertyFormFieldsComponent } from '../../../../shared/components/custom-properties/custom-property-form-fields.component';
import { OwnerPickerComponent } from '../../../../shared/components/owner-picker/owner-picker.component';
import { TeamPickerComponent } from '../../../../shared/components/team-picker/team-picker.component';
import { RbacService } from '../../../../core/auth/rbac.service';
import { UserApiService, UserDto } from '../../../../core/services/api/user-api.service';
import { PhoneInputComponent } from '../../../../shared/components/phone-input/phone-input.component';

export interface CompanyFormPayload extends CompanyCreateRequest {
  customProperties?: Record<string, unknown>;
}

@Component({
  selector: 'crm-company-form',
  standalone: true,
  imports: [CommonModule, ReactiveFormsModule, CustomPropertyFormFieldsComponent, OwnerPickerComponent, TeamPickerComponent, PhoneInputComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <form [formGroup]="form" (ngSubmit)="onSubmit()" class="crm-form rf-form">
      <section class="rf-section">
        <header class="rf-section-head">
          <span class="rf-section-icon"><svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 21h18"/><path d="M5 21V5a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2v16"/><path d="M9 7h1M14 7h1M9 11h1M14 11h1M9 15h1M14 15h1"/></svg></span>
          <div class="rf-section-text">
            <h4 class="rf-section-title">Company details</h4>
            <p class="rf-section-sub">Name, web address and what kind of company it is</p>
          </div>
        </header>
        <div class="form-grid">
          <div class="form-group">
            <label class="form-label" for="companyName">Company Name <span class="required-star">*</span></label>
            <input id="companyName" type="text" formControlName="companyName" class="input" placeholder="e.g. Acme Corp" />
            <div *ngIf="form.get('companyName')?.invalid && form.get('companyName')?.touched" class="form-error">
              Company name is required.
            </div>
          </div>

          <div class="form-group">
            <label class="form-label" for="domain">Domain <span class="required-star">*</span></label>
            <input id="domain" type="text" formControlName="domain" class="input" placeholder="e.g. acme.com" />
            <div *ngIf="form.get('domain')?.invalid && form.get('domain')?.touched" class="form-error">
              Domain is required.
            </div>
          </div>

          <div class="form-group">
            <label class="form-label" for="website">Website</label>
            <input id="website" type="text" formControlName="website" class="input" placeholder="https://..." />
          </div>

          <div class="form-group">
            <label class="form-label" for="industry">Industry</label>
            <select id="industry" formControlName="industry" class="filter-select">
              <option value="">Select industry...</option>
              <option *ngFor="let ind of industries" [value]="ind">{{ ind }}</option>
            </select>
          </div>

          <div class="form-group">
            <label class="form-label" for="companyType">Company Type</label>
            <select id="companyType" formControlName="companyType" class="filter-select">
              <option value="">Select type...</option>
              <option value="Prospect">Prospect</option>
              <option value="Partner">Partner</option>
              <option value="Reseller">Reseller</option>
              <option value="Vendor">Vendor</option>
              <option value="Customer">Customer</option>
              <option value="Other">Other</option>
            </select>
          </div>

          <div class="form-group">
            <label class="form-label" for="lifecycleStage">Lifecycle Stage</label>
            <select id="lifecycleStage" formControlName="lifecycleStage" class="filter-select">
              <option value="">Select stage...</option>
              <option value="New">New</option>
              <option value="Marketing Qualified">Marketing Qualified</option>
              <option value="Sales Qualified">Sales Qualified</option>
              <option value="Opportunity">Opportunity</option>
              <option value="Customer">Customer</option>
            </select>
          </div>
        </div>
      </section>
      <section class="rf-section">
        <header class="rf-section-head">
          <span class="rf-section-icon"><svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><line x1="18" y1="20" x2="18" y2="10"/><line x1="12" y1="20" x2="12" y2="4"/><line x1="6" y1="20" x2="6" y2="14"/></svg></span>
          <div class="rf-section-text">
            <h4 class="rf-section-title">Contact & size</h4>
            <p class="rf-section-sub">Main phone line, headcount and revenue</p>
          </div>
        </header>
        <div class="form-grid">
          <div class="form-group form-group--full">
            <label class="form-label" for="phone">Phone</label>
            <crm-phone-input id="phone" formControlName="phone"></crm-phone-input>
          </div>

          <div class="form-group">
            <label class="form-label" for="numberOfEmployees">Number of Employees</label>
            <input id="numberOfEmployees" type="number" formControlName="numberOfEmployees" class="input" min="0" placeholder="e.g. 50" />
          </div>

          <div class="form-group">
            <label class="form-label" for="annualRevenue">Annual Revenue</label>
            <input id="annualRevenue" type="number" formControlName="annualRevenue" class="input" min="0" placeholder="e.g. 1000000" />
          </div>

          <div class="form-group form-group--full">
            <label class="form-label" for="linkedinCompanyPage">LinkedIn Page</label>
            <input id="linkedinCompanyPage" type="text" formControlName="linkedinCompanyPage" class="input" placeholder="https://linkedin.com/company/..." />
          </div>
        </div>
      </section>
      <section class="rf-section">
        <header class="rf-section-head">
          <span class="rf-section-icon"><svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2"/><circle cx="12" cy="7" r="4"/></svg></span>
          <div class="rf-section-text">
            <h4 class="rf-section-title">Ownership</h4>
            <p class="rf-section-sub">Who looks after this company</p>
          </div>
        </header>
        <div class="form-grid">
          <div class="form-group" *ngIf="!initialData">
            <label class="form-label" for="accountManagerId">Account manager <span class="required-star">*</span></label>
            <select id="accountManagerId" formControlName="accountManagerId" class="filter-select">
              <option value="">Select the account manager…</option>
              <option *ngFor="let u of managers()" [value]="u.id">{{ u.name }}</option>
            </select>
            <div *ngIf="form.get('accountManagerId')?.invalid && form.get('accountManagerId')?.touched" class="form-error">
              Account manager is required. They approve this company's contracts before RevOps.
            </div>
          </div>

          <div class="form-group">
            <label class="form-label">Primary Owner</label>
            <app-owner-picker
              formControlName="ownerId"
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
          <span class="rf-section-icon"><svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 10c0 7-9 13-9 13s-9-6-9-13a9 9 0 0 1 18 0z"/><circle cx="12" cy="10" r="3"/></svg></span>
          <div class="rf-section-text">
            <h4 class="rf-section-title">Address</h4>
            <p class="rf-section-sub">Where the company is based</p>
          </div>
        </header>
        <div class="form-grid">
          <div class="form-group form-group--full">
            <label class="form-label" for="address">Street Address</label>
            <input id="address" type="text" formControlName="address" class="input" placeholder="Street address" />
          </div>

          <div class="form-group">
            <label class="form-label" for="city">City</label>
            <input id="city" type="text" formControlName="city" class="input" placeholder="City" />
          </div>

          <div class="form-group">
            <label class="form-label" for="stateRegion">State / Region</label>
            <input id="stateRegion" type="text" formControlName="stateRegion" class="input" placeholder="State or province" />
          </div>

          <div class="form-group">
            <label class="form-label" for="countryRegion">Country</label>
            <input id="countryRegion" type="text" formControlName="countryRegion" class="input" placeholder="Country" />
          </div>

          <div class="form-group">
            <label class="form-label" for="postalCode">Postal Code</label>
            <input id="postalCode" type="text" formControlName="postalCode" class="input" placeholder="Postal code" />
          </div>
        </div>
      </section>
      <section class="rf-section">
        <header class="rf-section-head">
          <span class="rf-section-icon"><svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/><line x1="16" y1="13" x2="8" y2="13"/><line x1="16" y1="17" x2="8" y2="17"/></svg></span>
          <div class="rf-section-text">
            <h4 class="rf-section-title">Legal & tax</h4>
            <p class="rf-section-sub">Printed on contracts, so they need to be right</p>
          </div>
        </header>
        <p class="rf-note">The GST number and PAN are checked as you type.</p>
        <div class="form-grid">
          <div class="form-group">
            <label class="form-label" for="gstNumber">GST Number</label>
            <input id="gstNumber" type="text" formControlName="gstNumber" class="input" maxlength="20" placeholder="27AAPFU0939F1ZV" autocomplete="off" />
            <div class="form-error" *ngIf="gstError()">{{ gstError() }}</div>
          </div>
          <div class="form-group">
            <label class="form-label" for="panNumber">PAN</label>
            <input id="panNumber" type="text" formControlName="panNumber" class="input" maxlength="12" placeholder="ABCDE1234F" autocomplete="off" />
            <div class="form-error" *ngIf="panError()">{{ panError() }}</div>
          </div>
          <div class="form-group form-group--full">
            <label class="form-label" for="vatNumber">VAT / other tax number</label>
            <input id="vatNumber" type="text" formControlName="vatNumber" class="input" maxlength="50" placeholder="For companies outside India" autocomplete="off" />
          </div>
          <div class="form-error form-group--full" *ngIf="mismatchError()">{{ mismatchError() }}</div>
        </div>
      </section>
      <section class="rf-section">
        <header class="rf-section-head">
          <span class="rf-section-icon"><svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><line x1="17" y1="10" x2="3" y2="10"/><line x1="21" y1="6" x2="3" y2="6"/><line x1="21" y1="14" x2="3" y2="14"/><line x1="17" y1="18" x2="3" y2="18"/></svg></span>
          <div class="rf-section-text">
            <h4 class="rf-section-title">Notes</h4>
            <p class="rf-section-sub">A short description of the company</p>
          </div>
        </header>
        <div class="form-grid">
          <div class="form-group form-group--full">
            <label class="form-label" for="description">Description</label>
            <textarea id="description" formControlName="description" class="input" rows="3" placeholder="Brief description of the company..."></textarea>
          </div>
        </div>
      </section>
      <!-- Custom properties: draws its own card, and nothing at all when there are none -->
      <crm-custom-property-form-fields
        entityType="COMPANY"
        [entityId]="initialData?.id"
        [card]="true"
        #customFields>
      </crm-custom-property-form-fields>
      <div class="rf-actions">
        <span class="rf-actions-hint"><span class="required-star">*</span> Required</span>
        <button type="button" class="btn btn-ghost" (click)="cancel.emit()" [disabled]="submitting">Cancel</button>
        <button type="submit" class="btn btn-primary" [disabled]="form.invalid || submitting">
          {{ submitting ? 'Saving...' : 'Save Company' }}
        </button>
      </div>
    </form>
  `,
})
export class CompanyFormComponent implements OnInit {
  @Input() initialData?: Company;
  @Input() submitting = false;
  
  @Output() save = new EventEmitter<CompanyFormPayload>();
  @Output() cancel = new EventEmitter<void>();

  @ViewChild('customFields') customFieldsComponent?: CustomPropertyFormFieldsComponent;

  private fb = inject(FormBuilder);
  private contractApi = inject(ContractApiService);
  private userApi = inject(UserApiService);
  private cdr = inject(ChangeDetectorRef);
  rbac = inject(RbacService);

  industries = STANDARD_INDUSTRY_OPTIONS;

  form: FormGroup = this.fb.group({
    companyName: ['', Validators.required],
    domain: ['', Validators.required],
    website: [''],
    industry: [''],
    numberOfEmployees: [null, [Validators.min(0)]],
    annualRevenue: [null, [Validators.min(0)]],
    phone: [''],
    address: [''],
    city: [''],
    stateRegion: [''],
    countryRegion: [''],
    postalCode: [''],
    companyType: [''],
    lifecycleStage: [''],
    ownerId: [null],
    accountManagerId: [''],
    assignedTeamId: [null],
    description: [''],
    linkedinCompanyPage: [''],
    gstNumber: [''],
    panNumber: [''],
    vatNumber: [''],
  });

  gstError(): string { return gstProblem(this.form.value.gstNumber); }
  panError(): string { return panProblem(this.form.value.panNumber); }
  mismatchError(): string { return this.gstError() || this.panError() ? '' : taxMismatch(this.form.value.gstNumber, this.form.value.panNumber); }

  /** Who can be the account manager: everyone except Marketing. */
  readonly managers = signal<UserDto[]>([]);

  ngOnInit(): void {
    if (!this.initialData) {
      // a new company must have an account manager: the person creating it unless they are in Marketing
      this.form.get('accountManagerId')?.addValidators(Validators.required);
      this.userApi.list().subscribe({
        next: r => {
          this.managers.set((r.data ?? []).filter(u => u.roleName !== 'MARKETING' && u.active !== false));
          const me = this.rbac.profile()?.id;
          if (me && !this.rbac.isMarketing() && !this.form.value.accountManagerId) this.form.patchValue({ accountManagerId: me });
          this.cdr.markForCheck();
        }
      });
    }
    if (this.initialData) {
      this.form.patchValue({
        ...this.initialData,
        ownerId: this.initialData.owner?.id || null,
        assignedTeamId: this.initialData.assignedTeam?.id || null
      });
      // The tax numbers live on the company's legal profile, so they are fetched separately.
      if (this.initialData.id && this.rbac.can('contract.view')) {
        this.contractApi.accountProfile(this.initialData.id).subscribe({
          next: r => {
            this.form.patchValue({ gstNumber: r.data.gstNumber ?? '', panNumber: r.data.panNumber ?? '', vatNumber: r.data.vatNumber ?? '' });
            this.cdr.markForCheck();
          },
          error: () => { /* no access to the legal details: the fields stay empty and are left alone */ }
        });
      }
    }
  }

  onSubmit(): void {
    if (this.gstError() || this.panError() || this.mismatchError()) {
      this.form.markAllAsTouched();
      return;
    }
    if (this.form.valid) {
      const raw = { ...this.form.value };
      if (this.initialData) delete raw.accountManagerId; // changed from the company's account section, not here
      raw.gstNumber = normalizeTaxId(raw.gstNumber);
      raw.panNumber = normalizeTaxId(raw.panNumber);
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
}

