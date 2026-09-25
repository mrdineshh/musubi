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
        <a *ngIf="rbac.can('company.view')" routerLink="/companies" routerLinkActive="active" class="nav-item" id="nav-companies" title="Companies" (click)="onNavigate()">
          <svg class="nav-icon" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
            <path d="M3 9l9-7 9 7v11a2 2 0 01-2 2H5a2 2 0 01-2-2z"/>
            <polyline points="9 22 9 12 15 12 15 22"/>
          </svg>
          <span *ngIf="!collapsed">Companies</span>
        </a>

        <a *ngIf="rbac.can('contact.view')" routerLink="/contacts" routerLinkActive="active" class="nav-item" id="nav-contacts" title="Contacts" (click)="onNavigate()">
          <svg class="nav-icon" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
            <path d="M17 21v-2a4 4 0 00-4-4H5a4 4 0 00-4 4v2"/>
            <circle cx="9" cy="7" r="4"/>
            <path d="M23 21v-2a4 4 0 00-3-3.87"/>
            <path d="M16 3.13a4 4 0 010 7.75"/>
          </svg>
          <span *ngIf="!collapsed">Contacts</span>
        </a>

        <a *ngIf="rbac.can('deal.view')" routerLink="/deals" routerLinkActive="active" class="nav-item" id="nav-deals" title="Deals" (click)="onNavigate()">
          <svg class="nav-icon" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
            <line x1="12" y1="1" x2="12" y2="23"/>
            <path d="M17 5H9.5a3.5 3.5 0 000 7h5a3.5 3.5 0 010 7H6"/>
          </svg>
          <span *ngIf="!collapsed">Deals</span>
        </a>

        <a *ngIf="rbac.can('team.view') || rbac.isAdmin()" routerLink="/teams" routerLinkActive="active" class="nav-item" id="nav-teams" title="Teams" (click)="onNavigate()">
          <svg class="nav-icon" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
            <path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/>
            <circle cx="9" cy="7" r="4"/>
            <path d="M22 21v-2a4 4 0 0 0-3-3.87"/>
            <path d="M16 3.13a4 4 0 0 1 0 7.75"/>
          </svg>
          <span *ngIf="!collapsed">Teams</span>
        </a>

        <!-- Analytics section -->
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

        <!-- Admin section -->
        <ng-container *ngIf="rbac.isAdmin() || rbac.can('user.view') || rbac.can('property.view') || rbac.can('audit.view')">
          <div class="nav-divider" *ngIf="!collapsed" style="margin: 12px 16px 4px; font-size: 10px; font-weight: 600; text-transform: uppercase; letter-spacing: 0.08em; color: var(--text-muted, #94a3b8);">
            Administration
          </div>
          <a *ngIf="rbac.can('user.view') || rbac.isAdmin()" routerLink="/admin/users" routerLinkActive="active" class="nav-item" id="nav-admin-users" title="User Management" (click)="onNavigate()">
            <svg class="nav-icon" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
              <path d="M12 4.354a4 4 0 110 5.292M15 21H3v-1a6 6 0 0112 0v1zm0 0h6v-1a6 6 0 00-9-5.197M13 7a4 4 0 11-8 0 4 4 0 018 0z"/>
            </svg>
            <span *ngIf="!collapsed">Users</span>
          </a>

          <a *ngIf="rbac.can('visibility.configure') || rbac.isAdmin()" routerLink="/admin/visibility" routerLinkActive="active" class="nav-item" id="nav-admin-visibility" title="Record Visibility" (click)="onNavigate()">
            <svg class="nav-icon" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
              <path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"/>
              <circle cx="12" cy="12" r="3"/>
            </svg>
            <span *ngIf="!collapsed">Visibility</span>
          </a>

          <a *ngIf="rbac.can('permission.manage') || rbac.can('role.manage') || rbac.can('role.view')" routerLink="/admin/permissions" routerLinkActive="active" class="nav-item" id="nav-admin-permissions" title="Permissions & Access" (click)="onNavigate()">
            <svg class="nav-icon" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
              <rect x="3" y="11" width="18" height="11" rx="2" ry="2"></rect>
              <path d="M7 11V7a5 5 0 0 1 10 0v4"></path>
            </svg>
            <span *ngIf="!collapsed">Permissions</span>
          </a>

          <a *ngIf="rbac.can('company.assign_owner') || rbac.isAdmin()" routerLink="/admin/ownership-reassignment" routerLinkActive="active" class="nav-item" id="nav-admin-ownership" title="Bulk Ownership & Transfer" (click)="onNavigate()">
            <svg class="nav-icon" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
              <polyline points="17 1 21 5 17 9"></polyline>
              <path d="M3 11V9a4 4 0 0 1 4-4h14"></path>
              <polyline points="7 23 3 19 7 15"></polyline>
              <path d="M21 13v2a4 4 0 0 1-4 4H3"></path>
            </svg>
            <span *ngIf="!collapsed">Reassignment</span>
          </a>

          <a *ngIf="rbac.can('audit.view')" routerLink="/admin/audit-logs" routerLinkActive="active" class="nav-item" id="nav-admin-audit-logs" title="Audit Logs & Activity Trail" (click)="onNavigate()">
            <svg class="nav-icon" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
              <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"></path>
              <polyline points="14 2 14 8 20 8"></polyline>
              <line x1="16" y1="13" x2="8" y2="13"></line>
              <line x1="16" y1="17" x2="8" y2="17"></line>
              <polyline points="10 9 9 9 8 9"></polyline>
            </svg>
            <span *ngIf="!collapsed">Audit Logs</span>
          </a>

          <a *ngIf="rbac.can('property.view') || rbac.can('property.manage')" routerLink="/admin/properties" routerLinkActive="active" class="nav-item" id="nav-admin-properties" title="Custom Properties" (click)="onNavigate()">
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