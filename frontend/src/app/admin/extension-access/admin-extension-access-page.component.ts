import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { ExtensionAccessDto, UserApiService } from '../../core/services/api/user-api.service';
import { ToastService } from '../../core/services/toast.service';
import { UserAvatarComponent } from '../../shared/components/user-avatar/user-avatar.component';

type Filter = 'all' | 'on' | 'off';

/**
 * Admin > Extension access: choose who sees the Musubi browser extension in Gmail and Google Calendar.
 * The switch is enforced by the server (permission extension.use), so it takes effect without anyone updating or
 * reinstalling anything: a person who is switched on sees the panel within a few minutes; switched off, it disappears.
 */
@Component({
  selector: 'crm-admin-extension-access-page',
  standalone: true,
  imports: [CommonModule, FormsModule, UserAvatarComponent],
  template: `
    <div class="ea-page">
      <div class="ea-head">
        <div>
          <div class="ea-crumbs">Administration › Extension access</div>
          <h1 class="ea-title">Extension access</h1>
          <p class="ea-sub">
            Choose who sees the Musubi extension in Gmail and Google Calendar. Everyone else does not see it at all, even if it
            is installed on their computer. Changes take effect within a few minutes, with nothing to update.
          </p>
        </div>
        <div class="ea-count" *ngIf="!loading()">
          <strong>{{ enabledCount() }}</strong> of {{ rows().length }} people have it
        </div>
      </div>

      <div class="ea-tools">
        <input type="search" class="crm-form-input ea-search" placeholder="Search by name, email or role"
               [ngModel]="search()" (ngModelChange)="search.set($event)" aria-label="Search people" />
        <div class="ea-filter" role="group" aria-label="Filter">
          <button type="button" [class.on]="filter() === 'all'" (click)="filter.set('all')">All</button>
          <button type="button" [class.on]="filter() === 'on'" (click)="filter.set('on')">Has it</button>
          <button type="button" [class.on]="filter() === 'off'" (click)="filter.set('off')">Does not</button>
        </div>
        <div class="ea-bulk">
          <button type="button" class="crm-btn crm-btn-secondary" [disabled]="bulkBusy() || !bulkTargets(false).length"
                  (click)="setMany(true)">Switch on for the {{ bulkTargets(false).length }} shown</button>
          <button type="button" class="crm-btn crm-btn-secondary" [disabled]="bulkBusy() || !bulkTargets(true).length"
                  (click)="setMany(false)">Switch off for the {{ bulkTargets(true).length }} shown</button>
        </div>
      </div>

      <div class="ea-card">
        <div *ngIf="loading()" class="ea-empty">Loading…</div>
        <div *ngIf="!loading() && !visible().length" class="ea-empty">No one matches.</div>
        <div *ngFor="let u of visible(); trackBy: track" class="ea-row">
          <crm-user-avatar [name]="u.name" [email]="u.email" [picture]="u.profilePicture" [size]="32"></crm-user-avatar>
          <div class="ea-who">
            <div class="ea-name">{{ u.name || u.email }}</div>
            <div class="ea-email">{{ u.email }}</div>
          </div>
          <div class="ea-role">{{ roleLabel(u.roleName) }}</div>
          <div class="ea-state">
            <span *ngIf="u.locked" class="ea-note">Always on</span>
            <label class="ea-switch" [class.locked]="u.locked" [title]="u.locked ? 'Super Admins always have the extension' : (u.enabled ? 'Switch off' : 'Switch on')">
              <input type="checkbox" [checked]="u.enabled" [disabled]="u.locked || busy().has(u.id)"
                     (change)="set(u, $any($event.target).checked)" [attr.aria-label]="'Extension for ' + (u.name || u.email)" />
              <span class="ea-slider"></span>
            </label>
          </div>
        </div>
      </div>
    </div>
  `,
  styles: [`
    .ea-page { max-width: 980px; margin: 0 auto; padding: 24px 20px 48px; }
    .ea-head { display: flex; justify-content: space-between; gap: 24px; align-items: flex-end; flex-wrap: wrap; margin-bottom: 18px; }
    .ea-crumbs { font-size: 12px; color: var(--text-muted); margin-bottom: 6px; }
    .ea-title { margin: 0 0 6px; font-size: 22px; color: var(--text-heading); }
    .ea-sub { margin: 0; max-width: 640px; font-size: 13.5px; line-height: 1.5; color: var(--text-secondary); }
    .ea-count { font-size: 13px; color: var(--text-secondary); white-space: nowrap; }
    .ea-count strong { color: var(--text-heading); font-size: 18px; }
    .ea-tools { display: flex; flex-wrap: wrap; gap: 10px; align-items: center; margin-bottom: 14px; }
    .ea-search { flex: 1 1 240px; min-width: 200px; }
    .ea-filter { display: inline-flex; border: 1px solid var(--border); border-radius: 8px; overflow: hidden; }
    .ea-filter button { border: 0; background: var(--bg-surface); color: var(--text-secondary); padding: 7px 12px; font-size: 13px; cursor: pointer; }
    .ea-filter button + button { border-left: 1px solid var(--border); }
    .ea-filter button.on { background: var(--primary-subtle); color: var(--primary); font-weight: 600; }
    .ea-bulk { display: flex; gap: 8px; flex-wrap: wrap; }
    .ea-card { background: var(--bg-surface); border: 1px solid var(--border); border-radius: 12px; box-shadow: var(--shadow-sm); }
    .ea-row { display: flex; align-items: center; gap: 12px; padding: 11px 16px; border-top: 1px solid var(--border-light); }
    .ea-row:first-child { border-top: 0; }
    .ea-who { flex: 1 1 auto; min-width: 0; }
    .ea-name { font-size: 14px; font-weight: 600; color: var(--text-heading); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
    .ea-email { font-size: 12.5px; color: var(--text-muted); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
    .ea-role { flex: 0 0 150px; font-size: 13px; color: var(--text-secondary); }
    .ea-state { display: flex; align-items: center; gap: 10px; flex: 0 0 auto; }
    .ea-note { font-size: 12px; color: var(--text-muted); }
    .ea-empty { padding: 28px; text-align: center; color: var(--text-muted); font-size: 14px; }
    .ea-switch { position: relative; display: inline-block; width: 40px; height: 22px; }
    .ea-switch input { opacity: 0; width: 0; height: 0; position: absolute; }
    .ea-slider { position: absolute; inset: 0; background: var(--border-dark); border-radius: 22px; transition: background .2s; cursor: pointer; }
    .ea-slider::before { content: ''; position: absolute; width: 16px; height: 16px; left: 3px; top: 3px; border-radius: 50%; background: var(--bg-surface); transition: transform .2s; }
    .ea-switch input:checked + .ea-slider { background: var(--primary); }
    .ea-switch input:checked + .ea-slider::before { transform: translateX(18px); }
    .ea-switch input:focus-visible + .ea-slider { outline: 2px solid var(--ring-focus, var(--primary)); outline-offset: 2px; }
    .ea-switch.locked .ea-slider, .ea-switch input:disabled + .ea-slider { opacity: .55; cursor: not-allowed; }
    @media (max-width: 640px) { .ea-role { display: none; } .ea-bulk { width: 100%; } }
  `]
})
export class AdminExtensionAccessPageComponent implements OnInit {
  private api = inject(UserApiService);
  private toast = inject(ToastService);

  rows = signal<ExtensionAccessDto[]>([]);
  loading = signal(true);
  search = signal('');
  filter = signal<Filter>('all');
  busy = signal<Set<string>>(new Set());
  bulkBusy = signal(false);

  enabledCount = computed(() => this.rows().filter(r => r.enabled).length);

  visible = computed(() => {
    const q = this.search().trim().toLowerCase();
    const f = this.filter();
    return this.rows().filter(r =>
      (f === 'all' || (f === 'on') === r.enabled) &&
      (!q || `${r.name} ${r.email} ${this.roleLabel(r.roleName)}`.toLowerCase().includes(q)));
  });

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

  /** People in the current list the bulk button would change (Super Admins never). */
  bulkTargets(currentlyEnabled: boolean): ExtensionAccessDto[] {
    return this.visible().filter(r => !r.locked && r.enabled === currentlyEnabled);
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
