import { Injectable, signal } from '@angular/core';

/** The main bundle's file name in a page; a production build puts a content hash in it (main-LKJBNQ42.js). */
export function mainBundleOf(html: string): string | null {
  const m = /<script[^>]*\ssrc="([^"]*main-[A-Za-z0-9]+\.js)"/.exec(html);
  return m ? m[1].replace(/^.*\//, '') : null;
}

const CHECK_EVERY_MS = 5 * 60_000;
/** A tab coming back into view checks at once, but not more often than this. */
const MIN_GAP_MS = 60_000;
/** "Later" hides the notice for this long; it comes back while the page is still old. */
const SNOOZE_MS = 30 * 60_000;

/**
 * Tells an open tab that a newer Musubi has been deployed.
 *
 * Every deploy changes the hashed name of the main bundle in index.html, and index.html is never cached (nginx.conf).
 * So the check fetches index.html now and then and compares the bundle name with the one this page was loaded with.
 * A file of the running page that can no longer be loaded (the old revision is gone) means the same thing.
 * Nothing runs on `ng serve`, where the bundle has no hash.
 */
@Injectable({ providedIn: 'root' })
export class AppVersionService {
  /** A newer version is deployed than the one this page runs. */
  readonly updateAvailable = signal(false);
  /** The notice is showing (a newer version, and not snoozed). */
  readonly showNotice = signal(false);

  private readonly running = mainBundleOf(document.documentElement.outerHTML);
  private timer: ReturnType<typeof setInterval> | null = null;
  private lastCheck = 0;
  private snoozedUntil = 0;
  private readonly onVisible = () => { if (document.visibilityState === 'visible') this.check(); };

  start(): void {
    if (this.timer || !this.running) return;
    this.lastCheck = Date.now();
    this.timer = setInterval(() => this.check(true), CHECK_EVERY_MS);
    document.addEventListener('visibilitychange', this.onVisible);
  }

  stop(): void {
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
    document.removeEventListener('visibilitychange', this.onVisible);
  }

  /** Fetches index.html and compares. `force` skips the minimum gap (the timer). */
  async check(force = false): Promise<void> {
    if (!this.running || document.visibilityState !== 'visible') return;
    if (!force && Date.now() - this.lastCheck < MIN_GAP_MS) { this.refreshNotice(); return; }
    this.lastCheck = Date.now();
    try {
      const res = await fetch(document.baseURI || '/', { cache: 'no-store', credentials: 'same-origin' });
      if (!res.ok) return;
      const live = mainBundleOf(await res.text());
      if (live && live !== this.running) this.markOutdated();
    } catch {
      // offline or the server is restarting: try again at the next check
    }
  }

  /** The page is older than what is deployed (also called when one of its files can no longer be loaded). */
  markOutdated(): void {
    this.updateAvailable.set(true);
    this.refreshNotice();
  }

  snooze(): void {
    this.snoozedUntil = Date.now() + SNOOZE_MS;
    this.showNotice.set(false);
  }

  reload(): void {
    location.reload();
  }

  private refreshNotice(): void {
    this.showNotice.set(this.updateAvailable() && Date.now() >= this.snoozedUntil);
  }
}
