import { Component, ChangeDetectionStrategy, signal } from '@angular/core';
import { RouterOutlet } from '@angular/router';
import { SidebarComponent } from '../sidebar/sidebar.component';
import { HeaderComponent } from '../header/header.component';
import { ToastComponent } from '../../shared/components/toast/toast.component';

@Component({
  selector: 'crm-shell',
  standalone: true,
  imports: [RouterOutlet, SidebarComponent, HeaderComponent, ToastComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="app-shell" [class.sidebar-collapsed]="isSidebarCollapsed()">
      <crm-sidebar [collapsed]="isSidebarCollapsed()" (toggle)="toggleSidebar()"></crm-sidebar>
      <div class="app-main">
        <crm-header>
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
export class ShellComponent {
  isSidebarCollapsed = signal(false);

  toggleSidebar() {
    this.isSidebarCollapsed.set(!this.isSidebarCollapsed());
  }
}
