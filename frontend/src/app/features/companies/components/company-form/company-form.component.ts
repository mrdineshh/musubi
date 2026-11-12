import { Component, Input, Output, EventEmitter, OnInit, inject, ViewChild, ChangeDetectionStrategy, ChangeDetectorRef } from '@angular/core';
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
    <form [formGroup]="form" (ngSubmit)="onSubmit()" class="crm-form">
      <!-- ── Section 1: Company Information ── -->
      <div class="crm-form-section">
        <div class="crm-section-header">
          <span class="crm-section-title">Company Information</span>
          <span class="crm-section-line"></span>
        </div>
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
      </div>

      <!-- ── Section 2: Ownership ── -->
      <div class="crm-form-section">
        <div class="crm-section-header">
          <span class="crm-section-title">Ownership</span>
          <span class="crm-section-line"></span>
        </div>
        <div class="form-grid">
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
      </div>

      <!-- ── Section 3: Business Information ── -->
      <div class="crm-form-section">
        <div class="crm-section-header">
          <span class="crm-section-title">Business Information</span>
          <span class="crm-section-line"></span>
        </div>
        <div class="form-grid">
          <div class="form-group">
            <label class="form-label" for="numberOfEmployees">Number of Employees</label>
            <input id="numberOfEmployees" type="number" formControlName="numberOfEmployees" class="input" min="0" placeholder="e.g. 50" />
          </div>

          <div class="form-group">
            <label class="form-label" for="annualRevenue">Annual Revenue</label>
            <input id="annualRevenue" type="number" formControlName="annualRevenue" class="input" min="0" placeholder="e.g. 1000000" />
          </div>
          
          <div class="form-group form-group--full">
            <label class="form-label" for="phone">Phone</label>
            <crm-phone-input id="phone" formControlName="phone"></crm-phone-input>
          </div>
        </div>
      </div>

      <!-- ── Legal and tax ── -->
      <div class="crm-form-section">
        <div class="crm-section-header">
          <span class="crm-section-title">Legal &amp; Tax</span>
          <span class="crm-section-line"></span>
        </div>
        <p style="margin:0 0 10px;font-size:12px;color:var(--text-secondary,#64748b)">Contracts take these numbers from here, so they need to be right. The GST number and PAN are checked as you type.</p>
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
      </div>

      <!-- ── Section 4: Address ── -->
      <div class="crm-form-section">
        <div class="crm-section-header">
          <span class="crm-section-title">Address & Location</span>
          <span class="crm-section-line"></span>
        </div>
        <div class="form-grid">
          <div class="form-group form-group--full">
            <label class="form-label" for="address">Address</label>
            <input id="address" type="text" formControlName="address" class="input" placeholder="Street address" />
          </div>

          <div class="form-group">
            <label class="form-label" for="city">City</label>
            <input id="city" type="text" formControlName="city" class="input" placeholder="City" />
          </div>

          <div class="form-group">
            <label class="form-label" for="stateRegion">State/Region</label>
            <input id="stateRegion" type="text" formControlName="stateRegion" class="input" placeholder="State or Province" />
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
      </div>

      <!-- ── Section 5: Additional Information ── -->
      <div class="crm-form-section">
        <div class="crm-section-header">
          <span class="crm-section-title">Additional Information</span>
          <span class="crm-section-line"></span>
        </div>
        <div class="form-grid">
          <div class="form-group form-group--full">
            <label class="form-label" for="linkedinCompanyPage">LinkedIn Page</label>
            <input id="linkedinCompanyPage" type="text" formControlName="linkedinCompanyPage" class="input" placeholder="https://linkedin.com/company/..." />
          </div>

          <div class="form-group form-group--full">
            <label class="form-label" for="description">Description</label>
            <textarea id="description" formControlName="description" class="input" rows="3" placeholder="Brief description of the company..."></textarea>
          </div>
        </div>
      </div>

      <!-- ── Section 6: Dynamic Custom Properties ── -->
      <div class="crm-form-section">
        <div class="crm-section-header">
          <span class="crm-section-title">Custom Properties</span>
          <span class="crm-section-line"></span>
        </div>
        <crm-custom-property-form-fields
          entityType="COMPANY"
          [entityId]="initialData?.id"
          #customFields>
        </crm-custom-property-form-fields>
      </div>

      <div class="form-actions">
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

  ngOnInit(): void {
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

