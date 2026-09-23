import { Component, inject, ChangeDetectionStrategy, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { Router } from '@angular/router';
import { AuthService } from '../../core/auth/auth.service';
import { RbacService } from '../../core/auth/rbac.service';
import { ToastService } from '../../core/services/toast.service';

@Component({
  selector: 'crm-login-page',
  standalone: true,
  imports: [CommonModule],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="login-wrapper">
      <div class="login-card">
        <div class="login-header">
          <div class="login-logo">
            <img src="/login_page_logo.png" alt="Econz CRM Logo" style="max-height: 48px; object-fit: contain;">
          </div>
          <h1 class="login-title">Welcome to Econz CRM</h1>
          <p class="login-subtitle">Sign in to manage your pipeline</p>
        </div>

        <div class="access-notice" *ngIf="accessDeniedMessage()" style="margin: 0 0 20px; padding: 12px 16px; background: rgba(239, 68, 68, 0.08); border: 1px solid rgba(239, 68, 68, 0.25); border-radius: 8px; color: #dc2626; font-size: 13px; line-height: 1.4;">
          <strong>Access Restricted</strong>
          <p style="margin: 4px 0 0;">{{ accessDeniedMessage() }}</p>
        </div>

        <div class="login-actions">
          <button class="btn-google" (click)="signIn()" [disabled]="loading()" id="btn-google-login">
            <svg class="google-icon" width="20" height="20" viewBox="0 0 48 48">
              <path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"/>
              <path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"/>
              <path fill="#FBBC05" d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z"/>
              <path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"/>
              <path fill="none" d="M0 0h48v48H0z"/>
            </svg>
            <span *ngIf="!loading()">Continue with Google</span>
            <span *ngIf="loading()">Signing in...</span>
          </button>
        </div>
      </div>
    </div>
  `,
})
export class LoginPageComponent {
  private auth = inject(AuthService);
  private rbac = inject(RbacService);
  private router = inject(Router);
  private toast = inject(ToastService);

  loading = signal(false);
  accessDeniedMessage = signal<string | null>(null);

  async signIn(): Promise<void> {
    try {
      this.loading.set(true);
      this.accessDeniedMessage.set(null);

      await this.auth.signInWithGoogle();

      // Bootstrap & verify CRM user profile
      try {
        const profile = await this.rbac.loadProfile();
        if (!profile) {
          throw new Error('User profile not available.');
        }

        if (!profile.isActive) {
          await this.auth.signOut();
          this.rbac.clearProfile();
          const msg = 'Your account has been deactivated. Please contact an administrator.';
          this.accessDeniedMessage.set(msg);
          this.toast.error(msg);
          return;
        }

        this.toast.success('Signed in successfully');
        this.router.navigate(['/companies']);
      } catch (profileErr: any) {
        // Controlled onboarding rejection
        await this.auth.signOut();
        this.rbac.clearProfile();

        const serverMsg = profileErr?.error?.error?.message ?? profileErr?.error?.message ?? profileErr?.message;
        const msg = serverMsg || 'Your email address is not registered in the CRM. Please contact an administrator.';
        this.accessDeniedMessage.set(msg);
        this.toast.error(msg);
      }
    } catch (error: any) {
      this.toast.error(error.message || 'Failed to sign in with Google.');
    } finally {
      this.loading.set(false);
    }
  }
}