import { Injectable, computed, signal } from '@angular/core';

export type ThemeChoice = 'system' | 'light' | 'dark';

const STORAGE_KEY = 'econz-theme';

/**
 * Light / dark theme. Default is "system" (follows the OS and reacts live when the OS flips).
 * The theme is only applied while the signed-in shell is mounted (activate/deactivate), so the
 * login page always stays light. index.html applies the saved theme before first paint.
 */
@Injectable({ providedIn: 'root' })
export class ThemeService {
  readonly choice = signal<ThemeChoice>(this.read());
  private readonly systemDark = signal(this.mq()?.matches ?? false);
  readonly resolved = computed<'light' | 'dark'>(() =>
    this.choice() === 'system' ? (this.systemDark() ? 'dark' : 'light') : (this.choice() as 'light' | 'dark'));

  private active = false;
  private listening = false;

  activate(): void {
    this.active = true;
    const mq = this.mq();
    if (mq && !this.listening) {
      this.listening = true;
      const handler = (e: MediaQueryListEvent) => { this.systemDark.set(e.matches); this.apply(false); };
      mq.addEventListener ? mq.addEventListener('change', handler) : mq.addListener(handler);
    }
    this.systemDark.set(mq?.matches ?? false);
    this.apply(false);
  }

  deactivate(): void {
    this.active = false;
    document.documentElement.removeAttribute('data-theme');
  }

  /** Header switch: flips to the opposite of what is showing now (stored as an explicit choice). */
  toggle(): void {
    this.set(this.resolved() === 'dark' ? 'light' : 'dark');
  }

  set(choice: ThemeChoice): void {
    this.choice.set(choice);
    try {
      if (choice === 'system') localStorage.removeItem(STORAGE_KEY);
      else localStorage.setItem(STORAGE_KEY, choice);
    } catch { /* storage unavailable: choice just lasts for this session */ }
    this.apply(true);
  }

  private apply(animate: boolean): void {
    if (!this.active) return;
    const root = document.documentElement;
    if (animate) {
      root.classList.add('theme-switching');
      window.setTimeout(() => root.classList.remove('theme-switching'), 400);
    }
    root.setAttribute('data-theme', this.resolved());
  }

  private read(): ThemeChoice {
    try {
      const v = localStorage.getItem(STORAGE_KEY);
      return v === 'light' || v === 'dark' ? v : 'system';
    } catch { return 'system'; }
  }

  private mq(): MediaQueryList | null {
    return typeof window !== 'undefined' && window.matchMedia ? window.matchMedia('(prefers-color-scheme: dark)') : null;
  }
}
