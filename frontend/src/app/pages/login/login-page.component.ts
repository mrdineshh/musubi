import { Component, inject, ChangeDetectionStrategy, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { Router } from '@angular/router';
import { AuthService } from '../../core/auth/auth.service';
import { RbacService } from '../../core/auth/rbac.service';
import { ToastService } from '../../core/services/toast.service';
import { CommunicationApiService } from '../../core/services/api/communication-api.service';

@Component({
  selector: 'crm-login-page',
  standalone: true,
  imports: [CommonModule],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="login-wrapper">
      <div class="login-orb login-orb--1" aria-hidden="true"></div>
      <div class="login-orb login-orb--2" aria-hidden="true"></div>
      <div class="login-orb login-orb--3" aria-hidden="true"></div>
      <div class="login-card">
        <div class="login-header">
          <div class="login-logo">
            <img src="/login_page_logo.png" alt="Econz CRM Logo" style="max-height: 36px; object-fit: contain;">
          </div>
          <h1 class="login-title">Welcome to Econz CRM</h1>
          <p class="login-subtitle">Sign in to manage your pipeline</p>
        </div>

        <!-- Clean Access Restricted Notice Banner -->
        <div class="access-notice-card" *ngIf="accessDeniedMessage()" style="margin: 0 0 14px; padding: 8px 10px; background: rgba(239, 68, 68, 0.06); border: 1px solid rgba(239, 68, 68, 0.2); border-radius: 6px; display: flex; gap: 8px; align-items: flex-start; text-align: left;">
          <div style="width: 22px; height: 22px; border-radius: 50%; background: rgba(239, 68, 68, 0.12); display: flex; align-items: center; justify-content: center; flex-shrink: 0; color: #dc2626; margin-top: 1px;">
            <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
              <circle cx="12" cy="12" r="10"></circle>
              <line x1="12" y1="8" x2="12" y2="12"></line>
              <line x1="12" y1="16" x2="12.01" y2="16"></line>
            </svg>
          </div>
          <div style="flex: 1;">
            <div style="font-weight: 600; font-size: 11.5px; color: #b91c1c; margin-bottom: 2px;">
              Access Restricted
            </div>
            <div style="font-size: 10.5px; color: #475569; line-height: 1.35;">
              {{ accessDeniedMessage() }}
            </div>
          </div>
        </div>

        <div class="login-actions">
          <button class="btn-google" (click)="signIn()" [disabled]="loading()" id="btn-google-login">
            <svg class="google-icon" width="16" height="16" viewBox="0 0 48 48">
              <path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"/>
              <path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"/>
              <path fill="#FBBC05" d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z"/>
              <path fill="#278ec9" d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"/>
              <path fill="none" d="M0 0h48v48H0z"/>
            </svg>
            <span *ngIf="!loading()">Continue with Google</span>
            <span *ngIf="loading()" class="btn-google-busy"><span class="btn-google-spinner" aria-hidden="true"></span>Signing in...</span>
          </button>
        </div>
        <p class="login-footnote">Use your Econz Google account</p>
      </div>
    </div>
  `,
})
export class LoginPageComponent {
  private auth = inject(AuthService);
  private rbac = inject(RbacService);
  private router = inject(Router);
  private toast = inject(ToastService);
  private communicationApi = inject(CommunicationApiService);

  loading = signal(false);
  accessDeniedMessage = signal<string | null>(null);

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

        if (!profile.isActive) {
          await this.auth.signOut();
          this.rbac.clearProfile();
          const msg = `The account associated with ${userEmail} has been deactivated. Please contact an administrator.`;
          this.accessDeniedMessage.set(msg);
          this.toast.error('Account deactivated');
          return;
        }

        // Auto-connect Google services (Gmail + Calendar) in background
        if (googleToken) {
          this.communicationApi.connectGoogleServices(googleToken).subscribe({
            next: () => {},
            error: (err: any) => console.warn('[LoginPage] Google services auto-connect background warning:', err)
          });
        }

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