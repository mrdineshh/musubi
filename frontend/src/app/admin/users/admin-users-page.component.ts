import { Component, OnInit, inject, signal, ChangeDetectionStrategy } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { UserApiService, UserAdminDto, RoleDto } from '../../core/services/api/user-api.service';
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
                      <span *ngIf="!user.profilePicture">{{ user.name?.charAt(0)?.toUpperCase() }}</span>
                    </div>
                    <div>
                      <div style="font-weight: 600; font-size: 14px; color: var(--text-primary);">{{ user.name }}</div>
                      <div style="font-size: 12px; color: var(--text-muted);">{{ user.email }}</div>
                    </div>
                  </div>
                </td>

                <!-- Role Selector -->
                <td style="padding: 14px 20px;">
                  <select
                    [id]="'role-' + user.id"
                    [value]="user.roleId || ''"
                    (change)="onRoleChange(user, $event)"
                    [disabled]="savingUserId() === user.id"
                    style="padding: 6px 10px; border: 1px solid var(--border); border-radius: 6px; font-size: 13px; background: var(--surface); color: var(--text-primary); cursor: pointer;">
                    <option value="">— No Role —</option>
                    <option *ngFor="let role of roles()" [value]="role.id">{{ role.name }}</option>
                  </select>
                </td>

                <!-- Active Status Toggle -->
                <td style="padding: 14px 20px;">
                  <label style="display: flex; align-items: center; gap: 8px; cursor: pointer;">
                    <input
                      type="checkbox"
                      [id]="'active-' + user.id"
                      [checked]="user.isActive"
                      (change)="onActiveChange(user, $event)"
                      [disabled]="savingUserId() === user.id"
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

                <!-- Saving indicator -->
                <td style="padding: 14px 20px;">
                  <span *ngIf="savingUserId() === user.id" style="font-size: 12px; color: var(--text-muted);">Saving...</span>
                  <span *ngIf="savedUserId() === user.id" style="font-size: 12px; color: var(--success, #22c55e);">✓ Saved</span>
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
    </div>
  `,
})
export class AdminUsersPageComponent implements OnInit {
  private userApi = inject(UserApiService);
  private toast = inject(ToastService);

  users = signal<UserAdminDto[]>([]);
  roles = signal<RoleDto[]>([]);
  isLoading = signal(true);
  error = signal<string | null>(null);
  savingUserId = signal<string | null>(null);
  savedUserId = signal<string | null>(null);

  ngOnInit(): void {
    this.loadData();
  }

  loadData(): void {
    this.isLoading.set(true);
    this.error.set(null);

    // Load users and roles in parallel
    this.userApi.adminListUsers().subscribe({
      next: (res) => {
        this.users.set(res.data);
        this.loadRoles();
      },
      error: () => {
        this.error.set('Failed to load users. Please try again.');
        this.isLoading.set(false);
      }
    });
  }

  private loadRoles(): void {
    this.userApi.adminListRoles().subscribe({
      next: (res) => {
        this.roles.set(res.data);
        this.isLoading.set(false);
      },
      error: () => {
        this.isLoading.set(false);
      }
    });
  }

  onRoleChange(user: UserAdminDto, event: Event): void {
    const select = event.target as HTMLSelectElement;
    const roleId = select.value || null;
    this.updateUser(user, { roleId: roleId ?? undefined });
  }

  onActiveChange(user: UserAdminDto, event: Event): void {
    const checkbox = event.target as HTMLInputElement;
    this.updateUser(user, { isActive: checkbox.checked });
  }

  private updateUser(user: UserAdminDto, changes: { roleId?: string; isActive?: boolean }): void {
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
        this.toast.error(err?.error?.error?.message ?? 'Failed to update user');
        // Revert the UI — reload data
        this.loadData();
      }
    });
  }
}
