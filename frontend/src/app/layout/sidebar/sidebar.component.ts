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
      <nav class="sidebar-nav">
        <!-- Dashboard -->
        <a *ngIf="rbac.can('dashboard.view')" routerLink="/dashboard" routerLinkActive="active" class="nav-item" id="nav-dashboard" title="Dashboard" (click)="onNavigate()">
          <svg class="nav-icon" width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">
            <path d="M3 9l9-7 9 7v11a2 2 0 01-2 2H5a2 2 0 01-2-2z"/>
            <polyline points="9 22 9 12 15 12 15 22"/>
          </svg>
          <span *ngIf="!collapsed">Dashboard</span>
        </a>

        <!-- CRM Section -->
        <div class="nav-section-title" *ngIf="!collapsed">
          CRM
        </div>

        <a *ngIf="rbac.can('contact.view')" routerLink="/contacts" routerLinkActive="active" class="nav-item" id="nav-contacts" title="Contacts" (click)="onNavigate()">
          <svg class="nav-icon" width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">
            <path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2"/>
            <circle cx="12" cy="7" r="4"/>
          </svg>
          <span *ngIf="!collapsed">Contacts</span>
        </a>

        <a *ngIf="rbac.can('company.view')" routerLink="/companies" routerLinkActive="active" class="nav-item" id="nav-companies" title="Companies" (click)="onNavigate()">
          <svg class="nav-icon" width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">
            <rect x="4" y="2" width="16" height="20" rx="2" ry="2"/>
            <line x1="9" y1="6" x2="9" y2="6.01"/>
            <line x1="15" y1="6" x2="15" y2="6.01"/>
            <line x1="9" y1="10" x2="9" y2="10.01"/>
            <line x1="15" y1="10" x2="15" y2="10.01"/>
            <line x1="9" y1="14" x2="9" y2="14.01"/>
            <line x1="15" y1="14" x2="15" y2="14.01"/>
            <line x1="9" y1="18" x2="15" y2="18"/>
          </svg>
          <span *ngIf="!collapsed">Companies</span>
        </a>

        <a *ngIf="rbac.can('deal.view')" routerLink="/deals" routerLinkActive="active" class="nav-item" id="nav-deals" title="Deals" (click)="onNavigate()">
          <svg class="nav-icon" width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">
            <circle cx="12" cy="12" r="10"/>
            <path d="M12 6v12M15 9.5a2.5 2.5 0 0 0-5 0c0 4 5 2 5 6a2.5 2.5 0 0 1-5 0"/>
          </svg>
          <span *ngIf="!collapsed">Deals</span>
        </a>

        <a *ngIf="rbac.can('team.view') || rbac.isAdmin()" routerLink="/teams" routerLinkActive="active" class="nav-item" id="nav-teams" title="Teams" (click)="onNavigate()">
          <svg class="nav-icon" width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">
            <path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"/>
            <circle cx="9" cy="7" r="4"/>
            <path d="M23 21v-2a4 4 0 0 0-3-3.87"/>
            <path d="M16 3.13a4 4 0 0 1 0 7.75"/>
          </svg>
          <span *ngIf="!collapsed">Teams</span>
        </a>

        <!-- Marketing Section -->
        <div class="nav-section-title" *ngIf="!collapsed">
          Marketing
        </div>

        <a routerLink="/campaigns" routerLinkActive="active" class="nav-item" id="nav-campaigns" title="Campaigns" (click)="onNavigate()">
          <svg class="nav-icon" width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">
            <path d="M22 12h-4l-3 9L9 3l-3 9H2"></path>
          </svg>
          <span *ngIf="!collapsed">Campaigns</span>
        </a>

        <!-- Sales Section -->
        <div class="nav-section-title" *ngIf="!collapsed">
          Sales
        </div>

        <a routerLink="/contracts" routerLinkActive="active" class="nav-item" id="nav-contracts" title="Contracts" (click)="onNavigate()">
          <svg class="nav-icon" width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">
            <rect x="4" y="2" width="16" height="20" rx="2" ry="2"></rect>
            <line x1="9" y1="6" x2="15" y2="6"></line>
            <line x1="9" y1="10" x2="15" y2="10"></line>
            <line x1="9" y1="14" x2="13" y2="14"></line>
          </svg>
          <span *ngIf="!collapsed">Contracts</span>
        </a>

        <!-- Service Section -->
        <div class="nav-section-title" *ngIf="!collapsed">
          Service
        </div>

        <a routerLink="/support/tickets" routerLinkActive="active" class="nav-item" id="nav-support" title="Support / Tickets" (click)="onNavigate()">
          <svg class="nav-icon" width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">
            <path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"></path>
          </svg>
          <span *ngIf="!collapsed">Support</span>
        </a>

        <!-- Analytics Section -->
        <div class="nav-section-title" *ngIf="!collapsed">
          Analytics
        </div>

        <a *ngIf="rbac.can('report.view')" routerLink="/reports" routerLinkActive="active" class="nav-item" id="nav-reports" title="Reports" (click)="onNavigate()">
          <svg class="nav-icon" width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">
            <line x1="18" y1="20" x2="18" y2="10"/>
            <line x1="12" y1="20" x2="12" y2="4"/>
            <line x1="6" y1="20" x2="6" y2="14"/>
          </svg>
          <span *ngIf="!collapsed">Reports</span>
        </a>

        <!-- Administration Section -->
        <ng-container *ngIf="rbac.isAdmin() || rbac.can('user.view') || rbac.can('property.view') || rbac.can('audit.view')">
          <div class="nav-section-title" *ngIf="!collapsed">
            Administration
          </div>
          
          <a *ngIf="rbac.can('user.view') || rbac.isAdmin()" routerLink="/admin/users" routerLinkActive="active" class="nav-item" id="nav-admin-users" title="Users" (click)="onNavigate()">
            <svg class="nav-icon" width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">
              <path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/>
              <circle cx="9" cy="7" r="4"/>
              <line x1="19" y1="8" x2="19" y2="14"/>
              <line x1="22" y1="11" x2="16" y2="11"/>
            </svg>
            <span *ngIf="!collapsed">Users</span>
          </a>

          <a *ngIf="rbac.can('permission.manage') || rbac.can('role.manage') || rbac.can('role.view')" routerLink="/admin/permissions" routerLinkActive="active" class="nav-item" id="nav-admin-permissions" title="Permissions" (click)="onNavigate()">
            <svg class="nav-icon" width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">
              <rect x="3" y="11" width="18" height="11" rx="2" ry="2"/>
              <path d="M7 11V7a5 5 0 0 1 10 0v4"/>
            </svg>
            <span *ngIf="!collapsed">Permissions</span>
          </a>

          <a *ngIf="rbac.can('visibility.configure') || rbac.isAdmin()" routerLink="/admin/visibility" routerLinkActive="active" class="nav-item" id="nav-admin-visibility" title="Visibility" (click)="onNavigate()">
            <svg class="nav-icon" width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">
              <path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"/>
              <circle cx="12" cy="12" r="3"/>
            </svg>
            <span *ngIf="!collapsed">Visibility</span>
          </a>

          <a *ngIf="rbac.can('company.assign_owner') || rbac.isAdmin()" routerLink="/admin/ownership-reassignment" routerLinkActive="active" class="nav-item" id="nav-admin-ownership" title="Reassignment" (click)="onNavigate()">
            <svg class="nav-icon" width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">
              <polyline points="17 1 21 5 17 9"/>
              <path d="M3 11V9a4 4 0 0 1 4-4h14"/>
              <polyline points="7 23 3 19 7 15"/>
              <path d="M21 13v2a4 4 0 0 1-4 4H3"/>
            </svg>
            <span *ngIf="!collapsed">Reassignment</span>
          </a>

          <a *ngIf="rbac.can('audit.view')" routerLink="/admin/audit-logs" routerLinkActive="active" class="nav-item" id="nav-admin-audit-logs" title="Audit Logs" (click)="onNavigate()">
            <svg class="nav-icon" width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">
              <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/>
              <polyline points="14 2 14 8 20 8"/>
              <line x1="16" y1="13" x2="8" y2="13"/>
              <line x1="16" y1="17" x2="8" y2="17"/>
              <polyline points="10 9 9 9 8 9"/>
            </svg>
            <span *ngIf="!collapsed">Audit Logs</span>
          </a>

          <a *ngIf="rbac.can('property.view') || rbac.can('property.manage')" routerLink="/admin/properties" routerLinkActive="active" class="nav-item" id="nav-admin-properties" title="Properties" (click)="onNavigate()">
            <svg class="nav-icon" width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">
              <path d="M4 6h16M4 12h16M4 18h7"/>
              <circle cx="18" cy="18" r="3"/>
              <path d="M18 15v3l2 1"/>
            </svg>
            <span *ngIf="!collapsed">Properties</span>
          </a>
        </ng-container>

        <!-- Settings Link -->
        <a routerLink="/profile" routerLinkActive="active" class="nav-item" id="nav-settings" title="Settings" (click)="onNavigate()" style="margin-top: 4px;">
          <svg class="nav-icon" width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">
            <circle cx="12" cy="12" r="3"/>
            <path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 0 1 0 2.83 2 2 0 0 1-2.83 0l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-2 2 2 2 0 0 1-2-2v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 0 1-2.83 0 2 2 0 0 1 0-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1-2-2 2 2 0 0 1 2-2h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 0 1 0-2.83 2 2 0 0 1 2.83 0l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 2-2 2 2 0 0 1 2 2v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 0 1 2.83 0 2 2 0 0 1 0 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 2 2 2 2 0 0 1-2 2h-.09a1.65 1.65 0 0 0-1.51 1z"/>
          </svg>
          <span *ngIf="!collapsed">Settings</span>
        </a>
      </nav>

      <!-- Collapse Toggle Button at Bottom of Sidebar -->
      <div class="sidebar-footer-toggle">
        <button
          type="button"
          class="sidebar-toggle-control-btn"
          (click)="toggle.emit()"
          [title]="collapsed ? 'Expand sidebar' : 'Collapse sidebar'"
          aria-label="Toggle Sidebar"
          id="sidebar-bottom-toggle-btn">
          <svg *ngIf="!collapsed" width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
            <polyline points="11 17 6 12 11 7"></polyline>
            <polyline points="18 17 13 12 18 7"></polyline>
          </svg>
          <svg *ngIf="collapsed" width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
            <polyline points="13 17 18 12 13 7"></polyline>
            <polyline points="6 17 11 12 6 7"></polyline>
          </svg>
          <span *ngIf="!collapsed" class="sidebar-toggle-text">Collapse</span>
        </button>
      </div>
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