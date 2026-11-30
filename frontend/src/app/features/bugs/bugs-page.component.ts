import { Component, HostListener, OnDestroy, OnInit, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { Router } from '@angular/router';
import { Bug, BugApiService, BugStatus, BugSummary } from '../../core/services/api/bug-api.service';
import { BugReportUiService } from '../../core/services/bug-report-ui.service';
import { ToastService } from '../../core/services/toast.service';
import { CrmDatePipe } from '../../shared/pipes/crm-date.pipe';
import { PaginationComponent } from '../../shared/components/pagination/pagination.component';
import { ConfirmationDialogComponent } from '../../shared/components/confirmation-dialog/confirmation-dialog.component';
import { AvatarComponent } from '../campaigns/ui/avatar.component';
import { LiveUpdatesService, onLiveChanges } from '../../core/services/live-updates.service';
import { RbacService } from '../../core/auth/rbac.service';
import { SystemIssuesPanelComponent } from './system-issues-panel.component';

type Filter = BugStatus | 'ALL';

/**
 * Reported bugs, for the people who fix them (bug.manage). Each report shows who sent it, from which page, what they
 * wrote and their screenshot, and is marked completed once it is solved.
 */
@Component({
  selector: 'crm-bugs-page',
  standalone: true,
  imports: [CommonModule, CrmDatePipe, PaginationComponent, ConfirmationDialogComponent, AvatarComponent, SystemIssuesPanelComponent],
  styleUrls: ['../campaigns/ui/campaign-theme.css'],
  template: `
    <div class="page">
      <header class="head fade-up">
        <div>
          <h1 class="title">{{ view() === 'auto' ? 'Detected issues' : 'Reported bugs' }}</h1>
          <p class="sub">{{ view() === 'auto' ? 'Problems the system noticed by itself, without anyone reporting them.' : 'What users ran into. Read each one, fix it, then mark it completed.' }}</p>
        </div>
        <button type="button" class="cmp-btn cmp-btn--primary" (click)="ui.open()">
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"><path d="M12 5v14M5 12h14"/></svg>
          Report a bug
        </button>
      </header>

      <div class="seg views" role="tablist" aria-label="Kind of bugs" *ngIf="rbac.isSuperAdmin()">
        <button type="button" role="tab" class="seg-btn" [class.on]="view() === 'reported'" [attr.aria-selected]="view() === 'reported'" (click)="view.set('reported')" id="bugs-reported">Reported by users</button>
        <button type="button" role="tab" class="seg-btn" [class.on]="view() === 'auto'" [attr.aria-selected]="view() === 'auto'" (click)="view.set('auto')" id="bugs-auto">Auto-detected</button>
      </div>

      <crm-system-issues-panel *ngIf="view() === 'auto' && rbac.isSuperAdmin()" />

      <ng-container *ngIf="view() === 'reported'">
      <section class="tiles fade-up" style="--i: 1">
        <button type="button" class="tile cmp-card" [class.tile--on]="filter() === 'OPEN'" style="--tone: var(--warning)" (click)="setFilter('OPEN')">
          <span class="t-l">Open</span><span class="t-n">{{ summary()?.open ?? '–' }}</span><span class="t-s">waiting for a fix</span>
        </button>
        <button type="button" class="tile cmp-card" [class.tile--on]="filter() === 'COMPLETED'" style="--tone: var(--brand-text)" (click)="setFilter('COMPLETED')">
          <span class="t-l">Completed</span><span class="t-n">{{ summary()?.completed ?? '–' }}</span><span class="t-s">solved</span>
        </button>
        <button type="button" class="tile cmp-card" [class.tile--on]="filter() === 'ALL'" style="--tone: var(--text-muted)" (click)="setFilter('ALL')">
          <span class="t-l">All reports</span><span class="t-n">{{ summary()?.total ?? '–' }}</span><span class="t-s">ever reported</span>
        </button>
      </section>

      <div class="bar fade-up" style="--i: 2">
        <div class="seg" role="tablist" aria-label="Filter bugs">
          <button *ngFor="let f of filters" type="button" role="tab" class="seg-btn" [class.on]="filter() === f.key"
                  [attr.aria-selected]="filter() === f.key" (click)="setFilter(f.key)">{{ f.label }}</button>
        </div>
        <input class="search" type="search" placeholder="Search description, person or page" [value]="search()" (input)="onSearch($any($event.target).value)" />
      </div>

      <div *ngIf="loading() && !bugs().length" class="list">
        <div *ngFor="let n of [1, 2, 3]" class="cmp-card bug" aria-hidden="true"><div class="cmp-skeleton" style="height: 14px; width: 40%"></div><div class="cmp-skeleton" style="height: 12px; width: 85%; margin-top: 14px"></div></div>
      </div>

      <div class="list" *ngIf="bugs().length">
        <article *ngFor="let b of bugs(); let i = index; trackBy: trackById" class="cmp-card bug fade-up" [style.--i]="i" [attr.data-status]="b.status">
          <span class="stripe"></span>
          <div class="bug-top">
            <span class="pill" [class.pill--done]="b.status === 'COMPLETED'">
              <i></i>{{ b.status === 'COMPLETED' ? 'Completed' : 'Open' }}
            </span>
            <span class="who">
              <cmp-avatar [name]="b.reporterName" [size]="24" />
              <span class="who-t"><b>{{ b.reporterName || 'Unknown user' }}</b><small>{{ b.reporterEmail }}</small></span>
            </span>
            <span class="when">{{ b.createdAt | crmDate:'datetime' }}</span>
          </div>

          <p class="desc">{{ b.description }}</p>

          <div class="facts">
            <button *ngIf="b.pageUrl" type="button" class="fact fact--link" (click)="openPage(b.pageUrl)" [title]="'Open ' + b.pageUrl">
              <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M10 13a5 5 0 0 0 7.5.5l3-3a5 5 0 0 0-7-7l-1.7 1.7"/><path d="M14 11a5 5 0 0 0-7.5-.5l-3 3a5 5 0 0 0 7 7l1.7-1.7"/></svg>
              {{ b.pageUrl }}
            </button>
            <button *ngIf="b.hasScreenshot" type="button" class="fact fact--link" (click)="viewScreenshot(b)" [disabled]="shotLoading() === b.id">
              <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="3" width="18" height="18" rx="3"/><circle cx="9" cy="9" r="1.6"/><path d="m21 15-5-5L5 21"/></svg>
              {{ shotLoading() === b.id ? 'Loading…' : 'View screenshot' }}
            </button>
            <span class="fact" *ngIf="browser(b.userAgent) as ua" [title]="b.userAgent || ''">{{ ua }}</span>
          </div>

          <div class="resolved" *ngIf="b.status === 'COMPLETED'">
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"><path d="M20 6 9 17l-5-5"/></svg>
            <span>Completed by <b>{{ b.resolvedByName || 'a developer' }}</b> on {{ b.resolvedAt | crmDate:'datetime' }}<ng-container *ngIf="b.resolutionNote"> · {{ b.resolutionNote }}</ng-container></span>
          </div>

          <div class="note" *ngIf="completing() === b.id">
            <textarea rows="2" maxlength="1000" placeholder="Optional note, for example what was changed or which release fixes it" [value]="note()"
                      (input)="note.set($any($event.target).value)"></textarea>
            <div class="note-actions">
              <button type="button" class="cmp-btn cmp-btn--sm" (click)="completing.set(null)">Cancel</button>
              <button type="button" class="cmp-btn cmp-btn--primary cmp-btn--sm" [disabled]="busy()" (click)="setStatus(b, 'COMPLETED', note())">Mark completed</button>
            </div>
          </div>

          <div class="actions" *ngIf="completing() !== b.id">
            <button *ngIf="b.status === 'OPEN'" type="button" class="cmp-btn cmp-btn--primary cmp-btn--sm" (click)="startCompleting(b)">
              <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"><path d="M20 6 9 17l-5-5"/></svg>
              Mark completed
            </button>
            <button *ngIf="b.status === 'COMPLETED'" type="button" class="cmp-btn cmp-btn--sm" [disabled]="busy()" (click)="setStatus(b, 'OPEN')">Reopen</button>
            <button type="button" class="cmp-btn cmp-btn--ghost cmp-btn--danger cmp-btn--sm" (click)="toDelete.set(b)">Delete</button>
          </div>
        </article>
      </div>

      <div *ngIf="!loading() && !bugs().length" class="cmp-card empty">
        <div class="cmp-empty">
          <h3 class="cmp-empty-title">{{ search() ? 'No reports match your search' : (filter() === 'OPEN' ? 'No open bugs' : 'Nothing here yet') }}</h3>
          <p class="cmp-empty-text">{{ filter() === 'OPEN' && !search() ? 'Everything reported has been completed.' : 'Reports appear here when someone uses Report a bug.' }}</p>
        </div>
      </div>

      <crm-pagination [page]="page()" [size]="pageSize" [totalElements]="total()" [totalPages]="totalPages()" (pageChange)="load($event)"></crm-pagination>
      </ng-container>
    </div>

    <div class="lightbox" *ngIf="shot() as s" (click)="closeShot()" role="dialog" aria-modal="true" aria-label="Screenshot">
      <button type="button" class="lb-x" (click)="closeShot()" aria-label="Close">✕</button>
      <img [src]="s" alt="Screenshot attached to the bug report" (click)="$event.stopPropagation()" />
    </div>

    <crm-confirmation-dialog *ngIf="toDelete() as b" title="Delete bug report"
      message="Delete this report and its screenshot? This cannot be undone." confirmText="Delete" confirmTheme="danger" [loading]="busy()"
      (confirm)="remove(b)" (cancel)="toDelete.set(null)"></crm-confirmation-dialog>
  `,
  styles: [`
    /* Drawn at 80% like the Campaigns and Contracts pages, so every page shares one scale. */
    .page { padding: 4px 4px 32px; max-width: 1375px; zoom: 0.8; }
    .head { display: flex; align-items: flex-start; justify-content: space-between; gap: 16px; flex-wrap: wrap; margin: 4px 0 16px; }
    .title { margin: 0; font-size: 24px; font-weight: 800; letter-spacing: -0.025em; }
    .sub { margin: 4px 0 0; color: var(--c-muted); font-size: 13.5px; }

    .views { margin-bottom: 14px; }
    .tiles { display: grid; grid-template-columns: repeat(3, 1fr); gap: 12px; margin-bottom: 14px; }
    .tile { all: unset; box-sizing: border-box; position: relative; overflow: hidden; display: flex; flex-direction: column; gap: 2px; padding: 14px 16px; cursor: pointer;
      background: var(--c-surface); border: 1px solid var(--c-line); border-radius: var(--c-radius); box-shadow: var(--c-shadow);
      transition: transform 0.25s var(--c-ease), box-shadow 0.25s var(--c-ease), border-color 0.2s; }
    .tile::before { content: ''; position: absolute; left: 0; top: 0; bottom: 0; width: 4px; background: var(--tone); opacity: 0.85; }
    .tile:hover { transform: translateY(-2px); box-shadow: var(--c-shadow-hover); }
    .tile:focus-visible { outline: 2px solid var(--c-brand-3); outline-offset: 2px; }
    .tile--on { border-color: var(--tone); box-shadow: 0 0 0 3px color-mix(in srgb, var(--tone) 18%, transparent); }
    .t-l { font-size: 11.5px; font-weight: 700; color: var(--c-muted); text-transform: uppercase; letter-spacing: 0.05em; }
    .t-n { font-size: 28px; font-weight: 800; letter-spacing: -0.03em; line-height: 1.2; color: var(--tone); font-variant-numeric: tabular-nums; }
    .t-s { font-size: 12px; color: var(--c-faint); }

    .bar { display: flex; align-items: center; justify-content: space-between; gap: 12px; flex-wrap: wrap; margin-bottom: 14px; }
    .seg { display: inline-flex; padding: 3px; border-radius: 99px; background: var(--c-line-2); }
    .seg-btn { border: 0; background: transparent; font: inherit; font-size: 12.5px; font-weight: 700; color: var(--c-muted); padding: 6px 16px; border-radius: 99px; cursor: pointer; transition: all 0.2s var(--c-ease); }
    .seg-btn.on { background: var(--bg-surface); color: var(--c-brand); box-shadow: 0 1px 3px rgba(10, 14, 35, 0.15); }
    .search { width: 100%; max-width: 340px; padding: 8px 12px; border: 1px solid var(--c-line); border-radius: 10px; font: inherit; font-size: 13px; background: var(--bg-surface); }
    .search:focus { outline: none; border-color: var(--c-brand-3); box-shadow: 0 0 0 3px var(--c-brand-ring); }

    .list { display: flex; flex-direction: column; gap: 12px; }
    .bug { position: relative; padding: 16px 18px 14px 22px; overflow: hidden; }
    .stripe { position: absolute; left: 0; top: 0; bottom: 0; width: 5px; background: var(--c-wait); }
    .bug[data-status='COMPLETED'] .stripe { background: var(--c-send); }
    .bug-top { display: flex; align-items: center; gap: 14px; flex-wrap: wrap; }
    .pill { display: inline-flex; align-items: center; gap: 6px; padding: 3px 10px; border-radius: 99px; font-size: 11.5px; font-weight: 800; background: var(--c-wait-soft); color: var(--c-wait); }
    .pill i { width: 6px; height: 6px; border-radius: 50%; background: currentColor; }
    .pill--done { background: var(--c-send-soft); color: var(--c-send); }
    .who { display: inline-flex; align-items: center; gap: 8px; min-width: 0; }
    .who-t { display: flex; flex-direction: column; line-height: 1.2; min-width: 0; }
    .who-t b { font-size: 13px; }
    .who-t small { color: var(--c-muted); font-size: 11.5px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
    .when { margin-left: auto; color: var(--c-muted); font-size: 12px; }
    .desc { margin: 12px 0 0; font-size: 14px; line-height: 1.55; white-space: pre-wrap; word-break: break-word; color: var(--c-ink); }
    .facts { display: flex; gap: 8px; flex-wrap: wrap; margin-top: 12px; }
    .fact { display: inline-flex; align-items: center; gap: 6px; padding: 4px 10px; border-radius: 10px; background: var(--c-surface-2); border: 1px solid var(--c-line-2); font: inherit; font-size: 12px; color: var(--c-ink-2); max-width: 100%; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
    .fact--link { cursor: pointer; color: var(--c-brand); font-weight: 600; transition: background 0.15s; }
    .fact--link:hover:not(:disabled) { background: var(--c-brand-soft); }
    .resolved { display: flex; align-items: flex-start; gap: 8px; margin-top: 12px; padding: 9px 12px; border-radius: 10px; background: var(--c-send-soft); color: var(--brand-text); font-size: 12.5px; }
    .resolved svg { flex-shrink: 0; margin-top: 2px; }
    .note { margin-top: 12px; }
    .note textarea { width: 100%; box-sizing: border-box; padding: 9px 12px; border: 1px solid var(--c-line); border-radius: 10px; font: inherit; font-size: 13px; resize: vertical; }
    .note textarea:focus { outline: none; border-color: var(--c-brand-3); box-shadow: 0 0 0 3px var(--c-brand-ring); }
    .note-actions, .actions { display: flex; gap: 8px; justify-content: flex-end; margin-top: 12px; }
    .empty { margin-top: 4px; }

    .lightbox { position: fixed; inset: 0; z-index: 3100; display: flex; align-items: center; justify-content: center; padding: 28px; background: var(--bg-overlay); animation: cmpFade 0.2s both; }
    .lightbox img { max-width: 100%; max-height: 100%; border-radius: 12px; background: var(--bg-surface); box-shadow: 0 30px 80px rgba(0, 0, 0, 0.5); }
    .lb-x { position: absolute; top: 18px; right: 22px; width: 38px; height: 38px; border-radius: 50%; border: 0; background: color-mix(in srgb, var(--bg-surface) 16%, transparent); color: var(--text-on-primary); font-size: 16px; cursor: pointer; }
    .lb-x:hover { background: color-mix(in srgb, var(--bg-surface) 28%, transparent); }

    @media (max-width: 700px) {
      .tiles { grid-template-columns: 1fr; }
      .when { margin-left: 0; }
    }
  `]
})
export class BugsPageComponent implements OnInit, OnDestroy {
  private api = inject(BugApiService);
  private router = inject(Router);
  private toast = inject(ToastService);
  readonly ui = inject(BugReportUiService);
  readonly rbac = inject(RbacService);

  /** "Auto-detected" exists for Super Admins only. */
  view = signal<'reported' | 'auto'>('reported');

  readonly pageSize = 20;
  readonly filters: { key: Filter; label: string }[] = [
    { key: 'OPEN', label: 'Open' },
    { key: 'COMPLETED', label: 'Completed' },
    { key: 'ALL', label: 'All' }
  ];

  summary = signal<BugSummary | null>(null);
  bugs = signal<Bug[]>([]);
  loading = signal(false);
  filter = signal<Filter>('OPEN');
  search = signal('');
  page = signal(0);
  total = signal(0);
  totalPages = signal(0);

  completing = signal<string | null>(null);
  note = signal('');
  busy = signal(false);
  toDelete = signal<Bug | null>(null);

  shot = signal<string | null>(null);
  shotLoading = signal<string | null>(null);
  private shotUrls = new Map<string, string>();
  private searchTimer?: ReturnType<typeof setTimeout>;

  private live = inject(LiveUpdatesService);

  constructor() {
    // New reports and status changes from others.
    onLiveChanges(this.live.watch(c => c.type === 'BUG'), () => { this.load(this.page(), true); this.loadSummary(); });
  }

  ngOnInit(): void {
    this.load(0);
    this.loadSummary();
  }

  ngOnDestroy(): void {
    clearTimeout(this.searchTimer);
    this.shotUrls.forEach(url => URL.revokeObjectURL(url));
  }

  trackById(_i: number, b: Bug): string {
    return b.id;
  }

  setFilter(f: Filter): void {
    this.filter.set(f);
    this.completing.set(null);
    this.load(0);
  }

  onSearch(value: string): void {
    this.search.set(value);
    clearTimeout(this.searchTimer);
    this.searchTimer = setTimeout(() => this.load(0), 300);
  }

  /** @param quiet live update: keep the list on screen while reloading */
  load(page: number, quiet = false): void {
    if (!quiet) this.loading.set(true);
    this.api.list({ page, size: this.pageSize, status: this.filter() === 'ALL' ? '' : (this.filter() as BugStatus), search: this.search() }).subscribe({
      next: res => {
        this.bugs.set(res.data.content);
        this.page.set(res.data.number);
        this.total.set(res.data.totalElements);
        this.totalPages.set(res.data.totalPages);
        this.loading.set(false);
      },
      error: (err) => {
        this.loading.set(false);
        this.toast.error(err, 'Could not load the bug reports');
      }
    });
  }

  private loadSummary(): void {
    this.api.summary().subscribe({
      next: res => {
        this.summary.set(res.data);
        this.ui.openCount.set(res.data.open);
      },
      error: () => {}
    });
  }

  startCompleting(b: Bug): void {
    this.note.set('');
    this.completing.set(b.id);
  }

  setStatus(b: Bug, status: BugStatus, note?: string): void {
    this.busy.set(true);
    this.api.setStatus(b.id, status, note).subscribe({
      next: () => {
        this.busy.set(false);
        this.completing.set(null);
        this.toast.success(status === 'COMPLETED' ? 'Marked as completed' : 'Reopened');
        this.load(this.page());
        this.loadSummary();
      },
      error: (err) => {
        this.busy.set(false);
        this.toast.error(err, 'Could not update the report');
      }
    });
  }

  remove(b: Bug): void {
    this.busy.set(true);
    this.api.delete(b.id).subscribe({
      next: () => {
        this.busy.set(false);
        this.toDelete.set(null);
        this.toast.success('Report deleted');
        this.load(this.page());
        this.loadSummary();
      },
      error: (err) => {
        this.busy.set(false);
        this.toast.error(err, 'Could not delete the report');
      }
    });
  }

  openPage(url: string): void {
    this.router.navigateByUrl(url).catch(() => this.toast.info('That page is not available any more'));
  }

  viewScreenshot(b: Bug): void {
    const cached = this.shotUrls.get(b.id);
    if (cached) {
      this.shot.set(cached);
      return;
    }
    this.shotLoading.set(b.id);
    this.api.screenshot(b.id).subscribe({
      next: blob => {
        const url = URL.createObjectURL(blob);
        this.shotUrls.set(b.id, url);
        this.shotLoading.set(null);
        this.shot.set(url);
      },
      error: (err) => {
        this.shotLoading.set(null);
        this.toast.error(err, 'Could not load the screenshot');
      }
    });
  }

  @HostListener('document:keydown.escape')
  closeShot(): void {
    this.shot.set(null);
  }

  /** A short "Chrome on Windows" from the stored user agent. */
  browser(ua: string | null): string {
    if (!ua) return '';
    const b = /Edg\//.test(ua) ? 'Edge' : /OPR\//.test(ua) ? 'Opera' : /Chrome\//.test(ua) ? 'Chrome' : /Firefox\//.test(ua) ? 'Firefox' : /Safari\//.test(ua) ? 'Safari' : '';
    const os = /Windows/.test(ua) ? 'Windows' : /Android/.test(ua) ? 'Android' : /iPhone|iPad/.test(ua) ? 'iOS' : /Mac OS X/.test(ua) ? 'macOS' : /Linux/.test(ua) ? 'Linux' : '';
    return [b, os].filter(Boolean).join(' on ');
  }
}
