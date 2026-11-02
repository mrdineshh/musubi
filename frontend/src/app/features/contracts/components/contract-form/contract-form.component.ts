import { Component, EventEmitter, Input, OnInit, Output } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormBuilder, FormGroup, ReactiveFormsModule, Validators } from '@angular/forms';
import { Contract, ContractType, ContractStatus } from '../../models/contract.model';
import { DateInputComponent } from '../../../../shared/components/date-input/date-input.component';

@Component({
  selector: 'crm-contract-form',
  standalone: true,
  imports: [DateInputComponent, CommonModule, ReactiveFormsModule],
  template: `
    <form [formGroup]="contractForm" (ngSubmit)="onSubmit()" class="crm-compact-form">
      
      <!-- Section 1: Core Agreement Details -->
      <div class="form-section">
        <h4 class="section-title">Contract Information</h4>
        <div class="form-grid-2">
          
          <div class="crm-form-field col-span-2">
            <label class="crm-form-label">Contract Name <span class="required">*</span></label>
            <input
              type="text"
              formControlName="name"
              class="crm-compact-input"
              placeholder="e.g. Enterprise Cloud Agreement"
              [class.is-invalid]="isFieldInvalid('name')"
            />
            <span class="field-error" *ngIf="isFieldInvalid('name')">Contract name is required</span>
          </div>

          <div class="crm-form-field">
            <label class="crm-form-label">Company / Account <span class="required">*</span></label>
            <input
              type="text"
              formControlName="companyName"
              class="crm-compact-input"
              placeholder="e.g. Acme Corporation"
              [class.is-invalid]="isFieldInvalid('companyName')"
            />
            <span class="field-error" *ngIf="isFieldInvalid('companyName')">Company is required</span>
          </div>

          <div class="crm-form-field">
            <label class="crm-form-label">Contract Type <span class="required">*</span></label>
            <select formControlName="type" class="crm-compact-select">
              <option *ngFor="let t of contractTypes" [value]="t">{{ t }}</option>
            </select>
          </div>

          <div class="crm-form-field">
            <label class="crm-form-label">Status <span class="required">*</span></label>
            <select formControlName="status" class="crm-compact-select">
              <option *ngFor="let s of contractStatuses" [value]="s">{{ s }}</option>
            </select>
          </div>

          <div class="crm-form-field">
            <label class="crm-form-label">Contract Value (₹)</label>
            <input
              type="number"
              formControlName="value"
              class="crm-compact-input"
              placeholder="e.g. 2400000"
            />
          </div>

        </div>
      </div>

      <!-- Section 2: Schedule & Commitment -->
      <div class="form-section">
        <h4 class="section-title">Schedule & Commitment</h4>
        <div class="form-grid-2">
          
          <div class="crm-form-field">
            <label class="crm-form-label">Start Date</label>
            <crm-date-input formControlName="startDate" class="crm-compact-input"></crm-date-input>
          </div>

          <div class="crm-form-field">
            <label class="crm-form-label">End Date</label>
            <crm-date-input formControlName="endDate" class="crm-compact-input"></crm-date-input>
          </div>

          <div class="crm-form-field">
            <label class="crm-form-label">Renewal Reminder Date</label>
            <crm-date-input formControlName="renewalDate" class="crm-compact-input"></crm-date-input>
          </div>

          <div class="crm-form-field">
            <label class="crm-form-label">Contract Owner</label>
            <select formControlName="ownerName" class="crm-compact-select">
              <option value="Rahul Sharma">Rahul Sharma</option>
              <option value="Sarah Johnson">Sarah Johnson</option>
              <option value="Pardhesh M">Pardhesh M</option>
              <option value="John Doe">John Doe</option>
            </select>
          </div>

        </div>
      </div>

      <!-- Section 3: Commercial & Deal Associations -->
      <div class="form-section">
        <h4 class="section-title">Deal Association & Terms</h4>
        <div class="form-grid-2">
          
          <div class="crm-form-field col-span-2">
            <label class="crm-form-label">Associated CRM Deal</label>
            <input
              type="text"
              formControlName="associatedDealName"
              class="crm-compact-input"
              placeholder="e.g. Enterprise Cloud Expansion Deal"
            />
          </div>

          <div class="crm-form-field col-span-2">
            <label class="crm-form-label">Agreement Summary / SLA Terms</label>
            <textarea
              formControlName="description"
              class="crm-compact-textarea"
              rows="2"
              placeholder="Outline service commitments, key clauses, or renewal stipulations..."
            ></textarea>
          </div>

        </div>
      </div>

      <!-- Action Footer -->
      <div class="form-actions">
        <button type="button" class="btn btn-secondary btn-sm" (click)="onCancel()" [disabled]="submitting">
          Cancel
        </button>
        <button type="submit" class="btn btn-primary btn-sm" [disabled]="submitting || contractForm.invalid">
          {{ submitting ? 'Saving...' : (initialData ? 'Update Contract' : 'Create Contract') }}
        </button>
      </div>

    </form>
  `,
  styles: [`
    .crm-compact-form {
      display: flex;
      flex-direction: column;
      gap: 12px;
    }
    .form-section {
      display: flex;
      flex-direction: column;
      gap: 8px;
    }
    .section-title {
      font-size: 10.5px;
      font-weight: 700;
      color: #0a2342;
      text-transform: uppercase;
      letter-spacing: 0.03em;
      margin: 0;
      padding-bottom: 3px;
      border-bottom: 1px solid #f1f5f9;
    }
    .form-grid-2 {
      display: grid;
      grid-template-columns: 1fr 1fr;
      gap: 8px 10px;
    }
    .col-span-2 {
      grid-column: span 2;
    }
    .crm-form-field {
      display: flex;
      flex-direction: column;
      gap: 3px;
    }
    .crm-form-label {
      font-size: 10px;
      font-weight: 600;
      color: #14304f;
      line-height: 1.2;
    }
    .required {
      color: #dc2626;
    }
    .crm-compact-input, .crm-compact-select, .crm-compact-textarea {
      height: 28px;
      font-size: 10.5px;
      padding: 0 9px;
      border: 1px solid #d4d8dc;
      border-radius: 6px;
      background: #ffffff;
      color: var(--text-primary, #0a2342);
      outline: none;
      transition: border-color var(--transition, 0.15s ease), box-shadow var(--transition, 0.15s ease);
      width: 100%;
      box-sizing: border-box;
    }
    .crm-compact-input:hover:not(:disabled), .crm-compact-select:hover:not(:disabled), .crm-compact-textarea:hover:not(:disabled) {
      border-color: #9ba6b3;
    }
    select.crm-compact-select {
      appearance: none;
      -webkit-appearance: none;
      background-image: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='12' height='12' viewBox='0 0 24 24' fill='none' stroke='%23334155' stroke-width='2.2' stroke-linecap='round' stroke-linejoin='round'%3E%3Cpolyline points='6 9 12 15 18 9'%3E%3C/polyline%3E%3C/svg%3E");
      background-repeat: no-repeat;
      background-position: right 8px center;
      padding-right: 24px;
      cursor: pointer;
    }
    select.crm-compact-select:hover:not(:disabled) {
      background-image: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='12' height='12' viewBox='0 0 24 24' fill='none' stroke='%230f172a' stroke-width='2.4' stroke-linecap='round' stroke-linejoin='round'%3E%3Cpolyline points='6 9 12 15 18 9'%3E%3C/polyline%3E%3C/svg%3E");
    }
    .crm-compact-textarea {
      height: auto;
      min-height: 56px;
      padding: 6px 9px;
      resize: vertical;
      font-family: inherit;
      line-height: 1.45;
    }
    .crm-compact-input:focus, .crm-compact-select:focus, .crm-compact-textarea:focus {
      border-color: var(--primary, #104b7f);
      box-shadow: 0 0 0 2px rgba(16, 75, 127, 0.14);
    }
    .is-invalid {
      border-color: var(--danger, #b91c1c) !important;
      box-shadow: 0 0 0 2px rgba(185, 28, 28, 0.12) !important;
    }
    .field-error {
      font-size: 9px;
      color: var(--danger, #b91c1c);
      font-weight: 500;
    }
    .form-actions {
      display: flex;
      justify-content: flex-end;
      gap: 8px;
      padding-top: 10px;
      border-top: 1px solid #e2e8f0;
      margin-top: 4px;
    }
    .btn {
      display: inline-flex;
      align-items: center;
      gap: 4px;
      font-size: 11px;
      font-weight: 600;
      padding: 4px 12px;
      border-radius: 4px;
      cursor: pointer;
      border: 1px solid transparent;
      height: 28px;
      transition: all 0.15s;
    }
    .btn-primary {
      background: #104b7f;
      color: #ffffff;
    }
    .btn-primary:hover:not(:disabled) {
      background: #0b3a6b;
    }
    .btn-secondary {
      background: #ffffff;
      border-color: #cbd5e1;
      color: #0a2342;
    }
    .btn-secondary:hover:not(:disabled) {
      background: #f8fafc;
    }
    .btn:disabled {
      opacity: 0.5;
      cursor: not-allowed;
    }
  `]
})
export class ContractFormComponent implements OnInit {
  @Input() initialData?: Contract;
  @Input() submitting = false;
  @Output() save = new EventEmitter<Partial<Contract>>();
  @Output() cancel = new EventEmitter<void>();

  contractForm!: FormGroup;

  contractTypes: ContractType[] = [
    'Service Agreement',
    'Subscription',
    'SLA',
    'Master Service Agreement',
    'NDA',
    'Partnership',
    'Other'
  ];

  contractStatuses: ContractStatus[] = [
    'Draft',
    'Pending Approval',
    'Active',
    'Expiring Soon',
    'Expired',
    'Terminated'
  ];

  constructor(private fb: FormBuilder) {}

  ngOnInit(): void {
    this.initForm();
  }

  initForm(): void {
    this.contractForm = this.fb.group({
      name: [this.initialData?.name || '', [Validators.required]],
      companyName: [this.initialData?.companyName || '', [Validators.required]],
      type: [this.initialData?.type || 'Service Agreement', [Validators.required]],
      status: [this.initialData?.status || 'Draft', [Validators.required]],
      value: [this.initialData?.value || null],
      startDate: [this.initialData?.startDate || new Date().toISOString().split('T')[0]],
      endDate: [this.initialData?.endDate || ''],
      renewalDate: [this.initialData?.renewalDate || ''],
      ownerName: [this.initialData?.ownerName || 'Rahul Sharma'],
      associatedDealName: [this.initialData?.associatedDealName || ''],
      description: [this.initialData?.description || '']
    });
  }

  isFieldInvalid(field: string): boolean {
    const ctrl = this.contractForm.get(field);
    return !!(ctrl && ctrl.invalid && (ctrl.dirty || ctrl.touched));
  }

  onSubmit(): void {
    if (this.contractForm.invalid) {
      this.contractForm.markAllAsTouched();
      return;
    }
    this.save.emit(this.contractForm.value);
  }

  onCancel(): void {
    this.cancel.emit();
  }
}
