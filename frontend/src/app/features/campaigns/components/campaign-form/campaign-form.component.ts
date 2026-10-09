import { Component, EventEmitter, Input, OnInit, Output, ChangeDetectionStrategy } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { Campaign, CampaignType, CampaignStatus } from '../../models/campaign.model';

@Component({
  selector: 'crm-campaign-form',
  standalone: true,
  imports: [CommonModule, FormsModule],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <form (ngSubmit)="handleSubmit()" class="crm-form" novalidate>
      
      <!-- ── Section 1: Campaign Information ──────────────────────────────── -->
      <div class="crm-form-section">
        <div class="crm-section-header">
          <h4 class="crm-section-title">Campaign Information</h4>
          <div class="crm-section-line"></div>
        </div>

        <div class="crm-form-grid">
          <!-- Campaign Name -->
          <div class="crm-form-group crm-form-group--full">
            <label class="crm-form-label" for="cmp-name">
              Campaign Name <span class="crm-required-star">*</span>
            </label>
            <input
              id="cmp-name"
              type="text"
              class="crm-form-input"
              [(ngModel)]="formData.name"
              name="name"
              placeholder="e.g. Q4 Enterprise Cloud Migration Launch"
              required
              maxlength="200"
            />
            <div class="crm-form-error" *ngIf="submitted && !formData.name?.trim()">
              Campaign name is required
            </div>
          </div>

          <!-- Campaign Type -->
          <div class="crm-form-group">
            <label class="crm-form-label" for="cmp-type">
              Campaign Type <span class="crm-required-star">*</span>
            </label>
            <select
              id="cmp-type"
              class="crm-form-select"
              [(ngModel)]="formData.type"
              name="type"
              required>
              <option value="Email">Email</option>
              <option value="Product Launch">Product Launch</option>
              <option value="Webinar">Webinar</option>
              <option value="Event">Event</option>
              <option value="Lead Generation">Lead Generation</option>
              <option value="Advertising">Advertising</option>
              <option value="Social">Social</option>
              <option value="Other">Other</option>
            </select>
          </div>

          <!-- Status -->
          <div class="crm-form-group">
            <label class="crm-form-label" for="cmp-status">
              Status <span class="crm-required-star">*</span>
            </label>
            <select
              id="cmp-status"
              class="crm-form-select"
              [(ngModel)]="formData.status"
              name="status"
              required>
              <option value="Draft">Draft</option>
              <option value="Scheduled">Scheduled</option>
              <option value="Active">Active</option>
              <option value="Paused">Paused</option>
              <option value="Completed">Completed</option>
              <option value="Archived">Archived</option>
            </select>
          </div>

          <!-- Description -->
          <div class="crm-form-group crm-form-group--full">
            <label class="crm-form-label" for="cmp-desc">Description / Strategic Objective</label>
            <textarea
              id="cmp-desc"
              class="crm-form-input"
              style="min-height: 48px;"
              [(ngModel)]="formData.description"
              name="description"
              placeholder="Summarize target audience, value proposition, and distribution channels...">
            </textarea>
          </div>
        </div>
      </div>

      <!-- ── Section 2: Schedule & Financials ─────────────────────────────── -->
      <div class="crm-form-section">
        <div class="crm-section-header">
          <h4 class="crm-section-title">Schedule &amp; Financials</h4>
          <div class="crm-section-line"></div>
        </div>

        <div class="crm-form-grid">
          <!-- Start Date -->
          <div class="crm-form-group">
            <label class="crm-form-label" for="cmp-start-date">
              Start Date <span class="crm-required-star">*</span>
            </label>
            <input
              id="cmp-start-date"
              type="date"
              class="crm-form-input"
              [(ngModel)]="formData.startDate"
              name="startDate"
              required
            />
            <div class="crm-form-error" *ngIf="submitted && !formData.startDate">
              Start date is required
            </div>
          </div>

          <!-- End Date -->
          <div class="crm-form-group">
            <label class="crm-form-label" for="cmp-end-date">
              End Date <span class="crm-required-star">*</span>
            </label>
            <input
              id="cmp-end-date"
              type="date"
              class="crm-form-input"
              [(ngModel)]="formData.endDate"
              name="endDate"
              required
            />
            <div class="crm-form-error" *ngIf="submitted && !formData.endDate">
              End date is required
            </div>
          </div>

          <!-- Budget -->
          <div class="crm-form-group">
            <label class="crm-form-label" for="cmp-budget">Budget (₹ INR)</label>
            <input
              id="cmp-budget"
              type="number"
              class="crm-form-input"
              [(ngModel)]="formData.budget"
              name="budget"
              placeholder="e.g. 500000"
              min="0"
            />
          </div>

          <!-- Target Goal -->
          <div class="crm-form-group">
            <label class="crm-form-label" for="cmp-goal">Target Metric / Goal</label>
            <input
              id="cmp-goal"
              type="text"
              class="crm-form-input"
              [(ngModel)]="formData.goal"
              name="goal"
              placeholder="e.g. 50 qualified SQLs & 15 POCs"
            />
          </div>
        </div>
      </div>

      <!-- ── Section 3: Ownership ─────────────────────────────────────────── -->
      <div class="crm-form-section">
        <div class="crm-section-header">
          <h4 class="crm-section-title">Ownership</h4>
          <div class="crm-section-line"></div>
        </div>

        <div class="crm-form-grid">
          <div class="crm-form-group crm-form-group--full">
            <label class="crm-form-label" for="cmp-owner">Campaign Owner</label>
            <select
              id="cmp-owner"
              class="crm-form-select"
              [(ngModel)]="formData.ownerName"
              name="ownerName">
              <option value="Sarah Johnson">Sarah Johnson (sarah.j@econz.net)</option>
              <option value="Rahul Sharma">Rahul Sharma (rahul.s@econz.net)</option>
              <option value="Vikram Mehta">Vikram Mehta (vikram.m@econz.net)</option>
              <option value="Priya Patel">Priya Patel (priya.p@econz.net)</option>
            </select>
          </div>
        </div>
      </div>

      <!-- ── Form Footer Actions ──────────────────────────────────────────── -->
      <div class="crm-modal-footer">
        <button type="button" class="btn btn-secondary" (click)="cancel.emit()">
          Cancel
        </button>
        <button type="submit" class="btn btn-primary" [disabled]="submitting">
          {{ isEditMode ? 'Update Campaign' : 'Create Campaign' }}
        </button>
      </div>

    </form>
  `,
  styles: [`
    :host {
      display: block;
    }
  `]
})
export class CampaignFormComponent implements OnInit {
  @Input() initialData?: Partial<Campaign>;
  @Input() isEditMode = false;
  @Input() submitting = false;

  @Output() save = new EventEmitter<Partial<Campaign>>();
  @Output() cancel = new EventEmitter<void>();

  formData: Partial<Campaign> = {
    name: '',
    type: 'Email',
    status: 'Active',
    ownerName: 'Sarah Johnson',
    ownerEmail: 'sarah.j@econz.net',
    startDate: new Date().toISOString().split('T')[0],
    endDate: new Date(Date.now() + 30 * 86400000).toISOString().split('T')[0],
    budget: 500000,
    goal: '',
    description: ''
  };

  submitted = false;

  ngOnInit(): void {
    if (this.initialData) {
      this.formData = {
        ...this.formData,
        ...this.initialData
      };
    }
  }

  handleSubmit(): void {
    this.submitted = true;
    if (!this.formData.name?.trim() || !this.formData.startDate || !this.formData.endDate) {
      return;
    }

    if (this.formData.ownerName === 'Rahul Sharma') this.formData.ownerEmail = 'rahul.s@econz.net';
    else if (this.formData.ownerName === 'Vikram Mehta') this.formData.ownerEmail = 'vikram.m@econz.net';
    else if (this.formData.ownerName === 'Priya Patel') this.formData.ownerEmail = 'priya.p@econz.net';
    else this.formData.ownerEmail = 'sarah.j@econz.net';

    this.save.emit(this.formData);
  }
}
