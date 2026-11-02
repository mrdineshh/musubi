import { Component, EventEmitter, Input, OnInit, Output, ChangeDetectionStrategy, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { Campaign, CampaignRequest } from '../../models/campaign.model';
import { RbacService } from '../../../../core/auth/rbac.service';
import { UserApiService, UserDto } from '../../../../core/services/api/user-api.service';
import { DateInputComponent } from '../../../../shared/components/date-input/date-input.component';

@Component({
  selector: 'crm-campaign-form',
  standalone: true,
  imports: [DateInputComponent, CommonModule, FormsModule],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <form (ngSubmit)="handleSubmit()" class="crm-form" novalidate>

      <div class="crm-form-section">
        <div class="crm-section-header">
          <h4 class="crm-section-title">Campaign</h4>
          <div class="crm-section-line"></div>
        </div>

        <div class="crm-form-grid">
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
              placeholder="e.g. Q4 Enterprise Cloud Migration Nurture"
              required
              maxlength="200"
            />
            <div class="crm-form-error" *ngIf="submitted && !formData.name.trim()">
              Campaign name is required
            </div>
          </div>

          <div class="crm-form-group crm-form-group--full">
            <label class="crm-form-label" for="cmp-goal">Campaign Goal</label>
            <input
              id="cmp-goal"
              type="text"
              class="crm-form-input"
              [(ngModel)]="formData.goal"
              name="goal"
              placeholder="e.g. Book 20 product demos"
              maxlength="500"
            />
          </div>

          <div class="crm-form-group crm-form-group--full">
            <label class="crm-form-label" for="cmp-desc">Description</label>
            <textarea
              id="cmp-desc"
              class="crm-form-input"
              style="min-height: 48px;"
              [(ngModel)]="formData.description"
              name="description"
              placeholder="Who is this for, and what should they do after reading?">
            </textarea>
          </div>
        </div>
      </div>

      <div class="crm-form-section">
        <div class="crm-section-header">
          <h4 class="crm-section-title">Schedule &amp; Ownership</h4>
          <div class="crm-section-line"></div>
        </div>

        <div class="crm-form-grid">
          <div class="crm-form-group">
            <label class="crm-form-label" for="cmp-start-date">Start Date</label>
            <crm-date-input inputId="cmp-start-date" class="crm-form-input"
                   [(ngModel)]="formData.startDate" name="startDate"></crm-date-input>
          </div>

          <div class="crm-form-group">
            <label class="crm-form-label" for="cmp-end-date">End Date</label>
            <crm-date-input inputId="cmp-end-date" class="crm-form-input"
                   [(ngModel)]="formData.endDate" name="endDate"></crm-date-input>
            <div class="crm-form-error" *ngIf="datesInvalid()">
              The end date cannot be before the start date
            </div>
          </div>

          <div class="crm-form-group crm-form-group--full" *ngIf="canAssignOwner">
            <label class="crm-form-label" for="cmp-owner">Campaign Owner</label>
            <select id="cmp-owner" class="crm-form-select" [(ngModel)]="formData.ownerId" name="ownerId">
              <option *ngFor="let u of users()" [ngValue]="u.id">{{ u.name }} ({{ u.email }})</option>
            </select>
          </div>
        </div>
      </div>

      <div class="crm-modal-footer">
        <button type="button" class="btn btn-secondary" (click)="cancel.emit()">Cancel</button>
        <button type="submit" class="btn btn-primary" [disabled]="submitting">
          {{ isEditMode ? 'Update Campaign' : 'Create Campaign' }}
        </button>
      </div>

    </form>
  `,
  styles: [`:host { display: block; }`]
})
export class CampaignFormComponent implements OnInit {
  private rbac = inject(RbacService);
  private userApi = inject(UserApiService);

  @Input() initialData?: Campaign;
  @Input() isEditMode = false;
  @Input() submitting = false;

  @Output() save = new EventEmitter<CampaignRequest>();
  @Output() cancel = new EventEmitter<void>();

  formData: { name: string; goal: string; description: string; startDate: string; endDate: string; ownerId: string | null } = {
    name: '',
    goal: '',
    description: '',
    startDate: '',
    endDate: '',
    ownerId: null
  };

  users = signal<UserDto[]>([]);
  submitted = false;

  /** Only campaign managers may hand a campaign to someone else; everyone else owns what they create. */
  get canAssignOwner(): boolean {
    return this.rbac.can('campaign.manage');
  }

  ngOnInit(): void {
    if (this.initialData) {
      const c = this.initialData;
      this.formData = {
        name: c.name,
        goal: c.goal ?? '',
        description: c.description ?? '',
        startDate: c.startDate ?? '',
        endDate: c.endDate ?? '',
        ownerId: c.ownerId
      };
    } else {
      this.formData.ownerId = this.rbac.profile()?.id ?? null;
    }
    if (this.canAssignOwner) {
      this.userApi.listCampaignSenders().subscribe({ next: res => this.users.set(res.data) });
    }
  }

  datesInvalid(): boolean {
    const { startDate, endDate } = this.formData;
    return !!startDate && !!endDate && endDate < startDate;
  }

  handleSubmit(): void {
    this.submitted = true;
    if (!this.formData.name.trim() || this.datesInvalid()) return;

    const f = this.formData;
    this.save.emit({
      name: f.name.trim(),
      goal: f.goal.trim() || null,
      description: f.description.trim() || null,
      startDate: f.startDate || null,
      endDate: f.endDate || null,
      ownerId: this.canAssignOwner ? f.ownerId : null
    });
  }
}
