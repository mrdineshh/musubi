import { Component, ChangeDetectionStrategy, signal, HostListener, OnInit, inject } from '@angular/core';
import { CommonModule } from '@angular/common';
import { RouterOutlet } from '@angular/router';
import { SidebarComponent } from '../sidebar/sidebar.component';
import { HeaderComponent } from '../header/header.component';
import { ToastComponent } from '../../shared/components/toast/toast.component';
import { GlobalConfirmDialogComponent } from '../../shared/components/confirmation-dialog/global-confirm-dialog.component';
import { RbacService } from '../../core/auth/rbac.service';
import { AiAssistantDrawerComponent } from '../../features/ai-assistant/ai-assistant-drawer.component';
import { AuthService } from '../../core/auth/auth.service';
import { CommunicationApiService } from '../../core/services/api/communication-api.service';
import { ToastService } from '../../core/services/toast.service';

@Component({
  selector: 'crm-shell',
  standalone: true,
  imports: [
    CommonModule,
    RouterOutlet,
    SidebarComponent,
    HeaderComponent,
    ToastComponent,
    GlobalConfirmDialogComponent,
    AiAssistantDrawerComponent
  ],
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

          <!-- Gmail Sync Health Banner — shown when token expired / integration disconnected -->
          <div class="gmail-reconnect-banner" *ngIf="showGmailBanner()" role="alert" aria-live="polite">
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor"
                 stroke-width="2" stroke-linecap="round" stroke-linejoin="round" style="flex-shrink:0;color:#92400e;">
              <path d="M10.29 3.86L1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z"></path>
              <line x1="12" y1="9" x2="12" y2="13"></line>
              <line x1="12" y1="17" x2="12.01" y2="17"></line>
            </svg>
            <span class="gmail-banner-text">
              <strong>Gmail sync paused</strong> — your Google access token has expired.
              Emails sent or received will <em>not</em> be automatically logged in CRM until you reconnect.
            </span>
            <button class="gmail-banner-btn" (click)="reconnectGmail()" [disabled]="reconnecting()" id="btn-reconnect-gmail">
              <svg *ngIf="reconnecting()" width="11" height="11" viewBox="0 0 24 24" fill="none"
                   stroke="currentColor" stroke-width="2.5" class="spin">
                <path d="M21.5 2v6h-6M2.5 22v-6h6M2 11.5a10 10 0 0 1 18.8-4.3M22 12.5a10 10 0 0 1-18.8 4.2"/>
              </svg>
              {{ reconnecting() ? 'Reconnecting…' : 'Reconnect Gmail' }}
            </button>
            <button class="gmail-banner-dismiss" (click)="showGmailBanner.set(false)" title="Dismiss">✕</button>
          </div>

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
  styles: [`
    .gmail-reconnect-banner {
      display: flex;
      align-items: center;
      gap: 9px;
      padding: 7px 16px;
      background: #fffbeb;
      border-bottom: 1px solid #fde68a;
      font-size: 11.5px;
      color: #78350f;
    }
    .gmail-banner-text {
      flex: 1;
      line-height: 1.45;
    }
    .gmail-banner-btn {
      display: inline-flex;
      align-items: center;
      gap: 4px;
      background: #d97706;
      color: #fff;
      border: none;
      border-radius: 4px;
      padding: 4px 11px;
      font-size: 11px;
      font-weight: 600;
      cursor: pointer;
      white-space: nowrap;
      transition: background 0.15s;
    }
    .gmail-banner-btn:hover:not(:disabled) { background: #b45309; }
    .gmail-banner-btn:disabled { opacity: 0.65; cursor: wait; }
    .gmail-banner-dismiss {
      background: none;
      border: none;
      color: #92400e;
      cursor: pointer;
      font-size: 13px;
      padding: 2px 5px;
      opacity: 0.55;
      flex-shrink: 0;
      line-height: 1;
    }
    .gmail-banner-dismiss:hover { opacity: 1; }
    .spin { animation: spin 0.9s linear infinite; }
    @keyframes spin { 100% { transform: rotate(360deg); } }
  `]
})
export class ShellComponent implements OnInit {
  private rbac = inject(RbacService);
  private authService = inject(AuthService);
  private communicationApi = inject(CommunicationApiService);
  private toast = inject(ToastService);

  // Sidebar state — ALWAYS start collapsed
  isSidebarCollapsed = signal(true);
  isMobile = signal(window.innerWidth < 992);

  // Gmail reconnect banner state
  showGmailBanner = signal(false);
  reconnecting = signal(false);

  ngOnInit(): void {
    // Load RBAC profile once the shell mounts (user is authenticated at this point)
    if (!this.rbac.isLoaded()) {
      this.rbac.loadProfile();
    }

    // Proactively refresh Google token and check Gmail sync health
    this.refreshGmailTokenAndCheckStatus();
  }

  /**
   * Called on every session start (shell mount).
   * 1. Tries to refresh the cached Google token silently (no popup).
   * 2. If a fresh token is available, pushes it to the backend so the stored
   *    token stays valid and the Gmail Watch keeps running.
   * 3. Checks the Gmail integration status — if SCOPE_INCOMPLETE or DISCONNECTED,
   *    shows the reconnect banner.
   */
  private async refreshGmailTokenAndCheckStatus(): Promise<void> {
    try {
      // Step 1: Try the cached token first (no popup — transparent to user)
      const cachedToken = this.authService.getCachedGoogleToken();
      if (cachedToken) {
        // Silently push the fresh cached token to the backend to keep the watch alive
        this.communicationApi.connectGoogleServices(cachedToken).subscribe({
          next: () => {
            // Token refreshed in backend — check if integration was previously broken
            this.checkGmailIntegrationStatus();
          },
          error: () => {
            // Even if the backend call fails, still check status
            this.checkGmailIntegrationStatus();
          }
        });
      } else {
        // No cached token — just check integration status to see if we need to show banner
        this.checkGmailIntegrationStatus();
      }
    } catch {
      // Non-fatal — just check status
      this.checkGmailIntegrationStatus();
    }
  }

  /** Queries the backend Gmail integration state and shows the banner if sync is broken. */
  private checkGmailIntegrationStatus(): void {
    this.communicationApi.getIntegrationStatus().subscribe({
      next: (resp: any) => {
        const status: string = resp?.data?.integrationStatus ?? resp?.integrationStatus ?? '';
        const needsBanner = status === 'SCOPE_INCOMPLETE' || status === 'DISCONNECTED' || status === 'ERROR';
        this.showGmailBanner.set(needsBanner);
      },
      error: () => {
        // Integration status endpoint failed — don't show banner (avoid false alarms)
        this.showGmailBanner.set(false);
      }
    });
  }

  /**
   * Called when the user clicks "Reconnect Gmail".
   * Triggers a Google OAuth popup to get a fresh access token, then:
   *  - stores the new token in the backend
   *  - sets up (or renews) the Gmail Watch
   *  - hides the banner
   */
  async reconnectGmail(): Promise<void> {
    this.reconnecting.set(true);
    try {
      const googleToken = await this.authService.getGoogleAccessToken(); // may trigger popup
      if (!googleToken) {
        this.toast.error('Could not retrieve Google access token. Please try again.');
        return;
      }

      // Push fresh token to backend — this also renews the Gmail Watch
      this.communicationApi.connectGoogleServices(googleToken).subscribe({
        next: () => {
          this.showGmailBanner.set(false);
          this.toast.success('Gmail reconnected — email sync is now active.');
        },
        error: (err: any) => {
          this.toast.error('Failed to reconnect Gmail. Please try again.');
          console.error('[Shell] Gmail reconnect error:', err);
        }
      });
    } catch (err: any) {
      this.toast.error(err?.message || 'Gmail reconnect failed.');
    } finally {
      this.reconnecting.set(false);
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
