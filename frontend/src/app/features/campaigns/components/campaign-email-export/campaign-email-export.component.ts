import { ChangeDetectionStrategy, Component, EventEmitter, Input, OnInit, Output, computed, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { HttpErrorResponse } from '@angular/common/http';
import { AuthService } from '../../../../core/auth/auth.service';
import { CampaignApiService } from '../../../../core/services/api/campaign-api.service';
import { ToastService } from '../../../../core/services/toast.service';
import { PaginationComponent } from '../../../../shared/components/pagination/pagination.component';
import { exportErrorMessage, googleAuthErrorMessage, openExportedSheet } from '../../../../shared/utils/sheets-export.utils';
import { EmailAnalysis, EmailRecipient, ExportColumn } from '../../models/campaign.model';
import { EMAIL_SEGMENTS, EmailSegment, SEGMENT_TO_API, inEmailSegment } from '../../ui/email-segments';

interface ColumnChoice {
  key: ExportColumn;
  label: string;
  hint?: string;
}

const COLUMNS: ColumnChoice[] = [
  { key: 'NAME', label: 'Name' },
  { key: 'EMAIL', label: 'Email' },
  { key: 'COMPANY', label: 'Company' },
  { key: 'WHAT_HAPPENED', label: 'What happened', hint: 'Replied, Clicked, Opened, Not opened ...' },
  { key: 'DELIVERY', label: 'Delivery', hint: 'Sent, Failed, Skipped' },
  { key: 'SENT_AT', label: 'Sent' },
  { key: 'FIRST_OPENED', label: 'First opened' },
  { key: 'OPENED', label: 'Opened (yes / no)' },
  { key: 'CLICKED', label: 'Clicked (yes / no)' },
  { key: 'REPLIED', label: 'Replied (yes / no)' },
  { key: 'UNSUBSCRIBED', label: 'Unsubscribed (yes / no)' },
  { key: 'CLICKED_LINKS', label: 'Links clicked' },
  { key: 'ERROR', label: 'Error (if it failed)' }
];

const DEFAULT_COLUMNS: ExportColumn[] = ['NAME', 'EMAIL', 'COMPANY', 'WHAT_HAPPENED', 'SENT_AT', 'FIRST_OPENED', 'CLICKED_LINKS'];

/**
 * Export dialog for one email's analytics. The user shapes the sheet first (its name, which people, which columns,
 * whether it opens with a summary, and which individual people to leave out), then it is created in their Google
 * Drive and opened. The server applies these choices, so what is in the file is what it decided, not the browser.
 */
@Component({
  selector: 'crm-campaign-email-export',
  standalone: true,
  imports: [CommonModule, FormsModule, PaginationComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="crm-modal-backdrop" (click)="cancel.emit()">
      <div class="crm-modal-container crm-modal-container--lg" (click)="$event.stopPropagation()">
        <div class="crm-modal-header">
          <div class="crm-modal-header-left">
            <div class="crm-modal-header-text">
              <h3 class="crm-modal-title">Export to Google Sheets</h3>
              <p class="crm-modal-subtitle">{{ analysis.name }} · a new sheet is created in your Google Drive</p>
            </div>
          </div>
          <button class="crm-modal-close-btn" (click)="cancel.emit()" aria-label="Close">✕</button>
        </div>

        <div class="crm-modal-body ex">
          <label class="field">
            <span class="lab">File name</span>
            <input type="text" class="crm-form-input" maxlength="100" [ngModel]="title()" (ngModelChange)="title.set($event)" placeholder="Name of the sheet" />
            <span class="hint">You can rename it in Google Sheets later too.</span>
          </label>

          <div class="field">
            <span class="lab">Who to include</span>
            <div class="chips" role="tablist">
              <button *ngFor="let sg of segments" type="button" class="chip" [class.on]="segment() === sg.key" (click)="setSegment(sg.key)">
                {{ sg.label }} <b>{{ count(sg.key) }}</b>
              </button>
            </div>
          </div>

          <div class="field">
            <span class="lab">Columns <small>(in this order)</small></span>
            <div class="cols">
              <label *ngFor="let c of columns" class="col" [title]="c.hint || ''">
                <input type="checkbox" [checked]="chosen().includes(c.key)" (change)="toggleColumn(c.key)" />
                {{ c.label }}
              </label>
            </div>
          </div>

          <label class="check">
            <input type="checkbox" [checked]="summary()" (change)="summary.set(!summary())" />
            Start the sheet with a summary (sent, opened, clicked, replied, links)
          </label>

          <div class="field">
            <span class="lab">People <small>Untick anyone to leave them out</small></span>
            <div class="people" *ngIf="shown().length; else nobody">
              <div class="pr pr--head"><span></span><span>Person</span><span>What happened</span></div>
              <label class="pr" *ngFor="let r of pageRows()" [class.pr--off]="isLeftOut(r)">
                <input type="checkbox" [checked]="!isLeftOut(r)" [disabled]="!r.email" (change)="toggle(r)" />
                <span class="who">
                  <b>{{ r.restricted ? 'Restricted contact' : (r.name || '—') }}</b>
                  <small>{{ r.restricted ? 'Not included in the file' : (r.email || '—') }}</small>
                </span>
                <span class="what">{{ what(r) }}</span>
              </label>
            </div>
            <ng-template #nobody><div class="empty">Nobody in this group.</div></ng-template>
            <crm-pagination *ngIf="shown().length > pageSize" [page]="page()" [size]="pageSize" [totalElements]="shown().length"
                            [totalPages]="totalPages()" (pageChange)="page.set($event)"></crm-pagination>
            <div class="bulk" *ngIf="shown().length">
              <button type="button" class="link" (click)="includeAll()">Include everyone</button>
              <button type="button" class="link" (click)="leaveAllOut()">Leave everyone out</button>
            </div>
          </div>
        </div>

        <div class="crm-modal-footer">
          <span class="total">{{ exportCount() }} {{ exportCount() === 1 ? 'person' : 'people' }} · {{ chosen().length }} column{{ chosen().length === 1 ? '' : 's' }}</span>
          <button type="button" class="btn btn-secondary" (click)="cancel.emit()">Cancel</button>
          <button type="button" class="btn btn-primary" [disabled]="!canExport() || exporting()" (click)="export()">
            {{ exporting() ? 'Exporting…' : 'Export to Google Sheets' }}
          </button>
        </div>
      </div>
    </div>
  `,
  styles: [`
    .crm-modal-footer { padding: 10px 18px 14px; }
    .ex { display: flex; flex-direction: column; gap: 14px; }
    .field { display: flex; flex-direction: column; gap: 5px; }
    .lab { font-size: 11px; font-weight: 600; color: var(--text-primary, #0a2342); }
    .lab small { font-weight: 400; color: var(--text-muted, #64748b); margin-left: 4px; }
    .hint { font-size: 10px; color: var(--text-muted, #64748b); }
    .chips { display: flex; flex-wrap: wrap; gap: 6px; }
    .chip { padding: 4px 10px; border: 1px solid var(--border, #e2e8f0); background: #fff; border-radius: 999px; font-size: 11px; cursor: pointer; color: var(--text-muted, #475569); }
    .chip b { margin-left: 3px; color: var(--text-primary, #0a2342); }
    .chip.on { background: #0c3f70; border-color: #0c3f70; color: #fff; } .chip.on b { color: #fff; }
    .cols { display: grid; grid-template-columns: repeat(auto-fill, minmax(190px, 1fr)); gap: 4px 12px; }
    .col, .check { display: flex; align-items: center; gap: 6px; font-size: 11px; cursor: pointer; }
    .people { border: 1px solid var(--border, #e2e8f0); border-radius: 6px; }
    .pr { display: grid; grid-template-columns: 24px 1fr 1fr; gap: 8px; align-items: center; padding: 6px 10px; border-bottom: 1px solid var(--border-light, #f1f5f9); font-size: 11px; cursor: pointer; }
    .pr--head { background: var(--bg-body, #f8fafc); font-size: 10px; font-weight: 600; text-transform: uppercase; color: var(--text-muted, #64748b); cursor: default; }
    .pr--off { opacity: .5; }
    .who { display: flex; flex-direction: column; min-width: 0; } .who small { color: var(--text-muted, #64748b); font-size: 10px; overflow: hidden; text-overflow: ellipsis; }
    .what { color: var(--text-muted, #475569); }
    .empty { padding: 14px; text-align: center; color: var(--text-muted, #94a3b8); font-size: 11px; border: 1px dashed var(--border, #e2e8f0); border-radius: 6px; }
    .bulk { display: flex; gap: 14px; }
    .link { background: none; border: 0; padding: 0; color: #104d80; font-size: 11px; font-weight: 600; cursor: pointer; text-decoration: underline; }
    .total { margin-right: auto; font-size: 11px; color: var(--text-muted, #64748b); }
  `]
})
export class CampaignEmailExportComponent implements OnInit {
  private auth = inject(AuthService);
  private api = inject(CampaignApiService);
  private toast = inject(ToastService);

  @Input({ required: true }) campaignId!: string;
  @Input({ required: true }) campaignName!: string;
  @Input({ required: true }) analysis!: EmailAnalysis;
  /** The group the page is showing, so the dialog opens on what the user was looking at. */
  @Input() startSegment: EmailSegment = 'all';

  @Output() cancel = new EventEmitter<void>();
  @Output() exported = new EventEmitter<void>();

  readonly segments = EMAIL_SEGMENTS;
  readonly columns = COLUMNS;
  readonly pageSize = 8;

  title = signal('');
  segment = signal<EmailSegment>('all');
  chosen = signal<ExportColumn[]>([...DEFAULT_COLUMNS]);
  summary = signal(true);
  /** Addresses (lower-case) the user unticked. */
  leftOut = signal<Set<string>>(new Set());
  page = signal(0);
  exporting = signal(false);

  shown = computed<EmailRecipient[]>(() => this.analysis.recipients.filter(r => inEmailSegment(r, this.segment())));
  totalPages = computed(() => Math.max(1, Math.ceil(this.shown().length / this.pageSize)));
  pageRows = computed(() => this.shown().slice(this.page() * this.pageSize, (this.page() + 1) * this.pageSize));
  exportCount = computed(() => this.shown().filter(r => !this.isLeftOut(r)).length);
  canExport = computed(() => this.exportCount() > 0 && this.chosen().length > 0 && this.title().trim().length > 0);

  ngOnInit(): void {
    this.segment.set(this.startSegment);
    this.title.set(`${this.campaignName} - ${this.analysis.name} - analytics`.slice(0, 100));
  }

  count(key: EmailSegment): number {
    return this.analysis.recipients.filter(r => inEmailSegment(r, key)).length;
  }

  setSegment(key: EmailSegment): void {
    this.segment.set(key);
    this.page.set(0);
  }

  toggleColumn(key: ExportColumn): void {
    // Kept in the order the user ticks them, after the defaults they started with.
    this.chosen.update(list => list.includes(key) ? list.filter(k => k !== key) : [...list, key]);
  }

  isLeftOut(r: EmailRecipient): boolean {
    return !r.email || this.leftOut().has(r.email.toLowerCase());
  }

  toggle(r: EmailRecipient): void {
    if (!r.email) return;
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

  async export(): Promise<void> {
    if (!this.canExport() || this.exporting()) return;
    this.exporting.set(true);
    let token: string;
    try {
      token = await this.auth.getGoogleDriveAccessToken();
    } catch (e) {
      this.toast.error(googleAuthErrorMessage(e));
      this.exporting.set(false);
      return;
    }
    // Only people of the chosen group are sent as left out; anyone in the group the user did not untick is included.
    const excludeEmails = this.shown().filter(r => this.isLeftOut(r) && r.email).map(r => r.email!.toLowerCase());
    this.api.exportEmail(this.campaignId, this.analysis.emailId, token, {
      title: this.title().trim(),
      segment: SEGMENT_TO_API[this.segment()],
      columns: this.chosen(),
      includeSummary: this.summary(),
      excludeEmails,
      timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC'
    }).subscribe({
      next: res => {
        this.exporting.set(false);
        openExportedSheet(res.data, this.toast, 'Exported to Google Sheets.');
        this.exported.emit();
      },
      error: (err: HttpErrorResponse) => {
        if (err.status === 409) this.auth.clearGoogleDriveToken();
        this.toast.error(exportErrorMessage(err));
        this.exporting.set(false);
      }
    });
  }
}
