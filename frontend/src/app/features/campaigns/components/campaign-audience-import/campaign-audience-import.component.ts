import { ChangeDetectionStrategy, Component, EventEmitter, Input, Output, computed, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { HttpErrorResponse } from '@angular/common/http';
import { CampaignApiService } from '../../../../core/services/api/campaign-api.service';
import { ToastService } from '../../../../core/services/toast.service';
import { PaginationComponent } from '../../../../shared/components/pagination/pagination.component';
import { ImportCheckedRow, ImportPreview, ImportResult, ImportRowStatus } from '../../models/campaign.model';

type Filter = 'ALL' | 'READY' | 'ATTENTION' | 'SKIPPED';

const MAX_FILE_BYTES = 2 * 1024 * 1024;

const STATUS_LABELS: Record<ImportRowStatus, string> = {
  OK: 'Ready',
  CRM_CONTACT: 'CRM contact',
  TYPO: 'Possible typo',
  INVALID: 'Invalid email',
  NO_MAIL_SERVER: 'Cannot receive email',
  DUPLICATE: 'Duplicate',
  ALREADY_IN_AUDIENCE: 'Already added',
  UNSUBSCRIBED: 'Unsubscribed'
};

/**
 * Builds the audience from an uploaded CSV (first name, last name, email). The people need not be CRM contacts.
 *
 * Step 1 picks a file and has the server check it; step 2 shows what is wrong and where, lets the user accept a
 * suggested fix for a typo, and adds the people who passed. Nothing is added before the user confirms.
 */
@Component({
  selector: 'crm-campaign-audience-import',
  standalone: true,
  imports: [CommonModule, PaginationComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <!-- Step 1: choose a file -->
    <div *ngIf="!preview()" class="imp">
      <label class="drop" [class.drop--over]="dragging()" [class.drop--busy]="checking()"
             (dragover)="$event.preventDefault(); dragging.set(true)" (dragleave)="dragging.set(false)"
             (drop)="onDrop($event)">
        <input type="file" accept=".csv,.txt,text/csv,text/plain" (change)="onPick($event)" [disabled]="checking()" />
        <svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 16V4m0 0 4 4m-4-4L8 8"/><path d="M4 16v3a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-3"/></svg>
        <strong>{{ checking() ? 'Checking ' + fileName() + '…' : 'Choose a CSV file or drop it here' }}</strong>
        <span>First name, Last name and Email columns. Up to 5,000 people.</span>
      </label>

      <ul class="problems" *ngIf="fileProblems().length">
        <li *ngFor="let p of fileProblems()">{{ p }}</li>
      </ul>

      <div class="how">
        <p>The first row names the columns. Each row after it is one person:</p>
        <pre>First name,Last name,Email
Asha,Rao,asha&#64;example.com</pre>
        <button type="button" class="link" (click)="downloadTemplate()">Download a template</button>
        <p class="note">These people are added to this campaign only. They are not created as CRM contacts. Every address is checked for typos
          and for a domain that can receive email before anything is added.</p>
      </div>
    </div>

    <!-- Step 2: review -->
    <div *ngIf="preview() as p" class="imp">
      <div class="file-line">
        <span><strong>{{ fileName() }}</strong> · {{ p.totalRows }} row{{ p.totalRows === 1 ? '' : 's' }}</span>
        <button type="button" class="link" (click)="reset()">Choose another file</button>
      </div>

      <div class="tiles">
        <button type="button" class="tile tile--ok" [class.tile--on]="filter() === 'READY'" (click)="setFilter('READY')">
          <b>{{ readyCount() }}</b><span>ready to add</span>
        </button>
        <button type="button" class="tile tile--warn" [class.tile--on]="filter() === 'ATTENTION'" (click)="setFilter('ATTENTION')">
          <b>{{ attentionCount() }}</b><span>need attention</span>
        </button>
        <button type="button" class="tile" [class.tile--on]="filter() === 'SKIPPED'" (click)="setFilter('SKIPPED')">
          <b>{{ skippedCount() }}</b><span>skipped</span>
        </button>
        <button type="button" class="tile" [class.tile--on]="filter() === 'ALL'" (click)="setFilter('ALL')">
          <b>{{ p.totalRows }}</b><span>all rows</span>
        </button>
      </div>

      <div class="fix-line" *ngIf="typoCount() > 0">
        <span>{{ typoCount() }} address{{ typoCount() === 1 ? '' : 'es' }} look{{ typoCount() === 1 ? 's' : '' }} like a typo.</span>
        <button type="button" class="link" (click)="applyAllSuggestions()">Use all suggested fixes</button>
      </div>

      <div class="table">
        <div class="trow trow--head"><span></span><span>Row</span><span>Person</span><span>Email</span><span>Check</span></div>
        <div class="trow" *ngFor="let r of pageRows()" [class.trow--off]="!r.importable || excluded().has(r.row)">
          <span>
            <input type="checkbox" *ngIf="r.importable" [checked]="!excluded().has(r.row)" (change)="toggle(r)" [attr.aria-label]="'Include row ' + r.row" />
          </span>
          <span class="muted">{{ r.row }}</span>
          <span class="person">{{ fullName(r) || '—' }}</span>
          <span class="mail">{{ r.email || '—' }}</span>
          <span class="check">
            <span class="pill" [ngClass]="'pill--' + tone(r)">{{ label(r) }}</span>
            <span class="why" *ngFor="let i of r.issues" [class.why--warn]="i.severity === 'WARNING'">
              {{ i.message }}
            </span>
            <button type="button" class="link" *ngIf="r.status === 'TYPO' && r.suggestion" (click)="accept(r)">Use {{ r.suggestion }}</button>
          </span>
        </div>
        <div class="trow-empty" *ngIf="filtered().length === 0">Nothing to show here.</div>
      </div>

      <crm-pagination [page]="page()" [size]="pageSize" [totalElements]="filtered().length" [totalPages]="totalPages()"
                      (pageChange)="page.set($event)"></crm-pagination>

      <div class="foot">
        <span class="muted" *ngIf="attentionCount() > 0">Rows that need attention are left out. Fix the file and upload it again, or accept the suggested fixes.</span>
        <button type="button" class="btn btn-primary" [disabled]="toAdd().length === 0 || saving()" (click)="add()">
          {{ saving() ? 'Adding…' : 'Add ' + toAdd().length + ' ' + (toAdd().length === 1 ? 'person' : 'people') }}
        </button>
      </div>
    </div>
  `,
  styles: [`
    .imp { display: flex; flex-direction: column; gap: 10px; }
    .drop { display: flex; flex-direction: column; align-items: center; gap: 4px; padding: 22px 16px; border: 1.5px dashed var(--border);
            border-radius: 8px; text-align: center; cursor: pointer; color: var(--text-muted); font-size: 11px; transition: background .15s, border-color .15s; }
    .drop input { display: none; }
    .drop strong { color: var(--text-primary); font-size: 12px; }
    .drop:hover, .drop--over { background: var(--bg-base); border-color: var(--primary); }
    .drop--busy { opacity: .7; cursor: progress; }
    .problems { margin: 0; padding: 8px 12px 8px 26px; background: var(--danger-light); border: 1px solid var(--danger-border); border-radius: 6px; color: var(--danger); font-size: 11px; }
    .how { font-size: 11px; color: var(--text-muted); }
    .how p { margin: 0 0 6px; }
    .how pre { margin: 0 0 6px; padding: 8px 10px; background: var(--bg-base); border: 1px solid var(--border-light); border-radius: 6px; font-size: 11px; }
    .note { margin-top: 8px !important; }
    .link { background: none; border: 0; padding: 0; color: var(--brand-text); font-size: 11px; font-weight: 600; cursor: pointer; text-decoration: underline; }
    .file-line { display: flex; justify-content: space-between; align-items: center; font-size: 11px; }
    .tiles { display: grid; grid-template-columns: repeat(4, 1fr); gap: 8px; }
    .tile { display: flex; flex-direction: column; align-items: flex-start; gap: 1px; padding: 8px 10px; background: var(--bg-surface); border: 1px solid var(--border);
            border-radius: 6px; cursor: pointer; font-size: 10px; color: var(--text-muted); text-align: left; }
    .tile b { font-size: 16px; color: var(--text-primary); }
    .tile--ok b { color: var(--brand-text); } .tile--warn b { color: var(--warning); }
    .tile--on { border-color: var(--primary); box-shadow: 0 0 0 1px var(--primary) inset; }
    .fix-line { display: flex; justify-content: space-between; align-items: center; padding: 6px 10px; background: var(--warning-bg); border: 1px solid var(--warning-border); border-radius: 6px; font-size: 11px; color: var(--warning); }
    .table { border: 1px solid var(--border); border-radius: 6px; max-height: 300px; overflow-y: auto; }
    .trow { display: grid; grid-template-columns: 26px 36px minmax(80px, 1fr) minmax(120px, 1.3fr) minmax(150px, 1.6fr); gap: 8px; align-items: start;
            padding: 6px 10px; border-bottom: 1px solid var(--border-light); font-size: 11px; }
    .trow--head { position: sticky; top: 0; background: var(--bg-base); font-weight: 600; color: var(--text-muted); font-size: 10px; text-transform: uppercase; letter-spacing: .03em; }
    .trow--off { background: var(--bg-surface); }
    .trow-empty { padding: 16px; text-align: center; color: var(--text-muted); font-size: 11px; }
    .person, .mail { overflow: hidden; text-overflow: ellipsis; word-break: break-all; }
    .check { display: flex; flex-direction: column; gap: 3px; align-items: flex-start; }
    .why { color: var(--danger); font-size: 10px; line-height: 1.35; } .why--warn { color: var(--warning); }
    .muted { color: var(--text-muted); font-size: 10px; }
    .pill { display: inline-block; padding: 1px 7px; border-radius: 999px; font-size: 10px; font-weight: 600; background: var(--bg-surface-subtle); color: var(--text-secondary); }
    .pill--ok { background: var(--primary-50); color: var(--brand-text); } .pill--warn { background: var(--warning-bg); color: var(--warning); } .pill--bad { background: var(--danger-light); color: var(--danger); }
    .foot { display: flex; justify-content: space-between; align-items: center; gap: 12px; }
    @media (max-width: 640px) { .tiles { grid-template-columns: repeat(2, 1fr); } .trow { grid-template-columns: 24px 30px 1fr; } .trow .mail, .trow .check { grid-column: 3; } }
  `]
})
export class CampaignAudienceImportComponent {
  private api = inject(CampaignApiService);
  private toast = inject(ToastService);

  @Input({ required: true }) campaignId!: string;
  /** Emitted after people were added. */
  @Output() imported = new EventEmitter<ImportResult>();

  readonly pageSize = 10;

  dragging = signal(false);
  checking = signal(false);
  saving = signal(false);
  fileName = signal('');
  fileProblems = signal<string[]>([]);
  preview = signal<ImportPreview | null>(null);
  /** The rows as the user is shaping them: accepted fixes are applied here. */
  rows = signal<ImportCheckedRow[]>([]);
  /** Ready rows the user unticked. */
  excluded = signal<Set<number>>(new Set());
  filter = signal<Filter>('ALL');
  page = signal(0);

  readyCount = computed(() => this.rows().filter(r => r.importable).length);
  typoCount = computed(() => this.rows().filter(r => r.status === 'TYPO' && r.suggestion).length);
  attentionCount = computed(() => this.rows().filter(r => this.needsAttention(r)).length);
  skippedCount = computed(() => this.rows().filter(r => !r.importable && !this.needsAttention(r)).length);

  filtered = computed(() => {
    const f = this.filter();
    return this.rows().filter(r =>
      f === 'ALL' ? true
        : f === 'READY' ? r.importable
        : f === 'ATTENTION' ? this.needsAttention(r)
        : !r.importable && !this.needsAttention(r));
  });
  totalPages = computed(() => Math.max(1, Math.ceil(this.filtered().length / this.pageSize)));
  pageRows = computed(() => this.filtered().slice(this.page() * this.pageSize, (this.page() + 1) * this.pageSize));
  toAdd = computed(() => this.rows().filter(r => r.importable && !this.excluded().has(r.row)));

  // ─── Step 1 ──────────────────────────────────────────────────────────────────

  onPick(event: Event): void {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0];
    input.value = '';
    if (file) void this.check(file);
  }

  onDrop(event: DragEvent): void {
    event.preventDefault();
    this.dragging.set(false);
    const file = event.dataTransfer?.files?.[0];
    if (file) void this.check(file);
  }

  private async check(file: File): Promise<void> {
    this.fileProblems.set([]);
    if (file.size > MAX_FILE_BYTES) {
      this.fileProblems.set(['The file is too large. Upload at most 5,000 people at a time.']);
      return;
    }
    if (/\.(xlsx?|ods)$/i.test(file.name)) {
      this.fileProblems.set(['This is a spreadsheet file. In Excel or Sheets choose File > Save as / Download > CSV, then upload that.']);
      return;
    }
    this.fileName.set(file.name);
    this.checking.set(true);
    let text: string;
    try {
      text = await file.text();
    } catch {
      this.checking.set(false);
      this.fileProblems.set(['The file could not be read.']);
      return;
    }
    this.api.previewImport(this.campaignId, text).subscribe({
      next: res => {
        this.checking.set(false);
        const p = res.data;
        if (p.fileProblems.length) {
          this.fileProblems.set(p.fileProblems);
          return;
        }
        this.rows.set(p.rows);
        this.excluded.set(new Set());
        this.filter.set(this.attentionOf(p.rows) > 0 ? 'ATTENTION' : 'ALL');
        this.page.set(0);
        this.preview.set(p);
      },
      error: (err: HttpErrorResponse) => {
        this.checking.set(false);
        this.fileProblems.set([err.error?.error?.message ?? err.error?.message ?? 'The file could not be checked. Please try again.']);
      }
    });
  }

  downloadTemplate(): void {
    const csv = 'First name,Last name,Email\r\nAsha,Rao,asha@example.com\r\nBo,Li,bo@example.com\r\n';
    const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
    const a = document.createElement('a');
    a.href = url;
    a.download = 'campaign-audience-template.csv';
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  // ─── Step 2 ──────────────────────────────────────────────────────────────────

  reset(): void {
    this.preview.set(null);
    this.rows.set([]);
    this.fileProblems.set([]);
    this.fileName.set('');
  }

  setFilter(f: Filter): void {
    this.filter.set(f);
    this.page.set(0);
  }

  /** A row the user can still rescue: it has a problem that a fix or a new file would solve. */
  private needsAttention(r: ImportCheckedRow): boolean {
    return r.status === 'TYPO' || r.status === 'INVALID' || r.status === 'NO_MAIL_SERVER';
  }

  private attentionOf(rows: ImportCheckedRow[]): number {
    return rows.filter(r => this.needsAttention(r)).length;
  }

  accept(row: ImportCheckedRow): void {
    if (!row.suggestion) return;
    this.rows.update(list => list.map(r => r.row !== row.row ? r : this.fixed(r)));
  }

  applyAllSuggestions(): void {
    this.rows.update(list => list.map(r => r.status === 'TYPO' && r.suggestion ? this.fixed(r) : r));
  }

  /** The row with the suggested address in place; the domain was not looked up again, so it is marked as a fix. */
  private fixed(r: ImportCheckedRow): ImportCheckedRow {
    return {
      ...r,
      email: r.suggestion!,
      status: 'OK',
      importable: true,
      suggestion: null,
      issues: [{ field: 'EMAIL', severity: 'INFO', message: `Fixed from ${r.email}.` }]
    };
  }

  toggle(row: ImportCheckedRow): void {
    const next = new Set(this.excluded());
    if (!next.delete(row.row)) next.add(row.row);
    this.excluded.set(next);
  }

  add(): void {
    const rows = this.toAdd();
    if (rows.length === 0 || this.saving()) return;
    this.saving.set(true);
    this.api.importAudience(this.campaignId, rows.map(r => ({ firstName: r.firstName, lastName: r.lastName, email: r.email }))).subscribe({
      next: res => {
        this.saving.set(false);
        this.imported.emit(res.data);
      },
      error: (err: HttpErrorResponse) => {
        this.saving.set(false);
        this.toast.error(err.error?.error?.message ?? err.error?.message ?? 'Could not add these people');
      }
    });
  }

  // ─── Display ─────────────────────────────────────────────────────────────────

  fullName(r: ImportCheckedRow): string {
    return `${r.firstName} ${r.lastName}`.trim();
  }

  label(r: ImportCheckedRow): string {
    return STATUS_LABELS[r.status];
  }

  tone(r: ImportCheckedRow): string {
    if (r.importable) return 'ok';
    if (r.status === 'TYPO') return 'warn';
    if (r.status === 'INVALID' || r.status === 'NO_MAIL_SERVER') return 'bad';
    return '';
  }
}
