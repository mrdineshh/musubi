import { Injectable, computed, signal } from '@angular/core';

export type ThemeChoice = 'system' | 'light' | 'dark';

const STORAGE_KEY = 'econz-theme';

/**
 * Light / dark theme. Default is "system" (follows the OS and reacts live when the OS flips).
 * The app-wide theme is only applied while the signed-in shell is mounted (activate/deactivate). The login page
 * has its own light and dark design and reads {@link resolved} to pick one. index.html applies the saved theme
 * before first paint.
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
    const theme = this.resolved();
    const flip = () => root.setAttribute('data-theme', theme);
    if (!animate || root.getAttribute('data-theme') === theme) { flip(); return; }

    // Cross-fade one snapshot of the whole page into the other. Per-element colour transitions looked broken:
    // text faded while gradients and images snapped, so for a moment dark text sat on a dark background.
    const reduce = typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
    const start = (document as any).startViewTransition?.bind(document);
    if (start && !reduce) {
      root.classList.add('theme-fading');
      const t = start(flip);
      const done = () => root.classList.remove('theme-fading');
      t.finished.then(done, done);
    } else {
      // No view transitions: switch instantly with every transition muted so nothing is caught half-way.
      root.classList.add('theme-switching');
      flip();
      requestAnimationFrame(() => requestAnimationFrame(() => root.classList.remove('theme-switching')));
    }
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
