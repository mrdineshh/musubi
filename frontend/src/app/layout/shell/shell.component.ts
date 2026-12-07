import { Component, ChangeDetectionStrategy, signal, computed, HostListener, OnInit, OnDestroy, inject } from '@angular/core';
import { CommonModule } from '@angular/common';
import { Router, RouterOutlet, NavigationStart, NavigationEnd, NavigationCancel, NavigationError } from '@angular/router';
import { SidebarComponent } from '../sidebar/sidebar.component';
import { HeaderComponent } from '../header/header.component';
import { ToastComponent } from '../../shared/components/toast/toast.component';
import { GlobalConfirmDialogComponent } from '../../shared/components/confirmation-dialog/global-confirm-dialog.component';
import { RbacService } from '../../core/auth/rbac.service';
import { AiAssistantDrawerComponent } from '../../features/ai-assistant/ai-assistant-drawer.component';
import { GoogleConnectionService } from '../../core/services/google-connection.service';
import { ToastService } from '../../core/services/toast.service';
import { ThemeService } from '../../core/services/theme.service';
import { BugReportUiService } from '../../core/services/bug-report-ui.service';
import { BugReportModalComponent } from '../../shared/components/bug-report-modal/bug-report-modal.component';
import { UpdateNoticeComponent } from '../../shared/components/update-notice/update-notice.component';
import { AppVersionService } from '../../core/services/app-version.service';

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
    AiAssistantDrawerComponent,
    BugReportModalComponent,
    UpdateNoticeComponent
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="route-progress" *ngIf="navigating()" role="progressbar" aria-label="Loading page"></div>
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

          <!-- Signed in, no role yet: say so on every page -->
          <div class="viewonly-banner" *ngIf="viewOnly()" role="status">
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"></path><circle cx="12" cy="12" r="3"></circle></svg>
            <span><strong>View-only access.</strong> You can look at everything. An administrator will assign your role; then you can make changes and connect Gmail and Calendar. Reload the page after that.</span>
          </div>

          <!-- Google connection banner — shown when Gmail / Calendar sync cannot run in the background -->
          <div class="gmail-reconnect-banner" *ngIf="showGoogleBanner() && !viewOnly()" role="alert" aria-live="polite">
            <span class="gmail-banner-icon" aria-hidden="true">
              <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor"
                   stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round">
                <path d="M10.29 3.86L1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z"></path>
                <line x1="12" y1="9" x2="12" y2="13"></line>
                <line x1="12" y1="17" x2="12.01" y2="17"></line>
              </svg>
            </span>
            <span class="gmail-banner-text">
              <strong>Google connection needs attention</strong> — {{ google.attentionMessage() }}
              Gmail and Calendar sync and campaign emails are paused until you reconnect.
            </span>
            <button class="gmail-banner-btn" (click)="google.connect()" [disabled]="google.connecting()" id="btn-reconnect-gmail">
              <svg *ngIf="google.connecting()" width="11" height="11" viewBox="0 0 24 24" fill="none"
                   stroke="currentColor" stroke-width="2.5" class="spin">
                <path d="M21.5 2v6h-6M2.5 22v-6h6M2 11.5a10 10 0 0 1 18.8-4.3M22 12.5a10 10 0 0 1-18.8 4.2"/>
              </svg>
              {{ google.connecting() ? 'Opening Google…' : (google.status()?.reauthRequired ? 'Reconnect Google' : 'Connect Google') }}
            </button>
            <button class="gmail-banner-dismiss" (click)="dismissGoogleBanner()" title="Dismiss" aria-label="Dismiss alert">
              <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round">
                <line x1="18" y1="6" x2="6" y2="18"></line>
                <line x1="6" y1="6" x2="18" y2="18"></line>
              </svg>
            </button>
          </div>

          <router-outlet></router-outlet>
        </main>
      </div>
    </div>

    <!-- Global AI Assistant Sliding Right Drawer & Button -->
    <crm-ai-assistant-drawer></crm-ai-assistant-drawer>

    <!-- Global Toast Notifications & Confirm Dialog -->
    <crm-toast></crm-toast>
    <!-- After a deploy: "A new version of Musubi is available" with a Reload button -->
    <crm-update-notice></crm-update-notice>
    <crm-bug-report-modal *ngIf="bugReport.isOpen()"></crm-bug-report-modal>
    <crm-global-confirm-dialog></crm-global-confirm-dialog>
  `,
  styles: [`
    .viewonly-banner { display: flex; align-items: center; gap: 10px; margin: 0 0 10px; padding: 8px 14px; border-radius: 999px; font-size: 11.5px; line-height: 1.4; background: var(--warning-bg); color: var(--warning); border: 1px solid var(--warning-border); }
    .viewonly-banner svg { flex: none; }
    .gmail-reconnect-banner {
      display: flex;
      align-items: center;
      gap: 10px;
      margin-bottom: 10px;
      padding: 8px 12px 8px 11px;
      border-radius: 14px;
      background: color-mix(in srgb, #FDE047 20%, var(--bg-surface));
      backdrop-filter: blur(10px);
      -webkit-backdrop-filter: blur(10px);
      border: 1px solid color-mix(in srgb, #EAB308 45%, var(--border));
      box-shadow: var(--shadow-sm);
      font-size: 11.5px;
      color: var(--text-secondary);
      flex-shrink: 0;
    }
    :host-context([data-theme='dark']) .gmail-reconnect-banner {
      background: color-mix(in srgb, #FACC15 10%, var(--bg-surface));
      border-color: color-mix(in srgb, #FACC15 36%, var(--border));
    }
    .gmail-banner-icon {
      width: 26px;
      height: 26px;
      border-radius: 50%;
      flex-shrink: 0;
      display: inline-flex;
      align-items: center;
      justify-content: center;
      color: #CA8A04;
      background: color-mix(in srgb, #FDE047 35%, transparent);
      border: 1px solid color-mix(in srgb, #EAB308 45%, transparent);
    }
    :host-context([data-theme='dark']) .gmail-banner-icon {
      color: #FACC15;
      background: color-mix(in srgb, #FACC15 16%, transparent);
      border-color: color-mix(in srgb, #FACC15 36%, transparent);
    }
    .gmail-banner-text {
      flex: 1;
      min-width: 0;
      line-height: 1.45;
      color: var(--text-secondary);
    }
    .gmail-banner-text strong {
      color: var(--text-heading);
      font-weight: 700;
    }
    .gmail-banner-btn {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      gap: 5px;
      height: 28px;
      padding: 0 14px;
      border-radius: 999px;
      background: var(--gradient-primary);
      color: var(--text-on-primary);
      border: 1px solid color-mix(in srgb, var(--accent) 45%, transparent);
      box-shadow: 0 4px 12px -6px color-mix(in srgb, var(--accent) 70%, transparent);
      font-size: 11.5px;
      font-weight: 700;
      font-family: inherit;
      cursor: pointer;
      white-space: nowrap;
      flex-shrink: 0;
      transition: transform 0.18s var(--ease-spring, ease), background 0.18s, box-shadow 0.18s, filter 0.18s;
    }
    .gmail-banner-btn:hover:not(:disabled) {
      background: var(--gradient-primary-hover);
      transform: translateY(-1px);
      box-shadow: 0 6px 16px -6px color-mix(in srgb, var(--accent) 80%, transparent);
    }
    .gmail-banner-btn:active:not(:disabled) {
      transform: translateY(0) scale(0.97);
    }
    .gmail-banner-btn:disabled {
      opacity: 0.65;
      cursor: wait;
    }
    .gmail-banner-dismiss {
      width: 24px;
      height: 24px;
      border-radius: 50%;
      display: inline-flex;
      align-items: center;
      justify-content: center;
      background: color-mix(in srgb, var(--text-muted) 10%, transparent);
      border: 1px solid transparent;
      color: var(--text-secondary);
      cursor: pointer;
      padding: 0;
      flex-shrink: 0;
      transition: background 0.16s, color 0.16s, border-color 0.16s, transform 0.22s var(--ease-spring, ease);
    }
    .gmail-banner-dismiss:hover {
      background: var(--danger-light);
      color: var(--danger);
      border-color: var(--danger-border);
      transform: rotate(90deg);
    }
    .spin { animation: spin 0.9s linear infinite; }
    @keyframes spin { 100% { transform: rotate(360deg); } }
  `]
})
export class ShellComponent implements OnInit, OnDestroy {
  private rbac = inject(RbacService);
  /** Signed in from the organisation but not given a role yet. */
  viewOnly(): boolean { return this.rbac.profile()?.role === 'NO_ROLE'; }
  readonly google = inject(GoogleConnectionService);
  readonly bugReport = inject(BugReportUiService);
  private toast = inject(ToastService);
  private theme = inject(ThemeService);
  private router = inject(Router);
  private appVersion = inject(AppVersionService);

  // True while a route (and its lazy chunk) is loading - drives the thin top progress bar.
  // Only shown if navigation takes longer than 120ms so fast navigations don't flicker.
  navigating = signal(false);
  private navTimer: ReturnType<typeof setTimeout> | null = null;

  constructor() {
    this.router.events.subscribe(e => {
      if (e instanceof NavigationStart) {
        if (this.navTimer) clearTimeout(this.navTimer);
        this.navTimer = setTimeout(() => this.navigating.set(true), 120);
      } else if (e instanceof NavigationEnd || e instanceof NavigationCancel || e instanceof NavigationError) {
        if (this.navTimer) { clearTimeout(this.navTimer); this.navTimer = null; }
        this.navigating.set(false);
      }
    });
  }

  // Sidebar state: always starts collapsed and closes again after a menu choice.
  isSidebarCollapsed = signal(true);
  isMobile = signal(window.innerWidth < 992);

  // Banner can be dismissed for this session only (it returns on the next load while Google is disconnected)
  private dismissedVersion = signal(0);
  /** Dismissing hides the banner until the connection breaks again (or the page is reloaded). */
  showGoogleBanner = computed(() => this.google.needsAttention() && this.dismissedVersion() !== this.google.attentionVersion());

  dismissGoogleBanner(): void {
    this.dismissedVersion.set(this.google.attentionVersion());
  }

  ngOnInit(): void {
    this.theme.activate();
    // Load RBAC profile once the shell mounts (user is authenticated at this point)
    // (route guards usually have it already; this covers pages with no guard)
    this.rbac.ensureLoaded();

    // Check the server-side Google connection (Gmail + Calendar). No token handling in the browser:
    // the backend refreshes tokens itself and keeps syncing without the CRM being open.
    this.google.load();
    this.google.startWatching();

    // Checks now and then whether a newer Musubi has been deployed since this page was loaded.
    this.appVersion.start();
  }

  ngOnDestroy(): void {
    this.theme.deactivate();
    this.google.stopWatching();
    this.appVersion.stop();
  }

  /** Record pages: a click on the heading of a card in the left or right column folds it up or opens it again. */
  @HostListener('click', ['$event'])
  onCardHeadingClick(event: MouseEvent) {
    const t = event.target as HTMLElement | null;
    if (!t || t.closest('button, a, input, select, textarea, label')) return;
    const head = t.closest('.workspace-col--left .related-card-header, .workspace-col--left .info-card-header, .workspace-col--left .section-header, .workspace-col--left .custom-props-header, .workspace-col--left .ap-head, .workspace-col--right .related-card-header, .workspace-col--right .info-card-header, .workspace-col--right .section-header') as HTMLElement | null;
    if (!head) return;
    head.parentElement?.classList.toggle('is-collapsed');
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
    // After any menu choice the sidebar collapses again.
    this.isSidebarCollapsed.set(true);
  }

  closeSidebar() {
    this.isSidebarCollapsed.set(true);
  }
}
