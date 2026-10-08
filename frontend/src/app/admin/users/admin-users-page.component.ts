import { Component, OnInit, inject, signal, computed, ChangeDetectionStrategy } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { RouterModule } from '@angular/router';
import { forkJoin } from 'rxjs';
import { UserApiService, UserAdminDto, RoleDto, UpdateUserRoleRequest, CreateUserRequest } from '../../core/services/api/user-api.service';
import { RbacService } from '../../core/auth/rbac.service';
import { ToastService } from '../../core/services/toast.service';

@Component({
  selector: 'crm-admin-users-page',
  standalone: true,
  imports: [CommonModule, FormsModule, RouterModule],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="page-container">
      <!-- Header -->
      <div class="page-header">
        <div>
          <h1 class="page-title">User Management</h1>
          <p class="page-subtitle">Controlled onboarding: Pre-register users and configure roles</p>
        </div>
        <button
          *ngIf="rbac.can('user.create')"
          class="btn btn-primary"
          (click)="openCreateUserModal()"
          id="btn-add-user"
          style="display: inline-flex; align-items: center; gap: 6px;">
          <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
            <line x1="12" y1="5" x2="12" y2="19"></line>
            <line x1="5" y1="12" x2="19" y2="12"></line>
          </svg>
          Add User
        </button>
      </div>

      <!-- Search and Filter Bar -->
      <div class="card" style="margin-bottom: 10px; padding: 8px 12px;">
        <div style="display: flex; gap: 8px; flex-wrap: wrap; align-items: center;">
          <!-- Search Input -->
          <div style="flex: 1; min-width: 200px; position: relative;">
            <input
              type="text"
              class="input"
              placeholder="Search by name or email..."
              [ngModel]="searchQuery()"
              (ngModelChange)="searchQuery.set($event)"
              style="width: 100%; height: 28px; padding-left: 28px; font-size: 11.5px;" />
            <svg style="position: absolute; left: 8px; top: 50%; transform: translateY(-50%); color: var(--text-muted);" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
              <circle cx="11" cy="11" r="8"></circle>
              <line x1="21" y1="21" x2="16.65" y2="16.65"></line>
            </svg>
          </div>

          <!-- Role Filter -->
          <div style="min-width: 110px;">
            <select
              class="filter-select"
              [ngModel]="roleFilter()"
              (ngModelChange)="roleFilter.set($event)"
              style="width: 100%; height: 24px; font-size: 10px;">
              <option value="ALL">All Roles</option>
              <option *ngFor="let role of roles()" [value]="role.name">{{ formatRoleName(role.name) }}</option>
            </select>
          </div>

          <!-- Status Filter -->
          <div style="min-width: 100px;">
            <select
              class="filter-select"
              [ngModel]="statusFilter()"
              (ngModelChange)="statusFilter.set($event)"
              style="width: 100%; height: 24px; font-size: 10px;">
              <option value="ALL">All Status</option>
              <option value="ACTIVE">Active</option>
              <option value="INACTIVE">Deactivated</option>
            </select>
          </div>
        </div>
      </div>

      <!-- Loading state -->
      <div class="loading-state" *ngIf="isLoading()" style="text-align: center; padding: 24px;">
        <div class="spinner"></div>
        <p style="margin-top: 6px; color: var(--text-muted); font-size: 10px;">Loading users...</p>
      </div>

      <!-- Error state -->
      <div class="empty-state" *ngIf="!isLoading() && error()" style="text-align: center; padding: 24px;">
        <p class="text-danger" style="color: #ef4444; margin-bottom: 6px; font-size: 10px;">{{ error() }}</p>
        <button class="btn btn-primary btn-sm" (click)="loadData()">Retry</button>
      </div>

      <!-- Users Table -->
      <div class="card table-wrapper" *ngIf="!isLoading() && !error()" style="overflow: hidden;">
        <div style="overflow-x: auto;">
          <table class="crm-table" style="width: 100%; border-collapse: collapse; min-width: 680px;">
            <thead>
              <tr style="background: #fafcfa;">
                <th style="padding: 4px 8px; text-align: left; font-size: 8.5px; font-weight: 600; text-transform: uppercase; letter-spacing: 0.04em; color: var(--text-secondary); border-bottom: 1px solid var(--border);">User</th>
                <th style="padding: 4px 8px; text-align: left; font-size: 8.5px; font-weight: 600; text-transform: uppercase; letter-spacing: 0.04em; color: var(--text-secondary); border-bottom: 1px solid var(--border);">Role</th>
                <th style="padding: 4px 8px; text-align: left; font-size: 8.5px; font-weight: 600; text-transform: uppercase; letter-spacing: 0.04em; color: var(--text-secondary); border-bottom: 1px solid var(--border);">Primary Team</th>
                <th style="padding: 4px 8px; text-align: left; font-size: 8.5px; font-weight: 600; text-transform: uppercase; letter-spacing: 0.04em; color: var(--text-secondary); border-bottom: 1px solid var(--border);">Status</th>
                <th style="padding: 4px 8px; text-align: left; font-size: 8.5px; font-weight: 600; text-transform: uppercase; letter-spacing: 0.04em; color: var(--text-secondary); border-bottom: 1px solid var(--border);">Joined</th>
                <th style="padding: 4px 8px; text-align: left; font-size: 8.5px; font-weight: 600; text-transform: uppercase; letter-spacing: 0.04em; color: var(--text-secondary); border-bottom: 1px solid var(--border);">Actions</th>
              </tr>
            </thead>
            <tbody>
              <tr *ngFor="let user of filteredUsers()" style="border-bottom: 1px solid #f0f4f1; transition: background 0.12s ease;">
                <!-- User Info -->
                <td style="padding: 4.5px 8px;">
                  <div style="display: flex; align-items: center; gap: 6px;">
                    <div style="width: 20px; height: 20px; border-radius: 50%; background: var(--color-brand-mint, #e2ede4); display: flex; align-items: center; justify-content: center; font-size: 8.5px; font-weight: 700; color: var(--color-brand-dark, #143523); flex-shrink: 0; overflow: hidden; border: 1px solid #c8ddce;">
                      <img *ngIf="user.profilePicture" [src]="user.profilePicture" [alt]="user.name" style="width: 100%; height: 100%; object-fit: cover;">
                      <span *ngIf="!user.profilePicture">{{ user.name ? user.name.charAt(0).toUpperCase() : (user.email.charAt(0).toUpperCase()) }}</span>
                    </div>
                    <div>
                      <div style="display: flex; align-items: center; gap: 3px;">
                        <span style="font-weight: 600; font-size: 10px; color: var(--text-primary);">{{ user.name || 'Invited User' }}</span>
                        <span *ngIf="isBootstrapAdmin(user)" style="font-size: 8px; background: #e2ede4; color: #1e593a; border: 1px solid #c8ddce; padding: 0.5px 3.5px; border-radius: 2px; font-weight: 600;">Super Admin</span>
                      </div>
                      <div style="font-size: 9px; color: var(--text-secondary); margin-top: 1px;">{{ user.email }}</div>
                    </div>
                  </div>
                </td>

                <!-- Role Selector -->
                <td style="padding: 4.5px 8px;">
                  <select
                    [id]="'role-' + user.id"
                    [ngModel]="user.roleId || ''"
                    (ngModelChange)="onRoleSelect(user, $event)"
                    [disabled]="savingUserId() === user.id || isBootstrapAdmin(user) || (!rbac.isSuperAdmin() && user.roleName === 'SUPER_ADMIN')"
                    [title]="isBootstrapAdmin(user) ? 'Bootstrap Super Admin role is protected' : 'Select role'"
                    class="filter-select"
                    style="height: 22px; padding: 1px 5px; font-size: 9.5px; border-radius: 3px; min-width: 110px;">
                    <option value="" disabled>— Select Role —</option>
                    <option
                      *ngFor="let role of assignableRoles(user)"
                      [value]="role.id">
                      {{ formatRoleName(role.name) }}
                    </option>
                  </select>
                </td>

                <!-- Primary Team -->
                <td style="padding: 4.5px 8px;">
                  <span *ngIf="user.primaryTeam" class="badge" style="font-size: 8.5px; padding: 1px 5px; border-radius: 8px; font-weight: 500; background: #edf6f0; color: #1e593a; border: 1px solid #c8ddce;">
                    {{ user.primaryTeam.name }}
                  </span>
                  <span *ngIf="!user.primaryTeam" style="color: var(--text-muted); font-size: 9.5px;">—</span>
                </td>

                <!-- Active Status Toggle -->
                <td style="padding: 4.5px 8px;">
                  <label style="display: inline-flex; align-items: center; gap: 5px;" [style.cursor]="isBootstrapAdmin(user) || (!rbac.isSuperAdmin() && user.roleName === 'SUPER_ADMIN') ? 'not-allowed' : 'pointer'">
                    <input
                      type="checkbox"
                      [id]="'active-' + user.id"
                      [checked]="user.isActive"
                      (change)="onActiveChange(user, $event)"
                      [disabled]="savingUserId() === user.id || isBootstrapAdmin(user) || (!rbac.isSuperAdmin() && user.roleName === 'SUPER_ADMIN')"
                      [title]="isBootstrapAdmin(user) ? 'Bootstrap Super Admin account cannot be deactivated' : 'Toggle active status'"
                      style="width: 11px; height: 11px; cursor: pointer; accent-color: var(--color-brand-primary, #1e593a);">
                    <span class="badge"
                          style="font-size: 8.5px; padding: 1px 5px; border-radius: 8px; font-weight: 500;"
                          [style.background]="user.isActive ? '#edf6f0' : '#fef2f2'"
                          [style.color]="user.isActive ? '#143523' : '#dc2626'"
                          [style.border]="user.isActive ? '1px solid #c8ddce' : '1px solid #fecaca'">
                      {{ user.isActive ? 'Active' : 'Deactivated' }}
                    </span>
                  </label>
                </td>

                <!-- Joined Date -->
                <td style="padding: 4.5px 8px; font-size: 9.5px; color: var(--text-secondary);">
                  {{ user.createdAt | date:'MMM d, yyyy' }}
                </td>

                <!-- Actions -->
                <td style="padding: 4.5px 8px;">
                  <div style="display: flex; align-items: center; gap: 5px;">
                    <span *ngIf="savingUserId() === user.id" style="font-size: 9px; color: var(--text-muted);">Saving...</span>
                    <span *ngIf="savedUserId() === user.id" style="font-size: 9px; color: #16a34a; font-weight: 500;">✓ Saved</span>
                    <span *ngIf="deletingUserId() === user.id" style="font-size: 9px; color: var(--danger, #ef4444);">Deleting...</span>

                    <button
                      *ngIf="canDeleteUser(user) && savingUserId() !== user.id && deletingUserId() !== user.id"
                      type="button"
                      class="btn btn-ghost"
                      (click)="confirmDeleteUser(user)"
                      title="Delete user account"
                      style="color: #ef4444; border: 1px solid rgba(239, 68, 68, 0.2); border-radius: 3px; height: 21px; padding: 0 5px; font-size: 9.5px; font-weight: 500; cursor: pointer; display: inline-flex; align-items: center; gap: 3px;">
                      <svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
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

          <!-- Empty state -->
          <div *ngIf="filteredUsers().length === 0" style="padding: 24px; text-align: center; color: var(--text-muted); font-size: 10px;">
            No users match the search/filter criteria.
          </div>
        </div>
      </div>

      <!-- Add User Modal -->
      <div *ngIf="showCreateModal()" class="modal-overlay" style="position: fixed; inset: 0; background: rgba(15, 23, 42, 0.45); backdrop-filter: blur(4px); display: flex; align-items: center; justify-content: center; z-index: 1000; padding: 12px;">
        <div class="crm-modal-container" style="max-width: 420px; width: 100%;">
          <div class="crm-modal-header">
            <div class="crm-header-left">
              <div class="crm-type-badge-icon" style="background: #f0fdf4; color: #15803d;">
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M16 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"></path><circle cx="8.5" cy="7" r="4"></circle><line x1="20" y1="8" x2="20" y2="14"></line><line x1="23" y1="11" x2="17" y2="11"></line></svg>
              </div>
              <div class="crm-header-text-block">
                <div class="crm-modal-main-title">Pre-register User</div>
                <div class="crm-modal-main-subtitle">Authorize Google login access and set initial role</div>
              </div>
            </div>
            <button type="button" class="crm-modal-close-btn" (click)="closeCreateUserModal()" title="Close">×</button>
          </div>

          <form (ngSubmit)="executeCreateUser()" style="padding: 14px 18px; display: flex; flex-direction: column; gap: 12px;">
            <!-- Email -->
            <div class="form-group" style="display: flex; flex-direction: column; gap: 3px;">
              <label class="form-label" style="font-size: 10px; font-weight: 600; color: #1e293b;">
                Email Address <span style="color: #ef4444;">*</span>
              </label>
              <input
                type="email"
                class="input"
                [(ngModel)]="newUserEmail"
                name="email"
                required
                placeholder="user@econz.net"
                style="width: 100%; height: 28px; font-size: 11px; border-radius: 6px;" />
            </div>

            <!-- Name -->
            <div class="form-group" style="display: flex; flex-direction: column; gap: 3px;">
              <label class="form-label" style="font-size: 10px; font-weight: 600; color: #1e293b;">
                Full Name (Optional)
              </label>
              <input
                type="text"
                class="input"
                [(ngModel)]="newUserName"
                name="name"
                placeholder="e.g. Jane Doe"
                style="width: 100%; height: 28px; font-size: 11px; border-radius: 6px;" />
            </div>

            <!-- Role -->
            <div class="form-group" style="display: flex; flex-direction: column; gap: 3px;">
              <label class="form-label" style="font-size: 10px; font-weight: 600; color: #1e293b;">
                Assigned Role <span style="color: #ef4444;">*</span>
              </label>
              <select
                class="filter-select"
                [(ngModel)]="newUserRoleId"
                name="roleId"
                required
                style="width: 100%; height: 28px; font-size: 11px; border-radius: 6px;">
                <option value="" disabled selected>— Select a Role —</option>
                <option *ngFor="let role of creatableRoles()" [value]="role.id">
                  {{ formatRoleName(role.name) }}
                </option>
              </select>
            </div>

            <!-- Modal Actions -->
            <div style="display: flex; justify-content: flex-end; gap: 8px; margin-top: 4px; padding-top: 10px; border-top: 1px solid #f1f5f9;">
              <button type="button" class="btn btn-ghost" (click)="closeCreateUserModal()" [disabled]="creatingUser()" style="height: 28px; border-radius: 6px; font-size: 11px;">
                Cancel
              </button>
              <button
                type="submit"
                class="btn btn-primary"
                [disabled]="creatingUser() || !newUserEmail || !newUserRoleId"
                style="height: 28px; border-radius: 6px; font-size: 11px;">
                {{ creatingUser() ? 'Creating...' : 'Create User' }}
              </button>
            </div>
          </form>
        </div>
      </div>

      <!-- Delete Confirmation Modal -->
      <div *ngIf="userToDelete()" class="modal-overlay" style="position: fixed; inset: 0; background: rgba(15, 23, 42, 0.45); backdrop-filter: blur(4px); display: flex; align-items: center; justify-content: center; z-index: 1000; padding: 12px;">
        <div class="crm-modal-container" style="max-width: 400px; width: 100%;">
          <div class="crm-modal-header">
            <div class="crm-header-left">
              <div class="crm-type-badge-icon" style="background: #fef2f2; color: #ef4444;">
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="3 6 5 6 21 6"></polyline><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"></path></svg>
              </div>
              <div class="crm-header-text-block">
                <div class="crm-modal-main-title">Delete User Account</div>
                <div class="crm-modal-main-subtitle">Reassign records and revoke access</div>
              </div>
            </div>
            <button type="button" class="crm-modal-close-btn" (click)="cancelDelete()" title="Close">×</button>
          </div>
          <div style="padding: 14px 18px;">
            <p style="font-size: 11px; color: #334155; line-height: 1.5; margin: 0 0 14px 0;">
              Are you sure you want to permanently delete <strong>{{ userToDelete()?.name || userToDelete()?.email }}</strong> ({{ userToDelete()?.email }})?
              Any records owned by this user will be safely reassigned to the primary administrator.
            </p>
            <div style="display: flex; justify-content: flex-end; gap: 8px;">
              <button class="btn btn-ghost" (click)="cancelDelete()" [disabled]="deletingUserId() !== null" style="height: 28px; border-radius: 6px; font-size: 11px;">
                Cancel
              </button>
              <button class="btn btn-danger" (click)="executeDeleteUser()" [disabled]="deletingUserId() !== null" style="background: #ef4444; color: #fff; border: none; padding: 0 14px; height: 28px; border-radius: 6px; font-size: 11px; font-weight: 600; cursor: pointer;">
                {{ deletingUserId() ? 'Deleting...' : 'Delete User' }}
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  `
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

  formatRoleName(roleName: string): string {
    switch (roleName) {
      case 'SUPER_ADMIN': return 'Super Admin';
      case 'ADMIN': return 'Admin';
      case 'SALES_MANAGER': return 'Sales Manager';
      case 'SALES_REPRESENTATIVE': return 'Sales Representative';
      case 'VIEWER': return 'Viewer';
      default: return roleName;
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