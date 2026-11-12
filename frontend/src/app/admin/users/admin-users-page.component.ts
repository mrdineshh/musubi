import { Component, OnInit, inject, signal, computed, ChangeDetectionStrategy } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { RouterModule } from '@angular/router';
import { forkJoin } from 'rxjs';
import { UserApiService, UserAdminDto, RoleDto, UpdateUserRoleRequest, CreateUserRequest } from '../../core/services/api/user-api.service';
import { RbacService } from '../../core/auth/rbac.service';
import { ToastService } from '../../core/services/toast.service';
import { CrmDatePipe } from '../../shared/pipes/crm-date.pipe';

@Component({
  selector: 'crm-admin-users-page',
  standalone: true,
  imports: [CommonModule, FormsModule, RouterModule, CrmDatePipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="users-page-container">
      <!-- Breadcrumbs & Page Header -->
      <div class="page-header-row">
        <div>
          <div class="breadcrumbs">
            <span class="breadcrumb-root">Administration</span>
            <span class="breadcrumb-sep">/</span>
            <span class="breadcrumb-current">User Management</span>
          </div>
          <h1 class="page-title">User Management</h1>
          <p class="page-subtitle">Control user onboarding, roles, teams, and account status across the CRM.</p>
        </div>
        <button
          *ngIf="rbac.can('user.create')"
          class="btn btn-primary"
          (click)="openCreateUserModal()"
          id="btn-add-user"
        >
          <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5">
            <line x1="12" y1="5" x2="12" y2="19"></line>
            <line x1="5" y1="12" x2="19" y2="12"></line>
          </svg>
          Add User
        </button>
      </div>

      <!-- KPI Summary Metric Strip -->
      <div class="stats-strip" *ngIf="!isLoading() && !error()">
        <div class="stat-pill-card">
          <span class="stat-pill-value">{{ totalUsersCount() }}</span>
          <span class="stat-pill-label">Total Users</span>
        </div>
        <div class="stat-pill-card">
          <span class="stat-pill-value stat-pill-value--active">{{ activeUsersCount() }}</span>
          <span class="stat-pill-label">Active Users</span>
        </div>
        <div class="stat-pill-card">
          <span class="stat-pill-value">{{ salesManagersCount() }}</span>
          <span class="stat-pill-label">Sales Managers</span>
        </div>
        <div class="stat-pill-card">
          <span class="stat-pill-value">{{ salesRepsCount() }}</span>
          <span class="stat-pill-label">Sales Reps</span>
        </div>
        <div class="stat-pill-card">
          <span class="stat-pill-value">{{ adminsCount() }}</span>
          <span class="stat-pill-label">Administrators</span>
        </div>
      </div>

      <!-- Unified Search and Filter Toolbar -->
      <div class="toolbar-card">
        <div class="toolbar-flex">
          <!-- Search Input -->
          <div class="search-wrap">
            <svg class="search-icon" width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
              <circle cx="11" cy="11" r="8"></circle>
              <line x1="21" y1="21" x2="16.65" y2="16.65"></line>
            </svg>
            <input
              type="text"
              class="crm-form-input search-field"
              placeholder="Search users by name or email..."
              [ngModel]="searchQuery()"
              (ngModelChange)="searchQuery.set($event)"
            />
            <button
              *ngIf="searchQuery()"
              type="button"
              class="search-clear-btn"
              (click)="searchQuery.set('')"
              title="Clear search"
            >
              ✕
            </button>
          </div>

          <!-- Role Filter -->
          <div class="filter-dropdown-wrap">
            <select
              class="crm-form-select filter-select-control"
              [ngModel]="roleFilter()"
              (ngModelChange)="roleFilter.set($event)"
            >
              <option value="ALL">All Roles</option>
              <option *ngFor="let role of roles()" [value]="role.name">{{ formatRoleName(role.name) }}</option>
            </select>
          </div>

          <!-- Status Filter -->
          <div class="filter-dropdown-wrap">
            <select
              class="crm-form-select filter-select-control"
              [ngModel]="statusFilter()"
              (ngModelChange)="statusFilter.set($event)"
            >
              <option value="ALL">All Status</option>
              <option value="ACTIVE">Active Only</option>
              <option value="INACTIVE">Deactivated Only</option>
            </select>
          </div>

          <!-- Reset Filter Button if active -->
          <button
            *ngIf="hasActiveFilters()"
            type="button"
            class="btn btn-ghost btn-sm reset-filter-btn"
            (click)="resetFilters()"
          >
            Reset Filters
          </button>
        </div>
      </div>

      <!-- Loading State -->
      <div class="loading-state-card" *ngIf="isLoading()">
        <div class="spinner"></div>
        <p>Loading user accounts and roles...</p>
      </div>

      <!-- Error State -->
      <div class="error-state-card" *ngIf="!isLoading() && error()">
        <div class="error-icon">✕</div>
        <p class="error-message">{{ error() }}</p>
        <button class="btn btn-secondary btn-sm" (click)="loadData()">Retry</button>
      </div>

      <!-- Users Table Card -->
      <div class="table-card" *ngIf="!isLoading() && !error()">
        <div class="table-scroll-container">
          <table class="crm-users-table">
            <thead>
              <tr>
                <th style="width: 280px;">User</th>
                <th style="width: 170px;">Role</th>
                <th style="width: 160px;">Primary Team</th>
                <th style="width: 130px;">Status</th>
                <th style="width: 110px;">Joined</th>
                <th style="width: 110px; text-align: right;">Actions</th>
              </tr>
            </thead>
            <tbody>
              <tr *ngFor="let user of filteredUsers()" class="user-row">
                <!-- User Info -->
                <td>
                  <div class="user-cell">
                    <div class="user-avatar-circle">
                      <img *ngIf="user.profilePicture" [src]="user.profilePicture" [alt]="user.name || user.email" class="avatar-img" (error)="user.profilePicture = null">
                      <span *ngIf="!user.profilePicture">{{ getInitials(user.name || user.email) }}</span>
                    </div>
                    <div class="user-info-text">
                      <div class="user-name-line">
                        <span class="user-name">{{ user.name || 'Invited User' }}</span>
                        <span *ngIf="isBootstrapAdmin(user)" class="super-admin-pill">Super Admin</span>
                      </div>
                      <div class="user-email">{{ user.email }}</div>
                    </div>
                  </div>
                </td>

                <!-- Role Selector -->
                <td>
                  <select
                    [id]="'role-' + user.id"
                    [ngModel]="user.roleId || ''"
                    (ngModelChange)="onRoleSelect(user, $event)"
                    [disabled]="savingUserId() === user.id || isBootstrapAdmin(user) || (!rbac.isSuperAdmin() && user.roleName === 'SUPER_ADMIN')"
                    [title]="isBootstrapAdmin(user) ? 'Bootstrap Super Admin role is protected' : 'Select role'"
                    class="crm-form-select table-role-select"
                  >
                    <option value="" disabled>— Select Role —</option>
                    <option
                      *ngFor="let role of assignableRoles(user)"
                      [value]="role.id">
                      {{ formatRoleName(role.name) }}
                    </option>
                  </select>
                </td>

                <!-- Primary Team -->
                <td>
                  <span *ngIf="user.primaryTeam" class="team-badge">
                    {{ user.primaryTeam.name }}
                  </span>
                  <span *ngIf="!user.primaryTeam" class="empty-dash">—</span>
                </td>

                <!-- Status Toggle + Badge -->
                <td>
                  <label class="status-toggle-wrap" [style.cursor]="isBootstrapAdmin(user) || (!rbac.isSuperAdmin() && user.roleName === 'SUPER_ADMIN') ? 'not-allowed' : 'pointer'">
                    <input
                      type="checkbox"
                      [id]="'active-' + user.id"
                      [checked]="user.isActive"
                      (change)="onActiveChange(user, $event)"
                      [disabled]="savingUserId() === user.id || isBootstrapAdmin(user) || (!rbac.isSuperAdmin() && user.roleName === 'SUPER_ADMIN')"
                      [title]="isBootstrapAdmin(user) ? 'Bootstrap Super Admin account cannot be deactivated' : 'Toggle active status'"
                      class="status-checkbox"
                    />
                    <span class="status-pill" [class.status-active]="user.isActive" [class.status-inactive]="!user.isActive">
                      <span class="status-dot"></span>
                      {{ user.isActive ? 'Active' : 'Deactivated' }}
                    </span>
                  </label>
                </td>

                <!-- Joined Date -->
                <td class="joined-cell">
                  {{ user.createdAt | crmDate }}
                </td>

                <!-- Actions -->
                <td class="actions-cell">
                  <div class="actions-wrap">
                    <span *ngIf="savingUserId() === user.id" class="status-indicator-text saving">Saving...</span>
                    <span *ngIf="savedUserId() === user.id" class="status-indicator-text saved">✓ Saved</span>
                    <span *ngIf="deletingUserId() === user.id" class="status-indicator-text deleting">Deleting...</span>

                    <button
                      *ngIf="canDeleteUser(user) && savingUserId() !== user.id && deletingUserId() !== user.id"
                      type="button"
                      class="btn btn-secondary btn-sm delete-btn"
                      (click)="confirmDeleteUser(user)"
                      title="Delete user account"
                    >
                      <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                        <polyline points="3 6 5 6 21 6"></polyline>
                        <path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"></path>
                      </svg>
                      Delete
                    </button>
                  </div>
                </td>
              </tr>
            </tbody>
          </table>

          <!-- Empty state inside table -->
          <div *ngIf="filteredUsers().length === 0" class="empty-table-state">
            <div class="empty-icon-circle">
              <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5">
                <circle cx="11" cy="11" r="8"></circle>
                <line x1="21" y1="21" x2="16.65" y2="16.65"></line>
              </svg>
            </div>
            <h4>No matching users found</h4>
            <p>Try adjusting your search keywords or filter criteria.</p>
            <button *ngIf="hasActiveFilters()" class="btn btn-secondary btn-sm" (click)="resetFilters()" style="margin-top: 8px;">
              Reset Filters
            </button>
          </div>
        </div>
      </div>

      <!-- ── ADD USER MODAL ─────────────────────────────────────────────────── -->
      <div *ngIf="showCreateModal()" class="modal-backdrop" (click)="closeCreateUserModal()">
        <div class="crm-modal-container crm-modal-container--sm" (click)="$event.stopPropagation()">
          <div class="crm-modal-header">
            <div class="crm-modal-header-left">
              <div class="crm-modal-header-icon">
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                  <path d="M16 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"></path>
                  <circle cx="8.5" cy="7" r="4"></circle>
                  <line x1="20" y1="8" x2="20" y2="14"></line>
                  <line x1="23" y1="11" x2="17" y2="11"></line>
                </svg>
              </div>
              <div class="crm-modal-header-text">
                <h3 class="crm-modal-title">Pre-register User</h3>
                <p class="crm-modal-subtitle">Authorize Google Workspace login access and assign initial role</p>
              </div>
            </div>
            <button type="button" class="crm-modal-close-btn" (click)="closeCreateUserModal()" title="Close">✕</button>
          </div>

          <form (ngSubmit)="executeCreateUser()">
            <div class="crm-modal-body">
              <!-- Email -->
              <div class="crm-form-group">
                <label class="crm-form-label">
                  Email Address <span class="required-star">*</span>
                </label>
                <input
                  type="email"
                  class="crm-form-input"
                  [(ngModel)]="newUserEmail"
                  name="email"
                  required
                  placeholder="user@econz.net"
                />
                <span class="field-hint">The user will authenticate using this Google Workspace email address.</span>
              </div>

              <!-- Name -->
              <div class="crm-form-group" style="margin-top: 12px;">
                <label class="crm-form-label">
                  Full Name (Optional)
                </label>
                <input
                  type="text"
                  class="crm-form-input"
                  [(ngModel)]="newUserName"
                  name="name"
                  placeholder="e.g. Jane Doe"
                />
                <span class="field-hint">Display name shown across CRM modules and timelines.</span>
              </div>

              <!-- Role -->
              <div class="crm-form-group" style="margin-top: 12px;">
                <label class="crm-form-label">
                  Assigned Role <span class="required-star">*</span>
                </label>
                <select
                  class="crm-form-select"
                  [(ngModel)]="newUserRoleId"
                  name="roleId"
                  required
                >
                  <option value="" disabled selected>— Select a Role —</option>
                  <option *ngFor="let role of creatableRoles()" [value]="role.id">
                    {{ formatRoleName(role.name) }}
                  </option>
                </select>
                <span class="field-hint">Determines initial access permissions and visibility rules.</span>
              </div>
            </div>

            <!-- Modal Actions -->
            <div class="crm-modal-footer">
              <button type="button" class="btn btn-secondary" (click)="closeCreateUserModal()" [disabled]="creatingUser()">
                Cancel
              </button>
              <button
                type="submit"
                class="btn btn-primary"
                [disabled]="creatingUser() || !newUserEmail.trim() || !newUserRoleId"
              >
                {{ creatingUser() ? 'Creating User...' : 'Create User' }}
              </button>
            </div>
          </form>
        </div>
      </div>

      <!-- ── DELETE CONFIRMATION MODAL ─────────────────────────────────────── -->
      <div *ngIf="userToDelete()" class="modal-backdrop" (click)="cancelDelete()">
        <div class="crm-modal-container crm-modal-container--sm" (click)="$event.stopPropagation()">
          <div class="crm-modal-header">
            <div class="crm-modal-header-left">
              <div class="crm-modal-header-icon" style="background: #fef2f2; color: #ef4444; border-color: #fee2e2;">
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                  <polyline points="3 6 5 6 21 6"></polyline>
                  <path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"></path>
                </svg>
              </div>
              <div class="crm-modal-header-text">
                <h3 class="crm-modal-title">Delete User Account</h3>
                <p class="crm-modal-subtitle">Reassign records and revoke CRM access</p>
              </div>
            </div>
            <button type="button" class="crm-modal-close-btn" (click)="cancelDelete()" title="Close">✕</button>
          </div>

          <div class="crm-modal-body">
            <p class="delete-confirm-text">
              Are you sure you want to permanently delete <strong>{{ userToDelete()?.name || userToDelete()?.email }}</strong> ({{ userToDelete()?.email }})?
              Any records owned by this user will be safely reassigned to the primary administrator.
            </p>
          </div>

          <div class="crm-modal-footer">
            <button type="button" class="btn btn-secondary" (click)="cancelDelete()" [disabled]="deletingUserId() !== null">
              Cancel
            </button>
            <button type="button" class="btn btn-danger" (click)="executeDeleteUser()" [disabled]="deletingUserId() !== null">
              {{ deletingUserId() ? 'Deleting...' : 'Delete User' }}
            </button>
          </div>
        </div>
      </div>
    </div>
  `,
  styles: [`
    .users-page-container {
      max-width: 1100px;
      margin: 0 auto;
      padding: 12px 14px 24px;
    }

    /* ── Top Header Bar ─────────────────────────────────────────────────── */
    .page-header-row {
      display: flex;
      align-items: flex-start;
      justify-content: space-between;
      gap: 12px;
      margin-bottom: 12px;
    }

    .breadcrumbs {
      display: flex;
      align-items: center;
      gap: 5px;
      font-size: 10px;
      color: var(--text-muted, #64748b);
      margin-bottom: 3px;
    }

    .breadcrumb-root {
      color: var(--text-secondary, #475569);
      font-weight: 500;
    }

    .breadcrumb-sep {
      color: var(--text-muted, #94a3b8);
    }

    .breadcrumb-current {
      font-weight: 600;
      color: var(--primary, #104b7f);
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
      line-height: 1.4;
    }

    /* ── Stats Strip ─────────────────────────────────────────────────────── */
    .stats-strip {
      display: flex;
      align-items: center;
      gap: 8px;
      margin-bottom: 12px;
      overflow-x: auto;
      padding-bottom: 2px;
    }

    .stat-pill-card {
      background: var(--bg-surface, #ffffff);
      border: 1px solid var(--border, #e2e5e8);
      border-radius: var(--radius-lg, 11px);
      padding: 9px 14px;
      display: flex;
      flex-direction: column;
      align-items: flex-start;
      min-width: 90px;
      box-shadow: var(--shadow-sm);
      transition: border-color var(--transition);
    }

    .stat-pill-card:hover {
      border-color: #cbd5e1;
    }

    .stat-pill-value {
      font-size: 19px;
      font-weight: 800;
      color: var(--text-primary, #0a2342);
      line-height: 1.2;
      letter-spacing: -0.02em;
    }

    .stat-pill-value--active {
      color: var(--success, #114f83);
    }

    .stat-pill-label {
      font-size: 9px;
      font-weight: 600;
      color: var(--text-muted, #64748b);
      text-transform: none;
      letter-spacing: 0;
      margin-top: 2px;
    }

    /* ── Toolbar Card ───────────────────────────────────────────────────── */
    .toolbar-card {
      background: var(--bg-surface, #ffffff);
      border: 1px solid var(--border, #e2e5e8);
      border-radius: var(--radius-lg, 11px);
      padding: 8px 12px;
      margin-bottom: 12px;
      box-shadow: var(--shadow-xs);
    }

    .toolbar-flex {
      display: flex;
      align-items: center;
      gap: 8px;
      flex-wrap: wrap;
    }

    .search-wrap {
      flex: 1;
      min-width: 220px;
      position: relative;
    }

    .search-icon {
      position: absolute;
      left: 9px;
      top: 50%;
      transform: translateY(-50%);
      color: var(--text-muted, #64748b);
      pointer-events: none;
    }

    .search-field {
      padding-left: 28px;
      padding-right: 24px;
      font-size: 10.5px;
      height: 28px;
    }

    .search-clear-btn {
      position: absolute;
      right: 7px;
      top: 50%;
      transform: translateY(-50%);
      background: transparent;
      border: none;
      color: var(--text-muted, #94a3b8);
      font-size: 11px;
      cursor: pointer;
      display: flex;
      align-items: center;
      justify-content: center;
      padding: 2px;
    }

    .search-clear-btn:hover {
      color: var(--text-primary, #0a2342);
    }

    .filter-dropdown-wrap {
      min-width: 120px;
    }

    .filter-select-control {
      height: 28px;
      font-size: 10px;
      font-weight: 500;
    }

    .reset-filter-btn {
      font-size: 9.5px;
      color: var(--text-secondary, #475569);
    }

    /* ── Table & List ───────────────────────────────────────────────────── */
    .table-card {
      background: var(--bg-surface, #ffffff);
      border: 1px solid var(--border, #e2e5e8);
      border-radius: var(--radius-lg, 11px);
      box-shadow: var(--shadow-sm);
      overflow: hidden;
    }

    .table-scroll-container {
      overflow-x: auto;
      max-width: 100%;
    }

    .crm-users-table {
      width: 100%;
      border-collapse: collapse;
      text-align: left;
      white-space: nowrap;
    }

    .crm-users-table th {
      background-color: var(--bg-surface-subtle, #f8fafc);
      padding: 6px 10px;
      font-size: 8.5px;
      font-weight: 700;
      color: var(--text-secondary, #475569);
      text-transform: uppercase;
      letter-spacing: 0.05em;
      border-bottom: 1px solid var(--border, #e2e5e8);
      user-select: none;
    }

    .crm-users-table td {
      padding: 6px 10px;
      border-bottom: 1px solid var(--border-light, #edeff2);
      font-size: 10px;
      color: var(--text-primary, #0a2342);
      vertical-align: middle;
    }

    .crm-users-table tbody tr.user-row {
      transition: background-color var(--transition);
    }

    .crm-users-table tbody tr.user-row:hover {
      background-color: var(--bg-surface-hover, #f2f4f6);
    }

    .crm-users-table tbody tr:last-child td {
      border-bottom: none;
    }

    .user-cell {
      display: flex;
      align-items: center;
      gap: 8px;
    }

    .user-avatar-circle {
      width: 26px;
      height: 26px;
      border-radius: 50%;
      background-color: var(--green-100, #e4f1f9);
      color: var(--green-950, #001f3e);
      border: 1px solid #c7d2de;
      display: flex;
      align-items: center;
      justify-content: center;
      font-size: 9.5px;
      font-weight: 700;
      overflow: hidden;
      flex-shrink: 0;
    }

    .avatar-img {
      width: 100%;
      height: 100%;
      object-fit: cover;
    }

    .user-info-text {
      display: flex;
      flex-direction: column;
      gap: 1px;
      min-width: 0;
    }

    .user-name-line {
      display: flex;
      align-items: center;
      gap: 5px;
    }

    .user-name {
      font-weight: 600;
      font-size: 10.5px;
      color: var(--text-primary, #0a2342);
    }

    .super-admin-pill {
      font-size: 8px;
      background: var(--green-100, #e4f1f9);
      color: var(--primary, #104b7f);
      border: 1px solid #c7d2de;
      padding: 0.5px 4px;
      border-radius: 5px;
      font-weight: 700;
      text-transform: uppercase;
      letter-spacing: 0.02em;
    }

    .user-email {
      font-size: 9.5px;
      color: var(--text-muted, #64748b);
    }

    .table-role-select {
      height: 24px;
      padding: 1px 20px 1px 6px;
      font-size: 9.5px;
      border-radius: 6px;
      min-width: 120px;
    }

    .team-badge {
      font-size: 9px;
      padding: 2px 7px;
      border-radius: 9999px;
      font-weight: 550;
      background: var(--green-50, #eef6fb);
      color: var(--green-850, #0b3a6b);
      border: 1px solid #c7d2de;
      display: inline-block;
    }

    .empty-dash {
      color: var(--text-muted, #94a3b8);
      font-size: 10px;
    }

    .status-toggle-wrap {
      display: inline-flex;
      align-items: center;
      gap: 6px;
    }

    .status-checkbox {
      width: 12px;
      height: 12px;
      cursor: pointer;
      accent-color: var(--primary, #104b7f);
    }

    .status-pill {
      display: inline-flex;
      align-items: center;
      gap: 3.5px;
      font-size: 8.5px;
      font-weight: 600;
      padding: 1.5px 6px;
      border-radius: 9999px;
    }

    .status-pill.status-active {
      background: var(--success-bg, #edf5fb);
      color: var(--success, #114f83);
      border: 1px solid var(--success-border, #d7e9f6);
    }

    .status-pill.status-inactive {
      background: var(--danger-light, #fbeeed);
      color: var(--danger, #b91c1c);
      border: 1px solid var(--danger-border, #f6caca);
    }

    .status-dot {
      width: 4px;
      height: 4px;
      border-radius: 50%;
      background: currentColor;
    }

    .joined-cell {
      font-size: 9.5px;
      color: var(--text-secondary, #64748b);
    }

    .actions-cell {
      text-align: right;
    }

    .actions-wrap {
      display: flex;
      align-items: center;
      justify-content: flex-end;
      gap: 6px;
    }

    .delete-btn {
      color: var(--danger, #b91c1c);
      border-color: var(--danger-border, #f6caca);
    }

    .delete-btn:hover:not(:disabled) {
      background-color: var(--danger-light, #fbeeed);
      border-color: var(--danger, #b91c1c);
      color: var(--danger, #b91c1c);
    }

    .status-indicator-text {
      font-size: 9px;
      font-weight: 500;
    }

    .status-indicator-text.saving {
      color: var(--text-muted, #64748b);
    }

    .status-indicator-text.saved {
      color: #1a6ca4;
    }

    .status-indicator-text.deleting {
      color: var(--danger, #b91c1c);
    }

    /* ── Empty & Loading States ─────────────────────────────────────────── */
    .empty-table-state {
      padding: 32px 16px;
      text-align: center;
      color: var(--text-secondary, #64748b);
    }

    .empty-icon-circle {
      width: 36px;
      height: 36px;
      border-radius: 50%;
      background: var(--bg-surface-subtle, #f8fafc);
      color: var(--text-muted, #94a3b8);
      display: flex;
      align-items: center;
      justify-content: center;
      margin: 0 auto 8px;
    }

    .empty-table-state h4 {
      font-size: 11.5px;
      font-weight: 700;
      color: var(--text-primary, #0a2342);
      margin: 0 0 3px;
    }

    .empty-table-state p {
      font-size: 10px;
      margin: 0;
    }

    .loading-state-card, .error-state-card {
      background: var(--bg-surface, #ffffff);
      border: 1px solid var(--border, #e2e5e8);
      border-radius: var(--radius-lg, 11px);
      padding: 32px 16px;
      text-align: center;
      box-shadow: var(--shadow-sm);
    }

    .spinner {
      width: 18px;
      height: 18px;
      border: 2px solid #e1e7ee;
      border-top-color: var(--primary, #104b7f);
      border-radius: 50%;
      animation: spin 0.8s linear infinite;
      margin: 0 auto 8px;
    }

    @keyframes spin {
      to { transform: rotate(360deg); }
    }

    .error-icon {
      width: 24px;
      height: 24px;
      border-radius: 50%;
      background: #fef2f2;
      color: #ef4444;
      display: flex;
      align-items: center;
      justify-content: center;
      margin: 0 auto 8px;
      font-weight: 700;
      font-size: 12px;
    }

    .error-message {
      font-size: 10.5px;
      color: var(--danger, #b91c1c);
      margin-bottom: 8px;
    }

    /* ── Form Modal Field Hints ─────────────────────────────────────────── */
    .field-hint {
      font-size: 9px;
      color: var(--text-muted, #64748b);
      margin-top: 2px;
      line-height: 1.35;
    }

    .delete-confirm-text {
      font-size: 11px;
      color: var(--text-secondary, #334155);
      line-height: 1.5;
      margin: 0;
    }
  `]
})
export class AdminUsersPageComponent implements OnInit {
  private userApi = inject(UserApiService);
  rbac = inject(RbacService);
  private toast = inject(ToastService);

  private readonly BOOTSTRAP_ADMIN_EMAILS = ['pardhesh.m@econz.net'];

  users = signal<UserAdminDto[]>([]);
  roles = signal<RoleDto[]>([]);
  isLoading = signal(true);
  error = signal<string | null>(null);

  searchQuery = signal<string>('');
  roleFilter = signal<string>('ALL');
  statusFilter = signal<string>('ALL');

  savingUserId = signal<string | null>(null);
  savedUserId = signal<string | null>(null);
  deletingUserId = signal<string | null>(null);
  userToDelete = signal<UserAdminDto | null>(null);

  showCreateModal = signal(false);
  creatingUser = signal(false);
  newUserEmail = '';
  newUserName = '';
  newUserRoleId = '';

  // KPI summary counters
  totalUsersCount = computed(() => this.users().length);
  activeUsersCount = computed(() => this.users().filter(u => u.isActive).length);
  salesManagersCount = computed(() => this.users().filter(u => u.roleName === 'SALES_MANAGER').length);
  salesRepsCount = computed(() => this.users().filter(u => u.roleName === 'SALES_REPRESENTATIVE').length);
  adminsCount = computed(() => this.users().filter(u => u.roleName === 'ADMIN' || u.roleName === 'SUPER_ADMIN').length);

  hasActiveFilters = computed(() => {
    return this.searchQuery().trim().length > 0 || this.roleFilter() !== 'ALL' || this.statusFilter() !== 'ALL';
  });

  filteredUsers = computed(() => {
    let list = this.users();
    const query = this.searchQuery().trim().toLowerCase();
    if (query) {
      list = list.filter(u =>
        (u.name && u.name.toLowerCase().includes(query)) ||
        (u.email && u.email.toLowerCase().includes(query))
      );
    }
    const rf = this.roleFilter();
    if (rf !== 'ALL') {
      list = list.filter(u => u.roleName === rf);
    }
    const sf = this.statusFilter();
    if (sf === 'ACTIVE') {
      list = list.filter(u => u.isActive);
    } else if (sf === 'INACTIVE') {
      list = list.filter(u => !u.isActive);
    }
    return list;
  });

  ngOnInit(): void {
    this.loadData();
  }

  getInitials(nameOrEmail?: string): string {
    if (!nameOrEmail) return 'U';
    const trimmed = nameOrEmail.trim();
    if (trimmed.includes(' ')) {
      const parts = trimmed.split(' ').filter(p => p.length > 0);
      if (parts.length >= 2) {
        return (parts[0][0] + parts[1][0]).toUpperCase();
      }
    }
    return trimmed.substring(0, 2).toUpperCase();
  }

  resetFilters(): void {
    this.searchQuery.set('');
    this.roleFilter.set('ALL');
    this.statusFilter.set('ALL');
  }

  formatRoleName(roleName: string): string {
    switch (roleName) {
      case 'SUPER_ADMIN': return 'Super Admin';
      case 'ADMIN': return 'Admin';
      case 'SALES_MANAGER': return 'Sales Manager';
      case 'SALES_REPRESENTATIVE': return 'Sales Representative';
      case 'MARKETING': return 'Marketing';
      case 'REVOPS': return 'RevOps';
      case 'REVOPS_ADMIN': return 'RevOps Admin';
      case 'VIEWER': return 'Viewer';
      default: return roleName ? roleName.replace(/_/g, ' ') : '';
    }
  }

  isBootstrapAdmin(user: UserAdminDto): boolean {
    return !!user.email && this.BOOTSTRAP_ADMIN_EMAILS.includes(user.email.toLowerCase().trim());
  }

  canDeleteUser(user: UserAdminDto): boolean {
    if (this.isBootstrapAdmin(user)) return false;
    if (user.roleName === 'SUPER_ADMIN' && !this.rbac.isSuperAdmin()) return false;
    if (this.rbac.profile()?.id === user.id) return false;
    return true;
  }

  creatableRoles(): RoleDto[] {
    const allRoles = this.roles();
    if (this.rbac.isSuperAdmin()) {
      return allRoles;
    }
    return allRoles.filter(r => r.name !== 'SUPER_ADMIN');
  }

  assignableRoles(user: UserAdminDto): RoleDto[] {
    const allRoles = this.roles();
    if (this.rbac.isSuperAdmin()) {
      return allRoles;
    }
    if (user.roleName === 'SUPER_ADMIN') {
      return allRoles.filter(r => r.name === 'SUPER_ADMIN');
    }
    return allRoles.filter(r => r.name !== 'SUPER_ADMIN');
  }

  loadData(): void {
    this.isLoading.set(true);
    this.error.set(null);

    forkJoin({
      users: this.userApi.adminListUsers(),
      roles: this.userApi.adminListRoles()
    }).subscribe({
      next: ({ users, roles }) => {
        this.roles.set(roles.data || []);
        this.users.set(users.data || []);
        this.isLoading.set(false);
      },
      error: () => {
        this.error.set('Failed to load users. Please try again.');
        this.isLoading.set(false);
      }
    });
  }

  openCreateUserModal(): void {
    this.newUserEmail = '';
    this.newUserName = '';
    const salesRepRole = this.roles().find(r => r.name === 'SALES_REPRESENTATIVE');
    this.newUserRoleId = salesRepRole ? salesRepRole.id : (this.roles()[0]?.id || '');
    this.showCreateModal.set(true);
  }

  closeCreateUserModal(): void {
    this.showCreateModal.set(false);
  }

  executeCreateUser(): void {
    if (!this.newUserEmail || !this.newUserRoleId) return;

    this.creatingUser.set(true);
    const req: CreateUserRequest = {
      email: this.newUserEmail.trim().toLowerCase(),
      name: this.newUserName.trim() || undefined,
      roleId: this.newUserRoleId
    };

    this.userApi.adminCreateUser(req).subscribe({
      next: (res) => {
        this.users.update(users => [res.data, ...users]);
        this.creatingUser.set(false);
        this.closeCreateUserModal();
        this.toast.success(`User ${res.data.name || res.data.email} registered successfully`);
      },
      error: (err) => {
        this.creatingUser.set(false);
        this.toast.error(err?.error?.error?.message ?? err?.error?.message ?? 'Failed to create user');
      }
    });
  }

  onRoleSelect(user: UserAdminDto, newRoleId: string): void {
    if (this.isBootstrapAdmin(user)) return;

    const currentRoleId = user.roleId || '';
    if (newRoleId === currentRoleId) return;

    if (newRoleId) {
      this.updateUser(user, { roleId: newRoleId });
    }
  }

  onActiveChange(user: UserAdminDto, event: Event): void {
    if (this.isBootstrapAdmin(user)) return;

    const checkbox = event.target as HTMLInputElement;
    this.updateUser(user, { isActive: checkbox.checked });
  }

  confirmDeleteUser(user: UserAdminDto): void {
    if (this.isBootstrapAdmin(user)) {
      this.toast.error('Primary administrator accounts cannot be deleted');
      return;
    }
    this.userToDelete.set(user);
  }

  cancelDelete(): void {
    this.userToDelete.set(null);
  }

  executeDeleteUser(): void {
    const user = this.userToDelete();
    if (!user) return;

    this.deletingUserId.set(user.id);
    this.userApi.adminDeleteUser(user.id).subscribe({
      next: () => {
        this.users.update(users => users.filter(u => u.id !== user.id));
        this.deletingUserId.set(null);
        this.userToDelete.set(null);
        this.toast.success(`User ${user.name || user.email} deleted successfully`);
      },
      error: (err) => {
        this.deletingUserId.set(null);
        this.toast.error(err?.error?.error?.message ?? err?.error?.message ?? 'Failed to delete user');
      }
    });
  }

  private updateUser(user: UserAdminDto, changes: UpdateUserRoleRequest): void {
    this.savingUserId.set(user.id);
    this.savedUserId.set(null);

    this.userApi.adminUpdateUser(user.id, changes).subscribe({
      next: (res) => {
        this.users.update(users =>
          users.map(u => u.id === user.id ? res.data : u)
        );
        this.savingUserId.set(null);
        this.savedUserId.set(user.id);
        setTimeout(() => this.savedUserId.set(null), 2000);
        this.toast.success('User updated successfully');
      },
      error: (err) => {
        this.savingUserId.set(null);
        this.toast.error(err?.error?.error?.message ?? err?.error?.message ?? 'Failed to update user');
        this.loadData();
      }
    });
  }
}