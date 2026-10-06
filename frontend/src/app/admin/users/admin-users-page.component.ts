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
      <div class="page-header" style="display: flex; justify-content: space-between; align-items: flex-start; margin-bottom: 14px;">
        <div>
          <h1 class="page-title" style="font-size: 16px; font-weight: 700; margin: 0 0 2px; color: var(--text-primary);">User Management</h1>
          <p class="page-subtitle" style="font-size: 11px; color: var(--text-muted); margin: 0;">Controlled onboarding: Pre-register users and configure roles</p>
        </div>
        <button
          *ngIf="rbac.can('user.create')"
          class="btn btn-primary"
          (click)="openCreateUserModal()"
          id="btn-add-user"
          style="display: flex; align-items: center; gap: 4px; height: 26px; padding: 4px 10px; border-radius: 4px; font-size: 11px; font-weight: 600; cursor: pointer;">
          <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
            <line x1="12" y1="5" x2="12" y2="19"></line>
            <line x1="5" y1="12" x2="19" y2="12"></line>
          </svg>
          Add User
        </button>
      </div>

      <!-- Search and Filter Bar -->
      <div class="card" style="margin-bottom: 12px; padding: 8px 12px;">
        <div style="display: flex; gap: 8px; flex-wrap: wrap; align-items: center;">
          <!-- Search Input -->
          <div style="flex: 1; min-width: 180px; position: relative;">
            <input
              type="text"
              placeholder="Search by name or email..."
              [ngModel]="searchQuery()"
              (ngModelChange)="searchQuery.set($event)"
              style="width: 100%; height: 26px; padding: 3px 8px 3px 26px; border: 1px solid var(--border); border-radius: 4px; font-size: 11px; background: var(--surface); color: var(--text-primary);" />
            <svg style="position: absolute; left: 8px; top: 50%; transform: translateY(-50%); color: var(--text-muted);" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
              <circle cx="11" cy="11" r="8"></circle>
              <line x1="21" y1="21" x2="16.65" y2="16.65"></line>
            </svg>
          </div>

          <!-- Role Filter -->
          <div style="min-width: 140px;">
            <select
              [ngModel]="roleFilter()"
              (ngModelChange)="roleFilter.set($event)"
              style="width: 100%; height: 26px; padding: 3px 8px; border: 1px solid var(--border); border-radius: 4px; font-size: 11px; background: var(--surface); color: var(--text-primary); cursor: pointer;">
              <option value="ALL">All Roles</option>
              <option *ngFor="let role of roles()" [value]="role.name">{{ formatRoleName(role.name) }}</option>
            </select>
          </div>

          <!-- Status Filter -->
          <div style="min-width: 120px;">
            <select
              [ngModel]="statusFilter()"
              (ngModelChange)="statusFilter.set($event)"
              style="width: 100%; height: 26px; padding: 3px 8px; border: 1px solid var(--border); border-radius: 4px; font-size: 11px; background: var(--surface); color: var(--text-primary); cursor: pointer;">
              <option value="ALL">All Status</option>
              <option value="ACTIVE">Active</option>
              <option value="INACTIVE">Deactivated</option>
            </select>
          </div>
        </div>
      </div>

      <!-- Loading state -->
      <div class="loading-state" *ngIf="isLoading()" style="text-align: center; padding: 32px;">
        <div class="spinner"></div>
        <p style="margin-top: 8px; color: var(--text-muted); font-size: 11.5px;">Loading users...</p>
      </div>

      <!-- Error state -->
      <div class="empty-state" *ngIf="!isLoading() && error()" style="text-align: center; padding: 32px;">
        <p class="text-danger" style="color: #ef4444; margin-bottom: 8px; font-size: 11.5px;">{{ error() }}</p>
        <button class="btn btn-primary" (click)="loadData()">Retry</button>
      </div>

      <!-- Users Table -->
      <div class="card" *ngIf="!isLoading() && !error()">
        <div class="card-body" style="padding: 0; overflow-x: auto;">
          <table class="data-table" style="width: 100%; border-collapse: collapse; min-width: 700px;">
            <thead>
              <tr style="background: var(--surface-alt, rgba(0,0,0,0.02));">
                <th style="padding: 6px 10px; text-align: left; font-size: 10px; font-weight: 600; text-transform: uppercase; letter-spacing: 0.05em; color: var(--text-muted); border-bottom: 1px solid var(--border);">User</th>
                <th style="padding: 6px 10px; text-align: left; font-size: 10px; font-weight: 600; text-transform: uppercase; letter-spacing: 0.05em; color: var(--text-muted); border-bottom: 1px solid var(--border);">Role</th>
                <th style="padding: 6px 10px; text-align: left; font-size: 10px; font-weight: 600; text-transform: uppercase; letter-spacing: 0.05em; color: var(--text-muted); border-bottom: 1px solid var(--border);">Primary Team</th>
                <th style="padding: 6px 10px; text-align: left; font-size: 10px; font-weight: 600; text-transform: uppercase; letter-spacing: 0.05em; color: var(--text-muted); border-bottom: 1px solid var(--border);">Status</th>
                <th style="padding: 6px 10px; text-align: left; font-size: 10px; font-weight: 600; text-transform: uppercase; letter-spacing: 0.05em; color: var(--text-muted); border-bottom: 1px solid var(--border);">Joined</th>
                <th style="padding: 6px 10px; text-align: left; font-size: 10px; font-weight: 600; text-transform: uppercase; letter-spacing: 0.05em; color: var(--text-muted); border-bottom: 1px solid var(--border);">Actions</th>
              </tr>
            </thead>
            <tbody>
              <tr *ngFor="let user of filteredUsers()" style="border-bottom: 1px solid var(--border-light);">
                <!-- User Info -->
                <td style="padding: 6px 10px;">
                  <div style="display: flex; align-items: center; gap: 8px;">
                    <div style="width: 24px; height: 24px; border-radius: 50%; background: var(--primary-light, #e0e7ff); display: flex; align-items: center; justify-content: center; font-size: 10.5px; font-weight: 600; color: var(--primary, #4338ca); flex-shrink: 0; overflow: hidden;">
                      <img *ngIf="user.profilePicture" [src]="user.profilePicture" [alt]="user.name" style="width: 100%; height: 100%; object-fit: cover;">
                      <span *ngIf="!user.profilePicture">{{ user.name ? user.name.charAt(0).toUpperCase() : (user.email.charAt(0).toUpperCase()) }}</span>
                    </div>
                    <div>
                      <div style="display: flex; align-items: center; gap: 4px;">
                        <span style="font-weight: 600; font-size: 11.5px; color: var(--text-primary);">{{ user.name || 'Invited User' }}</span>
                        <span *ngIf="isBootstrapAdmin(user)" style="font-size: 9px; background: rgba(99, 102, 241, 0.1); color: #4f46e5; border: 1px solid rgba(99, 102, 241, 0.3); padding: 1px 4px; border-radius: 8px; font-weight: 600;">Super Admin</span>
                      </div>
                      <div style="font-size: 10px; color: var(--text-muted);">{{ user.email }}</div>
                    </div>
                  </div>
                </td>

                <!-- Role Selector -->
                <td style="padding: 6px 10px;">
                  <select
                    [id]="'role-' + user.id"
                    [ngModel]="user.roleId || ''"
                    (ngModelChange)="onRoleSelect(user, $event)"
                    [disabled]="savingUserId() === user.id || isBootstrapAdmin(user) || (!rbac.isSuperAdmin() && user.roleName === 'SUPER_ADMIN')"
                    [title]="isBootstrapAdmin(user) ? 'Bootstrap Super Admin role is protected' : 'Select role'"
                    style="height: 24px; padding: 2px 6px; border: 1px solid var(--border); border-radius: 4px; font-size: 11px; background: var(--surface); color: var(--text-primary); cursor: pointer;">
                    <option value="" disabled>— Select Role —</option>
                    <option
                      *ngFor="let role of assignableRoles(user)"
                      [value]="role.id">
                      {{ formatRoleName(role.name) }}
                    </option>
                  </select>
                </td>

                <!-- Primary Team -->
                <td style="padding: 6px 10px;">
                  <span *ngIf="user.primaryTeam" class="badge badge-blue" style="font-size: 10px; padding: 1px 6px; border-radius: 10px; font-weight: 500; background: rgba(59, 130, 246, 0.1); color: #2563eb;">
                    {{ user.primaryTeam.name }}
                  </span>
                  <span *ngIf="!user.primaryTeam" style="color: var(--text-muted); font-size: 10.5px;">—</span>
                </td>

                <!-- Active Status Toggle -->
                <td style="padding: 6px 10px;">
                  <label style="display: flex; align-items: center; gap: 6px;" [style.cursor]="isBootstrapAdmin(user) || (!rbac.isSuperAdmin() && user.roleName === 'SUPER_ADMIN') ? 'not-allowed' : 'pointer'">
                    <input
                      type="checkbox"
                      [id]="'active-' + user.id"
                      [checked]="user.isActive"
                      (change)="onActiveChange(user, $event)"
                      [disabled]="savingUserId() === user.id || isBootstrapAdmin(user) || (!rbac.isSuperAdmin() && user.roleName === 'SUPER_ADMIN')"
                      [title]="isBootstrapAdmin(user) ? 'Bootstrap Super Admin account cannot be deactivated' : 'Toggle active status'"
                      style="width: 14px; height: 14px; cursor: pointer;">
                    <span [class]="user.isActive ? 'badge badge-success' : 'badge badge-danger'"
                          style="font-size: 9.5px; padding: 1px 6px; border-radius: 10px; font-weight: 500;"
                          [style.background]="user.isActive ? 'rgba(34, 197, 94, 0.1)' : 'rgba(239, 68, 68, 0.1)'"
                          [style.color]="user.isActive ? '#16a34a' : '#dc2626'">
                      {{ user.isActive ? 'Active' : 'Deactivated' }}
                    </span>
                  </label>
                </td>

                <!-- Joined Date -->
                <td style="padding: 6px 10px; font-size: 11px; color: var(--text-muted);">
                  {{ user.createdAt | date:'MMM d, yyyy' }}
                </td>

                <!-- Actions -->
                <td style="padding: 6px 10px;">
                  <div style="display: flex; align-items: center; gap: 6px;">
                    <span *ngIf="savingUserId() === user.id" style="font-size: 10.5px; color: var(--text-muted);">Saving...</span>
                    <span *ngIf="savedUserId() === user.id" style="font-size: 10.5px; color: var(--success, #22c55e);">✓ Saved</span>
                    <span *ngIf="deletingUserId() === user.id" style="font-size: 10.5px; color: var(--danger, #ef4444);">Deleting...</span>

                    <button
                      *ngIf="canDeleteUser(user) && savingUserId() !== user.id && deletingUserId() !== user.id"
                      type="button"
                      class="btn btn-sm"
                      (click)="confirmDeleteUser(user)"
                      title="Delete user account"
                      style="background: rgba(239, 68, 68, 0.08); color: #ef4444; border: 1px solid rgba(239, 68, 68, 0.2); border-radius: 4px; height: 22px; padding: 2px 6px; font-size: 10.5px; font-weight: 500; cursor: pointer; display: flex; align-items: center; gap: 3px;">
                      <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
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
          <div *ngIf="filteredUsers().length === 0" style="padding: 32px; text-align: center; color: var(--text-muted); font-size: 11.5px;">
            No users match the search/filter criteria.
          </div>
        </div>
      </div>

      <!-- Add User Modal -->
      <div *ngIf="showCreateModal()" class="modal-overlay" style="position: fixed; inset: 0; background: rgba(0,0,0,0.5); display: flex; align-items: center; justify-content: center; z-index: 1000;">
        <div class="modal-dialog card" style="max-width: 400px; width: 90%; padding: 16px; box-shadow: 0 10px 15px -3px rgba(0, 0, 0, 0.2); border-radius: 8px;">
          <h3 style="margin-top: 0; margin-bottom: 4px; font-size: 13.5px; font-weight: 700; color: var(--text-primary);">
            Pre-register New User
          </h3>
          <p style="font-size: 11px; color: var(--text-muted); margin-bottom: 12px;">
            The user will be authorized to log in using their Google account with this email address.
          </p>

          <form (ngSubmit)="executeCreateUser()">
            <!-- Email -->
            <div style="margin-bottom: 10px;">
              <label style="display: block; font-size: 11px; font-weight: 600; margin-bottom: 3px; color: var(--text-primary);">
                Email Address <span style="color: #ef4444;">*</span>
              </label>
              <input
                type="email"
                [(ngModel)]="newUserEmail"
                name="email"
                required
                placeholder="user@econz.net"
                style="width: 100%; height: 26px; padding: 3px 8px; border: 1px solid var(--border); border-radius: 4px; font-size: 11px; background: var(--surface); color: var(--text-primary);" />
            </div>

            <!-- Name -->
            <div style="margin-bottom: 10px;">
              <label style="display: block; font-size: 11px; font-weight: 600; margin-bottom: 3px; color: var(--text-primary);">
                Full Name (Optional)
              </label>
              <input
                type="text"
                [(ngModel)]="newUserName"
                name="name"
                placeholder="John Doe"
                style="width: 100%; height: 26px; padding: 3px 8px; border: 1px solid var(--border); border-radius: 4px; font-size: 11px; background: var(--surface); color: var(--text-primary);" />
            </div>

            <!-- Role -->
            <div style="margin-bottom: 14px;">
              <label style="display: block; font-size: 11px; font-weight: 600; margin-bottom: 3px; color: var(--text-primary);">
                Assigned Role <span style="color: #ef4444;">*</span>
              </label>
              <select
                [(ngModel)]="newUserRoleId"
                name="roleId"
                required
                style="width: 100%; height: 26px; padding: 3px 8px; border: 1px solid var(--border); border-radius: 4px; font-size: 11px; background: var(--surface); color: var(--text-primary); cursor: pointer;">
                <option value="" disabled selected>— Select a Role —</option>
                <option *ngFor="let role of creatableRoles()" [value]="role.id">
                  {{ formatRoleName(role.name) }}
                </option>
              </select>
            </div>

            <!-- Modal Actions -->
            <div style="display: flex; justify-content: flex-end; gap: 6px;">
              <button type="button" class="btn btn-ghost" (click)="closeCreateUserModal()" [disabled]="creatingUser()">
                Cancel
              </button>
              <button
                type="submit"
                class="btn btn-primary"
                [disabled]="creatingUser() || !newUserEmail || !newUserRoleId"
                style="padding: 4px 12px; height: 26px; border-radius: 4px; font-size: 11px; font-weight: 600; cursor: pointer;">
                {{ creatingUser() ? 'Creating...' : 'Create User' }}
              </button>
            </div>
          </form>
        </div>
      </div>

      <!-- Delete Confirmation Modal -->
      <div *ngIf="userToDelete()" class="modal-overlay" style="position: fixed; inset: 0; background: rgba(0,0,0,0.5); display: flex; align-items: center; justify-content: center; z-index: 1000;">
        <div class="modal-dialog card" style="max-width: 380px; width: 90%; padding: 16px; box-shadow: 0 10px 15px -3px rgba(0, 0, 0, 0.2); border-radius: 8px;">
          <h3 style="margin-top: 0; margin-bottom: 8px; font-size: 13.5px; font-weight: 600; color: var(--text-primary);">
            Delete User Account
          </h3>
          <p style="font-size: 11px; color: var(--text-secondary); line-height: 1.45; margin-bottom: 14px;">
            Are you sure you want to permanently delete <strong>{{ userToDelete()?.name || userToDelete()?.email }}</strong> ({{ userToDelete()?.email }})?
            Any records owned by this user will be safely reassigned to the primary administrator.
          </p>
          <div style="display: flex; justify-content: flex-end; gap: 6px;">
            <button class="btn btn-ghost" (click)="cancelDelete()" [disabled]="deletingUserId() !== null">
              Cancel
            </button>
            <button class="btn btn-danger" (click)="executeDeleteUser()" [disabled]="deletingUserId() !== null" style="background: #ef4444; color: #fff; border: none; padding: 4px 12px; height: 26px; border-radius: 4px; font-size: 11px; font-weight: 600; cursor: pointer;">
              {{ deletingUserId() ? 'Deleting...' : 'Delete User' }}
            </button>
          </div>
        </div>
      </div>
    </div>
  `,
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