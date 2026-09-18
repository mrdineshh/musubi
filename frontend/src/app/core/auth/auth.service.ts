import { Injectable, inject, signal, computed } from '@angular/core';
import {
  Auth,
  GoogleAuthProvider,
  User,
  onAuthStateChanged,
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
    this.authReadyPromise = new Promise((resolve) => {
      this.authReadyResolve = resolve;
    });

    onAuthStateChanged(this.auth, (user) => {
      this._user.set(user);
      if (!this.isAuthReady) {
        this.isAuthReady = true;
        this.authReadyResolve();
      }
    });
  }

  async waitForAuthReady(): Promise<void> {
    return this.authReadyPromise;
  }

  async signInWithGoogle(): Promise<void> {
    const provider = new GoogleAuthProvider();
    await signInWithPopup(this.auth, provider);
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
    // We use signInWithPopup to request the additional scopes.
    // Firebase will handle the OAuth flow and return the credential.
    const result = await signInWithPopup(this.auth, provider);
    const credential = GoogleAuthProvider.credentialFromResult(result);
    if (!credential || !credential.accessToken) {
      throw new Error('Could not retrieve Google Access Token for Drive.');
    }
    return credential.accessToken;
  }

  // ── Gmail OAuth token cache ────────────────────────────────────────────────
  // Avoids triggering signInWithPopup on every single email send.
  // Google access tokens last ~1 hour; we cache for 55 minutes to be safe.
  private cachedGmailToken: string | null = null;
  private gmailTokenExpiresAt: number | null = null;

  /**
   * Returns a Google OAuth access token with gmail.send + gmail.readonly scopes.
   *
   * On the first call (or after token expiry) shows a Google sign-in popup.
   * Subsequent calls within the ~55-minute window reuse the cached token —
   * no popup shown.
   */
  async getGmailAccessToken(): Promise<string> {
    // Return cached token if still valid
    if (this.cachedGmailToken && this.gmailTokenExpiresAt && Date.now() < this.gmailTokenExpiresAt) {
      return this.cachedGmailToken;
    }

    const provider = new GoogleAuthProvider();
    provider.addScope('https://www.googleapis.com/auth/gmail.send');
    provider.addScope('https://www.googleapis.com/auth/gmail.readonly');
    const result = await signInWithPopup(this.auth, provider);
    const credential = GoogleAuthProvider.credentialFromResult(result);
    if (!credential || !credential.accessToken) {
      throw new Error('Could not retrieve Google Access Token for Gmail.');
    }

    // Cache for 55 minutes
    this.cachedGmailToken = credential.accessToken;
    this.gmailTokenExpiresAt = Date.now() + 55 * 60 * 1000;
    return this.cachedGmailToken;
  }

  /** Call this on sign-out to clear the cached Gmail token. */
  clearGmailTokenCache(): void {
    this.cachedGmailToken = null;
    this.gmailTokenExpiresAt = null;
  }
}
