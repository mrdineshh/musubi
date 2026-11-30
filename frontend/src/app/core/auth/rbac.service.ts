import { Injectable, Injector, inject, signal, computed, runInInjectionContext } from '@angular/core';
import { ActivatedRouteSnapshot, CanActivateFn, Router, UrlTree } from '@angular/router';
import { ApiClientService, ApiResponse } from '../services/api/api-client.service';
import { firstValueFrom, isObservable } from 'rxjs';

export interface CurrentUserProfile {
  id: string;
  name: string;
  email: string;
  profilePicture: string | null;
  phone?: string | null;
  jobRole?: string | null;
  location?: string | null;
  role: string;
  permissions: string[];
}

@Injectable({ providedIn: 'root' })
export class RbacService {
  private api = inject(ApiClientService);
  private router = inject(Router);
  private injector = inject(Injector);
  private lastRefresh = 0;

  private _profile = signal<CurrentUserProfile | null>(null);
  private _loaded = signal(false);

  readonly profile = this._profile.asReadonly();
  readonly isLoaded = this._loaded.asReadonly();

  readonly isSuperAdmin = computed(() => this._profile()?.role === 'SUPER_ADMIN');
  readonly isAdmin = computed(() => this._profile()?.role === 'ADMIN' || this._profile()?.role === 'SUPER_ADMIN');
  readonly isSalesManager = computed(() => this._profile()?.role === 'SALES_MANAGER');
  readonly isSalesRepresentative = computed(() => this._profile()?.role === 'SALES_REPRESENTATIVE');
  readonly isMarketing = computed(() => this._profile()?.role === 'MARKETING');
  /** Signed in but not given a role yet: may look, may change nothing. */
  readonly isViewOnly = computed(() => this._profile()?.role === 'NO_ROLE');
  readonly isUser = computed(() => this._profile()?.role === 'SALES_REPRESENTATIVE');

  /** The profile request in flight (or finished), so a reload asks for it once and every guard waits on it. */
  private loadPromise: Promise<CurrentUserProfile | null> | null = null;

  /**
   * Resolves once the profile is known. Route guards await this: on a page reload they run before the shell
   * exists, and deciding on an empty profile sent people to the dashboard instead of the page they reloaded.
   * Never rejects; a failed load leaves the profile empty and is retried on the next call.
   */
  ensureLoaded(): Promise<CurrentUserProfile | null> {
    if (this._profile()) return Promise.resolve(this._profile());
    if (!this.loadPromise) {
      const attempt: Promise<CurrentUserProfile | null> = this.loadProfile().catch(() => {
        if (this.loadPromise === attempt) this.loadPromise = null;
        return null;
      });
      this.loadPromise = attempt;
    }
    return this.loadPromise;
  }

  async loadProfile(): Promise<CurrentUserProfile | null> {
    try {
      const response = await firstValueFrom(
        this.api.get<ApiResponse<CurrentUserProfile>>('/users/me')
      );
      const before = this._profile();
      this._profile.set(response.data);
      // Access changed while the person was already signed in (an admin edited their role or permissions):
      // if the page they are on is no longer theirs, send them away instead of leaving a broken page.
      if (before && this.accessChanged(before, response.data)) void this.recheckRoute();
      return response.data;
    } catch (err) {
      console.error('RbacService: failed to load user profile', err);
      this._profile.set(null);
      throw err;
    } finally {
      this._loaded.set(true);
    }
  }

  private accessChanged(a: CurrentUserProfile, b: CurrentUserProfile): boolean {
    if (a.role !== b.role) return true;
    const x = new Set(a.permissions ?? []), y = b.permissions ?? [];
    return x.size !== y.length || y.some(p => !x.has(p));
  }

  /**
   * Runs the guards of the page that is open again. A guard that now says no (a UrlTree, or false) moves the user
   * to its redirect target, or the dashboard.
   */
  async recheckRoute(): Promise<void> {
    const state = this.router.routerState.snapshot;
    let route: ActivatedRouteSnapshot | null = state.root;
    while (route) {
      for (const guard of (route.routeConfig?.canActivate ?? []) as CanActivateFn[]) {
        let result: unknown = runInInjectionContext(this.injector, () => guard(route!, state));
        if (isObservable(result)) result = await firstValueFrom(result);
        else result = await result;
        if (result instanceof UrlTree) { void this.router.navigateByUrl(result); return; }
        if (result === false) { void this.router.navigateByUrl('/dashboard'); return; }
      }
      route = route.firstChild;
    }
  }

  /** The server said 403: the permissions may have changed. Re-read them (at most every few seconds) and re-check the page. */
  async onForbidden(): Promise<void> {
    const now = Date.now();
    if (now - this.lastRefresh < 4000 || !this._profile()) return;
    this.lastRefresh = now;
    try { await this.loadProfile(); } catch { return; }
    await this.recheckRoute();
  }

  can(permission: string): boolean {
    const profile = this._profile();
    if (!profile) return false;
    if (profile.role === 'SUPER_ADMIN') return true;
    return profile.permissions?.includes(permission) ?? false;
  }

  clearProfile(): void {
    this._profile.set(null);
    this._loaded.set(false);
    this.loadPromise = null;
  }
}