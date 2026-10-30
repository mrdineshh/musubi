import { ChangeDetectionStrategy, Component, EventEmitter, Input, OnInit, Output, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { HttpErrorResponse } from '@angular/common/http';
import { CampaignApiService } from '../../../../core/services/api/campaign-api.service';
import { ToastService } from '../../../../core/services/toast.service';
import { Campaign, CloneResult } from '../../models/campaign.model';

/**
 * Duplicates a campaign into a new draft owned by whoever clicks, so a campaign that worked can be run again without
 * building it from the start. What comes along is a starting point, not a run: the audience, the emails with their
 * files, and the journey. Dates, sends and results do not.
 */
@Component({
  selector: 'crm-campaign-clone-dialog',
  standalone: true,
  imports: [CommonModule, FormsModule],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="crm-modal-backdrop" (click)="cancel.emit()">
      <div class="crm-modal-container crm-modal-container--md" (click)="$event.stopPropagation()">
        <div class="crm-modal-header">
          <div class="crm-modal-header-left">
            <div class="crm-modal-header-text">
              <h3 class="crm-modal-title">Duplicate this campaign</h3>
              <p class="crm-modal-subtitle">A new draft you can edit, so you do not start from the beginning</p>
            </div>
          </div>
          <button class="crm-modal-close-btn" (click)="cancel.emit()" aria-label="Close">✕</button>
        </div>

        <div class="crm-modal-body cl">
          <label class="field">
            <span class="lab">Name of the copy</span>
            <input type="text" class="crm-form-input" maxlength="200" [(ngModel)]="name" name="cloneName" (keydown.enter)="clone()" />
          </label>

          <div class="field">
            <span class="lab">What to copy</span>
            <label class="opt">
              <input type="checkbox" [(ngModel)]="copyAudience" name="copyAudience" />
              <span><b>The audience</b> <small>{{ campaign.contactCount }} {{ campaign.contactCount === 1 ? 'person' : 'people' }}, including people you uploaded</small></span>
            </label>
            <label class="opt" [class.opt--off]="campaign.emailCount === 0">
              <input type="checkbox" [(ngModel)]="copyEmails" name="copyEmails" [disabled]="campaign.emailCount === 0" />
              <span><b>The emails and the journey</b>
                <small>{{ campaign.emailCount }} {{ campaign.emailCount === 1 ? 'email' : 'emails' }} with their attached files<ng-container *ngIf="campaign.journeySteps"> and the {{ campaign.journeySteps }}-step journey</ng-container></small></span>
            </label>
          </div>

          <p class="note">
            Not copied: the dates, who was sent what, opens, clicks and replies. The copy is a draft owned by you, and the people
            who send its journey approve it again. Contacts you are not allowed to see are left out.
          </p>
        </div>

        <div class="crm-modal-footer">
          <button type="button" class="btn btn-secondary" (click)="cancel.emit()" [disabled]="busy()">Cancel</button>
          <button type="button" class="btn btn-primary" [disabled]="!name.trim() || busy()" (click)="clone()">
            {{ busy() ? 'Duplicating…' : 'Duplicate' }}
          </button>
        </div>
      </div>
    </div>
  `,
  styles: [`
    .crm-modal-footer { padding: 10px 18px 14px; }
    .cl { display: flex; flex-direction: column; gap: 14px; }
    .field { display: flex; flex-direction: column; gap: 6px; }
    .lab { font-size: 11px; font-weight: 600; color: var(--text-primary, #0f172a); }
    .opt { display: flex; align-items: flex-start; gap: 8px; padding: 8px 10px; border: 1px solid var(--border, #e2e8f0); border-radius: 8px; cursor: pointer; font-size: 12px; }
    .opt:hover { background: var(--bg-body, #f8fafc); }
    .opt--off { opacity: .5; cursor: not-allowed; }
    .opt input { margin-top: 2px; }
    .opt small { display: block; color: var(--text-muted, #64748b); font-size: 11px; margin-top: 1px; }
    .note { margin: 0; font-size: 11px; color: var(--text-muted, #64748b); line-height: 1.5; }
  `]
})
export class CampaignCloneDialogComponent implements OnInit {
  private api = inject(CampaignApiService);
  private toast = inject(ToastService);

  @Input({ required: true }) campaign!: Campaign;
  @Output() cancel = new EventEmitter<void>();
  @Output() cloned = new EventEmitter<CloneResult>();

  name = '';
  copyAudience = true;
  copyEmails = true;
  busy = signal(false);

  ngOnInit(): void {
    this.name = `Copy of ${this.campaign.name}`.slice(0, 200);
    this.copyEmails = this.campaign.emailCount > 0;
    this.copyAudience = this.campaign.contactCount > 0;
  }

  clone(): void {
    if (!this.name.trim() || this.busy()) return;
    this.busy.set(true);
    this.api.clone(this.campaign.id, { name: this.name.trim(), copyAudience: this.copyAudience, copyEmails: this.copyEmails }).subscribe({
      next: res => {
        this.busy.set(false);
        this.cloned.emit(res.data);
      },
      error: (err: HttpErrorResponse) => {
        this.busy.set(false);
        this.toast.error(err.error?.error?.message ?? err.error?.message ?? 'Could not duplicate the campaign');
      }
    });
  }
}
