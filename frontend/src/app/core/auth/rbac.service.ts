import { Injectable, inject, signal, computed } from '@angular/core';
import { ApiClientService, ApiResponse } from '../services/api/api-client.service';
import { firstValueFrom } from 'rxjs';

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
  isActive: boolean;
}

@Injectable({ providedIn: 'root' })
export class RbacService {
  private api = inject(ApiClientService);

  private _profile = signal<CurrentUserProfile | null>(null);
  private _loaded = signal(false);

  readonly profile = this._profile.asReadonly();
  readonly isLoaded = this._loaded.asReadonly();

  readonly isSuperAdmin = computed(() => this._profile()?.role === 'SUPER_ADMIN');
  readonly isAdmin = computed(() => this._profile()?.role === 'ADMIN' || this._profile()?.role === 'SUPER_ADMIN');
  readonly isSalesManager = computed(() => this._profile()?.role === 'SALES_MANAGER');
  readonly isSalesRepresentative = computed(() => this._profile()?.role === 'SALES_REPRESENTATIVE');
  readonly isMarketing = computed(() => this._profile()?.role === 'MARKETING');
  readonly isRevOps = computed(() => this._profile()?.role === 'REVOPS' || this._profile()?.role === 'REVOPS_ADMIN');
  readonly isViewer = computed(() => this._profile()?.role === 'VIEWER');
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
      this._profile.set(response.data);
      return response.data;
    } catch (err) {
      console.error('RbacService: failed to load user profile', err);
      this._profile.set(null);
      throw err;
    } finally {
      this._loaded.set(true);
    }
  }

  can(permission: string): boolean {
    const profile = this._profile();
    if (!profile || !profile.isActive) return false;
    if (profile.role === 'SUPER_ADMIN') return true;
    return profile.permissions?.includes(permission) ?? false;
  }

  clearProfile(): void {
    this._profile.set(null);
    this._loaded.set(false);
    this.loadPromise = null;
  }
}