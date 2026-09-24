import { Component, Input, Output, EventEmitter, OnInit, inject, ViewChild, ChangeDetectionStrategy } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormBuilder, FormGroup, Validators, ReactiveFormsModule } from '@angular/forms';
import { Company, CompanyCreateRequest } from '../../../../core/services/api/company-api.service';
import { STANDARD_INDUSTRY_OPTIONS } from '../../../../shared/constants/industry-options';
import { CustomPropertyFormFieldsComponent } from '../../../../shared/components/custom-properties/custom-property-form-fields.component';
import { OwnerPickerComponent } from '../../../../shared/components/owner-picker/owner-picker.component';
import { TeamPickerComponent } from '../../../../shared/components/team-picker/team-picker.component';
import { RbacService } from '../../../../core/auth/rbac.service';

export interface CompanyFormPayload extends CompanyCreateRequest {
  customProperties?: Record<string, unknown>;
}

@Component({
  selector: 'crm-company-form',
  standalone: true,
  imports: [CommonModule, ReactiveFormsModule, CustomPropertyFormFieldsComponent, OwnerPickerComponent, TeamPickerComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <form [formGroup]="form" (ngSubmit)="onSubmit()" class="crm-form">
      <div class="form-grid">
        <div class="form-group">
          <label class="form-label" for="companyName">Company Name *</label>
          <input id="companyName" type="text" formControlName="companyName" class="input" placeholder="e.g. Acme Corp" />
          <div *ngIf="form.get('companyName')?.invalid && form.get('companyName')?.touched" class="form-error">
            Company name is required.
          </div>
        </div>

        <div class="form-group">
          <label class="form-label" for="domain">Domain *</label>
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

        <div class="form-group">
          <label class="form-label" for="numberOfEmployees">Number of Employees</label>
          <input id="numberOfEmployees" type="number" formControlName="numberOfEmployees" class="input" min="0" />
        </div>

        <div class="form-group">
          <label class="form-label" for="annualRevenue">Annual Revenue</label>
          <input id="annualRevenue" type="number" formControlName="annualRevenue" class="input" min="0" />
        </div>
        
        <div class="form-group">
          <label class="form-label" for="phone">Phone</label>
          <input id="phone" type="text" formControlName="phone" class="input" />
        </div>

        <div class="form-group">
          <label class="form-label" for="address">Address</label>
          <input id="address" type="text" formControlName="address" class="input" />
        </div>

        <div class="form-group">
          <label class="form-label" for="city">City</label>
          <input id="city" type="text" formControlName="city" class="input" />
        </div>

        <div class="form-group">
          <label class="form-label" for="stateRegion">State/Region</label>
          <input id="stateRegion" type="text" formControlName="stateRegion" class="input" />
        </div>

        <div class="form-group">
          <label class="form-label" for="countryRegion">Country</label>
          <input id="countryRegion" type="text" formControlName="countryRegion" class="input" />
        </div>

        <div class="form-group">
          <label class="form-label" for="postalCode">Postal Code</label>
          <input id="postalCode" type="text" formControlName="postalCode" class="input" />
        </div>
        
        <div class="form-group form-group--full">
          <label class="form-label" for="linkedinCompanyPage">LinkedIn Page</label>
          <input id="linkedinCompanyPage" type="text" formControlName="linkedinCompanyPage" class="input" />
        </div>

        <div class="form-group form-group--full">
          <label class="form-label" for="description">Description</label>
          <textarea id="description" formControlName="description" class="input" rows="3"></textarea>
        </div>

        <!-- Dynamic Custom Properties -->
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
  });

  ngOnInit(): void {
    if (this.initialData) {
      this.form.patchValue({
        ...this.initialData,
        ownerId: this.initialData.owner?.id || null,
        assignedTeamId: this.initialData.assignedTeam?.id || null
      });
    }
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
}

