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
    await signOut(this.auth);
  }

  async getIdToken(): Promise<string | null> {
    await this.waitForAuthReady();
    const currentUser = this._user();
    if (!currentUser) return null;
    return currentUser.getIdToken();
  }
}
