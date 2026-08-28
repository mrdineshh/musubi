import { Component, inject, ChangeDetectionStrategy, Input, Output, EventEmitter } from '@angular/core';
import { CommonModule } from '@angular/common';
import { Router } from '@angular/router';
import { AuthService } from '../../core/auth/auth.service';

@Component({
  selector: 'crm-header',
  standalone: true,
  imports: [CommonModule],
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
            <img *ngIf="user.photoURL" [src]="user.photoURL" [alt]="user.displayName || 'User'" class="avatar-img" />
            <span *ngIf="!user.photoURL" class="avatar-initials">
              {{ getInitials(user.displayName) }}
            </span>
          </button>

          <div class="user-dropdown" *ngIf="open" role="menu">
            <div class="user-info">
              <div class="user-name">{{ user.displayName }}</div>
              <div class="user-email">{{ user.email }}</div>
            </div>
            <hr class="dropdown-divider" />
            <button class="dropdown-item dropdown-item--danger" (click)="signOut()" role="menuitem" id="signout-btn">
              <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                <path d="M9 21H5a2 2 0 01-2-2V5a2 2 0 012-2h4"/>
                <polyline points="16 17 21 12 16 7"/>
                <line x1="21" y1="12" x2="9" y2="12"/>
              </svg>
              Sign out
            </button>
          </div>
        </div>
      </div>
    </header>
  `,
})
export class HeaderComponent {
  @Input() showMenuBtn = false;
  @Output() menuClick = new EventEmitter<void>();
  
  auth = inject(AuthService);
  private router = inject(Router);
  open = false;

  toggleDropdown(): void { this.open = !this.open; }

  getInitials(name: string | null): string {
    if (!name) return '?';
    return name.split(' ').map(n => n[0]).slice(0, 2).join('').toUpperCase();
  }

  async signOut(): Promise<void> {
    await this.auth.signOut();
    this.router.navigate(['/login']);
  }
}
