import { Component, EventEmitter, Input, OnInit, Output, ChangeDetectionStrategy } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { UserDto } from '../../../../core/services/api/user-api.service';
import { CampaignEmail, CampaignEmailRequest } from '../../models/campaign.model';
import { RichTextEditorComponent } from '../../../../shared/components/rich-text-editor/rich-text-editor.component';

@Component({
  selector: 'crm-campaign-email-form',
  standalone: true,
  imports: [CommonModule, FormsModule, RichTextEditorComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <form (ngSubmit)="handleSubmit()" class="crm-form" novalidate>
      <div class="crm-form-grid">
        <div class="crm-form-group">
          <label class="crm-form-label" for="em-name">Email Name <span class="crm-required-star">*</span></label>
          <input id="em-name" type="text" class="crm-form-input" [(ngModel)]="formData.name" name="name"
                 placeholder="e.g. Welcome email" maxlength="200" />
          <div class="crm-form-error" *ngIf="submitted && !formData.name.trim()">Email name is required</div>
        </div>

        <div class="crm-form-group">
          <label class="crm-form-label" for="em-sender">Sender</label>
          <select id="em-sender" class="crm-form-select" [(ngModel)]="formData.senderUserId" name="sender">
            <option [ngValue]="null">Campaign owner</option>
            <option *ngFor="let u of users" [ngValue]="u.id">{{ u.name }}</option>
          </select>
        </div>

        <div class="crm-form-group crm-form-group--full">
          <label class="crm-form-label" for="em-subject">Subject <span class="crm-required-star">*</span></label>
          <input id="em-subject" type="text" class="crm-form-input" [(ngModel)]="formData.subject" name="subject"
                 placeholder="Subject line" maxlength="500" />
          <div class="crm-form-error" *ngIf="submitted && !formData.subject.trim()">Subject is required</div>
        </div>

        <div class="crm-form-group crm-form-group--full">
          <div class="body-header">
            <label class="crm-form-label">Content</label>
            <button type="button" class="btn btn-ghost btn-xs" (click)="showPreview = !showPreview">
              {{ showPreview ? 'Edit' : 'Preview' }}
            </button>
          </div>
          <crm-rich-text-editor
            *ngIf="!showPreview"
            [(ngModel)]="formData.bodyHtml"
            name="body"
            placeholder="Write the email..."
            [minHeight]="180">
          </crm-rich-text-editor>
          <div *ngIf="showPreview" class="email-preview">
            <div class="email-preview-subject">{{ formData.subject || '(no subject)' }}</div>
            <div class="email-preview-body" [innerHTML]="formData.bodyHtml || '<p><em>No content yet.</em></p>'"></div>
          </div>
        </div>
      </div>

      <div class="crm-modal-footer">
        <button type="button" class="btn btn-secondary" (click)="cancel.emit()">Cancel</button>
        <button type="submit" class="btn btn-primary" [disabled]="submitting">
          {{ initialData ? 'Update Email' : 'Add Email' }}
        </button>
      </div>
    </form>
  `,
  styles: [`
    :host { display: block; }
    .body-header { display: flex; align-items: center; justify-content: space-between; }
    .email-preview { border: 1px solid var(--border, #e2e8f0); border-radius: 4px; min-height: 180px; }
    .email-preview-subject { padding: 8px 12px; font-weight: 600; border-bottom: 1px solid var(--border-light, #f1f5f9); }
    .email-preview-body { padding: 12px; font-size: 12px; overflow-wrap: anywhere; }
  `]
})
export class CampaignEmailFormComponent implements OnInit {
  @Input() initialData?: CampaignEmail;
  @Input() users: UserDto[] = [];
  @Input() submitting = false;

  @Output() save = new EventEmitter<CampaignEmailRequest>();
  @Output() cancel = new EventEmitter<void>();

  formData: { name: string; subject: string; senderUserId: string | null; bodyHtml: string } = {
    name: '',
    subject: '',
    senderUserId: null,
    bodyHtml: ''
  };

  submitted = false;
  showPreview = false;

  ngOnInit(): void {
    if (this.initialData) {
      const e = this.initialData;
      this.formData = { name: e.name, subject: e.subject, senderUserId: e.senderId, bodyHtml: e.bodyHtml };
    }
  }

  handleSubmit(): void {
    this.submitted = true;
    const f = this.formData;
    if (!f.name.trim() || !f.subject.trim()) return;
    this.save.emit({
      name: f.name.trim(),
      subject: f.subject.trim(),
      senderUserId: f.senderUserId,
      bodyHtml: f.bodyHtml
    });
  }
}
