import { Component, ChangeDetectionStrategy, Input, Output, EventEmitter, effect, inject, signal } from '@angular/core';
import { RouterLink, RouterLinkActive } from '@angular/router';
import { CommonModule } from '@angular/common';
import { RbacService } from '../../core/auth/rbac.service';
import { BugReportUiService } from '../../core/services/bug-report-ui.service';
import { CONTRACT_NAV, ContractNavItem } from '../../features/contracts/contracts-nav';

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
        <div class="nav-section-title" aria-hidden="true">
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
        <div class="nav-section-title" aria-hidden="true">
          Marketing
        </div>

        <a *ngIf="rbac.can('campaign.view')" routerLink="/campaigns" routerLinkActive="active" class="nav-item" id="nav-campaigns" title="Campaigns" (click)="onNavigate()">
          <svg class="nav-icon" width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">
            <path d="M22 12h-4l-3 9L9 3l-3 9H2"></path>
          </svg>
          <span *ngIf="!collapsed">Campaigns</span>
        </a>

        <ng-container *ngIf="!rbac.isMarketing()">
        <!-- Sales Section -->
        <div class="nav-section-title" aria-hidden="true">
          Sales
        </div>

        <div class="nav-group" *ngIf="rbac.can('contract.view')"
             (mouseenter)="openFlyout($event)" (mouseleave)="closeFlyout()" (focusin)="openFlyout($event)" (focusout)="onFocusOut($event)">
          <a routerLink="/contracts" routerLinkActive="active" class="nav-item" id="nav-contracts" title="Contracts"
             aria-haspopup="true" [attr.aria-expanded]="flyout()" (click)="closeFlyout(); onNavigate()">
            <svg class="nav-icon" width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">
            <rect x="4" y="2" width="16" height="20" rx="2" ry="2"></rect>
            <line x1="9" y1="6" x2="15" y2="6"></line>
            <line x1="9" y1="10" x2="15" y2="10"></line>
            <line x1="9" y1="14" x2="13" y2="14"></line>
          </svg>
            <span *ngIf="!collapsed">Contracts</span>
          </a>
          <div class="flyout" *ngIf="flyout()" [style.top.px]="flyTop" [style.left.px]="flyLeft" role="menu" aria-label="Contracts sections">
            <div class="fly-title">Contracts</div>
            <ng-container *ngFor="let it of contractNav(); let i = index">
              <div class="fly-sep" *ngIf="i > 0 && contractNav()[i - 1].group !== it.group" aria-hidden="true"></div>
              <a class="fly-item" role="menuitem" [routerLink]="it.link" [queryParams]="it.query" routerLinkActive="fly-on"
                 [routerLinkActiveOptions]="{ exact: !!it.exact || !!it.query }" (click)="closeFlyout(); onNavigate()" [id]="'fly-' + it.id">
                <span class="fly-label"><span *ngIf="it.group === 'create'" aria-hidden="true">+ </span>{{ it.label }}</span>
                <span class="fly-hint" *ngIf="it.hint">{{ it.hint }}</span>
              </a>
            </ng-container>
          </div>
        </div>

        <ng-container *ngIf="!rbac.isRevOps()">
        <!-- Service Section -->
        <div class="nav-section-title" aria-hidden="true">
          Service
        </div>

        <a routerLink="/support/tickets" routerLinkActive="active" class="nav-item" id="nav-support" title="Support / Tickets" (click)="onNavigate()">
          <svg class="nav-icon" width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">
            <path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"></path>
          </svg>
          <span *ngIf="!collapsed">Support</span>
        </a>
        </ng-container>

        </ng-container>

        <!-- Analytics Section -->
        <div class="nav-section-title" aria-hidden="true">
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
          <div class="nav-section-title" aria-hidden="true">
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
    .flyout {
      position: fixed; z-index: 1200; min-width: 236px; padding: 8px; border-radius: 12px;
      background: linear-gradient(180deg, #0c3a63 0%, #082b4a 100%); border: 1px solid rgba(255, 255, 255, .12);
      box-shadow: 0 18px 40px -12px rgba(0, 20, 40, .55); animation: flyIn .14s ease-out;
    }
    .fly-title { padding: 6px 10px 8px; font-size: 10.5px; font-weight: 800; letter-spacing: .08em; text-transform: uppercase; color: #8fb4d3; }
    .fly-item { display: flex; flex-direction: column; gap: 1px; padding: 7px 10px; border-radius: 8px; text-decoration: none; color: #e6f0f8; }
    .fly-item:hover, .fly-item:focus-visible { background: rgba(92, 200, 240, .14); outline: none; }
    .fly-on { background: rgba(92, 200, 240, .2); }
    .fly-label { font-size: 12.5px; font-weight: 700; }
    .fly-hint { font-size: 10.5px; color: #8fb4d3; }
    .fly-sep { height: 1px; margin: 6px 4px; background: rgba(255, 255, 255, .12); }
    @keyframes flyIn { from { opacity: 0; transform: translateX(-4px); } to { opacity: 1; transform: none; } }
    @media (prefers-reduced-motion: reduce) { .flyout { animation: none; } }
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

  readonly flyout = signal(false);
  flyTop = 0;
  flyLeft = 0;

  contractNav(): ContractNavItem[] {
    return CONTRACT_NAV.filter(i => !i.permission || this.rbac.can(i.permission));
  }

  /** Opens beside the Contracts icon (the sidebar clips its own children, so the panel is positioned by hand). */
  openFlyout(event: Event): void {
    const group = event.currentTarget as HTMLElement;
    const rect = group.getBoundingClientRect();
    const bar = group.closest('.sidebar') as HTMLElement | null;
    this.flyLeft = (bar ? bar.getBoundingClientRect().right : rect.right) + 2;
    this.flyTop = Math.max(8, Math.min(rect.top - 6, window.innerHeight - 380));
    this.flyout.set(true);
  }

  closeFlyout(): void {
    this.flyout.set(false);
  }

  onFocusOut(event: FocusEvent): void {
    const group = event.currentTarget as HTMLElement;
    if (!group.contains(event.relatedTarget as Node | null)) this.closeFlyout();
  }

  onNavigate() {
    this.navigate.emit();
  }
}