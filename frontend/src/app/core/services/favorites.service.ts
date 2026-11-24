import { Injectable, inject, signal } from '@angular/core';
import { AuthService } from '../auth/auth.service';

/**
 * Starred activities (emails and every other activity). Kept in this browser, per signed-in user, so it needs no
 * server change. Moving it to the database later only changes this file.
 */
@Injectable({ providedIn: 'root' })
export class FavoritesService {
  private auth = inject(AuthService);
  private loadedFor = '';
  private cache = new Set<string>();
  /** Bumped on every change so computed() views that read all() / isFav() update. */
  private readonly version = signal(0);

  private key(): string { return 'crm-favs:' + (this.auth.user()?.email || 'anon').toLowerCase(); }

  /** Loads the saved stars for the signed-in user (plain field, no signal write: safe to call while rendering). */
  private sync(): void {
    const k = this.key();
    if (k === this.loadedFor) return;
    this.loadedFor = k;
    try { this.cache = new Set(JSON.parse(localStorage.getItem(k) || '[]')); } catch { this.cache = new Set(); }
  }

  isFav(id: string | undefined | null): boolean { this.version(); this.sync(); return !!id && this.cache.has(id); }

  /** Every starred id (read inside computed() so the view updates when a star changes). */
  all(): ReadonlySet<string> { this.version(); this.sync(); return this.cache; }

  toggle(id: string | undefined | null): void {
    if (!id) return;
    this.sync();
    if (!this.cache.delete(id)) this.cache.add(id);
    try { localStorage.setItem(this.key(), JSON.stringify([...this.cache])); } catch { /* storage may be blocked */ }
    this.version.update(v => v + 1);
  }
}
