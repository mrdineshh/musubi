import { ChangeDetectionStrategy, Component, EventEmitter, Input, OnInit, Output, computed, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { HttpErrorResponse } from '@angular/common/http';
import { CampaignApiService } from '../../../../core/services/api/campaign-api.service';
import { ToastService } from '../../../../core/services/toast.service';
import { PaginationComponent } from '../../../../shared/components/pagination/pagination.component';
import { CreatedCampaignResult, EmailAnalysis, EmailRecipient } from '../../models/campaign.model';
import { EMAIL_SEGMENTS, EmailSegment, SEGMENT_TO_API, inEmailSegment } from '../../ui/email-segments';

/**
 * Makes a new campaign out of the people of one group of one email's results, so the next campaign can start from
 * them ("everyone who clicked", "who did not open") without the list ever leaving the CRM.
 *
 * The user picks the group, unticks anyone they do not want, and names the campaign. The server works the group out
 * again itself and creates a draft campaign owned by the user. People who unsubscribed are shown but never added.
 */
@Component({
  selector: 'crm-campaign-email-followup',
  standalone: true,
  imports: [CommonModule, FormsModule, PaginationComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="crm-modal-backdrop" (click)="cancel.emit()">
      <div class="crm-modal-container crm-modal-container--lg" (click)="$event.stopPropagation()">
        <div class="crm-modal-header">
          <div class="crm-modal-header-left">
            <div class="crm-modal-header-text">
              <h3 class="crm-modal-title">Create a campaign from these people</h3>
              <p class="crm-modal-subtitle">{{ analysis.name }} · a new draft campaign, and the list stays in the CRM</p>
            </div>
          </div>
          <button class="crm-modal-close-btn" (click)="cancel.emit()" aria-label="Close">✕</button>
        </div>

        <div class="crm-modal-body fu">
          <label class="field">
            <span class="lab">Name of the new campaign</span>
            <input type="text" class="crm-form-input" maxlength="200" [ngModel]="name()" (ngModelChange)="onName($event)" placeholder="e.g. Webinar: people who clicked" />
          </label>

          <div class="field">
            <span class="lab">Which people</span>
            <div class="chips" role="tablist">
              <button *ngFor="let sg of segments" type="button" class="chip" [class.on]="segment() === sg.key" (click)="setSegment(sg.key)">
                {{ sg.label }} <b>{{ count(sg.key) }}</b>
              </button>
            </div>
          </div>

          <div class="field">
            <span class="lab">People <small>Untick anyone you do not want in it</small></span>
            <div class="people" *ngIf="shown().length; else nobody">
              <label class="pr" *ngFor="let r of pageRows()" [class.pr--off]="isLeftOut(r)">
                <input type="checkbox" [checked]="!isLeftOut(r)" [disabled]="r.unsubscribed || !r.email" (change)="toggle(r)" />
                <span class="who">
                  <b>{{ r.name || r.email || '—' }}</b>
                  <small>{{ r.email || '—' }}</small>
                </span>
                <span class="what">{{ what(r) }}<span class="gone" *ngIf="r.unsubscribed"> · not added</span></span>
              </label>
            </div>
            <ng-template #nobody><div class="empty">Nobody in this group.</div></ng-template>
            <crm-pagination *ngIf="shown().length > pageSize" [page]="page()" [size]="pageSize" [totalElements]="shown().length"
                            [totalPages]="totalPages()" (pageChange)="page.set($event)"></crm-pagination>
            <div class="bulk" *ngIf="shown().length">
              <button type="button" class="link" (click)="includeAll()">Tick everyone</button>
              <button type="button" class="link" (click)="leaveAllOut()">Untick everyone</button>
            </div>
          </div>
          <p class="note">People who unsubscribed are never added, because they can never be emailed. CRM contacts stay contacts, and people you uploaded stay uploaded people.</p>
        </div>

        <div class="crm-modal-footer">
          <span class="total">{{ addCount() }} {{ addCount() === 1 ? 'person' : 'people' }} will be added</span>
          <button type="button" class="btn btn-secondary" (click)="cancel.emit()" [disabled]="creating()">Cancel</button>
          <button type="button" class="btn btn-primary" [disabled]="!canCreate() || creating()" (click)="create()">
            {{ creating() ? 'Creating…' : 'Create campaign' }}
          </button>
        </div>
      </div>
    </div>
  `,
  styles: [`
    .crm-modal-footer { padding: 10px 18px 14px; }
    .fu { display: flex; flex-direction: column; gap: 14px; }
    .field { display: flex; flex-direction: column; gap: 5px; }
    .lab { font-size: 11px; font-weight: 600; color: var(--text-primary, #0f172a); }
    .lab small { font-weight: 400; color: var(--text-muted, #64748b); margin-left: 4px; }
    .chips { display: flex; flex-wrap: wrap; gap: 6px; }
    .chip { padding: 4px 10px; border: 1px solid var(--border, #e2e8f0); background: #fff; border-radius: 999px; font-size: 11px; cursor: pointer; color: var(--text-muted, #475569); }
    .chip b { margin-left: 3px; color: var(--text-primary, #0f172a); }
    .chip.on { background: #1a5d3a; border-color: #1a5d3a; color: #fff; } .chip.on b { color: #fff; }
    .people { border: 1px solid var(--border, #e2e8f0); border-radius: 6px; }
    .pr { display: grid; grid-template-columns: 24px 1fr 1fr; gap: 8px; align-items: center; padding: 6px 10px; border-bottom: 1px solid var(--border-light, #f1f5f9); font-size: 11px; cursor: pointer; }
    .pr--off { opacity: .5; }
    .who { display: flex; flex-direction: column; min-width: 0; } .who small { color: var(--text-muted, #64748b); font-size: 10px; overflow: hidden; text-overflow: ellipsis; }
    .what { color: var(--text-muted, #475569); } .gone { color: #b45309; font-weight: 600; }
    .empty { padding: 14px; text-align: center; color: var(--text-muted, #94a3b8); font-size: 11px; border: 1px dashed var(--border, #e2e8f0); border-radius: 6px; }
    .bulk { display: flex; gap: 14px; }
    .link { background: none; border: 0; padding: 0; color: #1d6b43; font-size: 11px; font-weight: 600; cursor: pointer; text-decoration: underline; }
    .note { margin: 0; font-size: 11px; color: var(--text-muted, #64748b); }
    .total { margin-right: auto; font-size: 11px; color: var(--text-muted, #64748b); }
  `]
})
export class CampaignEmailFollowUpComponent implements OnInit {
  private api = inject(CampaignApiService);
  private toast = inject(ToastService);

  @Input({ required: true }) campaignId!: string;
  @Input({ required: true }) campaignName!: string;
  @Input({ required: true }) analysis!: EmailAnalysis;
  /** The group the page is showing, so the dialog opens on what the user was looking at. */
  @Input() startSegment: EmailSegment = 'all';

  @Output() cancel = new EventEmitter<void>();
  @Output() created = new EventEmitter<CreatedCampaignResult>();

  readonly segments = EMAIL_SEGMENTS;
  readonly pageSize = 8;

  name = signal('');
  private nameEdited = false;
  segment = signal<EmailSegment>('all');
  /** Addresses (lower-case) the user unticked. */
  leftOut = signal<Set<string>>(new Set());
  page = signal(0);
  creating = signal(false);

  /** The people of the chosen group. A contact the viewer may not see comes without an address and is not listed at all. */
  shown = computed<EmailRecipient[]>(() =>
    this.analysis.recipients.filter(r => !r.restricted && inEmailSegment(r, this.segment())));
  totalPages = computed(() => Math.max(1, Math.ceil(this.shown().length / this.pageSize)));
  pageRows = computed(() => this.shown().slice(this.page() * this.pageSize, (this.page() + 1) * this.pageSize));
  addCount = computed(() => this.shown().filter(r => !this.isLeftOut(r)).length);
  canCreate = computed(() => this.addCount() > 0 && this.name().trim().length > 0);

  ngOnInit(): void {
    this.segment.set(this.startSegment);
    this.name.set(this.suggestedName());
  }

  count(key: EmailSegment): number {
    return this.analysis.recipients.filter(r => !r.restricted && inEmailSegment(r, key)).length;
  }

  setSegment(key: EmailSegment): void {
    this.segment.set(key);
    this.page.set(0);
    if (!this.nameEdited) this.name.set(this.suggestedName());
  }

  onName(value: string): void {
    this.nameEdited = true;
    this.name.set(value);
  }

  /** A name that says where the people came from, until the user writes their own. */
  private suggestedName(): string {
    const label = EMAIL_SEGMENTS.find(s => s.key === this.segment())?.label ?? '';
    const group = this.segment() === 'all' ? 'everyone' : label.toLowerCase();
    return `${this.campaignName} - ${this.analysis.name} - ${group}`.slice(0, 200);
  }

  isLeftOut(r: EmailRecipient): boolean {
    return r.unsubscribed || !r.email || this.leftOut().has(r.email.toLowerCase());
  }

  toggle(r: EmailRecipient): void {
    if (!r.email || r.unsubscribed) return;
    const key = r.email.toLowerCase();
    const next = new Set(this.leftOut());
    if (!next.delete(key)) next.add(key);
    this.leftOut.set(next);
  }

  includeAll(): void {
    const next = new Set(this.leftOut());
    this.shown().forEach(r => r.email && next.delete(r.email.toLowerCase()));
    this.leftOut.set(next);
  }

  leaveAllOut(): void {
    const next = new Set(this.leftOut());
    this.shown().forEach(r => r.email && next.add(r.email.toLowerCase()));
    this.leftOut.set(next);
  }

  /** The same wording as the table on the page. */
  what(r: EmailRecipient): string {
    if (r.status === 'FAILED') return 'Failed';
    if (r.status === 'SKIPPED') return 'Skipped';
    if (r.status !== 'SENT') return 'Waiting to send';
    const base = r.replied ? 'Replied' : r.clicked ? 'Clicked' : r.opened ? 'Opened' : 'Not opened';
    return r.unsubscribed ? `${base}, Unsubscribed` : base;
  }

  create(): void {
    if (!this.canCreate() || this.creating()) return;
    this.creating.set(true);
    const excludeEmails = this.shown().filter(r => this.isLeftOut(r) && r.email && !r.unsubscribed).map(r => r.email!.toLowerCase());
    this.api.createFromEmail(this.campaignId, this.analysis.emailId, {
      name: this.name().trim(),
      segment: SEGMENT_TO_API[this.segment()],
      excludeEmails
    }).subscribe({
      next: res => {
        this.creating.set(false);
        this.created.emit(res.data);
      },
      error: (err: HttpErrorResponse) => {
        this.creating.set(false);
        this.toast.error(err.error?.error?.message ?? err.error?.message ?? 'Could not create the campaign');
      }
    });
  }
}
