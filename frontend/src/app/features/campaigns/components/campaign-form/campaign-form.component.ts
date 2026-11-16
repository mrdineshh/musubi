import { Component, EventEmitter, Input, OnInit, Output, ChangeDetectionStrategy, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { Campaign, CampaignRequest } from '../../models/campaign.model';
import { RbacService } from '../../../../core/auth/rbac.service';
import { UserApiService, UserDto } from '../../../../core/services/api/user-api.service';
import { DateInputComponent } from '../../../../shared/components/date-input/date-input.component';

/** One-click goals; the field stays free text. */
const GOAL_IDEAS = ['Book product demos', 'Grow webinar sign-ups', 'Re-engage cold leads', 'Drive renewals', 'Announce a launch'];

@Component({
  selector: 'crm-campaign-form',
  standalone: true,
  imports: [DateInputComponent, CommonModule, FormsModule],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <form (ngSubmit)="handleSubmit()" class="crm-form rf-form cf-form" novalidate>

      <!-- What comes after this step (new campaigns only) -->
      <ol class="cf-steps" *ngIf="!isEditMode" aria-label="Campaign setup steps">
        <li class="cf-step is-current"><span class="cf-step-dot">1</span><span class="cf-step-text"><strong>Define</strong><small>Name, goal, dates</small></span></li>
        <li class="cf-step"><span class="cf-step-dot">2</span><span class="cf-step-text"><strong>Audience</strong><small>Who receives it</small></span></li>
        <li class="cf-step"><span class="cf-step-dot">3</span><span class="cf-step-text"><strong>Emails</strong><small>Write the messages</small></span></li>
        <li class="cf-step"><span class="cf-step-dot">4</span><span class="cf-step-text"><strong>Launch</strong><small>Journey and activate</small></span></li>
      </ol>

      <section class="rf-section cf-anim" style="--cf-delay: 0.04s">
        <header class="rf-section-head">
          <span class="rf-section-icon"><svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M22 12h-4l-3 9L9 3l-3 9H2"/></svg></span>
          <div class="rf-section-text">
            <h4 class="rf-section-title">Campaign basics</h4>
            <p class="rf-section-sub">A clear name and goal help the team know what this campaign is for</p>
          </div>
        </header>
        <div class="form-grid">
          <div class="form-group form-group--full">
            <label class="form-label cf-label-row" for="cmp-name">
              <span>Campaign Name <span class="required-star">*</span></span>
              <span class="cf-counter" [class.cf-counter--near]="formData.name.length > 180">{{ formData.name.length }}/200</span>
            </label>
            <input id="cmp-name" type="text" class="input" [(ngModel)]="formData.name" name="name"
                   placeholder="e.g. Q4 Enterprise Cloud Migration Nurture" required maxlength="200" autocomplete="off"
                   [class.error]="submitted && !formData.name.trim()" />
            <div class="form-error" *ngIf="submitted && !formData.name.trim()">Campaign name is required</div>
          </div>

          <div class="form-group form-group--full">
            <label class="form-label" for="cmp-goal">Goal</label>
            <input id="cmp-goal" type="text" class="input" [(ngModel)]="formData.goal" name="goal"
                   placeholder="e.g. Book 20 product demos" maxlength="500" autocomplete="off" />
            <div class="cf-chips" *ngIf="!formData.goal.trim()">
              <button type="button" class="cf-chip" *ngFor="let g of goalIdeas" (click)="formData.goal = g">{{ g }}</button>
            </div>
          </div>

          <div class="form-group form-group--full">
            <label class="form-label" for="cmp-desc">Description</label>
            <textarea id="cmp-desc" class="input" rows="3" [(ngModel)]="formData.description" name="description"
                      placeholder="Who is this for, and what should they do after reading?"></textarea>
          </div>
        </div>
      </section>

      <section class="rf-section cf-anim" style="--cf-delay: 0.1s">
        <header class="rf-section-head">
          <span class="rf-section-icon"><svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="4" width="18" height="18" rx="2"/><line x1="16" y1="2" x2="16" y2="6"/><line x1="8" y1="2" x2="8" y2="6"/><line x1="3" y1="10" x2="21" y2="10"/></svg></span>
          <div class="rf-section-text">
            <h4 class="rf-section-title">Schedule</h4>
            <p class="rf-section-sub">Optional. A scheduled campaign starts by itself on the start date at 9:00 AM India time, and ends after the end date</p>
          </div>
          <span class="cf-badge" *ngIf="runDays() as d">{{ d }} {{ d === 1 ? 'day' : 'days' }}</span>
        </header>
        <div class="form-grid">
          <div class="form-group">
            <label class="form-label" for="cmp-start-date">Start Date</label>
            <crm-date-input inputId="cmp-start-date" class="input" [(ngModel)]="formData.startDate" name="startDate"></crm-date-input>
          </div>
          <div class="form-group">
            <label class="form-label" for="cmp-end-date">End Date</label>
            <crm-date-input inputId="cmp-end-date" class="input" [(ngModel)]="formData.endDate" name="endDate"></crm-date-input>
            <div class="form-error" *ngIf="datesInvalid()">The end date cannot be before the start date</div>
          </div>
        </div>
      </section>

      <section class="rf-section cf-anim" style="--cf-delay: 0.16s" *ngIf="canAssignOwner || ownerName()">
        <header class="rf-section-head">
          <span class="rf-section-icon"><svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2"/><circle cx="12" cy="7" r="4"/></svg></span>
          <div class="rf-section-text">
            <h4 class="rf-section-title">Owner &amp; sender</h4>
            <p class="rf-section-sub">The owner runs the campaign and its emails are sent from their Gmail</p>
          </div>
        </header>
        <div class="form-grid">
          <div class="form-group form-group--full" *ngIf="canAssignOwner">
            <label class="form-label" for="cmp-owner">Campaign Owner</label>
            <select id="cmp-owner" class="filter-select" [(ngModel)]="formData.ownerId" name="ownerId">
              <option *ngFor="let u of users()" [ngValue]="u.id">{{ u.name }} ({{ u.email }})</option>
            </select>
          </div>
          <div class="form-group form-group--full" *ngIf="!canAssignOwner">
            <div class="cf-owner">
              <span class="cf-owner-avatar">{{ initials(ownerName()) }}</span>
              <span><strong>{{ ownerName() }}</strong><small>You own the campaigns you create</small></span>
            </div>
          </div>
        </div>
      </section>

      <div class="rf-actions">
        <span class="rf-actions-hint"><span class="required-star">*</span> Required</span>
        <button type="button" class="btn btn-ghost" (click)="cancel.emit()" [disabled]="submitting">Cancel</button>
        <button type="submit" class="btn btn-primary" [disabled]="submitting">
          {{ submitting ? 'Saving...' : (isEditMode ? 'Update Campaign' : 'Create Campaign') }}
        </button>
      </div>
    </form>
  `,
  styles: [`
    :host { display: block; }

    /* Entrance: each card rises in turn (backwards fill leaves no transform behind) */
    .cf-anim { animation: cf-rise 0.42s var(--ease-out, cubic-bezier(0.16, 1, 0.3, 1)) var(--cf-delay, 0s) backwards; }
    @keyframes cf-rise { from { opacity: 0; transform: translateY(10px); } to { opacity: 1; transform: none; } }
    @media (prefers-reduced-motion: reduce) { .cf-anim, .cf-step { animation: none !important; } }

    /* Step strip */
    .cf-steps { list-style: none; margin: 0; padding: 10px 12px; display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 6px;
      background: var(--bg-surface); border: 1px solid var(--border); border-radius: var(--radius-lg); box-shadow: var(--shadow-xs); }
    .cf-step { display: flex; align-items: center; gap: 8px; min-width: 0; position: relative; animation: cf-rise 0.4s ease backwards; }
    .cf-step:nth-child(2) { animation-delay: 0.05s; } .cf-step:nth-child(3) { animation-delay: 0.1s; } .cf-step:nth-child(4) { animation-delay: 0.15s; }
    .cf-step-dot { width: 22px; height: 22px; border-radius: 50%; display: flex; align-items: center; justify-content: center; flex-shrink: 0;
      font-size: 10px; font-weight: 800; background: var(--bg-surface-subtle); color: var(--text-muted); border: 1px solid var(--border); }
    .cf-step.is-current .cf-step-dot { background: var(--primary); color: #fff; border-color: var(--primary); box-shadow: 0 0 0 3px var(--green-100); }
    .cf-step-text { display: flex; flex-direction: column; min-width: 0; }
    .cf-step-text strong { font-size: 10.5px; color: var(--text-primary); }
    .cf-step:not(.is-current) .cf-step-text strong { color: var(--text-secondary); font-weight: 600; }
    .cf-step-text small { font-size: 9px; color: var(--text-muted); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }

    .cf-label-row { justify-content: space-between; }
    .cf-counter { font-size: 9px; font-weight: 500; color: var(--text-muted); }
    .cf-counter--near { color: var(--warning); }

    .cf-chips { display: flex; flex-wrap: wrap; gap: 5px; margin-top: 4px; }
    .cf-chip { border: 1px dashed var(--border-dark); background: var(--bg-surface); color: var(--text-secondary); font-size: 9.5px; font-weight: 600;
      padding: 2px 9px; border-radius: var(--radius-pill); cursor: pointer; transition: background var(--transition), color var(--transition), border-color var(--transition); }
    .cf-chip:hover { background: var(--green-50); color: var(--primary); border-color: var(--green-300); border-style: solid; }

    .cf-badge { margin-left: auto; font-size: 9.5px; font-weight: 700; color: var(--primary); background: var(--green-50);
      border: 1px solid var(--green-100); border-radius: var(--radius-pill); padding: 2px 9px; white-space: nowrap; }

    .cf-owner { display: flex; align-items: center; gap: 10px; padding: 8px 10px; border: 1px solid var(--border-light); border-radius: var(--radius-md); background: var(--bg-surface-subtle); }
    .cf-owner-avatar { width: 28px; height: 28px; border-radius: 50%; display: flex; align-items: center; justify-content: center; flex-shrink: 0;
      background: var(--green-50); color: var(--green-800); border: 1px solid var(--green-100); font-size: 10px; font-weight: 700; }
    .cf-owner strong { display: block; font-size: 11px; color: var(--text-primary); }
    .cf-owner small { display: block; font-size: 9.5px; color: var(--text-muted); }

    @media (max-width: 640px) { .cf-steps { grid-template-columns: repeat(2, minmax(0, 1fr)); } }
  `]
})
export class CampaignFormComponent implements OnInit {
  private rbac = inject(RbacService);
  private userApi = inject(UserApiService);

  @Input() initialData?: Campaign;
  @Input() isEditMode = false;
  @Input() submitting = false;

  @Output() save = new EventEmitter<CampaignRequest>();
  @Output() cancel = new EventEmitter<void>();

  readonly goalIdeas = GOAL_IDEAS;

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

  /** Who owns it, for people who cannot change the owner. */
  ownerName(): string {
    return this.initialData?.ownerName || this.rbac.profile()?.name || '';
  }

  initials(name: string): string {
    return name.split(' ').filter(Boolean).map(n => n[0]).join('').slice(0, 2).toUpperCase() || '?';
  }

  /** Length of the run, counting both ends; null when a date is missing or the order is wrong. */
  runDays(): number | null {
    const { startDate, endDate } = this.formData;
    if (!startDate || !endDate || this.datesInvalid()) return null;
    const ms = Date.parse(endDate) - Date.parse(startDate);
    return isNaN(ms) ? null : Math.round(ms / 86_400_000) + 1;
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
