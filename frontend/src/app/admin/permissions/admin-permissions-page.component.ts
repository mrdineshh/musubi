import { Component, OnInit, inject, signal, computed, ChangeDetectionStrategy } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { forkJoin } from 'rxjs';
import { AdminPermissionsApiService, EffectivePermissionsResponse, UserPermissionResponse } from '../../core/services/api/admin-permissions-api.service';
import { UserApiService, RoleDto, PermissionDto, UserAdminDto } from '../../core/services/api/user-api.service';
import { ToastService } from '../../core/services/toast.service';
import { CrmDatePipe } from '../../shared/pipes/crm-date.pipe';

interface GroupedPermissions {
  module: string;
  permissions: PermissionDto[];
}

@Component({
  selector: 'crm-admin-permissions-page',
  standalone: true,
  imports: [CommonModule, FormsModule, CrmDatePipe],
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
          <div class="card role-selector-bar">
            <div class="role-selector-content">
              <div class="role-pills-wrap">
                <span class="role-label">Selected Role:</span>
                <div class="role-btn-group">
                  <button
                    *ngFor="let role of roles()"
                    class="btn btn-sm"
                    [class.btn-primary]="selectedRole()?.id === role.id"
                    [class.btn-secondary]="selectedRole()?.id !== role.id"
                    (click)="selectRole(role)">
                    {{ role.name }}
                  </button>
                </div>
              </div>

              <div class="role-actions-group">
                <button
                  class="btn btn-secondary btn-sm"
                  (click)="selectAllForCurrentRole()"
                  [disabled]="selectedRole()?.name === 'SUPER_ADMIN'">
                  Select All
                </button>
                <button
                  class="btn btn-secondary btn-sm"
                  (click)="clearAllForCurrentRole()"
                  [disabled]="selectedRole()?.name === 'SUPER_ADMIN'">
                  Clear All
                </button>
                <button
                  class="btn btn-primary btn-sm"
                  (click)="saveRolePermissions()"
                  [disabled]="isSaving() || selectedRole()?.name === 'SUPER_ADMIN'">
                  {{ isSaving() ? 'Saving...' : 'Save Role Permissions' }}
                </button>
              </div>
            </div>

            <p *ngIf="selectedRole()?.name === 'SUPER_ADMIN'" class="super-admin-note">
              ℹ️ The <strong>SUPER_ADMIN</strong> role has full access to all permissions across the system.
            </p>
          </div>

          <!-- Permissions Matrix in Single Unified Filling Card -->
          <div class="card catalog-card">
            <div class="catalog-card-header">
              <div>
                <h3 class="card-header-title">Role Permissions Matrix</h3>
                <p class="card-header-subtitle">Module permissions assigned to the {{ selectedRole()?.name || 'role' }}</p>
              </div>
              <span class="badge badge-subtle">{{ allPermissions().length }} permissions</span>
            </div>

            <div class="catalog-columns">
              <div *ngFor="let group of groupedPermissions()" class="category-block">
                <div class="category-header">
                  <h4 class="category-title">{{ group.module }}</h4>
                  <span class="badge badge-count">{{ group.permissions.length }}</span>
                </div>
                <div class="category-items">
                  <label
                    *ngFor="let perm of group.permissions"
                    class="role-perm-item"
                    [class.disabled]="selectedRole()?.name === 'SUPER_ADMIN'">
                    <input
                      type="checkbox"
                      [checked]="isPermissionAssigned(perm.id)"
                      (change)="togglePermission(perm.id, $event)"
                      [disabled]="selectedRole()?.name === 'SUPER_ADMIN'">
                    <div class="perm-text-block">
                      <span class="perm-key">{{ perm.name }}</span>
                      <span class="perm-desc">{{ perm.description || perm.name }}</span>
                    </div>
                  </label>
                </div>
              </div>
            </div>
          </div>
        </div>

        <!-- ════════════════════════════════════════════════════════════════════ -->
        <!-- TAB 2: USER OVERRIDES                                               -->
        <!-- ════════════════════════════════════════════════════════════════════ -->
        <div *ngIf="activeTab() === 'users'" class="tab-content">
          <!-- User Selection Panel -->
          <div class="card user-selector-card">
            <div class="user-selector-row">
              <div class="user-select-group">
                <label class="form-label" for="user-override-select">Select User to Inspect & Override Permissions:</label>
                <select
                  id="user-override-select"
                  class="filter-select user-select-control"
                  [ngModel]="selectedUserId()"
                  (ngModelChange)="onSelectUser($event)">
                  <option value="">— Select a user —</option>
                  <option *ngFor="let user of users()" [value]="user.id">
                    {{ user.name }} ({{ user.email }}) — {{ user.roleName || 'No Role' }}
                  </option>
                </select>
              </div>

              <div *ngIf="effectivePerms()" class="user-selector-action">
                <button class="btn btn-primary btn-sm" (click)="openOverrideModal()">
                  <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                    <line x1="12" y1="5" x2="12" y2="19"></line>
                    <line x1="5" y1="12" x2="19" y2="12"></line>
                  </svg>
                  Add Explicit Override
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
            <div class="card user-summary-card">
              <div class="user-summary-inner">
                <div class="user-info-meta">
                  <div class="user-avatar-badge">
                    {{ getUserInitials() }}
                  </div>
                  <div class="user-identity">
                    <div class="user-name-role">
                      <span class="user-name">{{ selectedUserObj()?.name || selectedUserName() }}</span>
                      <span class="badge badge-role">{{ effectivePerms()?.roleName || 'No Role' }}</span>
                    </div>
                    <span class="user-email" *ngIf="selectedUserObj()?.email">{{ selectedUserObj()?.email }}</span>
                  </div>
                </div>

                <div class="user-metrics-group">
                  <div class="metric-pill">
                    <span class="metric-label">Effective Permissions</span>
                    <span class="metric-value">{{ effectivePerms()?.effectivePermissions?.length || 0 }}</span>
                  </div>
                  <div class="metric-pill">
                    <span class="metric-label">Explicit Overrides</span>
                    <span class="metric-value" [class.metric-highlight]="(effectivePerms()?.userOverrides?.length || 0) > 0">
                      {{ effectivePerms()?.userOverrides?.length || 0 }}
                    </span>
                  </div>
                </div>
              </div>
            </div>

            <!-- Explicit User Overrides Section -->
            <div class="card section-card">
              <div class="section-card-header">
                <h3 class="section-title">Explicit User Overrides</h3>
              </div>

              <div *ngIf="!effectivePerms()?.userOverrides?.length" class="empty-overrides-state">
                <div class="empty-icon-shield">
                  <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75">
                    <path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"></path>
                  </svg>
                </div>
                <p class="empty-overrides-text">
                  No explicit user overrides configured. This user inherits all permissions standardly from their role.
                </p>
              </div>

              <div *ngIf="effectivePerms()?.userOverrides?.length" class="table-responsive">
                <table class="data-table">
                  <thead>
                    <tr>
                      <th>Permission</th>
                      <th>Module</th>
                      <th>Explicit Policy</th>
                      <th>Updated At</th>
                      <th class="text-right">Action</th>
                    </tr>
                  </thead>
                  <tbody>
                    <tr *ngFor="let ov of effectivePerms()?.userOverrides">
                      <td>
                        <div class="perm-table-cell">
                          <span class="perm-key">{{ ov.permissionName }}</span>
                          <span class="perm-desc" *ngIf="ov.description">{{ ov.description }}</span>
                        </div>
                      </td>
                      <td><span class="badge badge-subtle">{{ ov.module }}</span></td>
                      <td>
                        <span *ngIf="ov.granted" class="status-badge-custom badge-grant">
                          ✓ EXPLICIT GRANT
                        </span>
                        <span *ngIf="!ov.granted" class="status-badge-custom badge-deny">
                          ✕ EXPLICIT DENY
                        </span>
                      </td>
                      <td><span class="date-cell">{{ ov.updatedAt | crmDate:'datetime' }}</span></td>
                      <td class="text-right">
                        <button class="btn btn-secondary btn-sm btn-delete-text" (click)="removeOverride(ov.permissionId)" title="Revert to role inheritance">
                          Remove Override
                        </button>
                      </td>
                    </tr>
                  </tbody>
                </table>
              </div>
            </div>

            <!-- Catalog Effective Breakdown (Single Complete Filling Card) -->
            <div class="card catalog-card">
              <div class="catalog-card-header">
                <div>
                  <h3 class="card-header-title">Catalog Effective Breakdown</h3>
                  <p class="card-header-subtitle">Complete permission breakdown for {{ selectedUserObj()?.name || 'user' }} across all modules</p>
                </div>
                <span class="badge badge-subtle">{{ allPermissions().length }} permissions</span>
              </div>

              <div class="catalog-columns">
                <div *ngFor="let group of groupedPermissions()" class="category-block">
                  <div class="category-header">
                    <h4 class="category-title">{{ group.module }}</h4>
                    <span class="badge badge-count">{{ group.permissions.length }}</span>
                  </div>
                  <div class="category-items">
                    <div *ngFor="let perm of group.permissions" class="permission-row">
                      <div class="perm-text-block">
                        <span class="perm-key">{{ perm.name }}</span>
                        <span class="perm-desc">{{ perm.description || perm.name }}</span>
                      </div>
                      <div class="perm-status-wrap">
                        <span *ngIf="getUserPermStatus(perm) === 'DENIED_EXPLICIT'" class="perm-status-pill status-deny" title="Explicitly denied for this user">
                          Explicitly Denied
                        </span>
                        <span *ngIf="getUserPermStatus(perm) === 'GRANTED_EXPLICIT'" class="perm-status-pill status-grant" title="Explicitly granted for this user">
                          Explicitly Granted
                        </span>
                        <span *ngIf="getUserPermStatus(perm) === 'INHERITED_ROLE'" class="perm-status-pill status-inherited" title="Granted via assigned role">
                          Role Inherited
                        </span>
                        <span *ngIf="getUserPermStatus(perm) === 'NOT_GRANTED'" class="perm-status-pill status-not-granted" title="Not granted">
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
        <div class="modal-dialog" (click)="$event.stopPropagation()">
          <div class="modal-header">
            <div class="modal-header-left">
              <div class="modal-badge-icon">
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                  <path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"></path>
                </svg>
              </div>
              <div>
                <h3 class="modal-title">Add Permission Override</h3>
                <p class="modal-subtitle">Configure explicit user grant or deny policy</p>
              </div>
            </div>
            <button type="button" class="btn-close" (click)="closeOverrideModal()" aria-label="Close">✕</button>
          </div>

          <div class="modal-body">
            <div class="form-group">
              <label class="form-label" for="override-perm-select">Target Permission <span class="required">*</span></label>
              <select id="override-perm-select" class="filter-select" [(ngModel)]="modalPermissionId">
                <option value="">— Select a permission —</option>
                <option *ngFor="let p of allPermissions()" [value]="p.id">
                  [{{ p.module }}] {{ p.name }}
                </option>
              </select>
            </div>

            <div class="form-group">
              <label class="form-label">Override Policy <span class="required">*</span></label>
              <div class="policy-radio-group">
                <label class="policy-radio-label policy-grant">
                  <input type="radio" name="modalGranted" [value]="true" [(ngModel)]="modalGranted">
                  <span>GRANT (Allow)</span>
                </label>
                <label class="policy-radio-label policy-deny">
                  <input type="radio" name="modalGranted" [value]="false" [(ngModel)]="modalGranted">
                  <span>DENY (Block)</span>
                </label>
              </div>
              <p class="form-hint">
                Deny overrides take precedence over any role-level grants.
              </p>
            </div>
          </div>

          <div class="modal-footer">
            <button class="btn btn-secondary" (click)="closeOverrideModal()">Cancel</button>
            <button class="btn btn-primary" (click)="saveUserOverride()" [disabled]="!modalPermissionId">
              Save Override
            </button>
          </div>
        </div>
      </div>
    </div>
  `,
  styles: [`
    .page-container {
      padding: 0;
      max-width: 1400px;
      margin: 0 auto;
    }

    .page-header {
      display: flex;
      justify-content: space-between;
      align-items: flex-start;
      margin-bottom: 8px;
      gap: 8px;
      flex-wrap: wrap;
    }

    .page-title {
      font-size: 21px;
      font-weight: 800;
      color: var(--text-primary, #0a2342);
      margin: 0 0 2px;
      letter-spacing: -0.025em;
      line-height: 1.15;
    }

    .page-subtitle {
      font-size: 10.5px;
      color: var(--text-muted, #64748b);
      margin: 0;
    }

    .tab-pill-group {
      display: flex;
      background: #edeff2;
      padding: 2px;
      border-radius: var(--radius-sm, 4px);
      border: 1px solid var(--border, #e2e5e8);
      gap: 2px;
    }

    .tab-pill {
      padding: 3px 9px;
      border: none;
      background: transparent;
      font-size: 10px;
      font-weight: 550;
      color: var(--text-secondary, #334155);
      border-radius: 5px;
      cursor: pointer;
      transition: all var(--transition, 0.15s ease);
      font-family: inherit;
    }

    .tab-pill.active {
      background: #ffffff;
      color: var(--primary, #104b7f);
      font-weight: 650;
      box-shadow: 0 1px 2px rgba(0, 0, 0, 0.06);
    }

    .card {
      background: var(--bg-surface, #ffffff);
      border: 1px solid var(--border, #e2e5e8);
      border-radius: var(--radius-lg, 11px);
      box-shadow: var(--shadow-sm);
      margin-bottom: 8px;
    }

    /* Role Selector Bar */
    .role-selector-bar {
      padding: 8px 12px;
    }

    .role-selector-content {
      display: flex;
      align-items: center;
      justify-content: space-between;
      flex-wrap: wrap;
      gap: 10px;
    }

    .role-pills-wrap {
      display: flex;
      align-items: center;
      gap: 8px;
      flex-wrap: wrap;
    }

    .role-label {
      font-weight: 650;
      font-size: 10.5px;
      color: var(--text-primary, #0a2342);
    }

    .role-btn-group {
      display: flex;
      gap: 4px;
      flex-wrap: wrap;
    }

    .role-actions-group {
      display: flex;
      align-items: center;
      gap: 6px;
      flex-wrap: wrap;
    }

    .super-admin-note {
      margin-top: 8px;
      padding-top: 6px;
      border-top: 1px solid var(--border-light, #edeff2);
      font-size: 10px;
      color: var(--text-muted, #64748b);
    }

    /* User Selector Card */
    .user-selector-card {
      padding: 8px 12px;
    }

    .user-selector-row {
      display: flex;
      align-items: flex-end;
      justify-content: space-between;
      gap: 12px;
      flex-wrap: wrap;
    }

    .user-select-group {
      flex: 1;
      min-width: 260px;
      max-width: 520px;
      display: flex;
      flex-direction: column;
      gap: 3px;
    }

    .user-select-control {
      width: 100%;
      height: 28px;
      font-size: 10.5px;
      border: 1px solid var(--border-dark, #d4d8dc);
      border-radius: var(--radius-sm, 6px);
      transition: border-color 0.16s ease, box-shadow 0.16s ease;
    }
    .user-select-control:hover {
      border-color: #9ba6b3;
    }
    .user-select-control:focus {
      outline: none;
      border-color: #104b7f;
      box-shadow: 0 0 0 2px rgba(16, 75, 127, 0.14);
    }

    .user-selector-action {
      flex-shrink: 0;
    }

    /* User Summary Bar */
    .user-summary-card {
      padding: 8px 12px;
      background: #f8fafc;
      border-color: #c9cfd6;
    }

    .user-summary-inner {
      display: flex;
      justify-content: space-between;
      align-items: center;
      flex-wrap: wrap;
      gap: 10px;
    }

    .user-info-meta {
      display: flex;
      align-items: center;
      gap: 8px;
      min-width: 0;
    }

    .user-avatar-badge {
      width: 26px;
      height: 26px;
      border-radius: 50%;
      background: #e1e7ee;
      color: #062e57;
      border: 1px solid #c6d1dd;
      font-size: 10px;
      font-weight: 700;
      display: flex;
      align-items: center;
      justify-content: center;
      flex-shrink: 0;
    }

    .user-identity {
      display: flex;
      flex-direction: column;
      gap: 1px;
      min-width: 0;
    }

    .user-name-role {
      display: flex;
      align-items: center;
      gap: 6px;
      flex-wrap: wrap;
    }

    .user-name {
      font-size: 12px;
      font-weight: 700;
      color: var(--text-primary, #0a2342);
    }

    .user-email {
      font-size: 9.5px;
      color: var(--text-muted, #64748b);
    }

    .user-metrics-group {
      display: flex;
      align-items: center;
      gap: 8px;
      flex-wrap: wrap;
    }

    .metric-pill {
      display: flex;
      align-items: center;
      gap: 6px;
      padding: 3px 8px;
      background: #ffffff;
      border: 1px solid var(--border, #e2e5e8);
      border-radius: var(--radius-sm, 4px);
    }

    .metric-label {
      font-size: 9.5px;
      color: var(--text-secondary, #334155);
      font-weight: 500;
    }

    .metric-value {
      font-size: 11px;
      font-weight: 700;
      color: var(--text-primary, #0a2342);
    }

    .metric-highlight {
      color: var(--primary, #104b7f);
    }

    /* Section Card */
    .section-card {
      overflow: hidden;
      margin-bottom: 8px;
    }

    .section-card-header {
      padding: 8px 12px;
      border-bottom: 1px solid var(--border-light, #edeff2);
      background: #f8fafc;
    }

    .section-title {
      font-size: 11.5px;
      font-weight: 700;
      color: var(--text-primary, #0a2342);
      margin: 0;
    }

    .empty-overrides-state {
      padding: 18px 14px;
      text-align: center;
      display: flex;
      flex-direction: column;
      align-items: center;
      justify-content: center;
      gap: 6px;
    }

    .empty-icon-shield {
      width: 32px;
      height: 32px;
      border-radius: 50%;
      background: #e1e7ee;
      color: #062e57;
      border: 1px solid #c6d1dd;
      display: flex;
      align-items: center;
      justify-content: center;
    }

    .empty-overrides-text {
      font-size: 10.5px;
      color: var(--text-muted, #64748b);
      margin: 0;
      max-width: 500px;
    }

    /* Data Table for Overrides */
    .table-responsive {
      overflow-x: auto;
    }

    .data-table {
      width: 100%;
      border-collapse: collapse;
      font-size: 10px;
    }

    .data-table th {
      padding: 6px 10px;
      text-align: left;
      font-size: 8.5px;
      font-weight: 650;
      text-transform: uppercase;
      letter-spacing: 0.04em;
      color: var(--text-muted, #64748b);
      background: #f9fafb;
      border-bottom: 1px solid var(--border-light, #edeff2);
    }

    .data-table td {
      padding: 6px 10px;
      border-bottom: 1px solid var(--border-light, #edeff2);
      color: var(--text-primary, #0a2342);
      vertical-align: middle;
    }

    .data-table tr:hover td {
      background: #e4f0fa;
    }

    .perm-table-cell {
      display: flex;
      flex-direction: column;
      gap: 1px;
    }

    .text-right {
      text-align: right;
    }

    .date-cell {
      font-size: 9.5px;
      color: var(--text-muted, #64748b);
    }

    .status-badge-custom {
      display: inline-flex;
      padding: 2px 7px;
      border-radius: 6px;
      font-size: 9px;
      font-weight: 650;
      letter-spacing: 0.02em;
    }

    .badge-grant {
      background: #ebf4fa;
      color: #114f83;
      border: 1px solid #ddecf7;
    }

    .badge-deny {
      background: #fee2e2;
      color: #b91c1c;
      border: 1px solid #fca5a5;
    }

    .btn-delete-text {
      color: #b91c1c;
    }

    .btn-delete-text:hover {
      background: #fee2e2;
      border-color: #fca5a5;
      color: #991b1b;
    }

    /* Unified Catalog Card & Columns */
    .catalog-card {
      overflow: hidden;
      margin-bottom: 8px;
    }

    .catalog-card-header {
      padding: 8px 14px;
      border-bottom: 1px solid var(--border-light, #edeff2);
      background: #f8fafc;
      display: flex;
      justify-content: space-between;
      align-items: center;
      gap: 10px;
    }

    .card-header-title {
      font-size: 12px;
      font-weight: 700;
      color: var(--text-primary, #0a2342);
      margin: 0;
    }

    .card-header-subtitle {
      font-size: 9.5px;
      color: var(--text-muted, #64748b);
      margin: 1px 0 0;
    }

    .catalog-columns {
      column-count: 4;
      column-gap: 14px;
      column-rule: 1px solid #edeff2;
      padding: 10px 14px;
    }

    @media (max-width: 1300px) {
      .catalog-columns {
        column-count: 3;
      }
    }

    @media (max-width: 950px) {
      .catalog-columns {
        column-count: 2;
      }
    }

    @media (max-width: 620px) {
      .catalog-columns {
        column-count: 1;
      }
    }

    .category-block {
      break-inside: avoid-column;
      page-break-inside: avoid;
      display: inline-block;
      width: 100%;
      margin-bottom: 12px;
      padding-bottom: 8px;
      border-bottom: 1px solid #f0f2f4;
    }

    .category-header {
      display: flex;
      justify-content: space-between;
      align-items: center;
      padding-bottom: 4px;
      margin-bottom: 4px;
      border-bottom: 1.5px solid #dbe0e6;
    }

    .category-title {
      font-size: 11px;
      font-weight: 750;
      color: var(--text-primary, #0a2342);
      text-transform: uppercase;
      letter-spacing: 0.04em;
      margin: 0;
    }

    .badge-count {
      font-size: 8.5px;
      font-weight: 600;
      padding: 1px 5px;
      background: #eef0f3;
      color: #2d3845;
      border-radius: 5px;
    }

    .category-items {
      display: flex;
      flex-direction: column;
      gap: 1px;
    }

    .permission-row {
      display: flex;
      align-items: flex-start;
      justify-content: space-between;
      gap: 8px;
      padding: 3.5px 5px;
      border-radius: var(--radius-sm, 4px);
      transition: background 0.12s ease;
    }

    .permission-row:hover {
      background: #e4f0fa;
    }

    .role-perm-item {
      display: flex;
      align-items: flex-start;
      gap: 7px;
      padding: 3.5px 5px;
      border-radius: var(--radius-sm, 4px);
      cursor: pointer;
      transition: background 0.12s ease;
    }

    .role-perm-item:hover {
      background: #e4f0fa;
    }

    .role-perm-item.disabled {
      cursor: not-allowed;
      opacity: 0.85;
    }

    .role-perm-item input[type="checkbox"] {
      margin-top: 2px;
      cursor: pointer;
      accent-color: var(--primary, #104b7f);
      flex-shrink: 0;
    }

    .perm-text-block {
      display: flex;
      flex-direction: column;
      gap: 1px;
      flex: 1;
      min-width: 0;
    }

    .perm-key {
      font-size: 10px;
      font-weight: 600;
      color: var(--text-primary, #0a2342);
      font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
      letter-spacing: -0.01em;
      word-break: break-word;
    }

    .perm-desc {
      font-size: 9px;
      color: var(--text-secondary, #334155);
      line-height: 1.35;
      word-break: break-word;
    }

    .perm-status-wrap {
      flex-shrink: 0;
      margin-top: 1px;
    }

    .perm-status-pill {
      display: inline-flex;
      align-items: center;
      padding: 1.5px 6px;
      border-radius: 6px;
      font-size: 8.5px;
      font-weight: 600;
      white-space: nowrap;
    }

    .status-inherited {
      background: #e1e7ee;
      color: #062e57;
      border: 1px solid #c6d1dd;
    }

    .status-not-granted {
      background: #f1f2f4;
      color: #64748b;
      border: 1px solid #e2e5e8;
      font-weight: 500;
    }

    .status-grant {
      background: #ebf4fa;
      color: #114f83;
      border: 1px solid #ddecf7;
    }

    .status-deny {
      background: #fee2e2;
      color: #b91c1c;
      border: 1px solid #fca5a5;
    }

    .badge {
      display: inline-flex;
      padding: 1.5px 6px;
      border-radius: 6px;
      font-size: 9px;
      font-weight: 600;
    }

    .badge-role {
      background: #f2f3f5;
      color: #2d3845;
      border: 1px solid #dce0e4;
    }

    .badge-subtle {
      background: #f4f5f6;
      color: #4a535e;
      border: 1px solid #dbdfe3;
    }

    .loading-state, .empty-state {
      text-align: center;
      padding: 28px 16px;
      color: var(--text-muted, #64748b);
      font-size: 11px;
    }

    .spinner {
      width: 20px;
      height: 20px;
      border: 2px solid rgba(16, 75, 127, 0.15);
      border-top-color: var(--primary, #104b7f);
      border-radius: 50%;
      animation: spin 0.7s linear infinite;
      margin: 0 auto 8px;
    }

    @keyframes spin {
      to { transform: rotate(360deg); }
    }

    .text-danger {
      color: #ef4444;
      margin-bottom: 8px;
    }

    /* Modal */
    .modal-backdrop {
      position: fixed;
      top: 0; left: 0; right: 0; bottom: 0;
      background: rgba(0, 24, 48, 0.45);
      display: flex;
      align-items: center;
      justify-content: center;
      z-index: 1000;
      backdrop-filter: blur(4px);
      padding: 10px;
      animation: fadeIn 0.15s ease-out;
    }

    @keyframes fadeIn {
      from { opacity: 0; }
      to { opacity: 1; }
    }

    .modal-dialog {
      background: #ffffff;
      border: 1px solid var(--border, #e2e5e8);
      border-radius: var(--radius-md, 6px);
      box-shadow: 0 20px 48px -12px rgba(15, 23, 42, 0.16);
      width: 100%;
      max-width: 440px;
      overflow: hidden;
    }

    .modal-header {
      padding: 10px 14px;
      border-bottom: 1px solid var(--border-light, #edeff2);
      display: flex;
      justify-content: space-between;
      align-items: center;
      background: #f8fafc;
    }

    .modal-header-left {
      display: flex;
      align-items: center;
      gap: 8px;
    }

    .modal-badge-icon {
      width: 28px;
      height: 28px;
      border-radius: var(--radius-sm, 4px);
      background: #e1e7ee;
      color: #062e57;
      border: 1px solid #c6d1dd;
      display: flex;
      align-items: center;
      justify-content: center;
      flex-shrink: 0;
    }

    .modal-title {
      font-size: 12.5px;
      font-weight: 700;
      color: var(--text-primary, #0a2342);
      margin: 0;
    }

    .modal-subtitle {
      font-size: 9.5px;
      color: var(--text-muted, #64748b);
      margin: 0;
    }

    .btn-close {
      border: none;
      background: transparent;
      font-size: 14px;
      cursor: pointer;
      color: var(--text-muted, #64748b);
      padding: 2px 6px;
      line-height: 1;
      border-radius: var(--radius-sm, 4px);
    }

    .btn-close:hover {
      background: var(--green-50, #eef6fb);
      color: var(--text-primary, #0a2342);
    }

    .modal-body {
      padding: 14px 16px;
      display: flex;
      flex-direction: column;
      gap: 12px;
    }

    .form-group {
      display: flex;
      flex-direction: column;
      gap: 3px;
    }

    .form-label {
      font-size: 10px;
      font-weight: 600;
      color: var(--text-primary, #0a2342);
    }

    .required {
      color: #ef4444;
    }

    .policy-radio-group {
      display: flex;
      gap: 12px;
      margin-top: 3px;
    }

    .policy-radio-label {
      display: flex;
      align-items: center;
      gap: 6px;
      cursor: pointer;
      font-size: 10.5px;
      font-weight: 600;
    }

    .policy-grant span {
      color: #114f83;
    }

    .policy-grant input[type="radio"] {
      accent-color: #104b7f;
    }

    .policy-deny span {
      color: #b91c1c;
    }

    .policy-deny input[type="radio"] {
      accent-color: #ef4444;
    }

    .form-hint {
      font-size: 9.5px;
      color: var(--text-muted, #64748b);
      margin-top: 3px;
      line-height: 1.35;
    }

    .modal-footer {
      padding: 10px 16px;
      border-top: 1px solid var(--border-light, #edeff2);
      background: #fafaf8;
      display: flex;
      justify-content: flex-end;
      gap: 8px;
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

  selectedUserObj = computed(() => {
    return this.users().find(user => user.id === this.selectedUserId()) || null;
  });

  selectedUserName = computed(() => {
    const u = this.selectedUserObj();
    return u ? `${u.name} (${u.email})` : '';
  });

  getUserInitials(): string {
    const name = this.selectedUserObj()?.name || '';
    if (!name) return '?';
    return name.split(' ').map((n) => n[0]).join('').toUpperCase().slice(0, 2);
  }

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
