import { Component, ChangeDetectionStrategy, Input, Output, EventEmitter, inject } from '@angular/core';
import { RouterLink, RouterLinkActive } from '@angular/router';
import { CommonModule } from '@angular/common';
import { RbacService } from '../../core/auth/rbac.service';

@Component({
  selector: 'crm-sidebar',
  standalone: true,
  imports: [RouterLink, RouterLinkActive, CommonModule],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <aside class="sidebar" [class.collapsed]="collapsed" [class.mobile-open]="mobileOpen" role="navigation" aria-label="CRM navigation">
      <div class="sidebar-brand" style="display: flex; align-items: center; justify-content: space-between; padding: 0 16px; width: 100%;">
        <div class="sidebar-logo" aria-hidden="true" *ngIf="!collapsed" style="flex: 1; display: flex; align-items: center; gap: 8px;">
          <img src="/Econz_logo.png" alt="Econz Logo" style="max-width: 100px; max-height: 28px; object-fit: contain;">
          <span style="font-size: 1.15rem; font-weight: 700; color: var(--text-primary, #1e293b); letter-spacing: -0.02em; white-space: nowrap;">Econz CRM</span>
        </div>
        <button class="btn-icon" (click)="toggle.emit()" [style.margin]="collapsed ? '0 auto' : '0'" aria-label="Toggle Sidebar">
           <svg *ngIf="!collapsed" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
             <polyline points="15 18 9 12 15 6"></polyline>
           </svg>
           <svg *ngIf="collapsed" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
             <line x1="3" y1="12" x2="21" y2="12"></line>
             <line x1="3" y1="6" x2="21" y2="6"></line>
             <line x1="3" y1="18" x2="21" y2="18"></line>
           </svg>
        </button>
      </div>

      <nav class="sidebar-nav">
        <a routerLink="/companies" routerLinkActive="active" class="nav-item" id="nav-companies" title="Companies" (click)="onNavigate()">
          <svg class="nav-icon" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
            <path d="M3 9l9-7 9 7v11a2 2 0 01-2 2H5a2 2 0 01-2-2z"/>
            <polyline points="9 22 9 12 15 12 15 22"/>
          </svg>
          <span *ngIf="!collapsed">Companies</span>
        </a>

        <a routerLink="/contacts" routerLinkActive="active" class="nav-item" id="nav-contacts" title="Contacts" (click)="onNavigate()">
          <svg class="nav-icon" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
            <path d="M17 21v-2a4 4 0 00-4-4H5a4 4 0 00-4 4v2"/>
            <circle cx="9" cy="7" r="4"/>
            <path d="M23 21v-2a4 4 0 00-3-3.87"/>
            <path d="M16 3.13a4 4 0 010 7.75"/>
          </svg>
          <span *ngIf="!collapsed">Contacts</span>
        </a>

        <a routerLink="/deals" routerLinkActive="active" class="nav-item" id="nav-deals" title="Deals" (click)="onNavigate()">
          <svg class="nav-icon" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
            <line x1="12" y1="1" x2="12" y2="23"/>
            <path d="M17 5H9.5a3.5 3.5 0 000 7h5a3.5 3.5 0 010 7H6"/>
          </svg>
          <span *ngIf="!collapsed">Deals</span>
        </a>

        <!-- Analytics section — shown to users with dashboard.view or report.view permission -->
        <ng-container *ngIf="rbac.can('dashboard.view') || rbac.can('report.view')">
          <div class="nav-divider" *ngIf="!collapsed" style="margin: 12px 16px 4px; font-size: 10px; font-weight: 600; text-transform: uppercase; letter-spacing: 0.08em; color: var(--text-muted, #94a3b8);">
            Analytics
          </div>
          <a *ngIf="rbac.can('dashboard.view')" routerLink="/dashboard" routerLinkActive="active" class="nav-item" id="nav-dashboard" title="Dashboard" (click)="onNavigate()">
            <svg class="nav-icon" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
              <rect x="3" y="3" width="7" height="9"></rect>
              <rect x="14" y="3" width="7" height="5"></rect>
              <rect x="14" y="12" width="7" height="9"></rect>
              <rect x="3" y="16" width="7" height="5"></rect>
            </svg>
            <span *ngIf="!collapsed">Dashboard</span>
          </a>
          <a *ngIf="rbac.can('report.view')" routerLink="/reports" routerLinkActive="active" class="nav-item" id="nav-reports" title="Reports" (click)="onNavigate()">
            <svg class="nav-icon" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
              <polyline points="22 12 18 12 15 21 9 3 6 12 2 12"/>
            </svg>
            <span *ngIf="!collapsed">Reports</span>
          </a>
        </ng-container>

        <!-- Admin section — only shown to ADMIN role users -->

        <ng-container *ngIf="rbac.isAdmin()">
          <div class="nav-divider" *ngIf="!collapsed" style="margin: 12px 16px 4px; font-size: 10px; font-weight: 600; text-transform: uppercase; letter-spacing: 0.08em; color: var(--text-muted, #94a3b8);">
            Administration
          </div>
          <a routerLink="/admin/users" routerLinkActive="active" class="nav-item" id="nav-admin-users" title="User Management" (click)="onNavigate()">
            <svg class="nav-icon" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
              <path d="M12 4.354a4 4 0 110 5.292M15 21H3v-1a6 6 0 0112 0v1zm0 0h6v-1a6 6 0 00-9-5.197M13 7a4 4 0 11-8 0 4 4 0 018 0z"/>
            </svg>
            <span *ngIf="!collapsed">Users</span>
          </a>

          <a routerLink="/admin/properties" routerLinkActive="active" class="nav-item" id="nav-admin-properties" title="Custom Properties" (click)="onNavigate()">
            <svg class="nav-icon" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
              <path d="M4 6h16M4 12h16M4 18h7"/>
              <circle cx="18" cy="18" r="3"/>
              <path d="M18 15v3l2 1"/>
            </svg>
            <span *ngIf="!collapsed">Properties</span>
          </a>
        </ng-container>
      </nav>
    </aside>
  `,
})
export class SidebarComponent {
  rbac = inject(RbacService);

  @Input() collapsed = false;
  @Input() mobileOpen = false;
  @Output() toggle = new EventEmitter<void>();
  @Output() navigate = new EventEmitter<void>();

  onNavigate() {
    this.navigate.emit();
  }
}
