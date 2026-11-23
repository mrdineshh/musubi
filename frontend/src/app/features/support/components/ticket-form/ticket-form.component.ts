import { Component, EventEmitter, Input, OnInit, Output } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormBuilder, FormGroup, ReactiveFormsModule, Validators } from '@angular/forms';
import { Ticket, TicketStatus, TicketPriority, TicketCategory, TicketSource } from '../../models/ticket.model';

@Component({
  selector: 'crm-ticket-form',
  standalone: true,
  imports: [CommonModule, ReactiveFormsModule],
  template: `
    <form [formGroup]="ticketForm" (ngSubmit)="onSubmit()" class="crm-compact-form">
      
      <!-- Section 1: Ticket Issue Details -->
      <div class="form-section">
        <h4 class="section-title">Ticket Information</h4>
        <div class="form-grid-2">
          
          <div class="crm-form-field col-span-2">
            <label class="crm-form-label">Subject <span class="required">*</span></label>
            <input
              type="text"
              formControlName="subject"
              class="crm-compact-input"
              placeholder="e.g. Unable to access billing dashboard"
              [class.is-invalid]="isFieldInvalid('subject')"
            />
            <span class="field-error" *ngIf="isFieldInvalid('subject')">Subject is required</span>
          </div>

          <div class="crm-form-field">
            <label class="crm-form-label">Status <span class="required">*</span></label>
            <select formControlName="status" class="crm-compact-select">
              <option *ngFor="let s of ticketStatuses" [value]="s">{{ s }}</option>
            </select>
          </div>

          <div class="crm-form-field">
            <label class="crm-form-label">Priority <span class="required">*</span></label>
            <select formControlName="priority" class="crm-compact-select">
              <option *ngFor="let p of ticketPriorities" [value]="p">{{ p }}</option>
            </select>
          </div>

          <div class="crm-form-field">
            <label class="crm-form-label">Category</label>
            <select formControlName="category" class="crm-compact-select">
              <option *ngFor="let cat of ticketCategories" [value]="cat">{{ cat }}</option>
            </select>
          </div>

          <div class="crm-form-field">
            <label class="crm-form-label">Channel / Source</label>
            <select formControlName="source" class="crm-compact-select">
              <option *ngFor="let src of ticketSources" [value]="src">{{ src }}</option>
            </select>
          </div>

        </div>
      </div>

      <!-- Section 2: Requester & Assignment -->
      <div class="form-section">
        <h4 class="section-title">Customer & Ownership</h4>
        <div class="form-grid-2">
          
          <div class="crm-form-field">
            <label class="crm-form-label">Customer Contact <span class="required">*</span></label>
            <input
              type="text"
              formControlName="contactName"
              class="crm-compact-input"
              placeholder="e.g. John Smith"
              [class.is-invalid]="isFieldInvalid('contactName')"
            />
            <span class="field-error" *ngIf="isFieldInvalid('contactName')">Contact is required</span>
          </div>

          <div class="crm-form-field">
            <label class="crm-form-label">Contact Email</label>
            <input
              type="email"
              formControlName="contactEmail"
              class="crm-compact-input"
              placeholder="e.g. jsmith@acme.com"
            />
          </div>

          <div class="crm-form-field">
            <label class="crm-form-label">Company Name</label>
            <input
              type="text"
              formControlName="companyName"
              class="crm-compact-input"
              placeholder="e.g. Acme Corporation"
            />
          </div>

          <div class="crm-form-field">
            <label class="crm-form-label">Assigned Agent</label>
            <select formControlName="assigneeName" class="crm-compact-select">
              <option value="Rahul Sharma">Rahul Sharma</option>
              <option value="Sarah Johnson">Sarah Johnson</option>
              <option value="Pardhesh M">Pardhesh M</option>
              <option value="John Doe">John Doe</option>
            </select>
          </div>

        </div>
      </div>

      <!-- Section 3: Description & Context -->
      <div class="form-section">
        <h4 class="section-title">Issue Description</h4>
        <div class="form-grid-2">
          
          <div class="crm-form-field col-span-2">
            <label class="crm-form-label">Description <span class="required">*</span></label>
            <textarea
              formControlName="description"
              class="crm-compact-textarea"
              rows="3"
              placeholder="Detailed explanation of the issue, steps to reproduce, or support inquiry..."
              [class.is-invalid]="isFieldInvalid('description')"
            ></textarea>
            <span class="field-error" *ngIf="isFieldInvalid('description')">Description is required</span>
          </div>

          <div class="crm-form-field col-span-2">
            <label class="crm-form-label">Related CRM Deal</label>
            <input
              type="text"
              formControlName="relatedDealName"
              class="crm-compact-input"
              placeholder="e.g. Enterprise Cloud Expansion"
            />
          </div>

        </div>
      </div>

      <!-- Action Footer -->
      <div class="form-actions">
        <button type="button" class="btn btn-secondary btn-sm" (click)="onCancel()" [disabled]="submitting">
          Cancel
        </button>
        <button type="submit" class="btn btn-primary btn-sm" [disabled]="submitting || ticketForm.invalid">
          {{ submitting ? 'Saving...' : (initialData ? 'Update Ticket' : 'Create Ticket') }}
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
      color: var(--text-primary);
      text-transform: uppercase;
      letter-spacing: 0.03em;
      margin: 0;
      padding-bottom: 3px;
      border-bottom: 1px solid var(--border-light);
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
      color: var(--text-label);
      line-height: 1.2;
    }
    .required {
      color: var(--danger);
    }
    .crm-compact-input, .crm-compact-select, .crm-compact-textarea {
      height: 28px;
      font-size: 10.5px;
      padding: 0 9px;
      border: 1px solid var(--border-dark);
      border-radius: 6px;
      background: var(--bg-surface);
      color: var(--text-primary);
      outline: none;
      transition: border-color var(--transition, 0.15s ease), box-shadow var(--transition, 0.15s ease);
      width: 100%;
      box-sizing: border-box;
    }
    .crm-compact-input:hover:not(:disabled), .crm-compact-select:hover:not(:disabled), .crm-compact-textarea:hover:not(:disabled) {
      border-color: var(--border-dark);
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
      border-color: var(--primary);
      box-shadow: 0 0 0 2px rgba(10, 14, 35, 0.14);
    }
    .is-invalid {
      border-color: var(--danger) !important;
      box-shadow: 0 0 0 2px rgba(185, 28, 28, 0.12) !important;
    }
    .field-error {
      font-size: 9px;
      color: var(--danger);
      font-weight: 500;
    }
    .form-actions {
      display: flex;
      justify-content: flex-end;
      gap: 8px;
      padding-top: 10px;
      border-top: 1px solid var(--border);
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
      background: var(--primary);
      color: var(--text-on-primary);
    }
    .btn-primary:hover:not(:disabled) {
      background: var(--primary);
    }
    .btn-secondary {
      background: var(--bg-surface);
      border-color: var(--border-dark);
      color: var(--text-primary);
    }
    .btn-secondary:hover:not(:disabled) {
      background: var(--bg-surface-subtle);
    }
    .btn:disabled {
      opacity: 0.5;
      cursor: not-allowed;
    }
  `]
})
export class TicketFormComponent implements OnInit {
  @Input() initialData?: Ticket;
  @Input() submitting = false;
  @Output() save = new EventEmitter<Partial<Ticket>>();
  @Output() cancel = new EventEmitter<void>();

  ticketForm!: FormGroup;

  ticketStatuses: TicketStatus[] = [
    'New',
    'Open',
    'Pending',
    'Waiting on Customer',
    'Resolved',
    'Closed'
  ];

  ticketPriorities: TicketPriority[] = ['Low', 'Medium', 'High', 'Urgent'];

  ticketCategories: TicketCategory[] = [
    'Technical Issue',
    'Billing',
    'Account',
    'Product Question',
    'Feature Request',
    'Other'
  ];

  ticketSources: TicketSource[] = ['Email', 'Web', 'Phone', 'Chat', 'Manual'];

  constructor(private fb: FormBuilder) {}

  ngOnInit(): void {
    this.initForm();
  }

  initForm(): void {
    this.ticketForm = this.fb.group({
      subject: [this.initialData?.subject || '', [Validators.required]],
      description: [this.initialData?.description || '', [Validators.required]],
      status: [this.initialData?.status || 'Open', [Validators.required]],
      priority: [this.initialData?.priority || 'Medium', [Validators.required]],
      category: [this.initialData?.category || 'Technical Issue'],
      source: [this.initialData?.source || 'Email'],
      contactName: [this.initialData?.contactName || '', [Validators.required]],
      contactEmail: [this.initialData?.contactEmail || ''],
      companyName: [this.initialData?.companyName || 'Acme Corporation'],
      assigneeName: [this.initialData?.assigneeName || 'Rahul Sharma'],
      relatedDealName: [this.initialData?.relatedDealName || '']
    });
  }

  isFieldInvalid(field: string): boolean {
    const ctrl = this.ticketForm.get(field);
    return !!(ctrl && ctrl.invalid && (ctrl.dirty || ctrl.touched));
  }

  onSubmit(): void {
    if (this.ticketForm.invalid) {
      this.ticketForm.markAllAsTouched();
      return;
    }
    this.save.emit(this.ticketForm.value);
  }

  onCancel(): void {
    this.cancel.emit();
  }
}
