import { Injectable, inject, signal } from '@angular/core';
import { UserApiService } from './api/user-api.service';
import { RbacService } from '../auth/rbac.service';

/**
 * Profile photos of CRM users, loaded once per session, so any avatar that only knows a person's id or
 * email (a share row, an owner card, a meeting attendee) can still show their photo.
 */
@Injectable({ providedIn: 'root' })
export class UserDirectoryService {
  private userApi = inject(UserApiService);
  private rbac = inject(RbacService);
  private readonly pictures = signal<ReadonlyMap<string, string>>(new Map());
  private requested = false;

  /** The person's photo by user id or email, or null. Starts the one-time load on first use. */
  pictureFor(userId?: string | null, email?: string | null): string | null {
    this.ensureLoaded();
    const map = this.pictures();
    return (userId && map.get(userId)) || (email && map.get(email.trim().toLowerCase())) || null;
  }

  private ensureLoaded(): void {
    if (this.requested) return;
    // The user list needs company.view; can() reads the profile signal, so this retries once it has loaded.
    if (!this.rbac.can('company.view')) return;
    this.requested = true;
    this.userApi.list().subscribe({
      next: res => {
        const map = new Map<string, string>();
        for (const u of res.data ?? []) {
          if (!u.profilePicture) continue;
          map.set(u.id, u.profilePicture);
          if (u.email) map.set(u.email.trim().toLowerCase(), u.profilePicture);
        }
        this.pictures.set(map);
      },
      // Not fatal: avatars fall back to initials. Allow a later retry.
      error: () => { this.requested = false; }
    });
  }
}
