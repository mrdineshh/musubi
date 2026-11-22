import { Component, inject, ChangeDetectionStrategy, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { Router } from '@angular/router';
import { AuthService } from '../../core/auth/auth.service';
import { RbacService } from '../../core/auth/rbac.service';
import { ToastService } from '../../core/services/toast.service';
import { ThemeService } from '../../core/services/theme.service';
import { SignInTransitionService } from '../../core/services/signin-transition.service';
import { CommunicationApiService } from '../../core/services/api/communication-api.service';
import { MusubiSymbolComponent, MusubiWordmarkComponent } from '../../shared/components/musubi-logo/musubi-logo.component';

@Component({
  selector: 'crm-login-page',
  standalone: true,
  imports: [CommonModule, MusubiSymbolComponent, MusubiWordmarkComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="ml" [class.ml--dark]="dark">
      <div class="ml-deco" aria-hidden="true"><crm-musubi-symbol [size]="720" [decorative]="true"></crm-musubi-symbol></div>

      <section class="ml-story">
        <div class="ml-brand">
          <crm-musubi-symbol [size]="40" [decorative]="true"></crm-musubi-symbol>
          <crm-musubi-wordmark [height]="32"></crm-musubi-wordmark>
        </div>

        <div class="ml-hero">
          <div class="ml-eyebrow">Everything connected</div>
          <h1>Customers, deals, contracts and revenue, tied together in one workspace.</h1>
          <p>Musubi is the revenue operations platform for your whole team. Manage relationships, run your pipeline, send campaigns, sign contracts and track revenue without switching tools.</p>
          <div class="ml-cards">
            <div class="ml-card">
              <svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="9" cy="8" r="3.5"/><path d="M2.5 20c0-3.6 2.9-6 6.5-6s6.5 2.4 6.5 6"/><circle cx="17" cy="9" r="2.5"/><path d="M16 14.2c3 0 5.5 2 5.5 5"/></svg>
              <div class="ml-card-t">CRM</div><div class="ml-card-d">Companies, contacts and relationships</div>
            </div>
            <div class="ml-card">
              <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 5h18l-6 7v6l-6 2v-8z"/></svg>
              <div class="ml-card-t">Pipeline</div><div class="ml-card-d">Deals, stages and forecasts</div>
            </div>
            <div class="ml-card">
              <svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="5" width="18" height="14" rx="2.5"/><path d="M3.5 6.5l8.5 6.5 8.5-6.5"/></svg>
              <div class="ml-card-t">Inbox</div><div class="ml-card-d">Gmail sync and threaded history</div>
            </div>
            <div class="ml-card">
              <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 11v2l13 5V6z"/><path d="M16 9a3 3 0 0 1 0 6"/><path d="M7 14.5V19"/></svg>
              <div class="ml-card-t">Campaigns</div><div class="ml-card-d">Sequences and engagement tracking</div>
            </div>
            <div class="ml-card">
              <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 3h7l5 5v13H7z"/><path d="M14 3v5h5"/><path d="M10 16c1-1.5 2-1.5 2.5 0s1.5 1.5 3-0.5"/></svg>
              <div class="ml-card-t">Contracts</div><div class="ml-card-d">Approvals and e-signatures</div>
            </div>
            <div class="ml-card">
              <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 20V10"/><path d="M10 20V4"/><path d="M16 20v-7"/><path d="M21 20H3"/></svg>
              <div class="ml-card-t">Insights</div><div class="ml-card-d">Dashboards, reports and AI help</div>
            </div>
          </div>
        </div>

        <div class="ml-copy">© {{ year }} Econz. Musubi is a product of Econz.</div>
      </section>

      <section class="ml-panel">
        <div class="ml-form">
          <crm-musubi-symbol [size]="56" [decorative]="true"></crm-musubi-symbol>
          <div class="ml-head">
            <h2>Sign in to Musubi</h2>
            <p>Use your Econz Google account to open your workspace.</p>
          </div>

          <div class="ml-denied" *ngIf="accessDeniedMessage()" role="alert">
            <div class="ml-denied-ic" aria-hidden="true">
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10"/><line x1="12" y1="8" x2="12" y2="12"/><line x1="12" y1="16" x2="12.01" y2="16"/></svg>
            </div>
            <div>
              <div class="ml-denied-t">Access restricted</div>
              <div class="ml-denied-d">{{ accessDeniedMessage() }}</div>
            </div>
          </div>

          <button type="button" class="ml-google" (click)="signIn()" [disabled]="loading()" id="btn-google-login">
            <svg width="20" height="20" viewBox="0 0 48 48" aria-hidden="true">
              <path fill="#FFC107" d="M43.6 20.5H42V20H24v8h11.3C33.7 32.7 29.2 36 24 36c-6.6 0-12-5.4-12-12s5.4-12 12-12c3.1 0 5.9 1.2 8 3.1l5.7-5.7C34.1 6.1 29.3 4 24 4 12.9 4 4 12.9 4 24s8.9 20 20 20 20-8.9 20-20c0-1.3-.1-2.4-.4-3.5z"/>
              <path fill="#FF3D00" d="M6.3 14.7l6.6 4.8C14.7 15.1 19 12 24 12c3.1 0 5.9 1.2 8 3.1l5.7-5.7C34.1 6.1 29.3 4 24 4 16.3 4 9.7 8.3 6.3 14.7z"/>
              <path fill="#4CAF50" d="M24 44c5.2 0 9.9-2 13.4-5.2l-6.2-5.2C29.2 35.1 26.7 36 24 36c-5.2 0-9.6-3.3-11.3-8l-6.5 5C9.5 39.6 16.2 44 24 44z"/>
              <path fill="#1976D2" d="M43.6 20.5H42V20H24v8h11.3c-.8 2.2-2.2 4.2-4.1 5.6l6.2 5.2C37 39.2 44 34 44 24c0-1.3-.1-2.4-.4-3.5z"/>
            </svg>
            <span *ngIf="!loading()">Continue with Google</span>
            <span *ngIf="loading()" class="ml-busy"><span class="ml-spin" aria-hidden="true"></span>Signing in…</span>
          </button>

          <p class="ml-note">Only Econz workspace accounts can sign in. Trouble signing in? Contact your administrator.</p>
        </div>
      </section>
    </div>
  `,
  styles: [`
    :host { display: block; }
    .ml {
      --ml-bg: #F5F7FB; --ml-panel: #FFFFFF; --ml-line: #E2E7F1; --ml-ink: #0A0E23; --ml-muted: #4A5470; --ml-soft: #5F6985;
      --ml-eyebrow: #0B7A5A; --ml-card: #FFFFFF; --ml-card-line: #E2E7F1; --ml-icon: #2F6BFF; --ml-deco: 0.06;
      --ml-btn-bg: #FFFFFF; --ml-btn-line: #C9D1E0; --ml-btn-ink: #1F2433;
      position: relative; overflow: hidden; min-height: 100vh; display: flex; flex-wrap: wrap;
      background: var(--ml-bg); color: var(--ml-ink); font-family: 'Inter', system-ui, sans-serif;
    }
    .ml--dark {
      --ml-bg: #0A0E23; --ml-panel: #0F1531; --ml-line: rgba(255,255,255,0.08); --ml-ink: #F2F5FC; --ml-muted: #A6AFCB; --ml-soft: #7D87A6;
      --ml-eyebrow: #3DDC84; --ml-card: rgba(255,255,255,0.04); --ml-card-line: rgba(255,255,255,0.09); --ml-icon: #6E9BFF; --ml-deco: 0.07;
      --ml-btn-bg: #FFFFFF; --ml-btn-line: #FFFFFF; --ml-btn-ink: #1F2433;
    }
    .ml-deco { position: absolute; right: 34%; bottom: -220px; width: 720px; height: 720px; opacity: var(--ml-deco); pointer-events: none; }

    .ml-story { position: relative; flex: 999 1 560px; min-width: 0; box-sizing: border-box; padding: 48px clamp(24px, 5vw, 80px);
                display: flex; flex-direction: column; justify-content: space-between; gap: 48px; color: var(--ml-ink); }
    .ml-brand { display: flex; align-items: center; gap: 14px; color: var(--ml-ink); }
    .ml-hero { display: flex; flex-direction: column; gap: 22px; max-width: 680px; }
    .ml-eyebrow { font-size: 14px; font-weight: 600; letter-spacing: 0.14em; text-transform: uppercase; color: var(--ml-eyebrow); }
    .ml-hero h1 { margin: 0; font-size: clamp(34px, 4vw, 52px); line-height: 1.08; font-weight: 700; letter-spacing: -0.02em; color: var(--ml-ink); }
    .ml-hero p { margin: 0; font-size: 18px; line-height: 1.6; color: var(--ml-muted); max-width: 600px; }
    .ml-cards { display: grid; grid-template-columns: repeat(auto-fit, minmax(190px, 1fr)); gap: 12px; margin-top: 10px; }
    .ml-card { background: var(--ml-card); border: 1px solid var(--ml-card-line); border-radius: 14px; padding: 16px; display: flex; flex-direction: column; gap: 8px; }
    .ml-card svg { width: 20px; height: 20px; fill: none; stroke: var(--ml-icon); stroke-width: 1.8; stroke-linecap: round; stroke-linejoin: round; }
    .ml-card-t { font-size: 15px; font-weight: 600; color: var(--ml-ink); }
    .ml-card-d { font-size: 13px; line-height: 1.45; color: var(--ml-muted); }
    .ml-copy { font-size: 13px; color: var(--ml-soft); }

    .ml-panel { position: relative; flex: 1 1 420px; min-width: 0; box-sizing: border-box; background: var(--ml-panel); border-left: 1px solid var(--ml-line);
                padding: 48px clamp(24px, 4vw, 64px); display: flex; flex-direction: column; justify-content: center; align-items: center; }
    .ml-form { width: 100%; max-width: 380px; display: flex; flex-direction: column; gap: 28px; }
    .ml-head { display: flex; flex-direction: column; gap: 10px; }
    .ml-head h2 { margin: 0; font-size: 30px; font-weight: 700; letter-spacing: -0.01em; color: var(--ml-ink); }
    .ml-head p { margin: 0; font-size: 16px; line-height: 1.55; color: var(--ml-muted); }
    .ml-google { height: 52px; width: 100%; display: flex; align-items: center; justify-content: center; gap: 12px; background: var(--ml-btn-bg); color: var(--ml-btn-ink);
                 border: 1px solid var(--ml-btn-line); border-radius: 12px; font-family: inherit; font-size: 16px; font-weight: 600; cursor: pointer;
                 transition: transform 0.15s ease, box-shadow 0.15s ease, opacity 0.15s ease; }
    .ml-google:hover:not(:disabled) { transform: translateY(-1px); box-shadow: 0 8px 22px rgba(10, 14, 35, 0.18); }
    .ml-google:focus-visible { outline: 3px solid #2F6BFF; outline-offset: 3px; }
    .ml-google:disabled { cursor: progress; opacity: 0.85; }
    .ml-busy { display: inline-flex; align-items: center; gap: 10px; }
    .ml-spin { width: 16px; height: 16px; border-radius: 50%; border: 2px solid #C9D1E0; border-top-color: #2F6BFF; animation: ml-rot 0.8s linear infinite; }
    @keyframes ml-rot { to { transform: rotate(360deg); } }
    .ml-note { margin: 0; font-size: 14px; line-height: 1.55; color: var(--ml-soft); }

    .ml-denied { display: flex; gap: 10px; align-items: flex-start; padding: 12px 14px; border-radius: 10px; background: rgba(239, 68, 68, 0.08); border: 1px solid rgba(239, 68, 68, 0.28); }
    .ml-denied-ic { width: 24px; height: 24px; border-radius: 50%; background: rgba(239, 68, 68, 0.14); color: #ef4444; display: flex; align-items: center; justify-content: center; flex: none; }
    .ml-denied-t { font-weight: 600; font-size: 13.5px; color: #dc2626; margin-bottom: 2px; }
    .ml--dark .ml-denied-t { color: #fca5a5; }
    .ml-denied-d { font-size: 13px; line-height: 1.45; color: var(--ml-muted); }

    /* Narrow screens: only the sign-in panel. */
    @media (max-width: 860px) {
      .ml-story, .ml-deco { display: none; }
      .ml-panel { flex-basis: 100%; min-height: 100vh; border-left: 0; }
    }
    @media (prefers-reduced-motion: reduce) { .ml-google, .ml-spin { transition: none; animation: none; } }
  `],
})
export class LoginPageComponent {
  private auth = inject(AuthService);
  private rbac = inject(RbacService);
  private router = inject(Router);
  private toast = inject(ToastService);
  private theme = inject(ThemeService);
  private transition = inject(SignInTransitionService);
  private communicationApi = inject(CommunicationApiService);

  loading = signal(false);
  accessDeniedMessage = signal<string | null>(null);

  /** Follows the saved choice, else the device; the in-app theme switch is not on this page. */
  readonly dark = this.theme.resolved() === 'dark';
  readonly year = new Date().getFullYear();

  async signIn(): Promise<void> {
    try {
      this.loading.set(true);
      this.accessDeniedMessage.set(null);

      const googleToken = await this.auth.signInWithGoogle();
      const signedInUser = this.auth.user();
      const userEmail = signedInUser?.email || '';

      // Bootstrap & verify CRM user profile
      try {
        const profile = await this.rbac.loadProfile();
        if (!profile) {
          throw new Error('User profile not available.');
        }

        // Auto-connect Google services (Gmail + Calendar) in background
        if (googleToken) {
          this.communicationApi.connectGoogleServices(googleToken).subscribe({
            next: () => {},
            error: (err: any) => console.warn('[LoginPage] Google services auto-connect background warning:', err)
          });
        }

        // The logo animation covers the screen while the workspace loads behind it (nothing plays with reduced motion).
        this.transition.start(this.dark);
        this.toast.success('Signed in successfully');
        // Back to the page they were on when the session ended, otherwise the usual landing page
        const returnUrl = this.router.parseUrl(this.router.url).queryParams['returnUrl'];
        const safe = typeof returnUrl === 'string' && returnUrl.startsWith('/') && !returnUrl.startsWith('//');
        this.router.navigateByUrl(safe ? returnUrl : '/companies');
      } catch (profileErr: any) {
        // Controlled onboarding rejection
        await this.auth.signOut();
        this.rbac.clearProfile();

        const rawMsg: string = profileErr?.error?.error?.message ?? profileErr?.error?.message ?? '';
        let cleanMsg = '';

        if (rawMsg && !rawMsg.includes('Http failure') && !rawMsg.includes('http://') && !rawMsg.includes('https://') && !rawMsg.includes('0 Unknown Error')) {
          cleanMsg = rawMsg;
        } else if (userEmail) {
          cleanMsg = `The email (${userEmail}) is not registered in the CRM. Please contact an administrator to request access.`;
        } else {
          cleanMsg = 'Your account is not registered in the CRM. Please contact an administrator to request access.';
        }

        this.accessDeniedMessage.set(cleanMsg);
        this.toast.error('Access restricted');
      }
    } catch (error: any) {
      this.toast.error(error.message || 'Failed to sign in with Google.');
    } finally {
      this.loading.set(false);
    }
  }
}
