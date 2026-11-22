import { ChangeDetectionStrategy, Component, HostListener, computed, inject } from '@angular/core';
import { CommonModule } from '@angular/common';
import { SignInTransitionService } from '../../../core/services/signin-transition.service';
import { MusubiSymbolComponent, MusubiWordmarkComponent } from '../musubi-logo/musubi-logo.component';

/**
 * Full-screen overlay for the post-sign-in animation (see SignInTransitionService). It covers the page while the
 * workspace loads behind it, plays the logo sequence, then fades away as the symbol flies into the header.
 */
@Component({
  selector: 'crm-signin-transition',
  standalone: true,
  imports: [CommonModule, MusubiSymbolComponent, MusubiWordmarkComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="st" *ngIf="tr.running()" [class.st--dark]="tr.dark()" (click)="tr.skip()" aria-hidden="true">
      <div class="st-cover" [style.opacity]="coverOpacity()"></div>

      <div class="st-word" [style.opacity]="tr.stage() === 1 ? 1 : 0" [style.transform]="tr.stage() >= 1 ? 'translateY(0)' : 'translateY(16px)'">
        <crm-musubi-wordmark [height]="64" class="st-ink"></crm-musubi-wordmark>
        <div class="st-eyebrow">Everything connected</div>
      </div>

      <div class="st-sym" [style.transform]="symbolTransform()" [style.opacity]="symbolOpacity()" [style.transition]="symbolTransition()">
        <crm-musubi-symbol [size]="120" [decorative]="true"></crm-musubi-symbol>
      </div>

      <div class="st-hint">Click to skip</div>
    </div>
  `,
  styles: [`
    .st { position: fixed; inset: 0; z-index: 100000; font-family: 'Inter', system-ui, sans-serif; cursor: pointer;
          --st-bg: #F5F7FB; --st-ink: #0A0E23; --st-eyebrow: #0B7A5A; --st-hint: #5F6985; }
    .st--dark { --st-bg: #0A0E23; --st-ink: #F2F5FC; --st-eyebrow: #3DDC84; --st-hint: #7D87A6; }
    .st-cover { position: absolute; inset: 0; background: var(--st-bg); transition: opacity 0.9s ease; }
    .st-word { position: absolute; left: 0; right: 0; top: 57%; display: flex; flex-direction: column; align-items: center; gap: 14px;
               transition: opacity 0.5s ease, transform 0.7s cubic-bezier(0.22, 1, 0.36, 1); pointer-events: none; }
    .st-ink { color: var(--st-ink); }
    .st-eyebrow { font-size: 14px; font-weight: 600; letter-spacing: 0.18em; text-transform: uppercase; color: var(--st-eyebrow); }
    .st-sym { position: absolute; left: 0; top: 0; width: 120px; height: 120px; transform-origin: 60px 60px; pointer-events: none; will-change: transform; }
    .st-hint { position: absolute; right: 24px; bottom: 20px; font-size: 12px; color: var(--st-hint); opacity: 0.8; }
    @media (prefers-reduced-motion: reduce) { .st { display: none; } }
  `],
})
export class SignInTransitionComponent {
  readonly tr = inject(SignInTransitionService);

  @HostListener('document:keydown.escape')
  onEscape(): void {
    if (this.tr.running()) this.tr.skip();
  }

  /** The cover fades out from stage 3, revealing the workspace that loaded behind it. */
  readonly coverOpacity = computed(() => (this.tr.stage() >= 3 ? 0 : 1));

  readonly symbolOpacity = computed(() => (this.tr.stage() === 0 ? 0 : 1));

  readonly symbolTransform = computed(() => {
    const w = typeof window !== 'undefined' ? window.innerWidth : 1280;
    const h = typeof window !== 'undefined' ? window.innerHeight : 800;
    const cx = w / 2;
    const at = (x: number, y: number, rot: number, scale: number) => `translate(${x - 60}px, ${y - 60}px) rotate(${rot}deg) scale(${scale})`;
    switch (this.tr.stage()) {
      case 0: return at(cx, h * 0.375, 0, 0.6);
      case 1: return at(cx, h * 0.375, 0, 1.15);
      // Zoom into the knot until it fills the screen.
      case 2: return at(cx, h * 0.425, 45, 22);
      default: {
        // Settle into the header. If the header is not there (a small screen, a slow load), shrink and fade at the left edge.
        const t = this.tr.target();
        return t ? at(t.x, t.y, 0, t.size / 120) : at(40, 34, 0, 0.25);
      }
    }
  });

  readonly symbolTransition = computed(() => {
    switch (this.tr.stage()) {
      case 1: return 'transform 0.9s cubic-bezier(0.22, 1, 0.36, 1), opacity 0.6s ease';
      case 2: return 'transform 1.2s cubic-bezier(0.65, 0, 0.35, 1)';
      case 3: return 'transform 1.5s cubic-bezier(0.22, 1, 0.36, 1)';
      default: return 'none';
    }
  });
}
