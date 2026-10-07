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
      <!-- Left: Logo & Mobile Toggle (Image 1 Source of Truth) -->
      <div class="header-brand-wrap">
        <button
          *ngIf="showMenuBtn"
          class="header-action-icon-btn"
          (click)="menuClick.emit()"
          aria-label="Toggle Menu"
          style="margin-right: 4px;">
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round">
            <line x1="3" y1="12" x2="21" y2="12"></line>
            <line x1="3" y1="6" x2="21" y2="6"></line>
            <line x1="3" y1="18" x2="21" y2="18"></line>
          </svg>
        </button>

        <a routerLink="/dashboard" class="header-brand-logo" id="header-brand-logo">
          <div class="brand-icon-spiral">
            <!-- Econz Swirl Mark SVG in crisp white -->
            <svg width="24" height="24" viewBox="0 0 32 32" fill="none">
              <path d="M16 3C8.82 3 3 8.82 3 16s5.82 13 13 13c5.38 0 10.02-3.28 11.97-7.97a1.25 1.25 0 0 0-2.31-.96C24.08 24.1 20.28 26.5 16 26.5 10.2 26.5 5.5 21.8 5.5 16S10.2 5.5 16 5.5c4.71 0 8.71 3.1 9.98 7.39a1.25 1.25 0 0 0 2.4-.7A13.01 13.01 0 0 0 16 3z" fill="#ffffff"/>
              <path d="M16 8.5c-4.14 0-7.5 3.36-7.5 7.5s3.36 7.5 7.5 7.5c3.15 0 5.86-1.94 6.96-4.69a1.25 1.25 0 0 0-2.32-.93C19.82 19.82 18.06 21 16 21c-2.76 0-5-2.24-5-5s2.24-5 5-5c1.86 0 3.48 1.02 4.34 2.53a1.25 1.25 0 0 0 2.16-1.25A7.47 7.47 0 0 0 16 8.5z" fill="#ffffff"/>
            </svg>
          </div>
          <span class="brand-title-text">
            econz<span class="brand-sub-crm"> CRM</span>
          </span>
        </a>
      </div>

      <!-- Right: Theme, Notifications, User Avatar Pill (Image 1) -->
      <div class="header-actions">
        <!-- Theme Toggle Icon -->
        <button class="header-action-icon-btn" title="Toggle Theme" aria-label="Toggle Theme">
          <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
            <circle cx="12" cy="12" r="5"></circle>
            <line x1="12" y1="1" x2="12" y2="3"></line>
            <line x1="12" y1="21" x2="12" y2="23"></line>
            <line x1="4.22" y1="4.22" x2="5.64" y2="5.64"></line>
            <line x1="18.36" y1="18.36" x2="19.78" y2="19.78"></line>
            <line x1="1" y1="12" x2="3" y2="12"></line>
            <line x1="21" y1="12" x2="23" y2="12"></line>
            <line x1="4.22" y1="19.78" x2="5.64" y2="18.36"></line>
            <line x1="18.36" y1="5.64" x2="19.78" y2="4.22"></line>
          </svg>
        </button>

        <!-- Notification Bell Icon -->
        <button class="header-action-icon-btn" title="Notifications" aria-label="Notifications">
          <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
            <path d="M18 8A6 6 0 0 0 6 8c0 7-3 9-3 9h18s-3-2-3-9"></path>
            <path d="M13.73 21a2 2 0 0 1-3.46 0"></path>
          </svg>
          <span class="header-notification-badge"></span>
        </button>

        <!-- User Profile Pill -->
        <div class="user-menu" *ngIf="auth.user() as user">
          <button class="user-pill-btn" (click)="toggleDropdown()" [attr.aria-expanded]="open" aria-haspopup="true" id="user-menu-btn">
            <div class="header-user-avatar">
              <img
                *ngIf="avatarUrl(user)"
                [src]="avatarUrl(user)"
                [alt]="displayName(user)"
                style="width: 100%; height: 100%; border-radius: 50%; object-fit: cover;"
                (error)="avatarError = true"
              />
              <span *ngIf="!avatarUrl(user) || avatarError">
                {{ getInitials(displayName(user)) }}
              </span>
            </div>
            <span class="header-user-name">{{ getFirstName(displayName(user)) }}</span>
            <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" style="opacity: 0.8; margin-left: -2px;">
              <polyline points="6 9 12 15 18 9"></polyline>
            </svg>
          </button>

          <!-- User Dropdown Menu -->
          <div class="user-dropdown" *ngIf="open" role="menu">
            <div class="user-info">
              <div class="user-name">{{ displayName(user) }}</div>
              <div class="user-email">{{ user.email }}</div>
              <div *ngIf="rbac.profile()?.role as role" style="margin-top: 6px;">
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
              id="user-profile-link">
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                <path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2"></path>
                <circle cx="12" cy="7" r="4"></circle>
              </svg>
              My Profile
            </a>

            <button class="dropdown-item dropdown-item--danger" (click)="signOut()" role="menuitem" id="signout-btn">
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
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
      font-size: 11px;
      font-weight: 650;
      padding: 2px 8px;
      border-radius: 9999px;
      background: #eaf5ee;
      color: #1b6338;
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

  getFirstName(name: string): string {
    if (!name) return 'User';
    return name.trim().split(/\s+/)[0];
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
    return name.slice(0, 1).toUpperCase();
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
