import { Component, inject, ChangeDetectionStrategy, Input, Output, EventEmitter } from '@angular/core';
import { CommonModule } from '@angular/common';
import { Router, RouterModule } from '@angular/router';
import { AuthService } from '../../core/auth/auth.service';
import { RbacService } from '../../core/auth/rbac.service';

@Component({
  selector: 'crm-header',
  standalone: true,
  imports: [CommonModule, RouterModule],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <header class="crm-header" role="banner">
      <div style="display: flex; align-items: center; gap: 12px;">
        <button *ngIf="showMenuBtn" class="btn-icon" (click)="menuClick.emit()" aria-label="Toggle Menu" style="margin-right: 4px;">
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
            <line x1="3" y1="12" x2="21" y2="12"></line>
            <line x1="3" y1="6" x2="21" y2="6"></line>
            <line x1="3" y1="18" x2="21" y2="18"></line>
          </svg>
        </button>
        <div class="header-title">
          <ng-content></ng-content>
        </div>
      </div>

      <div class="header-actions">
        <div class="user-menu" *ngIf="auth.user() as user">
          <button class="user-avatar" (click)="toggleDropdown()" [attr.aria-expanded]="open" aria-haspopup="true" id="user-menu-btn">
            <img
              *ngIf="avatarUrl(user)"
              [src]="avatarUrl(user)"
              [alt]="displayName(user)"
              class="avatar-img"
              (error)="avatarError = true"
            />
            <span *ngIf="!avatarUrl(user) || avatarError" class="avatar-initials">
              {{ getInitials(displayName(user)) }}
            </span>
          </button>

          <div class="user-dropdown" *ngIf="open" role="menu">
            <div class="user-info">
              <div class="user-name">{{ displayName(user) }}</div>
              <div class="user-email">{{ user.email }}</div>
              <div *ngIf="rbac.profile()?.role as role" style="margin-top: 5px;">
                <span class="user-role-badge">
                  {{ formatRole(role) }}
                </span>
              </div>
            </div>
            <hr class="dropdown-divider" />
            
            <a
              routerLink="/profile"
              class="dropdown-item"
              (click)="open = false"
              role="menuitem"
              id="user-profile-link"
            >
              <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                <path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2"></path>
                <circle cx="12" cy="7" r="4"></circle>
              </svg>
              My Profile
            </a>

            <button class="dropdown-item dropdown-item--danger" (click)="signOut()" role="menuitem" id="signout-btn">
              <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                <path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4"></path>
                <polyline points="16 17 21 12 16 7"></polyline>
                <line x1="21" y1="12" x2="9" y2="12"></line>
              </svg>
              Sign out
            </button>
          </div>
        </div>
      </div>
    </header>
  `,
  styles: [`
    .user-role-badge {
      display: inline-block;
      font-size: 10.5px;
      font-weight: 700;
      padding: 2px 7px;
      border-radius: 9999px;
      background: rgba(37, 99, 235, 0.1);
      color: #2563eb;
      letter-spacing: 0.02em;
    }
  `]
})
export class HeaderComponent {
  @Input() showMenuBtn = false;
  @Output() menuClick = new EventEmitter<void>();
  
  auth = inject(AuthService);
  rbac = inject(RbacService);
  private router = inject(Router);
  open = false;
  avatarError = false;

  toggleDropdown(): void { this.open = !this.open; }

  displayName(user: { displayName?: string | null; email?: string | null }): string {
    return this.rbac.profile()?.name || user.displayName || user.email || 'User';
  }

  avatarUrl(user: { photoURL?: string | null }): string | null {
    if (this.avatarError) return null;
    return this.rbac.profile()?.profilePicture || user.photoURL || null;
  }

  getInitials(name: string | null): string {
    if (!name) return '?';
    const parts = name.trim().split(/[\s@._-]+/);
    if (parts.length >= 2) {
      return (parts[0][0] + parts[1][0]).toUpperCase();
    }
    return name.slice(0, 2).toUpperCase();
  }

  formatRole(role: string): string {
    switch (role) {
      case 'SUPER_ADMIN': return 'Super Admin';
      case 'ADMIN': return 'Admin';
      case 'SALES_MANAGER': return 'Sales Manager';
      case 'SALES_REPRESENTATIVE': return 'Sales Rep';
      case 'VIEWER': return 'Viewer';
      default: return role;
    }
  }

  async signOut(): Promise<void> {
    this.open = false;
    await this.auth.signOut();
    this.router.navigate(['/login']);
  }
}
