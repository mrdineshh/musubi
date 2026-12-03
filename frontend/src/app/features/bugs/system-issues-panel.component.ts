import { Component, OnDestroy, OnInit, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { IssueSource, IssueStatus, IssueSummary, SystemIssue, SystemIssueApiService } from '../../core/services/api/system-issue-api.service';
import { ToastService } from '../../core/services/toast.service';
import { CrmDatePipe } from '../../shared/pipes/crm-date.pipe';
import { PaginationComponent } from '../../shared/components/pagination/pagination.component';
import { ConfirmationDialogComponent } from '../../shared/components/confirmation-dialog/confirmation-dialog.component';

type Filter = IssueStatus | 'ALL';

/**
 * The "Auto-detected" part of the Bugs page: problems the system noticed by itself, repeats counted on one card.
 * Shown to Super Admins only (the server refuses everyone else).
 */
@Component({
  selector: 'crm-system-issues-panel',
  standalone: true,
  imports: [CommonModule, CrmDatePipe, PaginationComponent, ConfirmationDialogComponent],
  styleUrls: ['../campaigns/ui/campaign-theme.css'],
  template: `
    <section class="tiles">
      <button type="button" class="tile cmp-card" [class.tile--on]="filter() === 'OPEN'" style="--tone: var(--warning)" (click)="setFilter('OPEN')">
        <span class="t-l">Open</span><span class="t-n">{{ summary()?.open ?? '–' }}</span><span class="t-s">{{ summary()?.highOpen || 0 }} high or critical</span>
      </button>
      <button type="button" class="tile cmp-card" [class.tile--on]="filter() === 'RESOLVED'" style="--tone: var(--brand-text)" (click)="setFilter('RESOLVED')">
        <span class="t-l">Resolved</span><span class="t-n">{{ summary()?.resolved ?? '–' }}</span><span class="t-s">reopens if seen again</span>
      </button>
      <button type="button" class="tile cmp-card" [class.tile--on]="filter() === 'IGNORED'" style="--tone: var(--text-muted)" (click)="setFilter('IGNORED')">
        <span class="t-l">Ignored</span><span class="t-n">{{ summary()?.ignored ?? '–' }}</span><span class="t-s">kept quiet</span>
      </button>
    </section>

    <div class="bar">
      <div class="seg" role="tablist" aria-label="Filter detected issues">
        <button *ngFor="let f of filters" type="button" role="tab" class="seg-btn" [class.on]="filter() === f.key"
                [attr.aria-selected]="filter() === f.key" (click)="setFilter(f.key)">{{ f.label }}</button>
      </div>
      <div class="bar-end">
        <select class="src" aria-label="Where it happened" [value]="source()" (change)="setSource($any($event.target).value)">
          <option value="">Everywhere</option>
          <option *ngFor="let s of sources" [value]="s.key">{{ s.label }}</option>
        </select>
        <input class="search" type="search" placeholder="Search message or address" [value]="search()" (input)="onSearch($any($event.target).value)" />
        <button type="button" class="cmp-btn cmp-btn--sm" [disabled]="loading()" (click)="refresh()">Refresh</button>
      </div>
    </div>

    <div class="list">
      <article *ngFor="let i of issues(); trackBy: trackById" class="cmp-card issue" [attr.data-sev]="i.severity">
        <span class="stripe"></span>
        <div class="top">
          <span class="sev">{{ severity(i.severity) }}</span>
          <span class="chip">{{ sourceLabel(i.source) }}</span>
          <span class="chip" *ngIf="i.reopenedCount">Came back {{ i.reopenedCount }}×</span>
          <span class="chip" *ngIf="i.status !== 'OPEN'">{{ i.status === 'RESOLVED' ? 'Resolved' : 'Ignored' }} by {{ i.resolvedByName || 'an admin' }}</span>
          <span class="when">Last seen {{ i.lastSeen | crmDate:'datetime' }}</span>
        </div>
        <p class="name">{{ i.title }}</p>
        <p class="meta">
          <code *ngIf="i.location">{{ i.location }}</code>
          <span>{{ i.hits | number }} {{ i.hits === 1 ? 'time' : 'times' }}</span>
          <span *ngIf="i.affectedUsers">{{ i.affectedUsers }} {{ i.affectedUsers === 1 ? 'person' : 'people' }}</span>
          <span>since {{ i.firstSeen | crmDate:'datetime' }}</span>
        </p>
        <div class="why" *ngIf="i.explanation">
          <span class="why-label">What probably happened</span>
          <p>{{ i.explanation }}</p>
        </div>
        <pre class="detail" *ngIf="open() === i.id">{{ i.detail }}</pre>
        <div class="actions">
          <button type="button" class="cmp-btn cmp-btn--ghost cmp-btn--sm" (click)="open.set(open() === i.id ? null : i.id)" [attr.aria-expanded]="open() === i.id">
            {{ open() === i.id ? 'Hide details' : 'Details' }}
          </button>
          <button type="button" class="cmp-btn cmp-btn--ghost cmp-btn--sm" (click)="copy(i)">Copy</button>
          <button type="button" class="cmp-btn cmp-btn--ghost cmp-btn--sm" [disabled]="explaining() === i.id" (click)="explain(i)">
            {{ explaining() === i.id ? 'Thinking…' : i.explanation ? 'Explain again' : 'Explain' }}
          </button>
          <span class="spacer"></span>
          <button *ngIf="i.status === 'OPEN'" type="button" class="cmp-btn cmp-btn--sm" [disabled]="busy()" (click)="setStatus(i, 'IGNORED')">Ignore</button>
          <button *ngIf="i.status === 'OPEN'" type="button" class="cmp-btn cmp-btn--primary cmp-btn--sm" [disabled]="busy()" (click)="setStatus(i, 'RESOLVED')">Mark resolved</button>
          <button *ngIf="i.status !== 'OPEN'" type="button" class="cmp-btn cmp-btn--sm" [disabled]="busy()" (click)="setStatus(i, 'OPEN')">Reopen</button>
          <button *ngIf="i.status !== 'OPEN'" type="button" class="cmp-btn cmp-btn--ghost cmp-btn--danger cmp-btn--sm" (click)="toDelete.set(i)">Delete</button>
        </div>
      </article>
    </div>

    <div *ngIf="!loading() && !issues().length" class="cmp-card empty">
      <div class="cmp-empty">
        <h3 class="cmp-empty-title">{{ failed() ? 'Could not load the issues' : (filter() === 'OPEN' && !search() && !source() ? 'Nothing detected' : 'Nothing here') }}</h3>
        <p class="cmp-empty-text">{{ failed() ? 'Try Refresh in a moment.' : 'Errors, failed jobs, Google and assistant failures, crashes and very slow pages appear here by themselves. Issues not seen for 90 days are removed.' }}</p>
      </div>
    </div>

    <crm-pagination [page]="page()" [size]="pageSize" [totalElements]="total()" [totalPages]="totalPages()" (pageChange)="load($event)"></crm-pagination>

    <crm-confirmation-dialog *ngIf="toDelete() as i" title="Delete issue"
      message="Remove this issue and its count? It is recorded again if it happens again." confirmText="Delete" confirmTheme="danger" [loading]="busy()"
      (confirm)="remove(i)" (cancel)="toDelete.set(null)"></crm-confirmation-dialog>
  `,
  styles: [`
    :host { display: block; }
    .tiles { display: grid; grid-template-columns: repeat(3, 1fr); gap: 12px; margin-bottom: 14px; }
    .tile { all: unset; box-sizing: border-box; position: relative; overflow: hidden; display: flex; flex-direction: column; gap: 2px; padding: 14px 16px; cursor: pointer;
      background: var(--c-surface); border: 1px solid var(--c-line); border-radius: var(--c-radius); box-shadow: var(--c-shadow); }
    .tile::before { content: ''; position: absolute; left: 0; top: 0; bottom: 0; width: 4px; background: var(--tone); }
    .tile:focus-visible { outline: 2px solid var(--c-brand-3); outline-offset: 2px; }
    .tile--on { border-color: var(--tone); box-shadow: 0 0 0 3px color-mix(in srgb, var(--tone) 18%, transparent); }
    .t-l { font-size: 11.5px; font-weight: 700; color: var(--c-muted); text-transform: uppercase; letter-spacing: 0.05em; }
    .t-n { font-size: 28px; font-weight: 800; letter-spacing: -0.03em; line-height: 1.2; color: var(--tone); font-variant-numeric: tabular-nums; }
    .t-s { font-size: 12px; color: var(--c-faint); }

    .bar { display: flex; align-items: center; justify-content: space-between; gap: 12px; flex-wrap: wrap; margin-bottom: 14px; }
    .bar-end { display: flex; gap: 8px; flex-wrap: wrap; align-items: center; }
    .seg { display: inline-flex; padding: 3px; border-radius: 99px; background: var(--c-line-2); }
    .seg-btn { border: 0; background: transparent; font: inherit; font-size: 12.5px; font-weight: 700; color: var(--c-muted); padding: 6px 16px; border-radius: 99px; cursor: pointer; }
    .seg-btn.on { background: var(--bg-surface); color: var(--c-brand); box-shadow: var(--shadow-xs); }
    .search, .src { padding: 8px 12px; border: 1px solid var(--c-line); border-radius: 10px; font: inherit; font-size: 13px; background: var(--bg-surface); color: var(--c-ink); }
    .search { width: 280px; max-width: 100%; }
    .search:focus, .src:focus { outline: none; border-color: var(--c-brand-3); box-shadow: 0 0 0 3px var(--c-brand-ring); }

    .list { display: flex; flex-direction: column; gap: 12px; }
    .issue { position: relative; padding: 14px 18px 12px 22px; overflow: hidden; --tone: var(--text-muted); }
    .issue[data-sev='1'] { --tone: var(--info); }
    .issue[data-sev='2'] { --tone: var(--warning); }
    .issue[data-sev='3'] { --tone: var(--danger); }
    .stripe { position: absolute; left: 0; top: 0; bottom: 0; width: 5px; background: var(--tone); }
    .top { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }
    .sev { padding: 3px 10px; border-radius: 99px; font-size: 11.5px; font-weight: 800; color: var(--tone); background: color-mix(in srgb, var(--tone) 14%, transparent); }
    .chip { padding: 3px 10px; border-radius: 10px; font-size: 11.5px; font-weight: 600; background: var(--c-surface-2); border: 1px solid var(--c-line-2); color: var(--c-ink-2); }
    .when { margin-left: auto; color: var(--c-muted); font-size: 12px; }
    .name { margin: 10px 0 0; font-size: 14px; font-weight: 700; line-height: 1.5; color: var(--c-ink); word-break: break-word; }
    .meta { display: flex; gap: 12px; flex-wrap: wrap; align-items: center; margin: 6px 0 0; font-size: 12px; color: var(--c-muted); }
    .meta code { font-size: 11.5px; padding: 2px 8px; border-radius: 6px; background: var(--c-surface-2); color: var(--c-ink-2); word-break: break-all; }
    .why { margin: 10px 0 0; padding: 10px 12px; border-radius: 10px; background: color-mix(in srgb, var(--c-brand-3) 8%, transparent); border: 1px solid color-mix(in srgb, var(--c-brand-3) 25%, transparent); }
    .why-label { font-size: 11px; font-weight: 800; letter-spacing: 0.05em; text-transform: uppercase; color: var(--c-brand); }
    .why p { margin: 4px 0 0; font-size: 13px; line-height: 1.55; color: var(--c-ink); }
    .detail { margin: 10px 0 0; padding: 10px 12px; max-height: 320px; overflow: auto; border-radius: 10px; background: var(--c-surface-2); border: 1px solid var(--c-line-2);
      font-size: 11.5px; line-height: 1.55; white-space: pre-wrap; word-break: break-word; color: var(--c-ink-2); }
    .actions { display: flex; gap: 8px; align-items: center; margin-top: 12px; flex-wrap: wrap; }
    .spacer { flex: 1; }
    .empty { margin-top: 4px; }

    @media (max-width: 700px) {
      .tiles { grid-template-columns: 1fr; }
      .when { margin-left: 0; }
      .search { width: 100%; }
    }
  `]
})
export class SystemIssuesPanelComponent implements OnInit, OnDestroy {
  private api = inject(SystemIssueApiService);
  private toast = inject(ToastService);

  readonly pageSize = 20;
  readonly filters: { key: Filter; label: string }[] = [
    { key: 'OPEN', label: 'Open' },
    { key: 'RESOLVED', label: 'Resolved' },
    { key: 'IGNORED', label: 'Ignored' },
    { key: 'ALL', label: 'All' }
  ];
  readonly sources: { key: IssueSource; label: string }[] = [
    { key: 'SERVER', label: 'Server' },
    { key: 'GOOGLE', label: 'Google (mail, calendar)' },
    { key: 'AI', label: 'Assistant' },
    { key: 'JOB', label: 'Background jobs' },
    { key: 'WEB', label: 'Web app' }
  ];

  summary = signal<IssueSummary | null>(null);
  issues = signal<SystemIssue[]>([]);
  loading = signal(false);
  failed = signal(false);
  filter = signal<Filter>('OPEN');
  source = signal<IssueSource | ''>('');
  search = signal('');
  page = signal(0);
  total = signal(0);
  totalPages = signal(0);
  open = signal<string | null>(null);
  busy = signal(false);
  explaining = signal<string | null>(null);
  toDelete = signal<SystemIssue | null>(null);
  private searchTimer?: ReturnType<typeof setTimeout>;

  ngOnInit(): void {
    this.refresh();
  }

  ngOnDestroy(): void {
    clearTimeout(this.searchTimer);
  }

  trackById(_i: number, issue: SystemIssue): string {
    return issue.id;
  }

  severity(level: number): string {
    return ['Low', 'Medium', 'High', 'Critical'][level] ?? 'Low';
  }

  sourceLabel(source: IssueSource): string {
    return this.sources.find(s => s.key === source)?.label ?? source;
  }

  setFilter(f: Filter): void {
    this.filter.set(f);
    this.load(0);
  }

  setSource(source: IssueSource | ''): void {
    this.source.set(source);
    this.load(0);
  }

  onSearch(value: string): void {
    this.search.set(value);
    clearTimeout(this.searchTimer);
    this.searchTimer = setTimeout(() => this.load(0), 300);
  }

  refresh(): void {
    this.load(this.page());
    this.api.summary().subscribe({ next: res => this.summary.set(res.data), error: () => {} });
  }

  load(page: number): void {
    this.loading.set(true);
    const status = this.filter() === 'ALL' ? '' : (this.filter() as IssueStatus);
    this.api.list({ page, size: this.pageSize, status, source: this.source(), search: this.search() }).subscribe({
      next: res => {
        this.loading.set(false);
        this.failed.set(false);
        // the last card of a later page may have just moved elsewhere
        if (!res.data.content.length && page > 0) { this.load(page - 1); return; }
        this.issues.set(res.data.content);
        this.page.set(res.data.number);
        this.total.set(res.data.totalElements);
        this.totalPages.set(res.data.totalPages);
      },
      error: (err) => {
        this.loading.set(false);
        this.failed.set(true);
        this.issues.set([]);
        this.toast.error(err, 'Could not load the detected issues');
      }
    });
  }

  setStatus(issue: SystemIssue, status: IssueStatus): void {
    this.busy.set(true);
    this.api.setStatus(issue.id, status).subscribe({
      next: () => {
        this.busy.set(false);
        this.toast.success(status === 'RESOLVED' ? 'Marked as resolved' : status === 'IGNORED' ? 'Ignored from now on' : 'Reopened');
        this.refresh();
      },
      error: (err) => {
        this.busy.set(false);
        this.toast.error(err, 'Could not update the issue');
      }
    });
  }

  /** Asks the assistant for a few plain sentences about the issue; they are kept on it. */
  explain(issue: SystemIssue): void {
    this.explaining.set(issue.id);
    this.api.explain(issue.id).subscribe({
      next: res => {
        this.explaining.set(null);
        this.issues.update(list => list.map(x => (x.id === issue.id ? res.data : x)));
      },
      error: (err) => {
        this.explaining.set(null);
        this.toast.error(err, 'Could not explain this issue');
      }
    });
  }

  remove(issue: SystemIssue): void {
    this.busy.set(true);
    this.api.delete(issue.id).subscribe({
      next: () => {
        this.busy.set(false);
        this.toDelete.set(null);
        this.toast.success('Issue deleted');
        this.refresh();
      },
      error: (err) => {
        this.busy.set(false);
        this.toast.error(err, 'Could not delete the issue');
      }
    });
  }

  /** Everything about the issue as text, ready to paste to whoever fixes it. */
  copy(i: SystemIssue): void {
    const text = [
      `${this.severity(i.severity)} issue (${this.sourceLabel(i.source)}): ${i.title}`,
      `Where: ${i.location || '-'}`,
      `Seen ${i.hits} times by ${i.affectedUsers} people, first ${i.firstSeen}, last ${i.lastSeen} (UTC)`,
      i.lastRevision ? `Revision: ${i.lastRevision}` : '',
      i.explanation ? `What probably happened: ${i.explanation}` : '',
      i.detail || ''
    ].filter(Boolean).join('\n');
    navigator.clipboard.writeText(text).then(
      () => this.toast.success('Copied'),
      () => this.toast.error('Could not copy. Open Details and select the text.'));
  }
}
