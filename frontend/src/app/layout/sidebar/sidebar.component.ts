import { Component, ChangeDetectionStrategy, Input, Output, EventEmitter, effect, inject } from '@angular/core';
import { RouterLink, RouterLinkActive } from '@angular/router';
import { CommonModule } from '@angular/common';
import { RbacService } from '../../core/auth/rbac.service';
import { BugReportUiService } from '../../core/services/bug-report-ui.service';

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
          <svg class="nav-icon" width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect width="7" height="9" x="3" y="3" rx="1"/><rect width="7" height="5" x="14" y="3" rx="1"/><rect width="7" height="9" x="14" y="12" rx="1"/><rect width="7" height="5" x="3" y="16" rx="1"/></svg>
          <span *ngIf="!collapsed">Dashboard</span>
        </a>

        <!-- CRM Section -->
        <div class="nav-section-title" aria-hidden="true">
          CRM
        </div>

        <a *ngIf="rbac.can('contact.view')" routerLink="/contacts" routerLinkActive="active" class="nav-item" id="nav-contacts" title="Contacts" (click)="onNavigate()">
          <svg class="nav-icon" width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M17 18a2 2 0 0 0-2-2H9a2 2 0 0 0-2 2"/><rect width="18" height="18" x="3" y="4" rx="2"/><circle cx="12" cy="10" r="2"/><line x1="8" x2="8" y1="2" y2="4"/><line x1="16" x2="16" y1="2" y2="4"/></svg>
          <span *ngIf="!collapsed">Contacts</span>
        </a>

        <a *ngIf="rbac.can('company.view')" routerLink="/companies" routerLinkActive="active" class="nav-item" id="nav-companies" title="Companies" (click)="onNavigate()">
          <svg class="nav-icon" width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M6 22V4a2 2 0 0 1 2-2h8a2 2 0 0 1 2 2v18Z"/><path d="M6 12H4a2 2 0 0 0-2 2v6a2 2 0 0 0 2 2h2"/><path d="M18 9h2a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2h-2"/><path d="M10 6h4"/><path d="M10 10h4"/><path d="M10 14h4"/><path d="M10 18h4"/></svg>
          <span *ngIf="!collapsed">Companies</span>
        </a>

        <a *ngIf="rbac.can('deal.view')" routerLink="/deals" routerLinkActive="active" class="nav-item" id="nav-deals" title="Deals" (click)="onNavigate()">
          <svg class="nav-icon" width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="m11 17 2 2a1 1 0 1 0 3-3"/><path d="m14 14 2.5 2.5a1 1 0 1 0 3-3l-3.88-3.88a3 3 0 0 0-4.24 0l-.88.88a1 1 0 1 1-3-3l2.81-2.81a5.79 5.79 0 0 1 7.06-.87l.47.28a2 2 0 0 0 1.42.25L21 4"/><path d="m21 3 1 11h-2"/><path d="M3 3 2 14l6.5 6.5a1 1 0 1 0 3-3"/><path d="M3 4h8"/></svg>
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
        <div class="nav-section-title" aria-hidden="true">
          Marketing
        </div>

        <a *ngIf="rbac.can('campaign.view')" routerLink="/campaigns" routerLinkActive="active" class="nav-item" id="nav-campaigns" title="Campaigns" (click)="onNavigate()">
          <svg class="nav-icon" width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="m3 11 18-5v12L3 14v-3z"/><path d="M11.6 16.8a3 3 0 1 1-5.8-1.6"/></svg>
          <span *ngIf="!collapsed">Campaigns</span>
        </a>

        <ng-container *ngIf="!rbac.isMarketing()">
        <!-- Sales Section -->
        <div class="nav-section-title" aria-hidden="true">
          Sales
        </div>

        <div class="nav-group" *ngIf="rbac.can('contract.view')">
          <a routerLink="/contracts" routerLinkActive="active" class="nav-item" id="nav-contracts" title="Contracts"
             (click)="onNavigate()">
            <svg class="nav-icon" width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M20 19.5v.5a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h8.5L20 7.5v1.5"/><path d="M14 2v6h6"/><path d="M10.42 12.61a2.1 2.1 0 1 1 2.97 2.97L7.95 21 4 22l.99-3.95 5.43-5.44Z"/></svg>
            <span *ngIf="!collapsed">Contracts</span>
          </a>
        </div>

        <ng-container *ngIf="!rbac.isRevOps()">
        <!-- Service Section -->
        <div class="nav-section-title" aria-hidden="true">
          Service
        </div>

        <a routerLink="/support/tickets" routerLinkActive="active" class="nav-item" id="nav-support" title="Support / Tickets" (click)="onNavigate()">
          <svg class="nav-icon" width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10"/><path d="m4.93 4.93 4.24 4.24"/><path d="m14.83 9.17 4.24-4.24"/><path d="m14.83 14.83 4.24 4.24"/><path d="m9.17 14.83-4.24 4.24"/><circle cx="12" cy="12" r="4"/></svg>
          <span *ngIf="!collapsed">Support</span>
        </a>
        </ng-container>

        </ng-container>

        <!-- Analytics Section -->
        <div class="nav-section-title" aria-hidden="true">
          Analytics
        </div>

        <a *ngIf="rbac.can('report.view')" routerLink="/reports" routerLinkActive="active" class="nav-item" id="nav-reports" title="Reports" (click)="onNavigate()">
          <svg class="nav-icon" width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M3 3v18h18"/><path d="M18 17V9"/><path d="M13 17V5"/><path d="M8 17v-3"/></svg>
          <span *ngIf="!collapsed">Reports</span>
        </a>

        <!-- Administration Section -->
        <ng-container *ngIf="rbac.isAdmin() || rbac.can('user.view') || rbac.can('property.view') || rbac.can('audit.view')">
          <div class="nav-section-title" aria-hidden="true">
            Administration
          </div>
          
          <a *ngIf="rbac.can('user.view') || rbac.isAdmin()" routerLink="/admin/users" routerLinkActive="active" class="nav-item" id="nav-admin-users" title="Users" (click)="onNavigate()">
            <svg class="nav-icon" width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><circle cx="18" cy="15" r="3"/><circle cx="9" cy="7" r="4"/><path d="M10 15H6a4 4 0 0 0-4 4v2"/><path d="m21.7 16.4-.9-.3"/><path d="m15.2 13.9-.9-.3"/><path d="m16.6 18.7.3-.9"/><path d="m19.1 12.2.3-.9"/><path d="m19.6 18.7-.4-1"/><path d="m16.8 12.3-.4-1"/><path d="m14.3 16.6 1-.4"/><path d="m20.7 13.8 1-.4"/></svg>
            <span *ngIf="!collapsed">Users</span>
          </a>

          <a *ngIf="rbac.can('permission.manage') || rbac.can('role.manage') || rbac.can('role.view')" routerLink="/admin/permissions" routerLinkActive="active" class="nav-item" id="nav-admin-permissions" title="Permissions" (click)="onNavigate()">
            <svg class="nav-icon" width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M20 13c0 5-3.5 7.5-7.66 8.95a1 1 0 0 1-.67-.01C7.5 20.5 4 18 4 13V6a1 1 0 0 1 1-1c2 0 4.5-1.2 6.24-2.72a1.17 1.17 0 0 1 1.52 0C14.51 3.81 17 5 19 5a1 1 0 0 1 1 1z"/><path d="m9 12 2 2 4-4"/></svg>
            <span *ngIf="!collapsed">Permissions</span>
          </a>

          <a *ngIf="rbac.can('visibility.configure') || rbac.isAdmin()" routerLink="/admin/visibility" routerLinkActive="active" class="nav-item" id="nav-admin-visibility" title="Visibility" (click)="onNavigate()">
            <svg class="nav-icon" width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">
              <path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"/>
              <circle cx="12" cy="12" r="3"/>
            </svg>
            <span *ngIf="!collapsed">Visibility</span>
          </a>

          <a *ngIf="rbac.can('user.manage_permissions') || rbac.isAdmin()" routerLink="/admin/extension-access" routerLinkActive="active" class="nav-item" id="nav-admin-extension" title="Extension access" (click)="onNavigate()">
            <svg class="nav-icon" width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">
              <path d="M20.5 11H19V7a2 2 0 0 0-2-2h-4V3.5a2.5 2.5 0 0 0-5 0V5H4a2 2 0 0 0-2 2v3.8h1.5a2.7 2.7 0 0 1 0 5.4H2V20a2 2 0 0 0 2 2h3.8v-1.5a2.7 2.7 0 0 1 5.4 0V22H17a2 2 0 0 0 2-2v-4h1.5a2.5 2.5 0 0 0 0-5z"/>
            </svg>
            <span *ngIf="!collapsed">Extension access</span>
          </a>

          <a *ngIf="rbac.can('company.assign_owner') || rbac.isAdmin()" routerLink="/admin/ownership-reassignment" routerLinkActive="active" class="nav-item" id="nav-admin-ownership" title="Reassignment" (click)="onNavigate()">
            <svg class="nav-icon" width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="m16 3 4 4-4 4"/><path d="M20 7H4"/><path d="m8 21-4-4 4-4"/><path d="M4 17h16"/></svg>
            <span *ngIf="!collapsed">Reassignment</span>
          </a>

          <a *ngIf="rbac.can('audit.view')" routerLink="/admin/audit-logs" routerLinkActive="active" class="nav-item" id="nav-admin-audit-logs" title="Audit Logs" (click)="onNavigate()">
            <svg class="nav-icon" width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M15 12h-5"/><path d="M15 8h-5"/><path d="M19 17V5a2 2 0 0 0-2-2H4"/><path d="M8 21h12a2 2 0 0 0 2-2v-1a1 1 0 0 0-1-1H11a1 1 0 0 0-1 1v1a2 2 0 1 1-4 0V5a2 2 0 1 0-4 0v2a1 1 0 0 0 1 1h3"/></svg>
            <span *ngIf="!collapsed">Audit Logs</span>
          </a>

          <a *ngIf="rbac.can('property.view') || rbac.can('property.manage')" routerLink="/admin/properties" routerLinkActive="active" class="nav-item" id="nav-admin-properties" title="Properties" (click)="onNavigate()">
            <svg class="nav-icon" width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><line x1="21" x2="14" y1="4" y2="4"/><line x1="10" x2="3" y1="4" y2="4"/><line x1="21" x2="12" y1="12" y2="12"/><line x1="8" x2="3" y1="12" y2="12"/><line x1="21" x2="16" y1="20" y2="20"/><line x1="12" x2="3" y1="20" y2="20"/><line x1="14" x2="14" y1="2" y2="6"/><line x1="8" x2="8" y1="10" y2="14"/><line x1="16" x2="16" y1="18" y2="22"/></svg>
            <span *ngIf="!collapsed">Properties</span>
          </a>
        </ng-container>
      </nav>

      <!-- Bottom of the sidebar: people who fix bugs see the list, everyone else can report one -->
      <div class="sidebar-footer">
        <a *ngIf="rbac.can('bug.manage'); else reportBug" routerLink="/bugs" routerLinkActive="active" class="nav-item" id="nav-bugs" title="Bugs" (click)="onNavigate()">
          <svg class="nav-icon" width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">
            <path d="m8 2 1.9 1.9M16 2l-1.9 1.9"/><path d="M9 7.1V6a3 3 0 1 1 6 0v1.1"/>
            <path d="M12 20a6 6 0 0 1-6-6v-3a4 4 0 0 1 4-4h4a4 4 0 0 1 4 4v3a6 6 0 0 1-6 6z"/>
            <path d="M12 20v-9M6.5 13H2M17.5 13H22M7 19l-2.5 2M17 19l2.5 2"/>
          </svg>
          <span *ngIf="!collapsed">Bugs</span>
          <span *ngIf="!collapsed && bugs.openCount() > 0" class="nav-badge" [attr.aria-label]="bugs.openCount() + ' open bugs'">{{ bugs.openCount() }}</span>
        </a>
        <ng-template #reportBug>
          <button type="button" class="nav-item nav-item--button" id="nav-report-bug" title="Report a bug" (click)="bugs.open(); onNavigate()">
            <svg class="nav-icon" width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">
              <path d="m8 2 1.9 1.9M16 2l-1.9 1.9"/><path d="M9 7.1V6a3 3 0 1 1 6 0v1.1"/>
              <path d="M12 20a6 6 0 0 1-6-6v-3a4 4 0 0 1 4-4h4a4 4 0 0 1 4 4v3a6 6 0 0 1-6 6z"/>
              <path d="M12 20v-9M6.5 13H2M17.5 13H22M7 19l-2.5 2M17 19l2.5 2"/>
            </svg>
            <span *ngIf="!collapsed">Report a bug</span>
          </button>
        </ng-template>
      </div>
    </aside>
  `,
  styles: [`
    .nav-group { position: relative; }
  `]
})
export class SidebarComponent {
  rbac = inject(RbacService);
  bugs = inject(BugReportUiService);

  constructor() {
    // For people who manage bugs: show how many are still open, once their permissions are known.
    effect(() => {
      if (this.rbac.can('bug.manage')) this.bugs.refreshCount();
    });
  }

  @Input() collapsed = false;
  @Input() mobileOpen = false;
  @Output() toggle = new EventEmitter<void>();
  @Output() navigate = new EventEmitter<void>();

  onNavigate() {
    this.navigate.emit();
  }
}