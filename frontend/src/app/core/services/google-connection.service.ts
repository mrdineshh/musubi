import { Injectable, computed, inject, signal } from '@angular/core';
import { GoogleConnectionApiService, GoogleConnectionStatus } from './api/google-connection-api.service';
import { ToastService } from './toast.service';

/** Human-readable messages for the `reason` code the backend puts on the redirect after Google consent. */
const CALLBACK_ERRORS: Record<string, string> = {
  denied: 'Google access was not granted. Gmail and Calendar sync need your permission.',
  account_mismatch: 'You signed in to a different Google account than your CRM account. Please connect with your CRM email.',
  scope_missing: 'Some permissions were unticked on the Google screen. Please allow all of them (Gmail and Calendar).',
  no_refresh_token: 'Google did not allow background access. Please try again and accept all permissions.',
  invalid_state: 'The connection link expired. Please try again.',
  google_unavailable: 'Google is temporarily unavailable. Please try again in a minute.',
  exchange_failed: 'Google could not complete the connection. Please try again.',
  user_not_found: 'Your CRM account could not be found. Please sign in again.',
  invalid_request: 'The connection request was incomplete. Please try again.',
};

/**
 * Single source of truth in the web app for the user's Google (Gmail + Calendar) connection.
 *
 * Connecting is a server-side flow: the browser is sent to Google once, the backend keeps a refresh token,
 * and Gmail/Calendar then keep syncing in the background without the CRM being open.
 */
@Injectable({ providedIn: 'root' })
export class GoogleConnectionService {
  private api = inject(GoogleConnectionApiService);
  private toast = inject(ToastService);

  readonly status = signal<GoogleConnectionStatus | null>(null);
  readonly loaded = signal(false);
  readonly connecting = signal(false);

  readonly connected = computed(() => !!this.status()?.connected);

  /** Counts the times the connection went from fine to needing attention, so a dismissed banner can come back. */
  readonly attentionVersion = signal(0);

  private lastLoadedAt = 0;
  private timer: ReturnType<typeof setInterval> | null = null;
  private readonly onVisible = () => {
    if (document.visibilityState === 'visible' && Date.now() - this.lastLoadedAt > 60_000) this.load();
  };

  /** True when the user should be nudged to (re)connect Google. */
  readonly needsAttention = computed(() => {
    const s = this.status();
    if (!this.loaded() || !s) return false;
    if (!s.oauthConfigured) return false; // admin problem, not something the user can fix
    return !s.connected || s.reauthRequired || (s.missingScopes?.length ?? 0) > 0;
  });

  /** Banner text matching the situation. */
  readonly attentionMessage = computed(() => {
    const s = this.status();
    if (!s) return '';
    if (s.reauthRequired) return 'Your Google connection expired or was revoked.';
    return 'Google is not connected.';
  });

  load(): void {
    this.api.getStatus().subscribe({
      next: (res) => {
        const before = this.needsAttention();
        this.status.set(res.data);
        this.loaded.set(true);
        this.lastLoadedAt = Date.now();
        if (!before && this.needsAttention()) this.attentionVersion.update(v => v + 1);
      },
      error: () => {
        // Don't show a false alarm when the status endpoint itself fails.
        this.loaded.set(false);
      },
    });
  }

  /**
   * Re-checks the connection every few minutes while the page is visible, and when the tab becomes visible again.
   * The server asks Google whether the saved connection still works, so a connection that dies while the CRM is
   * open (for example after a password change) shows the reconnect prompt within minutes instead of at next login.
   */
  startWatching(): void {
    if (this.timer) return;
    this.timer = setInterval(() => {
      if (document.visibilityState === 'visible') this.load();
    }, 3 * 60_000);
    document.addEventListener('visibilitychange', this.onVisible);
  }

  stopWatching(): void {
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
    document.removeEventListener('visibilitychange', this.onVisible);
  }

  /** Sends the browser to Google's consent screen. Returns after the redirect has been started. */
  connect(): void {
    if (this.connecting()) return;
    this.connecting.set(true);
    this.api.startConnect().subscribe({
      next: (res) => {
        window.location.assign(res.data.authorizationUrl);
      },
      error: (err: any) => {
        this.connecting.set(false);
        this.toast.error(err?.error?.error?.message || 'Could not start the Google connection.');
      },
    });
  }

  disconnect(onDone?: () => void): void {
    this.api.disconnect().subscribe({
      next: () => {
        this.load();
        this.toast.success('Google disconnected');
        onDone?.();
      },
      error: (err: any) => this.toast.error(err?.error?.error?.message || 'Failed to disconnect Google.'),
    });
  }

  /**
   * Handles the `?google=connected|error&reason=...` the backend adds when it redirects back after consent.
   * Returns true if the URL carried a result (so the caller can clean the query string).
   */
  handleCallbackResult(params: { google?: string | null; reason?: string | null }): boolean {
    if (!params.google) return false;
    if (params.google === 'connected') {
      this.toast.success('Google connected. Your calendar is being imported; you can keep working.');
    } else {
      this.toast.error(CALLBACK_ERRORS[params.reason ?? ''] ?? 'Google connection failed. Please try again.');
    }
    this.load();
    return true;
  }
}
