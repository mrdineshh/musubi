import { Component, ChangeDetectionStrategy, signal, HostListener, OnInit, inject } from '@angular/core';
import { RouterOutlet } from '@angular/router';
import { SidebarComponent } from '../sidebar/sidebar.component';
import { HeaderComponent } from '../header/header.component';
import { ToastComponent } from '../../shared/components/toast/toast.component';
import { GlobalConfirmDialogComponent } from '../../shared/components/confirmation-dialog/global-confirm-dialog.component';
import { RbacService } from '../../core/auth/rbac.service';
import { AiAssistantDrawerComponent } from '../../features/ai-assistant/ai-assistant-drawer.component';

@Component({
  selector: 'crm-shell',
  standalone: true,
  imports: [RouterOutlet, SidebarComponent, HeaderComponent, ToastComponent, GlobalConfirmDialogComponent, AiAssistantDrawerComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="app-shell" [class.sidebar-collapsed]="isSidebarCollapsed()">
      <!-- Global Full-Width Header Bar -->
      <crm-header (menuClick)="toggleSidebar()" [showMenuBtn]="true"></crm-header>
      
      <div class="app-body">
        <div class="sidebar-backdrop" [class.visible]="!isSidebarCollapsed() && isMobile()" (click)="closeSidebar()"></div>
        <crm-sidebar
          [collapsed]="isSidebarCollapsed()"
          [mobileOpen]="!isSidebarCollapsed() && isMobile()"
          (toggle)="toggleSidebar()"
          (navigate)="onNavigate()">
        </crm-sidebar>
        
        <main class="app-content" role="main">
          <router-outlet></router-outlet>
        </main>
      </div>
    </div>

    <!-- Global AI Assistant Sliding Right Drawer & Button -->
    <crm-ai-assistant-drawer></crm-ai-assistant-drawer>

    <!-- Global Toast Notifications & Confirm Dialog -->
    <crm-toast></crm-toast>
    <crm-global-confirm-dialog></crm-global-confirm-dialog>
  `,
})
export class ShellComponent implements OnInit {
  private rbac = inject(RbacService);

  // DEFAULT STATE: Sidebar must ALWAYS start in its COLLAPSED state
  isSidebarCollapsed = signal(true);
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
      if (mobile) {
        this.isSidebarCollapsed.set(true);
      }
    }
  }

  toggleSidebar() {
    this.isSidebarCollapsed.set(!this.isSidebarCollapsed());
  }

  onNavigate() {
    // When user selects any navigation item, automatically collapse sidebar again
    this.isSidebarCollapsed.set(true);
  }

  closeSidebar() {
    this.isSidebarCollapsed.set(true);
  }
}
