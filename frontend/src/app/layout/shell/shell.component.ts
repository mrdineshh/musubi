import { Component, ChangeDetectionStrategy, signal, HostListener, OnInit, inject } from '@angular/core';
import { RouterOutlet } from '@angular/router';
import { SidebarComponent } from '../sidebar/sidebar.component';
import { HeaderComponent } from '../header/header.component';
import { ToastComponent } from '../../shared/components/toast/toast.component';
import { RbacService } from '../../core/auth/rbac.service';

@Component({
  selector: 'crm-shell',
  standalone: true,
  imports: [RouterOutlet, SidebarComponent, HeaderComponent, ToastComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="app-shell" [class.sidebar-collapsed]="isSidebarCollapsed()">
      <div class="sidebar-backdrop" [class.visible]="!isSidebarCollapsed() && isMobile()" (click)="closeSidebarMobile()"></div>
      <crm-sidebar [collapsed]="isSidebarCollapsed()" [mobileOpen]="!isSidebarCollapsed() && isMobile()" (toggle)="toggleSidebar()" (navigate)="closeSidebarMobile()"></crm-sidebar>
      <div class="app-main">
        <crm-header (menuClick)="toggleSidebar()" [showMenuBtn]="isMobile()">
          <!-- Page title injected via content projection from feature routes -->
        </crm-header>
        <main class="app-content" role="main">
          <router-outlet></router-outlet>
        </main>
      </div>
    </div>
    <crm-toast></crm-toast>
  `,
})
export class ShellComponent implements OnInit {
  private rbac = inject(RbacService);

  isSidebarCollapsed = signal(window.innerWidth < 992);
  isMobile = signal(window.innerWidth < 992);

  ngOnInit(): void {
    // Load RBAC profile once the shell mounts (user is authenticated at this point)
    if (!this.rbac.isLoaded()) {
      this.rbac.loadProfile();
    }
  }

  @HostListener('window:resize')
  onResize() {
    const mobile = window.innerWidth < 992;
    if (mobile !== this.isMobile()) {
      this.isMobile.set(mobile);
      this.isSidebarCollapsed.set(mobile);
    }
  }

  toggleSidebar() {
    this.isSidebarCollapsed.set(!this.isSidebarCollapsed());
  }

  closeSidebarMobile() {
    if (this.isMobile()) {
      this.isSidebarCollapsed.set(true);
    }
  }
}
