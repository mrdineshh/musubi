import { Component, Input, Output, EventEmitter, OnInit, inject, ViewChild, ChangeDetectionStrategy, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormBuilder, FormGroup, Validators, ReactiveFormsModule } from '@angular/forms';
import { Contact, ContactCreateRequest } from '../../../../core/services/api/contact-api.service';
import { Company, CompanyApiService, CompanyCreateRequest } from '../../../../core/services/api/company-api.service';
import { CompanyFormComponent } from '../../../companies/components/company-form/company-form.component';
import { ToastService } from '../../../../core/services/toast.service';
import { RbacService } from '../../../../core/auth/rbac.service';
import { CustomPropertyFormFieldsComponent } from '../../../../shared/components/custom-properties/custom-property-form-fields.component';
import { OwnerPickerComponent } from '../../../../shared/components/owner-picker/owner-picker.component';
import { TeamPickerComponent } from '../../../../shared/components/team-picker/team-picker.component';

export interface ContactFormPayload extends ContactCreateRequest {
  customProperties?: Record<string, unknown>;
}

@Component({
  selector: 'crm-contact-form',
  standalone: true,
  imports: [CommonModule, ReactiveFormsModule, CompanyFormComponent, CustomPropertyFormFieldsComponent, OwnerPickerComponent, TeamPickerComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <form [formGroup]="form" (ngSubmit)="onSubmit()" class="crm-form" *ngIf="!showCompanyForm()">
      <div class="form-grid">
        <div class="form-group">
          <label class="form-label" for="firstName">First Name *</label>
          <input id="firstName" type="text" formControlName="firstName" class="input" />
          <div *ngIf="form.get('firstName')?.invalid && form.get('firstName')?.touched" class="form-error">
            First name is required.
          </div>
        </div>

        <div class="form-group">
          <label class="form-label" for="lastName">Last Name *</label>
          <input id="lastName" type="text" formControlName="lastName" class="input" />
          <div *ngIf="form.get('lastName')?.invalid && form.get('lastName')?.touched" class="form-error">
            Last name is required.
          </div>
        </div>

        <div class="form-group">
          <label class="form-label" for="email">Email *</label>
          <input id="email" type="email" formControlName="email" class="input" />
          <div *ngIf="form.get('email')?.invalid && form.get('email')?.touched" class="form-error">
            A valid email is required.
          </div>
        </div>

        <!-- Company Selection -->
        <div class="form-group" style="display: flex; flex-direction: column;">
          <label class="form-label" for="companyId">Company *</label>
          <div style="display: flex; gap: 8px;">
            <select id="companyId" formControlName="companyId" class="filter-select" style="flex: 1;">
              <option value="">Select Company...</option>
              <option *ngFor="let company of companies()" [value]="company.id">
                {{ company.companyName }}
              </option>
            </select>
            <button type="button" class="btn btn-ghost" (click)="openCompanyForm()">+ New</button>
          </div>
          <div *ngIf="form.get('companyId')?.invalid && form.get('companyId')?.touched" class="form-error">
            Company is required.
          </div>
        </div>

        <div class="form-group">
          <label class="form-label" for="jobTitle">Job Title</label>
          <input id="jobTitle" type="text" formControlName="jobTitle" class="input" />
        </div>

        <div class="form-group">
          <label class="form-label" for="phone">Phone</label>
          <input id="phone" type="text" formControlName="phone" class="input" />
        </div>

        <div class="form-group">
          <label class="form-label" for="mobilePhone">Mobile Phone</label>
          <input id="mobilePhone" type="text" formControlName="mobilePhone" class="input" />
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
          <label class="form-label" for="leadStatus">Lead Status</label>
          <select id="leadStatus" formControlName="leadStatus" class="filter-select">
            <option value="">Select status...</option>
            <option value="New">New</option>
            <option value="In progress">In progress</option>
            <option value="Connected">Connected</option>
            <option value="Low engagement">Low engagement</option>
            <option value="High engagement">High engagement</option>
            <option value="Re-Marketing">Re-Marketing</option>
            <option value="Unqualified drop">Unqualified drop</option>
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

        <div class="form-group">
          <label class="form-label" for="timeZone">Time Zone</label>
          <input id="timeZone" type="text" formControlName="timeZone" class="input" />
        </div>

        <!-- Dynamic Custom Properties -->
        <crm-custom-property-form-fields
          entityType="CONTACT"
          [entityId]="initialData?.id"
          #customFields>
        </crm-custom-property-form-fields>
      </div>

      <div class="form-actions">
        <button type="button" class="btn btn-ghost" (click)="cancel.emit()" [disabled]="submitting">Cancel</button>
        <button type="submit" class="btn btn-primary" [disabled]="form.invalid || submitting">
          {{ submitting ? 'Saving...' : 'Save Contact' }}
        </button>
      </div>
    </form>

    <!-- Inline Company Form -->
    <div *ngIf="showCompanyForm()" class="inline-company-form">
      <div style="margin-bottom: 12px; border-bottom: 1px solid var(--border); padding-bottom: 10px;">
        <h3 style="font-size: 13.5px; margin-bottom: 3px; font-weight: 600;">Create New Company</h3>
        <p style="font-size: 10.5px; color: var(--text-secondary);">Create a company to attach to this contact.</p>
      </div>
      <crm-company-form
        [submitting]="submittingCompany()"
        (save)="createCompany($event)"
        (cancel)="closeCompanyForm()">
      </crm-company-form>
    </div>
  `,
  styles: [`
    .inline-company-form {
      background: var(--bg-surface-hover);
      padding: 12px 14px;
      border-radius: var(--radius-md);
      border: 1px dashed var(--border);
    }
  `]
})
export class ContactFormComponent implements OnInit {
  @Input() initialData?: Contact;
  @Input() submitting = false;
  
  @Output() save = new EventEmitter<ContactFormPayload>();
  @Output() cancel = new EventEmitter<void>();

  @ViewChild('customFields') customFieldsComponent?: CustomPropertyFormFieldsComponent;

  private fb = inject(FormBuilder);
  private companyApi = inject(CompanyApiService);
  private toast = inject(ToastService);
  rbac = inject(RbacService);

  companies = signal<Company[]>([]);
  showCompanyForm = signal(false);
  submittingCompany = signal(false);

  form: FormGroup = this.fb.group({
    firstName: ['', Validators.required],
    lastName: ['', Validators.required],
    email: ['', [Validators.required, Validators.email]],
    phone: [''],
    mobilePhone: [''],
    jobTitle: [''],
    lifecycleStage: [''],
    leadStatus: [''],
    address: [''],
    city: [''],
    stateRegion: [''],
    countryRegion: [''],
    postalCode: [''],
    timeZone: [''],
    companyId: ['', Validators.required],
    ownerId: [null],
    assignedTeamId: [null],
  });

  ngOnInit(): void {
    this.loadCompanies();
    if (this.initialData) {
      this.form.patchValue({
        ...this.initialData,
        companyId: this.initialData.company?.id || this.initialData.companyId || '',
        ownerId: this.initialData.owner?.id || null,
        assignedTeamId: this.initialData.assignedTeam?.id || null
      });
    }
  }

  loadCompanies() {
    this.companyApi.list({ size: 1000, sort: 'createdAt,desc' }).subscribe({
      next: (res) => this.companies.set(res.data.content)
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

  closeCompanyForm() {
    this.showCompanyForm.set(false);
  }

  createCompany(data: CompanyCreateRequest) {
    this.submittingCompany.set(true);
    this.companyApi.create(data).subscribe({
      next: (res) => {
        this.toast.success('Company created successfully');
        this.submittingCompany.set(false);
        this.showCompanyForm.set(false);
        // Refresh companies and select the new one
        this.companyApi.list({ size: 1000, sort: 'createdAt,desc' }).subscribe({
          next: (listRes) => {
            this.companies.set(listRes.data.content);
            this.form.patchValue({ companyId: res.data.id });
          }
        });
      },
      error: (err) => {
        this.toast.error(err.error?.message || 'Failed to create company');
        this.submittingCompany.set(false);
      }
    });
  }
}
