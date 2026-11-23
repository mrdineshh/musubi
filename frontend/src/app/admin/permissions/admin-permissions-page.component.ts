import { Component, OnInit, inject, signal, computed, ChangeDetectionStrategy } from '@angular/core';
import { CommonModule } from '@angular/common';
import { forkJoin } from 'rxjs';
import { AdminPermissionsApiService, EffectivePermissionsResponse, UserPermissionResponse } from '../../core/services/api/admin-permissions-api.service';
import { UserApiService, RoleDto, PermissionDto, UserAdminDto } from '../../core/services/api/user-api.service';
import { ToastService } from '../../core/services/toast.service';
import { ConfirmDialogService } from '../../core/services/confirm-dialog.service';

interface ModuleGroup {
  module: string;
  label: string;
  permissions: PermissionDto[];
}

type RoleFilter = 'all' | 'on' | 'off';
type UserFilter = 'all' | 'allowed' | 'blocked' | 'overridden';
type OverrideMode = 'role' | 'allow' | 'deny';

const ROLE_LABELS: Record<string, string> = {
  SUPER_ADMIN: 'Super Admin',
  ADMIN: 'Admin',
  SALES_MANAGER: 'Sales Manager',
  SALES_REPRESENTATIVE: 'Sales Representative',
  MARKETING: 'Marketing',
  REVOPS: 'RevOps',
  REVOPS_ADMIN: 'RevOps Admin'
};

import { UserAvatarComponent } from '../../shared/components/user-avatar/user-avatar.component';
import { LiveUpdatesService, onLiveChanges } from '../../core/services/live-updates.service';
@Component({
  selector: 'crm-admin-permissions-page',
  standalone: true,
  imports: [CommonModule, UserAvatarComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="pm-page">
      <!-- ── Header ─────────────────────────────────────────────────────── -->
      <div class="pm-header">
        <div>
          <h1 class="pm-title">Permissions</h1>
          <p class="pm-subtitle">Choose what each role can do, then fine-tune individual people where needed.</p>
        </div>
        <div class="pm-tabs" role="tablist">
          <button type="button" role="tab" class="pm-tab" [class.active]="activeTab() === 'roles'" [attr.aria-selected]="activeTab() === 'roles'" (click)="switchTab('roles')">
            <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/></svg>
            Roles
          </button>
          <button type="button" role="tab" class="pm-tab" [class.active]="activeTab() === 'users'" [attr.aria-selected]="activeTab() === 'users'" (click)="switchTab('users')">
            <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2"/><circle cx="12" cy="7" r="4"/></svg>
            People
          </button>
        </div>
      </div>

      <div class="pm-state" *ngIf="isLoading()">
        <div class="spinner"></div>
        <p>Loading permissions...</p>
      </div>

      <div class="pm-state" *ngIf="!isLoading() && error()">
        <p class="pm-error-text">{{ error() }}</p>
        <button class="btn btn-primary btn-sm" (click)="loadAll()">Try again</button>
      </div>

      <ng-container *ngIf="!isLoading() && !error()">
        <!-- ═════════════════════════ ROLES ═════════════════════════ -->
        <div *ngIf="activeTab() === 'roles'" class="pm-layout">
          <aside class="pm-side">
            <div class="pm-side-head">
              <span class="pm-side-title">Roles</span>
              <span class="pm-count">{{ roles().length }}</span>
            </div>
            <div class="pm-role-list">
              <button type="button" *ngFor="let role of roles()" class="pm-role-item"
                      [class.active]="selectedRole()?.id === role.id" (click)="selectRole(role)">
                <span class="pm-role-tile">{{ roleInitials(role.name) }}</span>
                <span class="pm-role-text">
                  <span class="pm-role-name">{{ roleLabel(role.name) }}</span>
                  <span class="pm-role-meta">
                    {{ usersInRole(role.name) }} {{ usersInRole(role.name) === 1 ? 'person' : 'people' }} ·
                    {{ role.name === 'SUPER_ADMIN' ? 'all' : (role.permissions || []).length }} on
                  </span>
                </span>
                <span class="pm-dirty-dot" *ngIf="selectedRole()?.id === role.id && dirtyCount() > 0" title="Unsaved changes"></span>
              </button>
            </div>
          </aside>

          <section class="pm-main" *ngIf="selectedRole() as role">
            <div class="pm-card pm-role-head">
              <div class="pm-role-head-top">
                <div class="pm-role-head-text">
                  <div class="pm-role-head-title">
                    <h2>{{ roleLabel(role.name) }}</h2>
                    <code class="pm-code">{{ role.name }}</code>
                  </div>
                  <p class="pm-role-desc" *ngIf="role.description">{{ role.description }}</p>
                </div>
                <div class="pm-role-head-actions" *ngIf="!isSuperAdmin()">
                  <button type="button" class="btn btn-ghost btn-sm" (click)="selectAllForCurrentRole()">Turn all on</button>
                  <button type="button" class="btn btn-ghost btn-sm" (click)="clearAllForCurrentRole()">Turn all off</button>
                </div>
              </div>

              <div class="pm-progress-row">
                <div class="pm-progress"><span [style.width.%]="onPercent()"></span></div>
                <span class="pm-progress-label"><strong>{{ onCount() }}</strong> of {{ allPermissions().length }} permissions on</span>
              </div>

              <p class="pm-banner" *ngIf="isSuperAdmin()">
                Super Admin always has every permission. Its permissions cannot be changed.
              </p>

              <div class="pm-toolbar">
                <div class="pm-search">
                  <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="11" cy="11" r="8"/><line x1="21" y1="21" x2="16.65" y2="16.65"/></svg>
                  <input type="text" placeholder="Search permissions..." [value]="roleQuery()" (input)="roleQuery.set($any($event.target).value)" />
                </div>
                <div class="pm-seg">
                  <button type="button" [class.active]="roleFilter() === 'all'" (click)="roleFilter.set('all')">All</button>
                  <button type="button" [class.active]="roleFilter() === 'on'" (click)="roleFilter.set('on')">On</button>
                  <button type="button" [class.active]="roleFilter() === 'off'" (click)="roleFilter.set('off')">Off</button>
                </div>
              </div>
            </div>

            <div class="pm-modules">
              <div class="pm-card pm-module" *ngFor="let group of visibleRoleGroups(); trackBy: trackModule">
                <div class="pm-module-head">
                  <span class="pm-module-name">{{ group.label }}</span>
                  <span class="pm-module-count">{{ moduleOnCount(group) }}/{{ moduleTotal(group) }}</span>
                  <label class="pm-switch pm-switch--sm" *ngIf="!isSuperAdmin()" [title]="moduleAllOn(group) ? 'Turn this module off' : 'Turn this module on'">
                    <input type="checkbox" [checked]="moduleAllOn(group)" [indeterminate]="moduleSomeOn(group)" (change)="toggleModule(group, $any($event.target).checked)" />
                    <span class="pm-switch-track"></span>
                  </label>
                </div>
                <div class="pm-perm-list">
                  <label class="pm-perm" *ngFor="let perm of group.permissions; trackBy: trackPerm" [class.is-on]="isPermissionAssigned(perm.id)" [class.is-locked]="isSuperAdmin()">
                    <span class="pm-perm-text">
                      <span class="pm-perm-label">{{ permLabel(perm) }}</span>
                      <span class="pm-perm-key">{{ perm.name }}</span>
                    </span>
                    <span class="pm-switch">
                      <input type="checkbox" [checked]="isPermissionAssigned(perm.id)" [disabled]="isSuperAdmin()" (change)="togglePermission(perm.id, $event)" />
                      <span class="pm-switch-track"></span>
                    </span>
                  </label>
                </div>
              </div>
            </div>

            <div class="pm-card pm-empty" *ngIf="visibleRoleGroups().length === 0">
              No permissions match your search.
            </div>

            <div class="pm-savebar" *ngIf="dirtyCount() > 0">
              <span class="pm-savebar-text"><strong>{{ dirtyCount() }}</strong> unsaved {{ dirtyCount() === 1 ? 'change' : 'changes' }} to {{ roleLabel(role.name) }}</span>
              <button type="button" class="btn btn-ghost btn-sm" (click)="discardRoleChanges()" [disabled]="isSaving()">Discard</button>
              <button type="button" class="btn btn-primary btn-sm" (click)="saveRolePermissions()" [disabled]="isSaving()">
                {{ isSaving() ? 'Saving...' : 'Save changes' }}
              </button>
            </div>
          </section>
        </div>

        <!-- ═════════════════════════ PEOPLE ═════════════════════════ -->
        <div *ngIf="activeTab() === 'users'" class="pm-layout pm-layout--users">
          <aside class="pm-side">
            <div class="pm-side-head">
              <span class="pm-side-title">People</span>
              <span class="pm-count">{{ users().length }}</span>
            </div>
            <div class="pm-search pm-search--side">
              <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="11" cy="11" r="8"/><line x1="21" y1="21" x2="16.65" y2="16.65"/></svg>
              <input type="text" placeholder="Search people..." [value]="userQuery()" (input)="userQuery.set($any($event.target).value)" />
            </div>
            <div class="pm-user-list">
              <button type="button" *ngFor="let user of filteredUsers(); trackBy: trackUser" class="pm-user-item"
                      [class.active]="selectedUserId() === user.id" (click)="onSelectUser(user.id)">
                <crm-user-avatar [name]="user.name" [email]="user.email" [picture]="user.profilePicture" [size]="28"></crm-user-avatar>
                <span class="pm-user-text">
                  <span class="pm-user-name">{{ user.name }}</span>
                  <span class="pm-user-email">{{ user.email }}</span>
                </span>
                <span class="pm-role-chip">{{ roleLabel(user.roleName) || 'No role' }}</span>
              </button>
              <p class="pm-side-empty" *ngIf="filteredUsers().length === 0">Nobody matches "{{ userQuery() }}".</p>
            </div>
          </aside>

          <section class="pm-main">
            <div class="pm-card pm-pick" *ngIf="!selectedUserId()">
              <div class="pm-pick-icon">
                <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M23 21v-2a4 4 0 0 0-3-3.87"/><path d="M16 3.13a4 4 0 0 1 0 7.75"/></svg>
              </div>
              <h3>Pick a person</h3>
              <p>See everything they can do, and allow or block single permissions on top of their role.</p>
            </div>

            <div class="pm-state" *ngIf="selectedUserId() && isLoadingUserPerms() && !effectivePerms()">
              <div class="spinner"></div>
              <p>Loading their permissions...</p>
            </div>

            <ng-container *ngIf="selectedUserId() && effectivePerms() as ep">
              <div class="pm-card pm-user-head">
                <div class="pm-user-id">
                  <crm-user-avatar [name]="selectedUserObj()?.name" [email]="selectedUserObj()?.email" [picture]="selectedUserObj()?.profilePicture" [size]="40"></crm-user-avatar>
                  <div>
                    <div class="pm-user-head-name">
                      {{ selectedUserObj()?.name }}
                      <span class="pm-role-chip">{{ roleLabel(ep.roleName) || 'No role' }}</span>
                    </div>
                    <div class="pm-user-head-email">{{ selectedUserObj()?.email }}</div>
                  </div>
                </div>
                <div class="pm-stats">
                  <div class="pm-stat">
                    <span class="pm-stat-value">{{ (ep.effectivePermissions || []).length }}</span>
                    <span class="pm-stat-label">can do</span>
                  </div>
                  <div class="pm-stat" [class.pm-stat--accent]="overridesList().length > 0">
                    <span class="pm-stat-value">{{ overridesList().length }}</span>
                    <span class="pm-stat-label">{{ overridesList().length === 1 ? 'override' : 'overrides' }}</span>
                  </div>
                </div>
              </div>

              <div class="pm-card pm-overrides" *ngIf="overridesList().length">
                <div class="pm-overrides-head">
                  <span class="pm-module-name">Changes on top of the role</span>
                  <button type="button" class="btn btn-ghost btn-sm" (click)="resetAllOverrides(overridesList())" [disabled]="busyPerms().size > 0">Reset all</button>
                </div>
                <div class="pm-override-list">
                  <div class="pm-override" *ngFor="let ov of overridesList()">
                    <span class="pm-pill" [class.pm-pill--allow]="ov.granted" [class.pm-pill--deny]="!ov.granted">{{ ov.granted ? 'Allowed' : 'Blocked' }}</span>
                    <span class="pm-perm-text">
                      <span class="pm-perm-label">{{ ov.description || ov.permissionName }}</span>
                      <span class="pm-perm-key">{{ ov.permissionName }}</span>
                    </span>
                    <button type="button" class="pm-link-btn" (click)="removeOverride(ov.permissionId)" [disabled]="busyPerms().has(ov.permissionId)">Back to role</button>
                  </div>
                </div>
              </div>

              <div class="pm-card pm-toolbar-card">
                <div class="pm-toolbar">
                  <div class="pm-search">
                    <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="11" cy="11" r="8"/><line x1="21" y1="21" x2="16.65" y2="16.65"/></svg>
                    <input type="text" placeholder="Search permissions..." [value]="permQuery()" (input)="permQuery.set($any($event.target).value)" />
                  </div>
                  <div class="pm-seg">
                    <button type="button" [class.active]="userFilter() === 'all'" (click)="userFilter.set('all')">All</button>
                    <button type="button" [class.active]="userFilter() === 'allowed'" (click)="userFilter.set('allowed')">Can do</button>
                    <button type="button" [class.active]="userFilter() === 'blocked'" (click)="userFilter.set('blocked')">Cannot</button>
                    <button type="button" [class.active]="userFilter() === 'overridden'" (click)="userFilter.set('overridden')">Changed</button>
                  </div>
                </div>
                <p class="pm-hint">
                  <strong>Role</strong> follows {{ roleLabel(ep.roleName) || 'the role' }}. <strong>Allow</strong> and <strong>Block</strong> apply to this person only; a block always wins.
                </p>
              </div>

              <div class="pm-modules">
                <div class="pm-card pm-module" *ngFor="let group of visibleUserGroups(); trackBy: trackModule">
                  <div class="pm-module-head">
                    <span class="pm-module-name">{{ group.label }}</span>
                    <span class="pm-module-count">{{ userModuleAllowed(group) }}/{{ group.permissions.length }}</span>
                  </div>
                  <div class="pm-perm-list">
                    <div class="pm-perm pm-perm--user" *ngFor="let perm of group.permissions; trackBy: trackPerm"
                         [class.is-on]="userCan(perm)" [class.is-changed]="overrideMode(perm) !== 'role'">
                      <span class="pm-state-dot" [class.on]="userCan(perm)" [title]="userCan(perm) ? 'Can do this' : 'Cannot do this'"></span>
                      <span class="pm-perm-text">
                        <span class="pm-perm-label">{{ permLabel(perm) }}</span>
                        <span class="pm-perm-key">{{ perm.name }} · role {{ roleGives(perm) ? 'allows' : 'does not allow' }}</span>
                      </span>
                      <span class="pm-tri" [class.busy]="busyPerms().has(perm.id)">
                        <button type="button" [class.active]="overrideMode(perm) === 'role'" (click)="setOverride(perm, 'role')" title="Follow the role">Role</button>
                        <button type="button" class="allow" [class.active]="overrideMode(perm) === 'allow'" (click)="setOverride(perm, 'allow')" title="Allow for this person">Allow</button>
                        <button type="button" class="deny" [class.active]="overrideMode(perm) === 'deny'" (click)="setOverride(perm, 'deny')" title="Block for this person">Block</button>
                      </span>
                    </div>
                  </div>
                </div>
              </div>

              <div class="pm-card pm-empty" *ngIf="visibleUserGroups().length === 0">
                No permissions match.
              </div>
            </ng-container>
          </section>
        </div>
      </ng-container>
    </div>
  `,
  styles: [`
    /* The page fills the content area; the lists and the permission area scroll on their own, never the whole page. */
    :host { display: flex; flex-direction: column; flex: 1; min-height: 0; }
    .pm-page { width: 100%; max-width: 1480px; margin: 0 auto; display: flex; flex-direction: column; gap: 12px; flex: 1; min-height: 0; }
    .pm-header { flex-shrink: 0; }

    /* Header */
    .pm-header { display: flex; justify-content: space-between; align-items: flex-end; gap: 12px; flex-wrap: wrap; }
    .pm-title { font-size: 21px; font-weight: 800; color: var(--text-heading); margin: 0 0 2px; letter-spacing: -0.025em; line-height: 1.15; }
    .pm-subtitle { font-size: 10.5px; color: var(--text-muted); margin: 0; }
    .pm-tabs { display: inline-flex; gap: 2px; padding: 3px; background: var(--bg-surface); border: 1px solid var(--border); border-radius: var(--radius-md); box-shadow: var(--shadow-xs); }
    .pm-tab { display: inline-flex; align-items: center; gap: 6px; height: 28px; padding: 0 14px; border: none; border-radius: 6px; background: transparent; color: var(--text-secondary); font-size: 10.5px; font-weight: 600; cursor: pointer; transition: background var(--transition), color var(--transition); }
    .pm-tab:hover { background: var(--primary-50); color: var(--text-primary); }
    .pm-tab.active { background: var(--primary); color: var(--text-on-primary); }

    .pm-state { display: flex; flex-direction: column; align-items: center; gap: 8px; padding: 40px 0; color: var(--text-muted); font-size: 10.5px; }
    .pm-error-text { color: var(--danger); }

    /* Two-column layout */
    .pm-layout { display: grid; grid-template-columns: 230px minmax(0, 1fr); gap: 12px; align-items: stretch; flex: 1; min-height: 0; }
    .pm-layout--users { grid-template-columns: 270px minmax(0, 1fr); }
    .pm-card { background: var(--bg-surface); border: 1px solid var(--border); border-radius: var(--radius-lg); box-shadow: var(--shadow-sm); }

    /* Side list */
    .pm-side { background: var(--bg-surface); border: 1px solid var(--border); border-radius: var(--radius-lg); box-shadow: var(--shadow-sm); padding: 10px; display: flex; flex-direction: column; gap: 8px; min-height: 0; overflow: hidden; }
    .pm-side-head { display: flex; align-items: center; justify-content: space-between; padding: 2px 4px 6px; border-bottom: 1px solid var(--border-light); }
    .pm-side-title { font-size: 10px; font-weight: 750; letter-spacing: 0.05em; text-transform: uppercase; color: var(--text-secondary); }
    .pm-count { font-size: 9.5px; font-weight: 700; color: var(--text-muted); background: var(--bg-surface-subtle); border: 1px solid var(--border-light); border-radius: var(--radius-pill); padding: 0 7px; }
    .pm-role-list, .pm-user-list { display: flex; flex-direction: column; gap: 3px; overflow-y: auto; min-height: 0; flex: 1; padding-right: 2px; }
    .pm-role-item, .pm-user-item { display: flex; align-items: center; gap: 9px; width: 100%; padding: 7px 8px; border: 1px solid transparent; border-radius: var(--radius-md); background: transparent; text-align: left; cursor: pointer; color: var(--text-primary); transition: background var(--transition), border-color var(--transition); }
    .pm-role-item:hover, .pm-user-item:hover { background: var(--bg-surface-hover); }
    .pm-role-item.active, .pm-user-item.active { background: var(--primary-50); border-color: var(--primary-200); }
    .pm-role-item.active .pm-role-tile { background: var(--primary); color: var(--text-on-primary); border-color: var(--primary); }
    .pm-role-tile { width: 28px; height: 28px; border-radius: 8px; display: flex; align-items: center; justify-content: center; flex-shrink: 0; font-size: 9.5px; font-weight: 800; background: var(--primary-50); color: var(--primary-800); border: 1px solid var(--primary-100); }
    .pm-role-text, .pm-user-text { display: flex; flex-direction: column; min-width: 0; flex: 1; }
    .pm-role-name, .pm-user-name { font-size: 11px; font-weight: 650; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
    .pm-role-meta, .pm-user-email { font-size: 9px; color: var(--text-muted); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; margin-top: 1px; }
    .pm-dirty-dot { width: 7px; height: 7px; border-radius: 50%; background: var(--warning); flex-shrink: 0; }
    .pm-avatar { width: 26px; height: 26px; border-radius: 50%; display: flex; align-items: center; justify-content: center; flex-shrink: 0; font-size: 9.5px; font-weight: 700; background: var(--primary-50); color: var(--primary-800); border: 1px solid var(--primary-100); }
    .pm-avatar--lg { width: 38px; height: 38px; font-size: 12.5px; }
    .pm-role-chip { font-size: 8.5px; font-weight: 650; color: var(--text-secondary); background: var(--bg-surface-subtle); border: 1px solid var(--border-light); border-radius: var(--radius-pill); padding: 1px 7px; white-space: nowrap; flex-shrink: 0; }
    .pm-side-empty { font-size: 10px; color: var(--text-muted); padding: 8px 4px; }

    /* Search + segmented filter */
    .pm-toolbar { display: flex; align-items: center; gap: 10px; flex-wrap: wrap; }
    .pm-search { display: flex; align-items: center; gap: 6px; flex: 1; min-width: 180px; height: 30px; padding: 0 9px; border: 1px solid var(--border); border-radius: var(--radius-md); background: var(--bg-surface); color: var(--text-muted); transition: border-color var(--transition), box-shadow var(--transition); }
    .pm-search:focus-within { border-color: var(--primary-600); box-shadow: var(--shadow-glow); }
    .pm-search input { flex: 1; min-width: 0; border: none; outline: none; background: transparent; font-size: 10.5px; color: var(--text-primary); }
    .pm-search--side { flex: none; min-width: 0; }
    .pm-seg { display: inline-flex; padding: 2px; gap: 2px; background: var(--bg-surface-subtle); border: 1px solid var(--border-light); border-radius: var(--radius-md); }
    .pm-seg button { height: 24px; padding: 0 11px; border: none; border-radius: 6px; background: transparent; font-size: 10px; font-weight: 600; color: var(--text-secondary); cursor: pointer; }
    .pm-seg button:hover { color: var(--text-primary); }
    .pm-seg button.active { background: var(--bg-surface); color: var(--text-primary); box-shadow: var(--shadow-xs); }

    /* Main column */
    .pm-main { display: flex; flex-direction: column; gap: 12px; min-width: 0; min-height: 0; overflow-y: auto; padding: 2px 6px 12px 2px; }
    .pm-main > .pm-card:not(.pm-module) { flex-shrink: 0; }
    .pm-role-head, .pm-toolbar-card { padding: 14px 16px; display: flex; flex-direction: column; gap: 12px; }
    .pm-role-head-top { display: flex; justify-content: space-between; align-items: flex-start; gap: 12px; flex-wrap: wrap; }
    .pm-role-head-title { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }
    .pm-role-head-title h2 { font-size: 16px; font-weight: 800; color: var(--text-heading); margin: 0; letter-spacing: -0.015em; }
    .pm-code { font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace; font-size: 9px; color: var(--text-muted); background: var(--bg-surface-subtle); border: 1px solid var(--border-light); border-radius: 5px; padding: 1px 6px; }
    .pm-role-desc { font-size: 10.5px; color: var(--text-secondary); margin: 4px 0 0; }
    .pm-role-head-actions { display: flex; gap: 6px; }
    .pm-progress-row { display: flex; align-items: center; gap: 10px; }
    .pm-progress { flex: 1; height: 6px; border-radius: var(--radius-pill); background: var(--bg-surface-subtle); border: 1px solid var(--border-light); overflow: hidden; }
    .pm-progress span { display: block; height: 100%; background: var(--primary-600); border-radius: inherit; transition: width 0.25s ease; }
    .pm-progress-label { font-size: 10px; color: var(--text-secondary); white-space: nowrap; }
    .pm-progress-label strong { color: var(--text-primary); }
    .pm-banner { margin: 0; padding: 8px 11px; border-radius: var(--radius-md); background: var(--info-bg); border: 1px solid var(--info-border); color: var(--text-secondary); font-size: 10.5px; }
    .pm-hint { margin: 0; font-size: 10px; color: var(--text-muted); line-height: 1.45; }
    .pm-hint strong { color: var(--text-secondary); }

    /* Module cards */
    /* Every module card has the same height and scrolls inside, so the grid stays even. */
    .pm-modules { display: grid; grid-template-columns: repeat(auto-fill, minmax(300px, 1fr)); gap: 12px; align-items: stretch; flex-shrink: 0; }
    .pm-module { padding: 0; overflow: hidden; height: 300px; display: flex; flex-direction: column; }
    .pm-module-head { flex-shrink: 0; }
    .pm-module-head { display: flex; align-items: center; gap: 8px; padding: 10px 14px; border-bottom: 1px solid var(--border-light); background: var(--bg-surface-subtle); }
    .pm-module-name { font-size: 11px; font-weight: 750; color: var(--text-heading); flex: 1; }
    .pm-module-count { font-size: 9.5px; font-weight: 700; color: var(--text-muted); }
    .pm-perm-list { display: flex; flex-direction: column; padding: 4px 0; flex: 1; min-height: 0; overflow-y: auto; }
    .pm-perm-list, .pm-role-list, .pm-user-list, .pm-main { scrollbar-width: thin; scrollbar-color: var(--border-dark) transparent; }
    .pm-perm-list::-webkit-scrollbar, .pm-role-list::-webkit-scrollbar, .pm-user-list::-webkit-scrollbar, .pm-main::-webkit-scrollbar { width: 5px; }
    .pm-perm-list::-webkit-scrollbar-thumb, .pm-role-list::-webkit-scrollbar-thumb, .pm-user-list::-webkit-scrollbar-thumb, .pm-main::-webkit-scrollbar-thumb { background: var(--border-dark); border-radius: 4px; }
    .pm-perm { display: flex; align-items: center; gap: 10px; padding: 7px 14px; cursor: pointer; transition: background var(--transition); }
    .pm-perm:hover { background: var(--bg-surface-hover); }
    .pm-perm.is-locked { cursor: default; }
    .pm-perm--user { cursor: default; }
    .pm-perm--user.is-changed { background: var(--warning-bg); }
    .pm-perm-text { display: flex; flex-direction: column; min-width: 0; flex: 1; }
    .pm-perm-label { font-size: 10.5px; font-weight: 600; color: var(--text-primary); }
    .pm-perm:not(.is-on) .pm-perm-label { color: var(--text-secondary); font-weight: 500; }
    .pm-perm-key { font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace; font-size: 8.5px; color: var(--text-muted); margin-top: 1px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
    .pm-state-dot { width: 7px; height: 7px; border-radius: 50%; flex-shrink: 0; background: var(--border-dark); }
    .pm-state-dot.on { background: var(--success); }
    .pm-empty { padding: 22px; text-align: center; font-size: 10.5px; color: var(--text-muted); }

    /* Switch */
    .pm-switch { position: relative; display: inline-flex; flex-shrink: 0; cursor: pointer; }
    .pm-switch input { position: absolute; inset: 0; opacity: 0; margin: 0; cursor: inherit; z-index: 1; }
    .pm-switch-track { width: 30px; height: 17px; border-radius: var(--radius-pill); background: var(--border-dark); position: relative; transition: background var(--transition); }
    .pm-switch-track::after { content: ''; position: absolute; top: 2px; left: 2px; width: 13px; height: 13px; border-radius: 50%; background: var(--bg-surface); box-shadow: 0 1px 2px rgba(10, 14, 35, 0.25); transition: transform var(--transition); }
    .pm-switch input:checked + .pm-switch-track { background: var(--primary-600); }
    .pm-switch input:checked + .pm-switch-track::after { transform: translateX(13px); }
    .pm-switch input:indeterminate + .pm-switch-track { background: var(--primary-300); }
    .pm-switch input:indeterminate + .pm-switch-track::after { transform: translateX(6.5px); }
    .pm-switch input:focus-visible + .pm-switch-track { box-shadow: var(--ring-focus, 0 0 0 3px rgba(10, 14, 35, 0.22)); }
    .pm-switch input:disabled + .pm-switch-track { opacity: 0.55; }
    .pm-switch input:disabled { cursor: not-allowed; }
    .pm-switch--sm .pm-switch-track { width: 26px; height: 15px; }
    .pm-switch--sm .pm-switch-track::after { width: 11px; height: 11px; }
    .pm-switch--sm input:checked + .pm-switch-track::after { transform: translateX(11px); }
    .pm-switch--sm input:indeterminate + .pm-switch-track::after { transform: translateX(5.5px); }

    /* Role / Allow / Block control */
    .pm-tri { display: inline-flex; flex-shrink: 0; padding: 2px; gap: 2px; border-radius: 7px; background: var(--bg-surface-subtle); border: 1px solid var(--border-light); }
    .pm-tri button { height: 21px; padding: 0 9px; border: none; border-radius: 5px; background: transparent; font-size: 9.5px; font-weight: 650; color: var(--text-muted); cursor: pointer; }
    .pm-tri button:hover { color: var(--text-primary); }
    .pm-tri button.active { background: var(--bg-surface); color: var(--text-primary); box-shadow: var(--shadow-xs); }
    .pm-tri button.allow.active { background: var(--success-bg); color: var(--success); }
    .pm-tri button.deny.active { background: var(--danger-light); color: var(--danger); }
    .pm-tri.busy { opacity: 0.5; pointer-events: none; }

    /* Person header + overrides */
    .pm-user-head { padding: 14px 16px; display: flex; justify-content: space-between; align-items: center; gap: 12px; flex-wrap: wrap; }
    .pm-user-id { display: flex; align-items: center; gap: 12px; min-width: 0; }
    .pm-user-head-name { display: flex; align-items: center; gap: 8px; font-size: 14px; font-weight: 800; color: var(--text-heading); }
    .pm-user-head-email { font-size: 10.5px; color: var(--text-muted); margin-top: 2px; }
    .pm-stats { display: flex; gap: 8px; }
    .pm-stat { display: flex; flex-direction: column; align-items: center; min-width: 74px; padding: 6px 12px; border: 1px solid var(--border-light); border-radius: var(--radius-md); background: var(--bg-surface-subtle); }
    .pm-stat-value { font-size: 16px; font-weight: 800; color: var(--text-heading); line-height: 1.1; }
    .pm-stat-label { font-size: 9px; color: var(--text-muted); font-weight: 600; }
    .pm-stat--accent { background: var(--warning-bg); border-color: var(--warning-border); }
    .pm-stat--accent .pm-stat-value { color: var(--warning); }
    .pm-overrides { padding: 0; overflow: hidden; flex-shrink: 0; }
    .pm-override-list { max-height: 180px; overflow-y: auto; }
    .pm-overrides-head { display: flex; align-items: center; justify-content: space-between; padding: 8px 14px; border-bottom: 1px solid var(--border-light); background: var(--bg-surface-subtle); }
    .pm-override-list { display: flex; flex-direction: column; }
    .pm-override { display: flex; align-items: center; gap: 10px; padding: 8px 14px; border-bottom: 1px solid var(--border-light); }
    .pm-override:last-child { border-bottom: none; }
    .pm-pill { font-size: 9px; font-weight: 700; border-radius: var(--radius-pill); padding: 2px 9px; flex-shrink: 0; min-width: 58px; text-align: center; }
    .pm-pill--allow { background: var(--success-bg); color: var(--success); border: 1px solid var(--success-border); }
    .pm-pill--deny { background: var(--danger-light); color: var(--danger); border: 1px solid var(--danger-border); }
    .pm-link-btn { border: none; background: none; color: var(--brand-text); font-size: 10px; font-weight: 650; cursor: pointer; padding: 3px 4px; border-radius: 5px; white-space: nowrap; }
    .pm-link-btn:hover { background: var(--primary-50); }
    .pm-link-btn:disabled { opacity: 0.5; cursor: default; }

    /* Empty "pick a person" */
    .pm-pick { padding: 44px 24px; display: flex; flex-direction: column; align-items: center; text-align: center; gap: 6px; }
    .pm-pick-icon { width: 44px; height: 44px; border-radius: 12px; display: flex; align-items: center; justify-content: center; background: var(--primary-50); color: var(--primary-700); border: 1px solid var(--primary-100); margin-bottom: 4px; }
    .pm-pick h3 { font-size: 13px; font-weight: 750; color: var(--text-heading); margin: 0; }
    .pm-pick p { font-size: 10.5px; color: var(--text-muted); margin: 0; max-width: 340px; }

    /* Unsaved changes */
    .pm-savebar { position: sticky; bottom: 0; flex-shrink: 0; z-index: 5; display: flex; align-items: center; gap: 8px; padding: 9px 12px 9px 16px; border-radius: var(--radius-lg); background: var(--bg-surface); border: 1px solid var(--primary-300); box-shadow: var(--shadow-lg); animation: econz-rise 0.25s var(--ease-out, ease) backwards; }
    .pm-savebar-text { flex: 1; font-size: 10.5px; color: var(--text-secondary); }
    .pm-savebar-text strong { color: var(--text-primary); }

    @media (max-width: 900px) {
      :host, .pm-page, .pm-layout, .pm-main { display: block; height: auto; overflow: visible; }
      .pm-layout, .pm-layout--users { display: grid; grid-template-columns: 1fr; }
      .pm-side { max-height: 320px; }
      .pm-main > * + * { margin-top: 12px; }
    }
  `]
})
export class AdminPermissionsPageComponent implements OnInit {
  private permissionsApi = inject(AdminPermissionsApiService);
  private userApi = inject(UserApiService);
  private toast = inject(ToastService);
  private confirm = inject(ConfirmDialogService);

  activeTab = signal<'roles' | 'users'>('roles');
  isLoading = signal(true);
  isSaving = signal(false);
  error = signal<string | null>(null);

  roles = signal<RoleDto[]>([]);
  allPermissions = signal<PermissionDto[]>([]);
  users = signal<UserAdminDto[]>([]);

  // Roles tab
  selectedRole = signal<RoleDto | null>(null);
  selectedPermissionIds = signal<Set<string>>(new Set());
  roleQuery = signal('');
  roleFilter = signal<RoleFilter>('all');

  // People tab
  selectedUserId = signal<string>('');
  isLoadingUserPerms = signal(false);
  effectivePerms = signal<EffectivePermissionsResponse | null>(null);
  userQuery = signal('');
  permQuery = signal('');
  userFilter = signal<UserFilter>('all');
  /** Permissions whose override is being saved. */
  busyPerms = signal<Set<string>>(new Set());

  readonly isSuperAdmin = computed(() => this.selectedRole()?.name === 'SUPER_ADMIN');

  readonly groupedPermissions = computed<ModuleGroup[]>(() => {
    const groups: Record<string, PermissionDto[]> = {};
    for (const p of this.allPermissions()) {
      const module = p.module || 'General';
      (groups[module] ??= []).push(p);
    }
    return Object.keys(groups).sort().map(module => ({
      module,
      label: this.moduleLabel(module),
      permissions: groups[module].sort((a, b) => a.name.localeCompare(b.name))
    }));
  });

  /** Saved permission ids of the selected role, to tell what changed. */
  private readonly savedIds = computed(() => new Set((this.selectedRole()?.permissions || []).map(p => p.id)));

  readonly dirtyCount = computed(() => {
    if (this.isSuperAdmin()) return 0;
    const saved = this.savedIds();
    const now = this.selectedPermissionIds();
    let n = 0;
    now.forEach(id => { if (!saved.has(id)) n++; });
    saved.forEach(id => { if (!now.has(id)) n++; });
    return n;
  });

  readonly onCount = computed(() => this.isSuperAdmin() ? this.allPermissions().length : this.selectedPermissionIds().size);
  readonly onPercent = computed(() => {
    const total = this.allPermissions().length;
    return total ? Math.round((this.onCount() / total) * 100) : 0;
  });

  readonly visibleRoleGroups = computed<ModuleGroup[]>(() => {
    const q = this.roleQuery().trim().toLowerCase();
    const filter = this.roleFilter();
    const ids = this.selectedPermissionIds();
    const all = this.isSuperAdmin();
    return this.groupedPermissions()
      .map(g => ({
        ...g,
        permissions: g.permissions.filter(p => {
          const on = all || ids.has(p.id);
          if (filter === 'on' && !on) return false;
          if (filter === 'off' && on) return false;
          return !q || this.matches(p, q) || g.label.toLowerCase().includes(q);
        })
      }))
      .filter(g => g.permissions.length > 0);
  });

  readonly filteredUsers = computed(() => {
    const q = this.userQuery().trim().toLowerCase();
    const list = [...this.users()].sort((a, b) => (a.name || '').localeCompare(b.name || ''));
    if (!q) return list;
    return list.filter(u => `${u.name} ${u.email} ${this.roleLabel(u.roleName)}`.toLowerCase().includes(q));
  });

  readonly selectedUserObj = computed(() => this.users().find(u => u.id === this.selectedUserId()) || null);

  readonly overridesList = computed(() => this.effectivePerms()?.userOverrides || []);

  private readonly overrideByPerm = computed(() => {
    const map = new Map<string, UserPermissionResponse>();
    for (const o of this.effectivePerms()?.userOverrides || []) map.set(o.permissionId, o);
    return map;
  });

  readonly visibleUserGroups = computed<ModuleGroup[]>(() => {
    const ep = this.effectivePerms();
    if (!ep) return [];
    const q = this.permQuery().trim().toLowerCase();
    const filter = this.userFilter();
    const overrides = this.overrideByPerm();
    return this.groupedPermissions()
      .map(g => ({
        ...g,
        permissions: g.permissions.filter(p => {
          const can = this.userCan(p);
          if (filter === 'allowed' && !can) return false;
          if (filter === 'blocked' && can) return false;
          if (filter === 'overridden' && !overrides.has(p.id)) return false;
          return !q || this.matches(p, q) || g.label.toLowerCase().includes(q);
        })
      }))
      .filter(g => g.permissions.length > 0);
  });

  private live = inject(LiveUpdatesService);

  constructor() {
    // Another admin changed a role or someone's overrides: show it, unless this admin has unsaved changes.
    onLiveChanges(this.live.watch(c => c.type === 'ROLE' || c.type === 'USER'), batch => {
      if (this.dirtyCount() === 0 && !this.isSaving()) this.loadAll(true);
      const uid = this.selectedUserId();
      if (uid && this.busyPerms().size === 0 && batch.changes.some(c => c.type === 'USER' && c.recordId === uid)) {
        this.loadUserEffectivePermissions(uid);
      }
    });
  }

  ngOnInit(): void {
    this.loadAll();
  }

  /** @param quiet live update: no loading screen */
  loadAll(quiet = false): void {
    if (!quiet) {
      this.isLoading.set(true);
      this.error.set(null);
    }
    forkJoin({
      roles: this.permissionsApi.getAllRoles(),
      permissions: this.permissionsApi.getAllPermissions(),
      users: this.userApi.adminListUsers()
    }).subscribe({
      next: ({ roles, permissions, users }) => {
        const rolesList = roles.data || [];
        this.roles.set(rolesList);
        this.allPermissions.set(permissions.data || []);
        this.users.set(users.data || []);
        const keep = rolesList.find(r => r.id === this.selectedRole()?.id) || rolesList[0];
        if (keep) this.applyRole(keep);
        this.isLoading.set(false);
      },
      error: () => {
        this.error.set('Could not load the permissions. Please try again.');
        this.isLoading.set(false);
      }
    });
  }

  // ── Labels ─────────────────────────────────────────────────────────────

  roleLabel(name?: string | null): string {
    if (!name) return '';
    return ROLE_LABELS[name] || name.replace(/_/g, ' ').toLowerCase().replace(/\b\w/g, c => c.toUpperCase());
  }

  roleInitials(name: string): string {
    return this.roleLabel(name).split(' ').map(w => w[0]).join('').slice(0, 2).toUpperCase();
  }

  initials(name?: string | null): string {
    if (!name) return '?';
    return name.split(' ').filter(Boolean).map(n => n[0]).join('').toUpperCase().slice(0, 2);
  }

  moduleLabel(module: string): string {
    return module.replace(/_/g, ' ').toLowerCase().replace(/\b\w/g, c => c.toUpperCase());
  }

  permLabel(p: PermissionDto): string {
    return p.description?.trim() || p.name;
  }

  usersInRole(roleName: string): number {
    return this.users().filter(u => u.roleName === roleName).length;
  }

  private matches(p: PermissionDto, q: string): boolean {
    return p.name.toLowerCase().includes(q) || (p.description || '').toLowerCase().includes(q);
  }

  trackModule = (_: number, g: ModuleGroup) => g.module;
  trackPerm = (_: number, p: PermissionDto) => p.id;
  trackUser = (_: number, u: UserAdminDto) => u.id;

  // ── Tabs ───────────────────────────────────────────────────────────────

  async switchTab(tab: 'roles' | 'users'): Promise<void> {
    if (tab === this.activeTab()) return;
    if (tab === 'users' && !(await this.okToLeaveRole())) return;
    if (tab === 'users') this.discardRoleChanges();
    this.activeTab.set(tab);
  }

  // ── Roles ──────────────────────────────────────────────────────────────

  async selectRole(role: RoleDto): Promise<void> {
    if (role.id === this.selectedRole()?.id) return;
    if (!(await this.okToLeaveRole())) return;
    this.applyRole(role);
  }

  private applyRole(role: RoleDto): void {
    // A copy, so the signal always notifies (the saved role can be the same object as before).
    this.selectedRole.set({ ...role, permissions: [...(role.permissions || [])] });
    this.selectedPermissionIds.set(new Set((role.permissions || []).map(p => p.id)));
  }

  private async okToLeaveRole(): Promise<boolean> {
    const n = this.dirtyCount();
    if (n === 0) return true;
    return this.confirm.confirm({
      title: 'Discard changes?',
      message: `You have ${n} unsaved ${n === 1 ? 'change' : 'changes'} to ${this.roleLabel(this.selectedRole()?.name)}. Leave without saving?`,
      confirmText: 'Discard',
      cancelText: 'Keep editing',
      confirmTheme: 'warning'
    });
  }

  isPermissionAssigned(permId: string): boolean {
    return this.isSuperAdmin() || this.selectedPermissionIds().has(permId);
  }

  togglePermission(permId: string, event: Event): void {
    const checked = (event.target as HTMLInputElement).checked;
    const next = new Set(this.selectedPermissionIds());
    if (checked) next.add(permId); else next.delete(permId);
    this.selectedPermissionIds.set(next);
  }

  moduleTotal(g: ModuleGroup): number {
    return this.groupedPermissions().find(x => x.module === g.module)?.permissions.length ?? g.permissions.length;
  }

  moduleOnCount(g: ModuleGroup): number {
    const full = this.groupedPermissions().find(x => x.module === g.module)?.permissions ?? g.permissions;
    return full.filter(p => this.isPermissionAssigned(p.id)).length;
  }

  moduleAllOn(g: ModuleGroup): boolean {
    return this.moduleOnCount(g) === this.moduleTotal(g);
  }

  moduleSomeOn(g: ModuleGroup): boolean {
    const n = this.moduleOnCount(g);
    return n > 0 && n < this.moduleTotal(g);
  }

  /** Turns the whole module on or off (not just the permissions the search shows). */
  toggleModule(g: ModuleGroup, on: boolean): void {
    const full = this.groupedPermissions().find(x => x.module === g.module)?.permissions ?? g.permissions;
    const next = new Set(this.selectedPermissionIds());
    full.forEach(p => { if (on) next.add(p.id); else next.delete(p.id); });
    this.selectedPermissionIds.set(next);
  }

  selectAllForCurrentRole(): void {
    this.selectedPermissionIds.set(new Set(this.allPermissions().map(p => p.id)));
  }

  clearAllForCurrentRole(): void {
    this.selectedPermissionIds.set(new Set());
  }

  discardRoleChanges(): void {
    const role = this.selectedRole();
    if (role) this.applyRole(role);
  }

  saveRolePermissions(): void {
    const role = this.selectedRole();
    if (!role || this.isSuperAdmin()) return;
    this.isSaving.set(true);
    this.permissionsApi.updateRolePermissions(role.id, Array.from(this.selectedPermissionIds())).subscribe({
      next: (res) => {
        this.isSaving.set(false);
        this.toast.success(`${this.roleLabel(role.name)} permissions saved.`);
        this.roles.update(list => list.map(r => r.id === role.id ? res.data : r));
        this.applyRole(res.data);
      },
      error: (err) => {
        this.isSaving.set(false);
        this.toast.error(err?.error?.error?.message || 'Could not save the role permissions.');
      }
    });
  }

  // ── People ─────────────────────────────────────────────────────────────

  onSelectUser(userId: string): void {
    if (userId === this.selectedUserId()) return;
    this.selectedUserId.set(userId);
    this.effectivePerms.set(null);
    this.permQuery.set('');
    this.userFilter.set('all');
    if (userId) this.loadUserEffectivePermissions(userId);
  }

  loadUserEffectivePermissions(userId: string): void {
    this.isLoadingUserPerms.set(true);
    this.permissionsApi.getUserEffectivePermissions(userId).subscribe({
      next: (res) => {
        if (this.selectedUserId() === userId) this.effectivePerms.set(res.data);
        this.isLoadingUserPerms.set(false);
      },
      error: (err) => {
        this.isLoadingUserPerms.set(false);
        this.toast.error(err?.error?.error?.message || 'Could not load their permissions.');
      }
    });
  }

  roleGives(p: PermissionDto): boolean {
    return (this.effectivePerms()?.rolePermissions || []).includes(p.name);
  }

  overrideMode(p: PermissionDto): OverrideMode {
    const o = this.overrideByPerm().get(p.id);
    return o ? (o.granted ? 'allow' : 'deny') : 'role';
  }

  /** What the person can actually do: an override decides, otherwise the role. */
  userCan(p: PermissionDto): boolean {
    const o = this.overrideByPerm().get(p.id);
    if (o) return o.granted;
    const ep = this.effectivePerms();
    return !!ep && ((ep.rolePermissions || []).includes(p.name) || (ep.effectivePermissions || []).includes(p.name));
  }

  userModuleAllowed(g: ModuleGroup): number {
    return g.permissions.filter(p => this.userCan(p)).length;
  }

  setOverride(p: PermissionDto, mode: OverrideMode): void {
    const userId = this.selectedUserId();
    if (!userId || mode === this.overrideMode(p) || this.busyPerms().has(p.id)) return;
    if (mode === 'role') {
      this.removeOverride(p.id);
      return;
    }
    this.markBusy(p.id, true);
    this.permissionsApi.setUserPermissionOverride(userId, { permissionId: p.id, granted: mode === 'allow' }).subscribe({
      next: () => {
        this.markBusy(p.id, false);
        this.toast.success(`${mode === 'allow' ? 'Allowed' : 'Blocked'}: ${this.permLabel(p)}`);
        this.loadUserEffectivePermissions(userId);
      },
      error: (err) => {
        this.markBusy(p.id, false);
        this.toast.error(err?.error?.error?.message || 'Could not save the change.');
      }
    });
  }

  removeOverride(permissionId: string): void {
    const userId = this.selectedUserId();
    if (!userId) return;
    this.markBusy(permissionId, true);
    this.permissionsApi.removeUserPermissionOverride(userId, permissionId).subscribe({
      next: () => {
        this.markBusy(permissionId, false);
        this.toast.success('Back to the role setting.');
        this.loadUserEffectivePermissions(userId);
      },
      error: (err) => {
        this.markBusy(permissionId, false);
        this.toast.error(err?.error?.error?.message || 'Could not remove the change.');
      }
    });
  }

  async resetAllOverrides(overrides: UserPermissionResponse[]): Promise<void> {
    const userId = this.selectedUserId();
    if (!userId || overrides.length === 0) return;
    const ok = await this.confirm.confirm({
      title: 'Reset to role?',
      message: `Remove all ${overrides.length} personal ${overrides.length === 1 ? 'change' : 'changes'} for ${this.selectedUserObj()?.name || 'this person'}? They will have exactly what their role gives.`,
      confirmText: 'Reset all',
      confirmTheme: 'warning'
    });
    if (!ok) return;
    overrides.forEach(o => this.markBusy(o.permissionId, true));
    forkJoin(overrides.map(o => this.permissionsApi.removeUserPermissionOverride(userId, o.permissionId))).subscribe({
      next: () => {
        this.busyPerms.set(new Set());
        this.toast.success('All personal changes removed.');
        this.loadUserEffectivePermissions(userId);
      },
      error: (err) => {
        this.busyPerms.set(new Set());
        this.toast.error(err?.error?.error?.message || 'Some changes could not be removed.');
        this.loadUserEffectivePermissions(userId);
      }
    });
  }

  private markBusy(id: string, busy: boolean): void {
    const next = new Set(this.busyPerms());
    if (busy) next.add(id); else next.delete(id);
    this.busyPerms.set(next);
  }
}
