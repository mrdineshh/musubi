import { Component, OnInit, computed, effect, inject, signal, untracked } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { ExtensionAccessDto, UserApiService } from '../../core/services/api/user-api.service';
import { ToastService } from '../../core/services/toast.service';
import { UserAvatarComponent } from '../../shared/components/user-avatar/user-avatar.component';
import { PaginationComponent } from '../../shared/components/pagination/pagination.component';

type Filter = 'all' | 'on' | 'off';

/**
 * Admin > Extension access: choose who sees the Musubi browser extension in Gmail and Google Calendar.
 * The switch is enforced by the server (permission extension.use), so it takes effect without anyone updating or
 * reinstalling anything: a person who is switched on sees the panel within a few minutes; switched off, it disappears.
 *
 * Layout: the page itself never scrolls. Only the list of people scrolls, 10 to a page, with search and a filter.
 */
@Component({
  selector: 'crm-admin-extension-access-page',
  standalone: true,
  imports: [CommonModule, FormsModule, UserAvatarComponent, PaginationComponent],
  template: `
    <div class="ea">
      <div class="page-header-row">
        <div>
          <div class="breadcrumbs">
            <span class="breadcrumb-root">Administration</span>
            <span class="breadcrumb-sep">/</span>
            <span class="breadcrumb-current">Extension access</span>
          </div>
          <h1 class="page-title">Extension access</h1>
          <p class="page-subtitle">
            Choose who sees the Musubi extension in Gmail and Google Calendar. Everyone else sees nothing, even if it is installed.
            Changes take effect within a few minutes.
          </p>
        </div>
      </div>

      <div class="stats-strip" *ngIf="!loading()">
        <div class="stat-pill-card">
          <span class="stat-pill-value">{{ rows().length }}</span>
          <span class="stat-pill-label">People</span>
        </div>
        <div class="stat-pill-card">
          <span class="stat-pill-value stat-pill-value--on">{{ enabledCount() }}</span>
          <span class="stat-pill-label">Have the extension</span>
        </div>
        <div class="stat-pill-card">
          <span class="stat-pill-value">{{ rows().length - enabledCount() }}</span>
          <span class="stat-pill-label">Do not</span>
        </div>
      </div>

      <div class="toolbar-card">
        <div class="toolbar-flex">
          <div class="search-wrap">
            <svg class="search-icon" width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
              <circle cx="11" cy="11" r="8"></circle><line x1="21" y1="21" x2="16.65" y2="16.65"></line>
            </svg>
            <input type="text" class="crm-form-input search-field" placeholder="Search by name, email or role..."
                   [ngModel]="search()" (ngModelChange)="search.set($event)" aria-label="Search people" />
            <button *ngIf="search()" type="button" class="search-clear-btn" (click)="search.set('')" title="Clear search">✕</button>
          </div>

          <div class="seg" role="group" aria-label="Show">
            <button type="button" [class.on]="filter() === 'all'" (click)="filter.set('all')">All</button>
            <button type="button" [class.on]="filter() === 'on'" (click)="filter.set('on')">Has it</button>
            <button type="button" [class.on]="filter() === 'off'" (click)="filter.set('off')">Does not</button>
          </div>

          <div class="bulk">
            <button type="button" class="btn btn-secondary btn-sm" [disabled]="bulkBusy() || !bulkTargets(false).length"
                    (click)="setMany(true)">Switch on all {{ bulkTargets(false).length }} matching</button>
            <button type="button" class="btn btn-secondary btn-sm" [disabled]="bulkBusy() || !bulkTargets(true).length"
                    (click)="setMany(false)">Switch off all {{ bulkTargets(true).length }} matching</button>
          </div>
        </div>
      </div>

      <div class="table-card">
        <div class="table-scroll">
          <div class="state-row" *ngIf="loading()">Loading people...</div>
          <div class="state-row" *ngIf="!loading() && !filtered().length">No one matches.</div>

          <table class="ea-table" *ngIf="!loading() && filtered().length">
            <thead>
              <tr>
                <th>Person</th>
                <th class="col-role">Role</th>
                <th class="col-state">Extension</th>
              </tr>
            </thead>
            <tbody>
              <tr *ngFor="let u of paged(); trackBy: track" class="row">
                <td>
                  <div class="user-cell">
                    <crm-user-avatar [name]="u.name" [email]="u.email" [picture]="u.profilePicture" [size]="26"></crm-user-avatar>
                    <div class="user-info-text">
                      <span class="user-name">{{ u.name || u.email }}</span>
                      <span class="user-email">{{ u.email }}</span>
                    </div>
                  </div>
                </td>
                <td class="col-role"><span class="role-text">{{ roleLabel(u.roleName) }}</span></td>
                <td class="col-state">
                  <div class="state-cell">
                    <span class="status" [class.status--on]="u.enabled">{{ u.locked ? 'Always on' : (u.enabled ? 'On' : 'Off') }}</span>
                    <label class="switch" [class.locked]="u.locked"
                           [title]="u.locked ? 'Super Admins always have the extension' : (u.enabled ? 'Switch off' : 'Switch on')">
                      <input type="checkbox" [checked]="u.enabled" [disabled]="u.locked || busy().has(u.id)"
                             (change)="set(u, $any($event.target).checked)" [attr.aria-label]="'Extension for ' + (u.name || u.email)" />
                      <span class="slider"></span>
                    </label>
                  </div>
                </td>
              </tr>
            </tbody>
          </table>
        </div>

        <div class="table-foot" *ngIf="!loading() && filtered().length">
          <crm-pagination [page]="page()" [size]="PAGE_SIZE" [totalElements]="filtered().length" [totalPages]="totalPages()"
                          (pageChange)="page.set($event)"></crm-pagination>
        </div>
      </div>
    </div>
  `,
  styles: [`
    /* The page is a fixed frame: header, summary and toolbar stay put; only the list of people scrolls. */
    :host { display: flex; flex-direction: column; flex: 1; min-height: 0; }
    .ea {
      display: flex; flex-direction: column; flex: 1; min-height: 0;
      width: 100%; max-width: 1100px; margin: 0 auto; padding: 4px 2px 0;
    }

    .page-header-row { display: flex; align-items: flex-start; justify-content: space-between; gap: 12px; margin-bottom: 12px; flex: none; }
    .breadcrumbs { display: flex; align-items: center; gap: 5px; font-size: 10px; color: var(--text-muted); margin-bottom: 3px; }
    .breadcrumb-root { color: var(--text-secondary); font-weight: 500; }
    .breadcrumb-sep { color: var(--text-muted); }
    .breadcrumb-current { font-weight: 600; color: var(--brand-text); }
    .page-title { font-size: 21px; font-weight: 800; color: var(--text-primary); margin: 0 0 2px; letter-spacing: -0.025em; line-height: 1.15; }
    .page-subtitle { font-size: 10.5px; color: var(--text-muted); margin: 0; line-height: 1.4; max-width: 640px; }

    .stats-strip { display: flex; align-items: center; gap: 8px; margin-bottom: 12px; flex: none; overflow-x: auto; padding-bottom: 2px; }
    .stat-pill-card {
      background: var(--bg-surface); border: 1px solid var(--border); border-radius: var(--radius-lg, 11px);
      padding: 9px 14px; display: flex; flex-direction: column; align-items: flex-start; min-width: 110px;
      box-shadow: var(--shadow-sm);
    }
    .stat-pill-value { font-size: 19px; font-weight: 800; color: var(--text-primary); line-height: 1.2; letter-spacing: -0.02em; }
    .stat-pill-value--on { color: var(--success); }
    .stat-pill-label { font-size: 9px; font-weight: 600; color: var(--text-muted); margin-top: 2px; }

    .toolbar-card {
      background: var(--bg-surface); border: 1px solid var(--border); border-radius: var(--radius-lg, 11px);
      padding: 8px 12px; margin-bottom: 12px; box-shadow: var(--shadow-xs); flex: none;
    }
    .toolbar-flex { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }
    .search-wrap { flex: 1; min-width: 220px; position: relative; }
    .search-icon { position: absolute; left: 9px; top: 50%; transform: translateY(-50%); color: var(--text-muted); pointer-events: none; }
    .search-field { padding-left: 28px; padding-right: 24px; font-size: 10.5px; height: 28px; }
    .search-clear-btn {
      position: absolute; right: 7px; top: 50%; transform: translateY(-50%); background: transparent; border: none;
      color: var(--text-muted); font-size: 11px; cursor: pointer; padding: 2px;
    }
    .search-clear-btn:hover { color: var(--text-primary); }

    .seg { display: inline-flex; height: 28px; border: 1px solid var(--border); border-radius: 8px; overflow: hidden; background: var(--bg-surface); }
    .seg button {
      border: 0; background: transparent; color: var(--text-secondary); padding: 0 12px; font-size: 10px; font-weight: 600;
      cursor: pointer; transition: background-color var(--transition), color var(--transition);
    }
    .seg button + button { border-left: 1px solid var(--border); }
    .seg button:hover { background: var(--bg-surface-hover); }
    .seg button.on { background: var(--primary-subtle); color: var(--brand-text); }
    .bulk { display: flex; gap: 6px; flex-wrap: wrap; }

    /* The list: takes the rest of the height; its own scrollbar, header row stays in view. */
    .table-card {
      flex: 1; min-height: 0; display: flex; flex-direction: column; margin-bottom: 8px;
      background: var(--bg-surface); border: 1px solid var(--border); border-radius: var(--radius-lg, 11px);
      box-shadow: var(--shadow-sm); overflow: hidden;
    }
    .table-scroll { flex: 1; min-height: 0; overflow-y: auto; overflow-x: auto; }
    .ea-table { width: 100%; border-collapse: collapse; text-align: left; }
    .ea-table th {
      position: sticky; top: 0; z-index: 1; background-color: var(--bg-surface-subtle); padding: 6px 12px;
      font-size: 8.5px; font-weight: 700; color: var(--text-secondary); text-transform: uppercase; letter-spacing: 0.05em;
      border-bottom: 1px solid var(--border); user-select: none;
    }
    .ea-table td { padding: 7px 12px; border-bottom: 1px solid var(--border-light); font-size: 10px; color: var(--text-primary); vertical-align: middle; }
    .ea-table tbody tr { transition: background-color var(--transition); }
    .ea-table tbody tr:hover { background-color: var(--bg-surface-hover); }
    .ea-table tbody tr:last-child td { border-bottom: none; }
    .col-role { width: 190px; }
    .col-state { width: 170px; text-align: right; }
    .ea-table th.col-state { text-align: right; }

    .user-cell { display: flex; align-items: center; gap: 8px; }
    .user-info-text { display: flex; flex-direction: column; gap: 1px; min-width: 0; }
    .user-name { font-weight: 600; font-size: 10.5px; color: var(--text-primary); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
    .user-email { font-size: 9.5px; color: var(--text-muted); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
    .role-text { font-size: 10px; color: var(--text-secondary); }

    .state-cell { display: inline-flex; align-items: center; justify-content: flex-end; gap: 10px; }
    .status {
      font-size: 8.5px; font-weight: 700; letter-spacing: 0.02em; text-transform: uppercase; padding: 1px 7px; border-radius: 999px;
      background: var(--bg-surface-subtle); color: var(--text-muted); border: 1px solid var(--border);
    }
    .status--on { background: var(--success-bg); color: var(--success); border-color: var(--success-border); }

    .switch { position: relative; display: inline-block; width: 32px; height: 18px; flex: none; }
    .switch input { opacity: 0; width: 0; height: 0; position: absolute; }
    .slider { position: absolute; inset: 0; border-radius: 999px; background: var(--border-dark); cursor: pointer; transition: background-color var(--transition); }
    .slider::before {
      content: ''; position: absolute; width: 14px; height: 14px; left: 2px; top: 2px; border-radius: 50%;
      background: #fff; box-shadow: 0 1px 2px rgba(0, 0, 0, 0.3); transition: transform var(--transition);
    }
    .switch input:checked + .slider { background: var(--primary); }
    .switch input:checked + .slider::before { transform: translateX(14px); }
    .switch input:focus-visible + .slider { outline: 2px solid var(--ring-focus, var(--primary)); outline-offset: 2px; }
    .switch.locked .slider, .switch input:disabled + .slider { opacity: 0.55; cursor: not-allowed; }

    .state-row { padding: 28px; text-align: center; color: var(--text-muted); font-size: 11px; }
    .table-foot { flex: none; padding: 2px 12px 7px; border-top: 1px solid var(--border-light); }
    .table-foot crm-pagination { display: block; }

    @media (max-width: 640px) { .col-role { display: none; } .bulk { width: 100%; } }
  `]
})
export class AdminExtensionAccessPageComponent implements OnInit {
  private api = inject(UserApiService);
  private toast = inject(ToastService);

  readonly PAGE_SIZE = 10;

  rows = signal<ExtensionAccessDto[]>([]);
  loading = signal(true);
  search = signal('');
  filter = signal<Filter>('all');
  page = signal(0);
  busy = signal<Set<string>>(new Set());
  bulkBusy = signal(false);

  enabledCount = computed(() => this.rows().filter(r => r.enabled).length);

  /** Everyone matching the search and filter (all pages). */
  filtered = computed(() => {
    const q = this.search().trim().toLowerCase();
    const f = this.filter();
    return this.rows().filter(r =>
      (f === 'all' || (f === 'on') === r.enabled) &&
      (!q || `${r.name} ${r.email} ${this.roleLabel(r.roleName)}`.toLowerCase().includes(q)));
  });

  totalPages = computed(() => Math.ceil(this.filtered().length / this.PAGE_SIZE));

  /** The 10 shown now. */
  paged = computed(() => {
    const start = this.page() * this.PAGE_SIZE;
    return this.filtered().slice(start, start + this.PAGE_SIZE);
  });

  constructor() {
    // A new search or filter starts again at the first page; a shrinking list never leaves you on an empty page.
    effect(() => {
      this.search(); this.filter();
      untracked(() => this.page.set(0));
    });
    effect(() => {
      const last = Math.max(0, this.totalPages() - 1);
      if (this.page() > last) untracked(() => this.page.set(last));
    });
  }

  ngOnInit(): void {
    this.api.adminExtensionAccess().subscribe({
      next: res => { this.rows.set(res.data); this.loading.set(false); },
      error: err => { this.loading.set(false); this.toast.error(err, 'Could not load the list'); }
    });
  }

  track = (_: number, r: ExtensionAccessDto) => r.id;

  roleLabel(role: string | null): string {
    return role ? role.replace(/_/g, ' ').toLowerCase().replace(/\b\w/g, c => c.toUpperCase()) : 'No role';
  }

  /** Everyone matching the search and filter that the bulk button would change (Super Admins never). */
  bulkTargets(currentlyEnabled: boolean): ExtensionAccessDto[] {
    return this.filtered().filter(r => !r.locked && r.enabled === currentlyEnabled);
  }

  private replace(updated: ExtensionAccessDto): void {
    this.rows.update(list => list.map(r => (r.id === updated.id ? updated : r)));
  }

  set(user: ExtensionAccessDto, enabled: boolean): void {
    this.busy.update(s => new Set(s).add(user.id));
    this.api.adminSetExtensionAccess(user.id, enabled).subscribe({
      next: res => {
        this.replace(res.data);
        this.busy.update(s => { const n = new Set(s); n.delete(user.id); return n; });
      },
      error: err => {
        this.busy.update(s => { const n = new Set(s); n.delete(user.id); return n; });
        this.replace({ ...user }); // put the switch back
        this.toast.error(err, 'Could not change it');
      }
    });
  }

  setMany(enabled: boolean): void {
    const targets = this.bulkTargets(!enabled);
    if (!targets.length) return;
    this.bulkBusy.set(true);
    let pending = targets.length;
    let failed = 0;
    for (const u of targets) {
      this.api.adminSetExtensionAccess(u.id, enabled).subscribe({
        next: res => this.replace(res.data),
        error: () => { failed++; },
        complete: () => {
          if (--pending === 0) {
            this.bulkBusy.set(false);
            if (failed) this.toast.error(`${failed} could not be changed.`);
            else this.toast.success(`Extension switched ${enabled ? 'on' : 'off'} for ${targets.length} people.`);
          }
        }
      });
    }
  }
}
