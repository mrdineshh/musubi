import { Injectable, inject, signal, computed } from '@angular/core';
import { ApiClientService, ApiResponse } from '../services/api/api-client.service';
import { firstValueFrom } from 'rxjs';

export interface CurrentUserProfile {
  id: string;
  name: string;
  email: string;
  profilePicture: string | null;
  role: string;
  permissions: string[];
  isActive: boolean;
}

/**
 * RbacService bootstraps the current user's role and permissions from the backend
 * after login. It provides reactive signals for role-aware UI rendering.
 *
 * Usage in templates:
 *   *ngIf="rbac.can('company.create')"
 *   *ngIf="rbac.isAdmin()"
 */
@Injectable({ providedIn: 'root' })
export class RbacService {
  private api = inject(ApiClientService);

  private _profile = signal<CurrentUserProfile | null>(null);
  private _loaded = signal(false);

  readonly profile = this._profile.asReadonly();
  readonly isLoaded = this._loaded.asReadonly();

  readonly isAdmin = computed(() => this._profile()?.role === 'ADMIN');
  readonly isViewer = computed(() => this._profile()?.role === 'VIEWER');
  readonly isUser = computed(() => this._profile()?.role === 'USER');

  /**
   * Load the current user's profile + permissions from the backend.
   * Called once after Firebase auth resolves.
   */
  async loadProfile(): Promise<void> {
    try {
      const response = await firstValueFrom(
        this.api.get<ApiResponse<CurrentUserProfile>>('/users/me')
      );
      this._profile.set(response.data);
    } catch (err) {
      console.error('RbacService: failed to load user profile', err);
      this._profile.set(null);
    } finally {
      this._loaded.set(true);
    }
  }

  /**
   * Returns true if the current user has the given permission.
   * Used for template-level permission gating.
   */
  can(permission: string): boolean {
    const profile = this._profile();
    if (!profile) return false;
    return profile.permissions.includes(permission);
  }

  /**
   * Clears the profile on sign-out.
   */
  clearProfile(): void {
    this._profile.set(null);
    this._loaded.set(false);
  }
}
