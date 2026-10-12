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

  // ── Google OAuth token cache (Gmail + Calendar) ───────────────────────────
  private cachedGoogleToken: string | null = null;
  private googleTokenExpiresAt: number | null = null;
  private inFlightGoogleTokenPromise: Promise<string> | null = null;

  private setCachedGoogleToken(token: string): void {
    this.cachedGoogleToken = token;
    this.googleTokenExpiresAt = Date.now() + 55 * 60 * 1000;
    try {
      if (typeof sessionStorage !== 'undefined') {
        sessionStorage.setItem('econz_google_access_token', token);
        sessionStorage.setItem('econz_google_token_expires_at', String(this.googleTokenExpiresAt));
      }
    } catch {}
  }

  constructor() {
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
        if (event.data && event.data.type === 'ECONZ_CRM_REQUEST_AUTH_SYNC') {
          const user = this._user();
          if (user) {
            try {
              const token = await user.getIdToken(true);
              window.postMessage({
                type: 'ECONZ_CRM_AUTH_SYNC',
                token,
                googleAccessToken: this.cachedGoogleToken,
                user: {
                  uid: user.uid,
                  email: user.email,
                  displayName: user.displayName,
                  photoURL: user.photoURL,
                }
              }, '*');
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
   * Broadcasts the user's active session, Firebase ID token, and Google access token to the Chrome Extension bridge.
   */
  private async broadcastAuthStateToExtension(user: User | null): Promise<void> {
    if (typeof window === 'undefined') return;

    if (user) {
      try {
        const token = await user.getIdToken();
        window.postMessage({
          type: 'ECONZ_CRM_AUTH_SYNC',
          token,
          googleAccessToken: this.cachedGoogleToken,
          user: {
            uid: user.uid,
            email: user.email,
            displayName: user.displayName,
            photoURL: user.photoURL,
          }
        }, '*');
      } catch (err) {
        console.warn('[AuthService] Failed to broadcast auth token to extension bridge:', err);
      }
    } else {
      window.postMessage({
        type: 'ECONZ_CRM_AUTH_SYNC',
        token: null,
        googleAccessToken: null,
        user: null,
      }, '*');
    }
  }

  async waitForAuthReady(): Promise<void> {
    return this.authReadyPromise;
  }

  /**
   * Signs in with Google requesting unified scopes for Gmail and Google Calendar.
   */
  async signInWithGoogle(): Promise<string | null> {
    const provider = new GoogleAuthProvider();
    provider.addScope('https://www.googleapis.com/auth/gmail.send');
    provider.addScope('https://www.googleapis.com/auth/gmail.readonly');
    provider.addScope('https://www.googleapis.com/auth/calendar.events');
    provider.addScope('https://www.googleapis.com/auth/calendar.readonly');

    const result = await signInWithPopup(this.auth, provider);
    const credential = GoogleAuthProvider.credentialFromResult(result);
    if (credential?.accessToken) {
      this.setCachedGoogleToken(credential.accessToken);
      this.broadcastAuthStateToExtension(this._user() || null);
      return credential.accessToken;
    }
    return null;
  }

  async signOut(): Promise<void> {
    this.clearGmailTokenCache();
    await signOut(this.auth);
  }

  async getIdToken(): Promise<string | null> {
    await this.waitForAuthReady();
    const currentUser = this._user();
    if (!currentUser) return null;
    return currentUser.getIdToken();
  }

  async getGoogleDriveAccessToken(): Promise<string> {
    const provider = new GoogleAuthProvider();
    provider.addScope('https://www.googleapis.com/auth/drive.file');
    const result = await signInWithPopup(this.auth, provider);
    const credential = GoogleAuthProvider.credentialFromResult(result);
    if (!credential || !credential.accessToken) {
      throw new Error('Could not retrieve Google Access Token for Drive.');
    }
    return credential.accessToken;
  }

  /**
   * Returns a Google OAuth access token with Gmail and Google Calendar scopes.
   * Cached for ~55 minutes.
   * Deduplicates concurrent in-flight popup requests so only ONE popup opens.
   */
  async getGoogleAccessToken(): Promise<string> {
    const cached = this.getCachedGoogleToken();
    if (cached) {
      return cached;
    }

    if (this.inFlightGoogleTokenPromise) {
      return this.inFlightGoogleTokenPromise;
    }

    this.inFlightGoogleTokenPromise = (async () => {
      const provider = new GoogleAuthProvider();
      provider.addScope('https://www.googleapis.com/auth/gmail.send');
      provider.addScope('https://www.googleapis.com/auth/gmail.readonly');
      provider.addScope('https://www.googleapis.com/auth/calendar.events');
      provider.addScope('https://www.googleapis.com/auth/calendar.readonly');

      const result = await signInWithPopup(this.auth, provider);
      const credential = GoogleAuthProvider.credentialFromResult(result);
      if (!credential || !credential.accessToken) {
        throw new Error('Could not retrieve Google Access Token for Gmail & Calendar.');
      }

      this.setCachedGoogleToken(credential.accessToken);
      this.broadcastAuthStateToExtension(this._user() || null);
      return credential.accessToken;
    })().finally(() => {
      this.inFlightGoogleTokenPromise = null;
    });

    return this.inFlightGoogleTokenPromise;
  }

  /** Returns the cached Google token only if it is still valid. Never triggers a popup. */
  getCachedGoogleToken(): string | null {
    if (this.cachedGoogleToken && this.googleTokenExpiresAt && Date.now() < this.googleTokenExpiresAt) {
      return this.cachedGoogleToken;
    }
    try {
      if (typeof sessionStorage !== 'undefined') {
        const token = sessionStorage.getItem('econz_google_access_token');
        const expStr = sessionStorage.getItem('econz_google_token_expires_at');
        if (token && expStr) {
          const exp = parseInt(expStr, 10);
          if (Date.now() < exp) {
            this.cachedGoogleToken = token;
            this.googleTokenExpiresAt = exp;
            return token;
          }
        }
      }
    } catch {}
    return null;
  }

  /** Alias for backward compatibility */
  async getGmailAccessToken(): Promise<string> {
    return this.getGoogleAccessToken();
  }

  /** Call this on sign-out to clear the cached tokens. */
  clearGmailTokenCache(): void {
    this.cachedGoogleToken = null;
    this.googleTokenExpiresAt = null;
    this.inFlightGoogleTokenPromise = null;
    try {
      if (typeof sessionStorage !== 'undefined') {
        sessionStorage.removeItem('econz_google_access_token');
        sessionStorage.removeItem('econz_google_token_expires_at');
      }
    } catch {}
  }
}
