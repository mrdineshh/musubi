import { Component, OnInit, inject, signal, ChangeDetectionStrategy } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { forkJoin } from 'rxjs';
import { UserApiService, UserAdminDto, RoleDto, UpdateUserRoleRequest } from '../../core/services/api/user-api.service';
import { ToastService } from '../../core/services/toast.service';

@Component({
  selector: 'crm-admin-users-page',
  standalone: true,
  imports: [CommonModule, FormsModule],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="page-container">
      <!-- Header -->
      <div class="page-header">
        <div>
          <h1 class="page-title">User Management</h1>
          <p class="page-subtitle">Manage user roles and account status</p>
        </div>
      </div>

      <!-- Loading state -->
      <div class="loading-state" *ngIf="isLoading()">
        <div class="spinner"></div>
        <p>Loading users...</p>
      </div>

      <!-- Error state -->
      <div class="empty-state" *ngIf="!isLoading() && error()">
        <p class="text-danger">{{ error() }}</p>
        <button class="btn btn-primary" (click)="loadData()">Retry</button>
      </div>

      <!-- Users Table -->
      <div class="card" *ngIf="!isLoading() && !error()">
        <div class="card-body" style="padding: 0;">
          <table class="data-table" style="width: 100%; border-collapse: collapse;">
            <thead>
              <tr>
                <th style="padding: 14px 20px; text-align: left; font-size: 12px; font-weight: 600; text-transform: uppercase; letter-spacing: 0.05em; color: var(--text-muted); border-bottom: 1px solid var(--border);">User</th>
                <th style="padding: 14px 20px; text-align: left; font-size: 12px; font-weight: 600; text-transform: uppercase; letter-spacing: 0.05em; color: var(--text-muted); border-bottom: 1px solid var(--border);">Role</th>
                <th style="padding: 14px 20px; text-align: left; font-size: 12px; font-weight: 600; text-transform: uppercase; letter-spacing: 0.05em; color: var(--text-muted); border-bottom: 1px solid var(--border);">Status</th>
                <th style="padding: 14px 20px; text-align: left; font-size: 12px; font-weight: 600; text-transform: uppercase; letter-spacing: 0.05em; color: var(--text-muted); border-bottom: 1px solid var(--border);">Joined</th>
                <th style="padding: 14px 20px; text-align: left; font-size: 12px; font-weight: 600; text-transform: uppercase; letter-spacing: 0.05em; color: var(--text-muted); border-bottom: 1px solid var(--border);">Actions</th>
              </tr>
            </thead>
            <tbody>
              <tr *ngFor="let user of users()" style="border-bottom: 1px solid var(--border-light);">
                <!-- User Info -->
                <td style="padding: 14px 20px;">
                  <div style="display: flex; align-items: center; gap: 12px;">
                    <div style="width: 36px; height: 36px; border-radius: 50%; background: var(--primary-light); display: flex; align-items: center; justify-content: center; font-size: 14px; font-weight: 600; color: var(--primary); flex-shrink: 0; overflow: hidden;">
                      <img *ngIf="user.profilePicture" [src]="user.profilePicture" [alt]="user.name" style="width: 100%; height: 100%; object-fit: cover;">
                      <span *ngIf="!user.profilePicture">{{ user.name ? user.name.charAt(0).toUpperCase() : '?' }}</span>
                    </div>
                    <div>
                      <div style="display: flex; align-items: center; gap: 6px;">
                        <span style="font-weight: 600; font-size: 14px; color: var(--text-primary);">{{ user.name }}</span>
                        <span *ngIf="isPrimaryAdmin(user)" style="font-size: 10px; background: rgba(59, 130, 246, 0.1); color: #2563eb; border: 1px solid rgba(59, 130, 246, 0.3); padding: 1px 6px; border-radius: 10px; font-weight: 600;">Admin</span>
                      </div>
                      <div style="font-size: 12px; color: var(--text-muted);">{{ user.email }}</div>
                    </div>
                  </div>
                </td>

                <!-- Role Selector -->
                <td style="padding: 14px 20px;">
                  <select
                    [id]="'role-' + user.id"
                    [ngModel]="user.roleId || ''"
                    (ngModelChange)="onRoleSelect(user, $event)"
                    [disabled]="savingUserId() === user.id || isPrimaryAdmin(user)"
                    [title]="isPrimaryAdmin(user) ? 'Primary Administrator role is locked' : 'Select role'"
                    style="padding: 6px 10px; border: 1px solid var(--border); border-radius: 6px; font-size: 13px; background: var(--surface); color: var(--text-primary); cursor: pointer;">
                    <option value="">— No Role —</option>
                    <option *ngFor="let role of roles()" [value]="role.id">{{ role.name }}</option>
                  </select>
                </td>

                <!-- Active Status Toggle -->
                <td style="padding: 14px 20px;">
                  <label style="display: flex; align-items: center; gap: 8px;" [style.cursor]="isPrimaryAdmin(user) ? 'not-allowed' : 'pointer'">
                    <input
                      type="checkbox"
                      [id]="'active-' + user.id"
                      [checked]="user.isActive"
                      (change)="onActiveChange(user, $event)"
                      [disabled]="savingUserId() === user.id || isPrimaryAdmin(user)"
                      [title]="isPrimaryAdmin(user) ? 'Primary Administrator account cannot be deactivated' : 'Toggle active status'"
                      style="width: 16px; height: 16px; cursor: pointer;">
                    <span [class]="user.isActive ? 'badge badge-success' : 'badge badge-danger'"
                          style="font-size: 11px; padding: 2px 8px; border-radius: 12px; font-weight: 500;">
                      {{ user.isActive ? 'Active' : 'Deactivated' }}
                    </span>
                  </label>
                </td>

                <!-- Joined Date -->
                <td style="padding: 14px 20px; font-size: 13px; color: var(--text-muted);">
                  {{ user.createdAt | date:'MMM d, yyyy' }}
                </td>

                <!-- Actions -->
                <td style="padding: 14px 20px;">
                  <div style="display: flex; align-items: center; gap: 8px;">
                    <span *ngIf="savingUserId() === user.id" style="font-size: 12px; color: var(--text-muted);">Saving...</span>
                    <span *ngIf="savedUserId() === user.id" style="font-size: 12px; color: var(--success, #22c55e);">✓ Saved</span>
                    <span *ngIf="deletingUserId() === user.id" style="font-size: 12px; color: var(--danger, #ef4444);">Deleting...</span>

                    <button
                      *ngIf="!isPrimaryAdmin(user) && savingUserId() !== user.id && deletingUserId() !== user.id"
                      type="button"
                      class="btn btn-sm"
                      (click)="confirmDeleteUser(user)"
                      title="Delete user account"
                      style="background: rgba(239, 68, 68, 0.08); color: #ef4444; border: 1px solid rgba(239, 68, 68, 0.2); border-radius: 6px; padding: 4px 8px; font-size: 12px; font-weight: 500; cursor: pointer; display: flex; align-items: center; gap: 4px;">
                      <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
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
          <div *ngIf="users().length === 0" style="padding: 48px; text-align: center; color: var(--text-muted);">
            No users found.
          </div>
        </div>
      </div>

      <!-- Delete Confirmation Modal -->
      <div *ngIf="userToDelete()" class="modal-overlay" style="position: fixed; inset: 0; background: rgba(0,0,0,0.5); display: flex; align-items: center; justify-content: center; z-index: 1000;">
        <div class="modal-dialog card" style="max-width: 440px; width: 90%; padding: 24px; box-shadow: 0 20px 25px -5px rgba(0, 0, 0, 0.2);">
          <h3 style="margin-top: 0; margin-bottom: 12px; font-size: 17px; font-weight: 600; color: var(--text-primary);">
            Delete User Account
          </h3>
          <p style="font-size: 13.5px; color: var(--text-secondary); line-height: 1.5; margin-bottom: 20px;">
            Are you sure you want to permanently delete <strong>{{ userToDelete()?.name || userToDelete()?.email }}</strong> ({{ userToDelete()?.email }})?
            Any records owned by this user will be safely reassigned to the primary administrator.
          </p>
          <div style="display: flex; justify-content: flex-end; gap: 10px;">
            <button class="btn btn-ghost" (click)="cancelDelete()" [disabled]="deletingUserId() !== null">
              Cancel
            </button>
            <button class="btn btn-danger" (click)="executeDeleteUser()" [disabled]="deletingUserId() !== null" style="background: #ef4444; color: #fff; border: none; padding: 8px 16px; border-radius: 6px; font-size: 13px; font-weight: 600; cursor: pointer;">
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
  private toast = inject(ToastService);

  private readonly PRIMARY_ADMIN_EMAILS = ['pardhesh.m@econz.net', 'dinesh.h@econz.net'];

  users = signal<UserAdminDto[]>([]);
  roles = signal<RoleDto[]>([]);
  isLoading = signal(true);
  error = signal<string | null>(null);
  savingUserId = signal<string | null>(null);
  savedUserId = signal<string | null>(null);
  deletingUserId = signal<string | null>(null);
  userToDelete = signal<UserAdminDto | null>(null);

  ngOnInit(): void {
    this.loadData();
  }

  isPrimaryAdmin(user: UserAdminDto): boolean {
    return !!user.email && this.PRIMARY_ADMIN_EMAILS.includes(user.email.toLowerCase().trim());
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

  onRoleSelect(user: UserAdminDto, newRoleId: string): void {
    if (this.isPrimaryAdmin(user)) return;

    const currentRoleId = user.roleId || '';
    if (newRoleId === currentRoleId) {
      return;
    }

    if (newRoleId) {
      this.updateUser(user, { roleId: newRoleId });
    } else {
      this.updateUser(user, { roleId: null, unassignRole: true });
    }
  }

  onActiveChange(user: UserAdminDto, event: Event): void {
    if (this.isPrimaryAdmin(user)) return;

    const checkbox = event.target as HTMLInputElement;
    this.updateUser(user, { isActive: checkbox.checked });
  }

  confirmDeleteUser(user: UserAdminDto): void {
    if (this.isPrimaryAdmin(user)) {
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
        // Revert the UI — reload data
        this.loadData();
      }
    });
  }
}

