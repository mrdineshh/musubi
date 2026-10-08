import { Component, OnInit, inject, signal, computed, ChangeDetectionStrategy } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { forkJoin } from 'rxjs';
import { AdminPermissionsApiService, EffectivePermissionsResponse, UserPermissionResponse } from '../../core/services/api/admin-permissions-api.service';
import { UserApiService, RoleDto, PermissionDto, UserAdminDto } from '../../core/services/api/user-api.service';
import { ToastService } from '../../core/services/toast.service';

interface GroupedPermissions {
  module: string;
  permissions: PermissionDto[];
}

@Component({
  selector: 'crm-admin-permissions-page',
  standalone: true,
  imports: [CommonModule, FormsModule],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="page-container">
      <div class="page-header">
        <div>
          <h1 class="page-title">Permissions & Access Control</h1>
          <p class="page-subtitle">Manage role-based permissions and user-specific permission overrides</p>
        </div>
        <div class="page-actions">
          <div class="tab-pill-group">
            <button
              class="tab-pill"
              [class.active]="activeTab() === 'roles'"
              (click)="activeTab.set('roles')">
              Role Permissions
            </button>
            <button
              class="tab-pill"
              [class.active]="activeTab() === 'users'"
              (click)="activeTab.set('users')">
              User Overrides
            </button>
          </div>
        </div>
      </div>

      <!-- Loading State -->
      <div class="loading-state" *ngIf="isLoading()">
        <div class="spinner"></div>
        <p>Loading permissions data...</p>
      </div>

      <!-- Error State -->
      <div class="empty-state" *ngIf="!isLoading() && error()">
        <p class="text-danger">{{ error() }}</p>
        <button class="btn btn-primary" (click)="loadAll()">Retry</button>
      </div>

      <div *ngIf="!isLoading() && !error()">
        <!-- ════════════════════════════════════════════════════════════════════ -->
        <!-- TAB 1: ROLE PERMISSIONS                                             -->
        <!-- ════════════════════════════════════════════════════════════════════ -->
        <div *ngIf="activeTab() === 'roles'" class="tab-content">
          <!-- Role Selector Bar -->
          <div class="role-selector-bar card">
            <div style="display: flex; align-items: center; justify-content: space-between; flex-wrap: wrap; gap: 12px;">
              <div style="display: flex; align-items: center; gap: 10px;">
                <label style="font-weight: 600; font-size: 13px;">Selected Role:</label>
                <div class="btn-group">
                  <button
                    *ngFor="let role of roles()"
                    class="btn"
                    [class.btn-primary]="selectedRole()?.id === role.id"
                    [class.btn-ghost]="selectedRole()?.id !== role.id"
                    (click)="selectRole(role)">
                    {{ role.name }}
                  </button>
                </div>
              </div>

              <div style="display: flex; align-items: center; gap: 8px;">
                <button
                  class="btn btn-ghost btn-sm"
                  (click)="selectAllForCurrentRole()"
                  [disabled]="selectedRole()?.name === 'SUPER_ADMIN'">
                  Select All
                </button>
                <button
                  class="btn btn-ghost btn-sm"
                  (click)="clearAllForCurrentRole()"
                  [disabled]="selectedRole()?.name === 'SUPER_ADMIN'">
                  Clear All
                </button>
                <button
                  class="btn btn-primary"
                  (click)="saveRolePermissions()"
                  [disabled]="isSaving() || selectedRole()?.name === 'SUPER_ADMIN'">
                  {{ isSaving() ? 'Saving...' : 'Save Role Permissions' }}
                </button>
              </div>
            </div>

            <p *ngIf="selectedRole()?.name === 'SUPER_ADMIN'" style="margin-top: 10px; font-size: 12px; color: var(--text-muted);">
              ℹ️ The <strong>SUPER_ADMIN</strong> role has full access to all permissions across the system.
            </p>
          </div>

          <!-- Permissions Matrix by Module -->
          <div class="modules-grid">
            <div *ngFor="let group of groupedPermissions()" class="card module-card">
              <div class="module-card-header">
                <h3>{{ group.module }}</h3>
                <span class="badge badge-neutral">{{ group.permissions.length }} permissions</span>
              </div>
              <div class="module-permissions-list">
                <label
                  *ngFor="let perm of group.permissions"
                  class="permission-item"
                  [class.disabled]="selectedRole()?.name === 'SUPER_ADMIN'">
                  <input
                    type="checkbox"
                    [checked]="isPermissionAssigned(perm.id)"
                    (change)="togglePermission(perm.id, $event)"
                    [disabled]="selectedRole()?.name === 'SUPER_ADMIN'">
                  <div class="perm-info">
                    <span class="perm-name">{{ perm.name }}</span>
                    <span class="perm-desc">{{ perm.description || perm.name }}</span>
                  </div>
                </label>
              </div>
            </div>
          </div>
        </div>

        <!-- ════════════════════════════════════════════════════════════════════ -->
        <!-- TAB 2: USER OVERRIDES                                               -->
        <!-- ════════════════════════════════════════════════════════════════════ -->
        <div *ngIf="activeTab() === 'users'" class="tab-content">
          <div class="card" style="margin-bottom: 12px; padding: 10px 12px;">
            <div style="display: flex; align-items: center; gap: 12px; flex-wrap: wrap;">
              <div style="flex: 1; min-width: 220px;">
                <label class="form-label">Select User to Inspect & Override Permissions:</label>
                <select
                  class="filter-select"
                  style="width: 100%; max-width: 360px; height: 26px; font-size: 11px;"
                  [ngModel]="selectedUserId()"
                  (ngModelChange)="onSelectUser($event)">
                  <option value="">— Select a user —</option>
                  <option *ngFor="let user of users()" [value]="user.id">
                    {{ user.name }} ({{ user.email }}) — {{ user.roleName || 'No Role' }}
                  </option>
                </select>
              </div>

              <div *ngIf="effectivePerms()" style="display: flex; gap: 6px; align-items: flex-end;">
                <button class="btn btn-primary btn-sm" (click)="openOverrideModal()">
                  + Add Explicit Override
                </button>
              </div>
            </div>
          </div>

          <div *ngIf="isLoadingUserPerms()" class="loading-state">
            <div class="spinner"></div>
            <p>Loading user effective permissions...</p>
          </div>

          <div *ngIf="!isLoadingUserPerms() && effectivePerms()" class="user-perms-container">
            <!-- User Summary Bar -->
            <div class="card" style="background: var(--bg-surface-hover); border-color: var(--border); padding: 8px 12px; margin-bottom: 10px;">
              <div style="display: flex; justify-content: space-between; align-items: center; flex-wrap: wrap; gap: 8px;">
                <div>
                  <span style="font-weight: 700; font-size: 13px;">{{ selectedUserName() }}</span>
                  <span style="margin-left: 6px;" class="badge badge-info">{{ effectivePerms()?.roleName || 'No Role' }}</span>
                </div>
                <div style="display: flex; gap: 12px; font-size: 11px; color: var(--text-secondary);">
                  <span>Effective Permissions: <strong>{{ effectivePerms()?.effectivePermissions?.length || 0 }}</strong></span>
                  <span>Explicit Overrides: <strong>{{ effectivePerms()?.userOverrides?.length || 0 }}</strong></span>
                </div>
              </div>
            </div>

            <!-- Overrides Table -->
            <div class="card" style="margin-bottom: 14px;">
              <h3 style="margin-bottom: 8px; font-size: 12.5px;">Explicit User Overrides</h3>
              <div *ngIf="!effectivePerms()?.userOverrides?.length" style="padding: 12px; text-align: center; color: var(--text-muted); font-size: 11.5px;">
                No explicit user overrides configured. This user inherits all permissions standardly from their role.
              </div>
              <table *ngIf="effectivePerms()?.userOverrides?.length" class="crm-table" style="width: 100%;">
                <thead>
                  <tr>
                    <th>Permission</th>
                    <th>Module</th>
                    <th>Explicit Policy</th>
                    <th>Updated At</th>
                    <th style="text-align: right;">Action</th>
                  </tr>
                </thead>
                <tbody>
                  <tr *ngFor="let ov of effectivePerms()?.userOverrides">
                    <td>
                      <strong>{{ ov.permissionName }}</strong>
                      <div style="font-size: 10px; color: var(--text-muted);">{{ ov.description }}</div>
                    </td>
                    <td><span class="badge badge-neutral">{{ ov.module }}</span></td>
                    <td>
                      <span *ngIf="ov.granted" class="status-badge" style="background: rgba(16,185,129,0.12); color: #059669; font-weight: 600; font-size: 9.5px;">
                        ✓ EXPLICIT GRANT
                      </span>
                      <span *ngIf="!ov.granted" class="status-badge" style="background: rgba(239,68,68,0.12); color: #dc2626; font-weight: 600; font-size: 9.5px;">
                        ✕ EXPLICIT DENY
                      </span>
                    </td>
                    <td style="font-size: 11px; color: var(--text-muted);">{{ ov.updatedAt | date:'medium' }}</td>
                    <td style="text-align: right;">
                      <button class="btn btn-ghost btn-sm btn-delete" (click)="removeOverride(ov.permissionId)" title="Revert to role inheritance" style="font-size: 10.5px;">
                        Remove Override
                      </button>
                    </td>
                  </tr>
                </tbody>
              </table>
            </div>

            <!-- All Catalog Permissions Breakdown with Badges -->
            <div class="card">
              <h3 style="margin-bottom: 8px; font-size: 12.5px;">Catalog Effective Breakdown</h3>
              <div class="modules-grid">
                <div *ngFor="let group of groupedPermissions()" class="card module-card" style="margin-bottom: 0;">
                  <div class="module-card-header">
                    <h4>{{ group.module }}</h4>
                  </div>
                  <div class="module-permissions-list">
                    <div *ngFor="let perm of group.permissions" class="permission-item" style="cursor: default;">
                      <div class="perm-info" style="flex: 1;">
                        <span class="perm-name">{{ perm.name }}</span>
                        <span class="perm-desc">{{ perm.description || perm.name }}</span>
                      </div>
                      <div>
                        <span *ngIf="getUserPermStatus(perm) === 'DENIED_EXPLICIT'" class="status-badge" style="background: rgba(239,68,68,0.12); color: #dc2626; font-size: 9.5px; font-weight: 600;">
                          DENY (User)
                        </span>
                        <span *ngIf="getUserPermStatus(perm) === 'GRANTED_EXPLICIT'" class="status-badge" style="background: rgba(16,185,129,0.12); color: #059669; font-size: 9.5px; font-weight: 600;">
                          GRANT (User)
                        </span>
                        <span *ngIf="getUserPermStatus(perm) === 'INHERITED_ROLE'" class="status-badge" style="background: var(--color-brand-mint, #e2ede4); color: var(--color-brand-primary, #1e593a); border: 1px solid #c8ddce; font-size: 10px; font-weight: 600; padding: 2px 7px; border-radius: 4px;">
                          Role Inherited
                        </span>
                        <span *ngIf="getUserPermStatus(perm) === 'NOT_GRANTED'" class="status-badge" style="background: rgba(148,163,184,0.12); color: #64748b; font-size: 9.5px;">
                          Not Granted
                        </span>
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>

      <!-- ════════════════════════════════════════════════════════════════════ -->
      <!-- MODAL: ADD / EDIT USER OVERRIDE                                      -->
      <!-- ════════════════════════════════════════════════════════════════════ -->
      <div class="modal-backdrop" *ngIf="showOverrideModal()" (click)="closeOverrideModal()">
        <div class="crm-modal-container" (click)="$event.stopPropagation()" style="max-width: 440px; width: 100%;">
          <div class="crm-modal-header">
            <div class="crm-header-left">
              <div class="crm-type-badge-icon" style="background: #f0fdf4; color: #15803d;">
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"></path></svg>
              </div>
              <div class="crm-header-text-block">
                <div class="crm-modal-main-title">Permission Override</div>
                <div class="crm-modal-main-subtitle">Configure explicit user grant or deny policy</div>
              </div>
            </div>
            <button type="button" class="crm-modal-close-btn" (click)="closeOverrideModal()" title="Close">×</button>
          </div>
          <div style="padding: 14px 18px; display: flex; flex-direction: column; gap: 12px;">
            <div class="form-group" style="display: flex; flex-direction: column; gap: 3px;">
              <label class="form-label" style="font-size: 10px; font-weight: 600; color: #1e293b;">Target Permission</label>
              <select class="filter-select" [(ngModel)]="modalPermissionId" style="width: 100%; height: 28px; font-size: 11px; border-radius: 6px;">
                <option value="">— Select a permission —</option>
                <option *ngFor="let p of allPermissions()" [value]="p.id">
                  [{{ p.module }}] {{ p.name }}
                </option>
              </select>
            </div>

            <div class="form-group" style="display: flex; flex-direction: column; gap: 3px;">
              <label class="form-label" style="font-size: 10px; font-weight: 600; color: #1e293b;">Override Policy</label>
              <div style="display: flex; gap: 14px; margin-top: 4px;">
                <label style="display: flex; align-items: center; gap: 6px; cursor: pointer; font-size: 11px;">
                  <input type="radio" name="modalGranted" [value]="true" [(ngModel)]="modalGranted" style="accent-color: #1e593a;">
                  <span style="font-weight: 600; color: #15803d;">GRANT (Allow)</span>
                </label>
                <label style="display: flex; align-items: center; gap: 6px; cursor: pointer; font-size: 11px;">
                  <input type="radio" name="modalGranted" [value]="false" [(ngModel)]="modalGranted" style="accent-color: #ef4444;">
                  <span style="font-weight: 600; color: #dc2626;">DENY (Block)</span>
                </label>
              </div>
              <p style="font-size: 10px; color: #64748b; margin-top: 4px; line-height: 1.35;">
                Deny overrides take precedence over any role-level grants.
              </p>
            </div>

            <div style="display: flex; justify-content: flex-end; gap: 8px; margin-top: 4px; padding-top: 10px; border-top: 1px solid #f1f5f9;">
              <button class="btn btn-ghost" (click)="closeOverrideModal()" style="height: 28px; border-radius: 6px; font-size: 11px;">Cancel</button>
              <button class="btn btn-primary" (click)="saveUserOverride()" [disabled]="!modalPermissionId" style="height: 28px; border-radius: 6px; font-size: 11px;">
                Save Override
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  `,
  styles: [`
    .tab-pill-group {
      display: flex;
      background: #edf2ed;
      padding: 2px;
      border-radius: var(--radius-sm, 4px);
      border: 1px solid var(--border, #e2e8e2);
      gap: 2px;
    }
    .tab-pill {
      padding: 2.5px 7px;
      border: none;
      background: transparent;
      font-size: 9.5px;
      font-weight: 500;
      color: var(--text-secondary, #5f7566);
      border-radius: 3px;
      cursor: pointer;
      transition: all var(--transition, 0.15s ease);
    }
    .tab-pill.active {
      background: #ffffff;
      color: var(--color-brand-primary, #1e593a);
      font-weight: 600;
      box-shadow: 0 1px 3px rgba(0,0,0,0.06);
    }
    .role-selector-bar {
      margin-bottom: 6px;
      padding: 5px 8px;
      border-radius: var(--radius-md, 6px);
    }
    .btn-group {
      display: flex;
      gap: 4px;
      flex-wrap: wrap;
    }
    .modules-grid {
      display: grid;
      grid-template-columns: repeat(auto-fill, minmax(190px, 1fr));
      gap: 6px;
    }
    .module-card {
      margin-bottom: 0;
      padding: 6px 8px;
      border-radius: var(--radius-md, 6px);
      border: 1px solid var(--border, #e2e8e2);
      box-shadow: 0 1px 3px rgba(0,0,0,0.02);
    }
    .module-card-header {
      display: flex;
      justify-content: space-between;
      align-items: center;
      margin-bottom: 5px;
      padding-bottom: 4px;
      border-bottom: 1px solid var(--border, #e2e8e2);
    }
    .module-card-header h3, .module-card-header h4 {
      font-size: 10.5px;
      font-weight: 700;
      color: var(--text-primary, #112e1e);
      margin: 0;
      padding: 0;
      border: none;
    }
    .module-permissions-list {
      display: flex;
      flex-direction: column;
      gap: 3px;
    }
    .permission-item {
      display: flex;
      align-items: flex-start;
      gap: 6px;
      padding: 2.5px 5px;
      border-radius: var(--radius-sm, 4px);
      transition: background var(--transition, 0.15s ease);
      cursor: pointer;
    }
    .permission-item:hover {
      background: #f1f6f2;
    }
    .permission-item.disabled {
      cursor: not-allowed;
      opacity: 0.8;
    }
    .permission-item input[type="checkbox"] {
      margin-top: 1px;
      cursor: pointer;
      accent-color: var(--color-brand-primary, #1e593a);
    }
    .perm-info {
      display: flex;
      flex-direction: column;
      gap: 1px;
    }
    .perm-name {
      font-size: 9.5px;
      font-weight: 600;
      color: var(--text-primary, #112e1e);
      font-family: monospace;
    }
    .perm-desc {
      font-size: 8.5px;
      color: var(--text-secondary, #5f7566);
    }
    .modal-backdrop {
      position: fixed;
      top: 0; left: 0; right: 0; bottom: 0;
      background: rgba(17, 46, 30, 0.45);
      display: flex;
      align-items: center;
      justify-content: center;
      z-index: 1000;
      backdrop-filter: blur(2px);
      padding: 10px;
    }
    .modal-dialog {
      background: #ffffff;
      border: 1px solid var(--border, #e2e8e2);
      border-radius: var(--radius-md, 6px);
      box-shadow: 0 20px 25px -5px rgba(0, 0, 0, 0.1);
      width: 100%;
      max-height: 90vh;
      overflow-y: auto;
    }
    .modal-header {
      padding: 6px 10px;
      border-bottom: 1px solid var(--border, #e2e8e2);
      display: flex;
      justify-content: space-between;
      align-items: center;
    }
    .modal-body {
      padding: 8px 10px;
    }
    .modal-footer {
      padding: 6px 10px;
      border-top: 1px solid var(--border, #e2e8e2);
      display: flex;
      justify-content: flex-end;
      gap: 5px;
    }
  `]
})
export class AdminPermissionsPageComponent implements OnInit {
  private permissionsApi = inject(AdminPermissionsApiService);
  private userApi = inject(UserApiService);
  private toast = inject(ToastService);

  activeTab = signal<'roles' | 'users'>('roles');
  isLoading = signal(true);
  isSaving = signal(false);
  error = signal<string | null>(null);

  roles = signal<RoleDto[]>([]);
  allPermissions = signal<PermissionDto[]>([]);
  users = signal<UserAdminDto[]>([]);

  selectedRole = signal<RoleDto | null>(null);
  selectedPermissionIds = signal<Set<string>>(new Set());

  // User tab
  selectedUserId = signal<string>('');
  isLoadingUserPerms = signal(false);
  effectivePerms = signal<EffectivePermissionsResponse | null>(null);

  // Modal
  showOverrideModal = signal(false);
  modalPermissionId = '';
  modalGranted = true;

  groupedPermissions = computed<GroupedPermissions[]>(() => {
    const groups: { [key: string]: PermissionDto[] } = {};
    for (const p of this.allPermissions()) {
      const module = p.module || 'General';
      if (!groups[module]) groups[module] = [];
      groups[module].push(p);
    }
    return Object.keys(groups).sort().map(module => ({
      module,
      permissions: groups[module].sort((a, b) => a.name.localeCompare(b.name))
    }));
  });

  selectedUserName = computed(() => {
    const u = this.users().find(user => user.id === this.selectedUserId());
    return u ? `${u.name} (${u.email})` : '';
  });

  ngOnInit(): void {
    this.loadAll();
  }

  loadAll(): void {
    this.isLoading.set(true);
    this.error.set(null);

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

        if (rolesList.length > 0) {
          this.selectRole(rolesList[0]);
        }
        this.isLoading.set(false);
      },
      error: () => {
        this.error.set('Failed to load permissions configuration. Please try again.');
        this.isLoading.set(false);
      }
    });
  }

  selectRole(role: RoleDto): void {
    this.selectedRole.set(role);
    const assignedIds = new Set((role.permissions || []).map(p => p.id));
    this.selectedPermissionIds.set(assignedIds);
  }

  isPermissionAssigned(permId: string): boolean {
    if (this.selectedRole()?.name === 'SUPER_ADMIN') return true;
    return this.selectedPermissionIds().has(permId);
  }

  togglePermission(permId: string, event: Event): void {
    const checkbox = event.target as HTMLInputElement;
    const current = new Set(this.selectedPermissionIds());
    if (checkbox.checked) {
      current.add(permId);
    } else {
      current.delete(permId);
    }
    this.selectedPermissionIds.set(current);
  }

  selectAllForCurrentRole(): void {
    const all = new Set(this.allPermissions().map(p => p.id));
    this.selectedPermissionIds.set(all);
  }

  clearAllForCurrentRole(): void {
    this.selectedPermissionIds.set(new Set());
  }

  saveRolePermissions(): void {
    const role = this.selectedRole();
    if (!role) return;

    this.isSaving.set(true);
    const permissionIds = Array.from(this.selectedPermissionIds());

    this.permissionsApi.updateRolePermissions(role.id, permissionIds).subscribe({
      next: (res) => {
        this.isSaving.set(false);
        this.toast.success(`Role '${role.name}' permissions updated successfully.`);
        // Update local state
        this.roles.update(list => list.map(r => r.id === role.id ? res.data : r));
        this.selectedRole.set(res.data);
      },
      error: (err) => {
        this.isSaving.set(false);
        this.toast.error(err?.error?.error?.message || 'Failed to update role permissions');
      }
    });
  }

  // User Overrides Tab
  onSelectUser(userId: string): void {
    this.selectedUserId.set(userId);
    if (!userId) {
      this.effectivePerms.set(null);
      return;
    }
    this.loadUserEffectivePermissions(userId);
  }

  loadUserEffectivePermissions(userId: string): void {
    this.isLoadingUserPerms.set(true);
    this.permissionsApi.getUserEffectivePermissions(userId).subscribe({
      next: (res) => {
        this.effectivePerms.set(res.data);
        this.isLoadingUserPerms.set(false);
      },
      error: (err) => {
        this.isLoadingUserPerms.set(false);
        this.toast.error(err?.error?.error?.message || 'Failed to load user permissions');
      }
    });
  }

  getUserPermStatus(perm: PermissionDto): 'DENIED_EXPLICIT' | 'GRANTED_EXPLICIT' | 'INHERITED_ROLE' | 'NOT_GRANTED' {
    const ep = this.effectivePerms();
    if (!ep) return 'NOT_GRANTED';

    const override = (ep.userOverrides || []).find(o => o.permissionId === perm.id);
    if (override) {
      return override.granted ? 'GRANTED_EXPLICIT' : 'DENIED_EXPLICIT';
    }

    if (ep.rolePermissions && ep.rolePermissions.includes(perm.name)) {
      return 'INHERITED_ROLE';
    }

    if (ep.effectivePermissions && ep.effectivePermissions.includes(perm.name)) {
      return 'INHERITED_ROLE';
    }

    return 'NOT_GRANTED';
  }

  openOverrideModal(): void {
    this.modalPermissionId = '';
    this.modalGranted = true;
    this.showOverrideModal.set(true);
  }

  closeOverrideModal(): void {
    this.showOverrideModal.set(false);
  }

  saveUserOverride(): void {
    const userId = this.selectedUserId();
    if (!userId || !this.modalPermissionId) return;

    this.permissionsApi.setUserPermissionOverride(userId, {
      permissionId: this.modalPermissionId,
      granted: this.modalGranted
    }).subscribe({
      next: () => {
        this.toast.success('Permission override saved');
        this.closeOverrideModal();
        this.loadUserEffectivePermissions(userId);
      },
      error: (err) => {
        this.toast.error(err?.error?.error?.message || 'Failed to save override');
      }
    });
  }

  removeOverride(permissionId: string): void {
    const userId = this.selectedUserId();
    if (!userId) return;

    this.permissionsApi.removeUserPermissionOverride(userId, permissionId).subscribe({
      next: () => {
        this.toast.success('Override removed. Reverted to role inheritance.');
        this.loadUserEffectivePermissions(userId);
      },
      error: (err) => {
        this.toast.error(err?.error?.error?.message || 'Failed to remove override');
      }
    });
  }
}
