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
    BugReportModalComponent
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

          <!-- Google connection banner — shown when Gmail / Calendar sync cannot run in the background -->
          <div class="gmail-reconnect-banner" *ngIf="showGoogleBanner()" role="alert" aria-live="polite">
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor"
                 stroke-width="2" stroke-linecap="round" stroke-linejoin="round" style="flex-shrink:0;color:var(--warning);">
              <path d="M10.29 3.86L1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z"></path>
              <line x1="12" y1="9" x2="12" y2="13"></line>
              <line x1="12" y1="17" x2="12.01" y2="17"></line>
            </svg>
            <span class="gmail-banner-text">
              <strong>Google connection needs attention</strong> — {{ google.attentionMessage() }}
              Gmail and Calendar sync and <em>campaign emails</em> are paused until you reconnect.
            </span>
            <button class="gmail-banner-btn" (click)="google.connect()" [disabled]="google.connecting()" id="btn-reconnect-gmail">
              <svg *ngIf="google.connecting()" width="11" height="11" viewBox="0 0 24 24" fill="none"
                   stroke="currentColor" stroke-width="2.5" class="spin">
                <path d="M21.5 2v6h-6M2.5 22v-6h6M2 11.5a10 10 0 0 1 18.8-4.3M22 12.5a10 10 0 0 1-18.8 4.2"/>
              </svg>
              {{ google.connecting() ? 'Opening Google…' : (google.status()?.reauthRequired ? 'Reconnect Google' : 'Connect Google') }}
            </button>
            <button class="gmail-banner-dismiss" (click)="dismissGoogleBanner()" title="Dismiss">✕</button>
          </div>

          <router-outlet></router-outlet>
        </main>
      </div>
    </div>

    <!-- Global AI Assistant Sliding Right Drawer & Button -->
    <crm-ai-assistant-drawer></crm-ai-assistant-drawer>

    <!-- Global Toast Notifications & Confirm Dialog -->
    <crm-toast></crm-toast>
    <crm-bug-report-modal *ngIf="bugReport.isOpen()"></crm-bug-report-modal>
    <crm-global-confirm-dialog></crm-global-confirm-dialog>
  `,
  styles: [`
    .gmail-reconnect-banner {
      display: flex;
      align-items: center;
      gap: 9px;
      padding: 7px 16px;
      background: var(--warning-bg);
      border-bottom: 1px solid var(--warning-border);
      font-size: 11.5px;
      color: var(--warning);
    }
    .gmail-banner-text {
      flex: 1;
      line-height: 1.45;
    }
    .gmail-banner-btn {
      display: inline-flex;
      align-items: center;
      gap: 4px;
      background: var(--warning);
      color: var(--text-on-primary);
      border: none;
      border-radius: 6px;
      padding: 4px 11px;
      font-size: 11px;
      font-weight: 600;
      cursor: pointer;
      white-space: nowrap;
      transition: background 0.15s;
    }
    .gmail-banner-btn:hover:not(:disabled) { background: var(--warning); }
    .gmail-banner-btn:disabled { opacity: 0.65; cursor: wait; }
    .gmail-banner-dismiss {
      background: none;
      border: none;
      color: var(--warning);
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
export class ShellComponent implements OnInit, OnDestroy {
  private rbac = inject(RbacService);
  readonly google = inject(GoogleConnectionService);
  readonly bugReport = inject(BugReportUiService);
  private toast = inject(ToastService);
  private theme = inject(ThemeService);
  private router = inject(Router);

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

  // Sidebar state — ALWAYS start collapsed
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
  }

  ngOnDestroy(): void {
    this.theme.deactivate();
    this.google.stopWatching();
  }

  /** Record pages: a click on the heading of a card in the left or right column folds it up or opens it again. */
  @HostListener('click', ['$event'])
  onCardHeadingClick(event: MouseEvent) {
    const t = event.target as HTMLElement | null;
    if (!t || t.closest('button, a, input, select, textarea, label')) return;
    const head = t.closest('.workspace-col--left .related-card-header, .workspace-col--left .info-card-header, .workspace-col--left .section-header, .workspace-col--left .custom-props-header, .workspace-col--left .ap-head, .workspace-col--right .related-card-header, .workspace-col--right .info-card-header, .workspace-col--right .section-header, .workspace-col--right .related-panel-header') as HTMLElement | null;
    if (!head) return;
    // The "Related Records" heading folds the whole right column away to a thin strip (and back).
    if (head.classList.contains('related-panel-header')) {
      head.closest('.workspace-grid')?.classList.toggle('right-collapsed');
      return;
    }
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
    // When user selects any navigation item, automatically collapse sidebar again
    this.isSidebarCollapsed.set(true);
  }

  closeSidebar() {
    this.isSidebarCollapsed.set(true);
  }
}
