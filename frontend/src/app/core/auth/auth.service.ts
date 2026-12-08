import { clearLocalCache } from '../services/local-cache.interceptor';
import { Injectable, inject, signal, computed } from '@angular/core';
import {
  Auth,
  GoogleAuthProvider,
  User,
  onAuthStateChanged,
  onIdTokenChanged,
  signInWithPopup,
  signOut,
} from '@angular/fire/auth';

@Injectable({ providedIn: 'root' })
export class AuthService {
  private auth = inject(Auth);

  /** null = signed out, undefined = loading */
  private _user = signal<User | null | undefined>(undefined);

  readonly user = this._user.asReadonly();
  readonly isLoading = computed(() => this._user() === undefined);
  readonly isAuthenticated = computed(() => this._user() !== null && this._user() !== undefined);

  private authReadyPromise: Promise<void>;
  private authReadyResolve!: () => void;
  private isAuthReady = false;

  constructor() {
    this.clearLegacyGoogleToken();
    this.authReadyPromise = new Promise((resolve) => {
      this.authReadyResolve = resolve;
    });

    onAuthStateChanged(this.auth, (user) => {
      this._user.set(user);
      if (!this.isAuthReady) {
        this.isAuthReady = true;
        this.authReadyResolve();
      }
      this.broadcastAuthStateToExtension(user);
    });

    // Also listen for refreshed tokens (Firebase rotates tokens hourly)
    onIdTokenChanged(this.auth, (user) => {
      this.broadcastAuthStateToExtension(user);
    });

    // Respond to on-demand sync queries from extension bridge
    if (typeof window !== 'undefined') {
      window.addEventListener('message', async (event) => {
        // Only this page's own scripts (the extension bridge runs in the page) may ask for the tokens.
        if (event.source !== window || event.origin !== window.location.origin) return;
        if (event.data && event.data.type === 'ECONZ_CRM_REQUEST_AUTH_SYNC') {
          const user = this._user();
          if (user) {
            try {
              const token = await user.getIdToken(true);
              window.postMessage({
                type: 'ECONZ_CRM_AUTH_SYNC',
                token,
                user: {
                  uid: user.uid,
                  email: user.email,
                  displayName: user.displayName,
                  photoURL: user.photoURL,
                }
              }, window.location.origin);
            } catch (err) {
              console.warn('[AuthService] Failed to force-refresh token for bridge:', err);
              this.broadcastAuthStateToExtension(user);
            }
          }
        }
      });
    }
  }

  /**
   * Broadcasts the user's active session and Firebase ID token to the Chrome Extension bridge.
   */
  private async broadcastAuthStateToExtension(user: User | null): Promise<void> {
    if (typeof window === 'undefined') return;

    if (user) {
      try {
        const token = await user.getIdToken();
        window.postMessage({
          type: 'ECONZ_CRM_AUTH_SYNC',
          token,
          user: {
            uid: user.uid,
            email: user.email,
            displayName: user.displayName,
            photoURL: user.photoURL,
          }
        }, window.location.origin);
      } catch (err) {
        console.warn('[AuthService] Failed to broadcast auth token to extension bridge:', err);
      }
    } else {
      window.postMessage({
        type: 'ECONZ_CRM_AUTH_SYNC',
        token: null,
        user: null,
      }, window.location.origin);
    }
  }

  async waitForAuthReady(): Promise<void> {
    return this.authReadyPromise;
  }

  /**
   * Signs in to the CRM with Google (identity only).
   *
   * Gmail and Calendar access is NOT requested here any more: it is granted once through the server-side
   * "Connect Google" flow (GoogleConnectionService), which lets the backend keep syncing in the background.
   */
  async signInWithGoogle(): Promise<string | null> {
    const provider = new GoogleAuthProvider();
    const result = await signInWithPopup(this.auth, provider);
    const credential = GoogleAuthProvider.credentialFromResult(result);
    return credential?.accessToken ?? null;
  }

  async signOut(): Promise<void> {
    clearLocalCache();   // nothing cached for one person is ever shown to the next
    this.clearLegacyGoogleToken();
    await signOut(this.auth);
  }

  async getIdToken(): Promise<string | null> {
    await this.waitForAuthReady();
    const currentUser = this._user();
    if (!currentUser) return null;
    return currentUser.getIdToken();
  }

  /**
   * Gmail and Calendar access lives on the server (Profile > Connect Google). Older versions kept a Google token in
   * this tab's session storage; remove any that is left over.
   */
  private clearLegacyGoogleToken(): void {
    try {
      if (typeof sessionStorage !== 'undefined') {
        sessionStorage.removeItem('econz_google_access_token');
        sessionStorage.removeItem('econz_google_token_expires_at');
      }
    } catch {}
  }
}
