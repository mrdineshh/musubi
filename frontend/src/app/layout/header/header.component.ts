import { Component, inject, ChangeDetectionStrategy, ChangeDetectorRef, Input, Output, EventEmitter, HostListener, ElementRef, OnDestroy, ViewChild } from '@angular/core';
import { CommonModule } from '@angular/common';
import { NavigationEnd, Router, RouterModule } from '@angular/router';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { AuthService } from '../../core/auth/auth.service';
import { RbacService } from '../../core/auth/rbac.service';
import { NotificationService } from '../../core/services/notification.service';
import { LiveUpdatesService, onLiveChanges } from '../../core/services/live-updates.service';
import { NotificationCenterComponent } from './notification-center.component';
import { ThemeService } from '../../core/services/theme.service';
import { SignInTransitionService } from '../../core/services/signin-transition.service';
import { MusubiSymbolComponent, MusubiWordmarkComponent } from '../../shared/components/musubi-logo/musubi-logo.component';
import { GlobalSearchComponent } from './global-search.component';

@Component({
  selector: 'crm-header',
  standalone: true,
  imports: [CommonModule, RouterModule, NotificationCenterComponent, MusubiSymbolComponent, MusubiWordmarkComponent, GlobalSearchComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <header class="crm-header" role="banner">
      <!-- Left: Logo & Mobile Toggle (Image 1 Source of Truth) -->
      <div class="header-brand-wrap">
        <button
          *ngIf="showMenuBtn"
          class="header-action-icon-btn"
          (click)="menuClick.emit()"
          title="Toggle Navigation Menu"
          aria-label="Toggle Menu"
          id="header-sidebar-toggle-btn"
          style="margin-right: 4px;">
          <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round">
            <line x1="3" y1="12" x2="21" y2="12"></line>
            <line x1="3" y1="6" x2="21" y2="6"></line>
            <line x1="3" y1="18" x2="21" y2="18"></line>
          </svg>
        </button>

        <a routerLink="/dashboard" class="header-brand-logo" id="header-brand-logo" title="Musubi" aria-label="Musubi, go to dashboard">
          <crm-musubi-symbol id="header-brand-symbol" [size]="26" [decorative]="true" [style.visibility]="signInTransition.running() ? 'hidden' : 'visible'"></crm-musubi-symbol>
          <crm-musubi-wordmark [height]="17" class="header-brand-word"></crm-musubi-wordmark>
        </a>
      </div>

      <!-- Middle: search (on a phone it opens as a bar under the header from the search button) -->
      <crm-global-search [class.gs-mobile-open]="searchOpen" id="header-global-search"></crm-global-search>

      <!-- Right: Theme, Notifications, User Avatar Pill -->
      <div class="header-actions">

        <!-- Phones only: opens the search bar -->
        <button type="button" class="header-action-icon-btn header-search-btn" id="header-search-btn"
                [class.active]="searchOpen" [attr.aria-expanded]="searchOpen" aria-controls="header-global-search"
                title="Search" aria-label="Search contacts, companies and deals" (click)="toggleSearch($event)">
          <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><circle cx="11" cy="11" r="7"></circle><line x1="20" y1="20" x2="16.2" y2="16.2"></line></svg>
        </button>

        <!-- Light / dark switch (follows the OS until the user picks one) -->
        <button type="button" class="theme-switch" id="header-theme-switch" role="switch"
                [attr.aria-checked]="theme.resolved() === 'dark'"
                [attr.aria-label]="theme.resolved() === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'"
                [title]="theme.resolved() === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'"
                (click)="theme.toggle()">
          <span class="theme-switch__knob">
            <svg *ngIf="theme.resolved() !== 'dark'" width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round"><circle cx="12" cy="12" r="4"></circle><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"></path></svg>
            <svg *ngIf="theme.resolved() === 'dark'" width="10" height="10" viewBox="0 0 24 24" fill="currentColor"><path d="M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8z"></path></svg>
          </span>
        </button>

        <!-- Notification Bell Icon & Dropdown Popover -->
        <div class="notification-menu-wrapper" id="header-notification-wrapper">
          <button 
            type="button"
            class="header-action-icon-btn" 
            [class.active]="notifOpen"
            (click)="toggleNotificationPopover($event)"
            [title]="notifService.unreadCount() > 0 ? ('Notifications (' + notifService.unreadCount() + ' unread)') : 'Notifications'" 
            aria-label="Notifications"
            [attr.aria-expanded]="notifOpen"
            id="header-notification-bell-btn">
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
              <path d="M18 8A6 6 0 0 0 6 8c0 7-3 9-3 9h18s-3-2-3-9"></path>
              <path d="M13.73 21a2 2 0 0 1-3.46 0"></path>
            </svg>
          </button>

          <!-- Notification Dropdown Popover Panel -->
          <crm-notification-center 
            *ngIf="notifOpen" 
            (close)="notifOpen = false">
          </crm-notification-center>
        </div>

        <!-- User Profile Pill -->
        <div class="user-menu" *ngIf="auth.user() as user" id="header-user-menu-wrapper">
          <button class="user-pill-btn" (click)="toggleDropdown($event)" [attr.aria-expanded]="open" aria-haspopup="true" id="user-menu-btn">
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
            <svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" style="opacity: 0.8; margin-left: -2px;">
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
    .header-search-btn { display: none; }
    @media (max-width: 700px) { .header-search-btn { display: flex; } }

    .notification-menu-wrapper {
      position: relative;
    }

    .header-action-icon-btn.active {
      background: color-mix(in srgb, var(--bg-surface) 20%, transparent);
      color: var(--text-on-primary);
    }

    .header-notification-badge {
      position: absolute;
      top: -3px;
      right: -4px;
      min-width: 14px;
      height: 14px;
      padding: 0 3px;
      border-radius: 9999px;
      background-color: var(--viz-blue);
      color: var(--brand-text);
      font-size: 7.5px;
      font-weight: 800;
      display: flex;
      align-items: center;
      justify-content: center;
      border: 1.5px solid var(--primary);
      line-height: 1;
      box-shadow: 0 1px 3px rgba(0, 0, 0, 0.2);
      letter-spacing: -0.02em;
    }

    .user-role-badge {
      display: inline-block;
      font-size: 9px;
      font-weight: 650;
      padding: 1.5px 6px;
      border-radius: 9999px;
      background: var(--primary-50);
      color: var(--brand-text);
      letter-spacing: 0.02em;
    }
  `]
})
export class HeaderComponent implements OnDestroy {
  @Input() showMenuBtn = true;
  @Output() menuClick = new EventEmitter<void>();
  
  auth = inject(AuthService);
  rbac = inject(RbacService);
  notifService = inject(NotificationService);
  readonly theme = inject(ThemeService);
  readonly signInTransition = inject(SignInTransitionService);
  private router = inject(Router);
  private elementRef = inject(ElementRef);

  private liveUpdates = inject(LiveUpdatesService);
  private cdr = inject(ChangeDetectorRef);
  @ViewChild(GlobalSearchComponent) private search?: GlobalSearchComponent;

  constructor() {
    // A search result opens a record: the phone search bar closes behind it.
    this.router.events.pipe(takeUntilDestroyed()).subscribe(e => { if (e instanceof NavigationEnd && this.searchOpen) { this.searchOpen = false; this.cdr.markForCheck(); } });
    this.notifService.start();
    // Pages pick up other users' changes from this feed (see LiveUpdatesService).
    this.liveUpdates.start();
    // An admin changed this user's role, permissions or visibility: menus and buttons follow without a refresh.
    onLiveChanges(this.liveUpdates.watch(c => c.type === 'ROLE' || (c.type === 'USER' && c.recordId === this.rbac.profile()?.id)),
      () => { void this.rbac.loadProfile(); });
    // A new notification for this user: the bell updates now instead of at its next 45-second check.
    onLiveChanges(this.liveUpdates.watch(c => c.type === 'NOTIFICATION' && c.recordId === this.rbac.profile()?.id),
      () => this.notifService.refresh());
  }

  ngOnDestroy(): void {
    this.notifService.stop();
    this.liveUpdates.stop();
  }

  open = false;
  notifOpen = false;
  /** Phones: the search bar under the header is showing. */
  searchOpen = false;
  avatarError = false;

  toggleDropdown(event?: Event): void {
    if (event) event.stopPropagation();
    this.open = !this.open;
    if (this.open) {
      this.notifOpen = false;
    }
  }

  toggleSearch(event?: Event): void {
    if (event) event.stopPropagation();
    this.searchOpen = !this.searchOpen;
    if (this.searchOpen) {
      this.open = false;
      this.notifOpen = false;
      setTimeout(() => this.search?.focus());
    }
  }

  toggleNotificationPopover(event?: Event): void {
    if (event) event.stopPropagation();
    this.notifOpen = !this.notifOpen;
    if (this.notifOpen) {
      this.open = false;
      this.notifService.refresh();
    }
  }

  @HostListener('document:click', ['$event'])
  onDocumentClick(event: MouseEvent): void {
    const target = event.target as HTMLElement;
    const clickedInsideNotif = target.closest('#header-notification-wrapper');
    const clickedInsideUser = target.closest('#header-user-menu-wrapper');
    if (!target.closest('#header-global-search, #header-search-btn')) {
      this.searchOpen = false;
    }

    if (!clickedInsideNotif) {
      this.notifOpen = false;
    }
    if (!clickedInsideUser) {
      this.open = false;
    }
  }

  @HostListener('document:keydown.escape')
  onEscape(): void {
    this.searchOpen = false;
    this.notifOpen = false;
    this.open = false;
  }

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
      case 'NO_ROLE': return 'View only';
      case 'SUPER_ADMIN': return 'Super Admin';
      case 'ADMIN': return 'Admin';
      case 'SALES_MANAGER': return 'Sales Manager';
      case 'SALES_REPRESENTATIVE': return 'Sales Rep';
      case 'MARKETING': return 'Marketing';
      case 'REVOPS': return 'RevOps';
      case 'REVOPS_ADMIN': return 'RevOps Admin';
      default: return role;
    }
  }

  async signOut(): Promise<void> {
    this.open = false;
    this.notifOpen = false;
    await this.auth.signOut();
    this.router.navigate(['/login']);
  }
}
