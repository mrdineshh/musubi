import { Component, Input, Output, EventEmitter, OnInit, inject, ViewChild, ChangeDetectionStrategy, signal, computed } from '@angular/core';
import { SelectMenuComponent, SelectMenuOption } from '../../../../shared/components/select-menu/select-menu.component';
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
import { PhoneInputComponent } from '../../../../shared/components/phone-input/phone-input.component';

export interface ContactFormPayload extends ContactCreateRequest {
  customProperties?: Record<string, unknown>;
}

@Component({
  selector: 'crm-contact-form',
  standalone: true,
  imports: [CommonModule, ReactiveFormsModule, CompanyFormComponent, CustomPropertyFormFieldsComponent, OwnerPickerComponent, TeamPickerComponent, PhoneInputComponent, SelectMenuComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <form [formGroup]="form" (ngSubmit)="onSubmit()" class="crm-form rf-form" *ngIf="!showCompanyForm()">
      <section class="rf-section">
        <header class="rf-section-head">
          <span class="rf-section-icon"><svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="4" width="18" height="16" rx="2"/><circle cx="9" cy="10" r="2"/><path d="M15 8h2M15 12h2M7 16h10"/></svg></span>
          <div class="rf-section-text">
            <h4 class="rf-section-title">Basic details</h4>
            <p class="rf-section-sub">Who this person is and where they work</p>
          </div>
        </header>
        <div class="form-grid">
          <div class="form-group">
            <label class="form-label" for="firstName">First Name <span class="required-star">*</span></label>
            <input id="firstName" type="text" formControlName="firstName" class="input" placeholder="e.g. John" />
            <div *ngIf="form.get('firstName')?.invalid && form.get('firstName')?.touched" class="form-error">
              First name is required.
            </div>
          </div>

          <div class="form-group">
            <label class="form-label" for="lastName">Last Name <span class="required-star">*</span></label>
            <input id="lastName" type="text" formControlName="lastName" class="input" placeholder="e.g. Doe" />
            <div *ngIf="form.get('lastName')?.invalid && form.get('lastName')?.touched" class="form-error">
              Last name is required.
            </div>
          </div>

          <div class="form-group">
            <label class="form-label" for="jobTitle">Job Title</label>
            <input id="jobTitle" type="text" formControlName="jobTitle" class="input" placeholder="e.g. VP of Engineering" />
          </div>

          <div class="form-group">
            <label class="form-label" for="companyId">Company</label>
            <div class="rf-inline">
              <app-select-menu class="rf-company-pick" formControlName="companyId" [options]="companyOptions()" placeholder="Select Company..." searchPlaceholder="Type to find a company…" emptyText="No company matches"></app-select-menu>
              <button type="button" class="btn btn-ghost" (click)="openCompanyForm()">+ New</button>
            </div>
          </div>
        </div>
      </section>
      <section class="rf-section">
        <header class="rf-section-head">
          <span class="rf-section-icon"><svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 4h16c1.1 0 2 .9 2 2v12c0 1.1-.9 2-2 2H4c-1.1 0-2-.9-2-2V6c0-1.1.9-2 2-2z"/><polyline points="22,6 12,13 2,6"/></svg></span>
          <div class="rf-section-text">
            <h4 class="rf-section-title">Contact details</h4>
            <p class="rf-section-sub">How to reach them</p>
          </div>
        </header>
        <div class="form-grid">
          <div class="form-group form-group--full">
            <label class="form-label" for="email">Email <span class="required-star">*</span></label>
            <input id="email" type="email" formControlName="email" class="input" placeholder="e.g. john@example.com" />
            <div *ngIf="form.get('email')?.invalid && form.get('email')?.touched" class="form-error">
              A valid email is required.
            </div>
          </div>

          <div class="form-group">
            <label class="form-label" for="phone">Phone</label>
            <crm-phone-input id="phone" formControlName="phone"></crm-phone-input>
          </div>

          <div class="form-group">
            <label class="form-label" for="mobilePhone">Mobile Phone</label>
            <crm-phone-input id="mobilePhone" formControlName="mobilePhone"></crm-phone-input>
          </div>
        </div>
      </section>
      <section class="rf-section">
        <header class="rf-section-head">
          <span class="rf-section-icon"><svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10"/><circle cx="12" cy="12" r="6"/><circle cx="12" cy="12" r="2"/></svg></span>
          <div class="rf-section-text">
            <h4 class="rf-section-title">Sales status</h4>
            <p class="rf-section-sub">Where this contact is in the sales process</p>
          </div>
        </header>
        <div class="form-grid">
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
        </div>
      </section>
      <section class="rf-section">
        <header class="rf-section-head">
          <span class="rf-section-icon"><svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2"/><circle cx="12" cy="7" r="4"/></svg></span>
          <div class="rf-section-text">
            <h4 class="rf-section-title">Ownership</h4>
            <p class="rf-section-sub">Who looks after this contact</p>
          </div>
        </header>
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
      </section>
      <section class="rf-section">
        <header class="rf-section-head">
          <span class="rf-section-icon"><svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 10c0 7-9 13-9 13s-9-6-9-13a9 9 0 0 1 18 0z"/><circle cx="12" cy="10" r="3"/></svg></span>
          <div class="rf-section-text">
            <h4 class="rf-section-title">Address & location</h4>
            <p class="rf-section-sub">Where they are, and their time zone for meetings</p>
          </div>
        </header>
        <div class="form-grid">
          <div class="form-group form-group--full">
            <label class="form-label" for="address">Street Address</label>
            <input id="address" type="text" formControlName="address" class="input" placeholder="e.g. 100 Main Street, Suite 400" />
          </div>

          <div class="form-group">
            <label class="form-label" for="city">City</label>
            <input id="city" type="text" formControlName="city" class="input" placeholder="e.g. San Francisco" />
          </div>

          <div class="form-group">
            <label class="form-label" for="stateRegion">State / Region</label>
            <input id="stateRegion" type="text" formControlName="stateRegion" class="input" placeholder="e.g. CA" />
          </div>

          <div class="form-group">
            <label class="form-label" for="countryRegion">Country</label>
            <input id="countryRegion" type="text" formControlName="countryRegion" class="input" placeholder="e.g. United States" />
          </div>

          <div class="form-group">
            <label class="form-label" for="postalCode">Postal Code</label>
            <input id="postalCode" type="text" formControlName="postalCode" class="input" placeholder="e.g. 94105" />
          </div>

          <div class="form-group form-group--full">
            <label class="form-label" for="timeZone">Time Zone</label>
            <input id="timeZone" type="text" formControlName="timeZone" class="input" placeholder="e.g. Asia/Kolkata" />
          </div>
        </div>
      </section>
      <!-- Custom properties: draws its own card, and nothing at all when there are none -->
      <crm-custom-property-form-fields
        entityType="CONTACT"
        [entityId]="initialData?.id"
        [card]="true"
        #customFields>
      </crm-custom-property-form-fields>
      <div class="rf-actions">
        <span class="rf-actions-hint"><span class="required-star">*</span> Required</span>
        <button type="button" class="btn btn-ghost" (click)="cancel.emit()" [disabled]="submitting">Cancel</button>
        <button type="submit" class="btn btn-primary" [disabled]="form.invalid || submitting">
          {{ submitting ? 'Saving...' : (initialData?.id ? 'Save Changes' : 'Create Contact') }}
        </button>
      </div>
    </form>

    <!-- Inline Company Form -->
    <div *ngIf="showCompanyForm()" class="rf-inline-create">
      <div class="rf-inline-create-head">
        <h3>Create New Company</h3>
        <p>Create a company to attach to this contact.</p>
      </div>
      <crm-company-form
        [submitting]="submittingCompany()"
        (save)="createCompany($event)"
        (cancel)="closeCompanyForm()">
      </crm-company-form>
    </div>
  `,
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
  /** The companies as options for the searchable picker: typing narrows the list. */
  companyOptions = computed<SelectMenuOption[]>(() => this.companies().map(c => ({ value: c.id, label: c.companyName, sub: c.domain || c.industry || undefined })));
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
    companyId: [''],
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
        this.toast.error(err, 'Failed to create company');
        this.submittingCompany.set(false);
      }
    });
  }
}
