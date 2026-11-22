import { Injectable, signal } from '@angular/core';

export type TransitionStage = 0 | 1 | 2 | 3 | 4;

/**
 * The animation played once after a fresh sign-in: the Musubi symbol appears, opens up, and the workspace is revealed
 * as the symbol settles into the header. The overlay itself lives in SignInTransitionComponent; this holds its state.
 * Nothing plays when the person prefers reduced motion, or when a session is simply restored.
 */
@Injectable({ providedIn: 'root' })
export class SignInTransitionService {
  readonly stage = signal<TransitionStage>(0);
  readonly running = signal(false);
  readonly dark = signal(false);
  /** Where the symbol should land (centre and size of the header symbol), measured when the flight starts. */
  readonly target = signal<{ x: number; y: number; size: number } | null>(null);

  private timers: ReturnType<typeof setTimeout>[] = [];

  reducedMotion(): boolean {
    return typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
  }

  /** Starts the animation. Returns false (and plays nothing) when motion is reduced. */
  start(dark: boolean): boolean {
    if (this.reducedMotion()) return false;
    this.clear();
    this.dark.set(dark);
    this.target.set(null);
    this.stage.set(0);
    this.running.set(true);
    const at = (ms: number, fn: () => void) => this.timers.push(setTimeout(fn, ms));
    at(120, () => this.stage.set(1));
    at(1500, () => this.stage.set(2));
    at(2700, () => { this.measureTarget(); this.stage.set(3); });
    at(4300, () => { this.stage.set(4); this.finish(); });
    return true;
  }

  /** Ends the animation at once (a click or Escape). */
  skip(): void {
    this.finish();
  }

  private finish(): void {
    this.clear();
    this.running.set(false);
    this.stage.set(0);
  }

  private clear(): void {
    this.timers.forEach(clearTimeout);
    this.timers = [];
  }

  private measureTarget(): void {
    const el = document.getElementById('header-brand-symbol');
    if (!el) { this.target.set(null); return; }
    const r = el.getBoundingClientRect();
    this.target.set({ x: r.left + r.width / 2, y: r.top + r.height / 2, size: r.width });
  }
}
