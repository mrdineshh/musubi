import { ChangeDetectionStrategy, ChangeDetectorRef, Component, ElementRef, HostListener, ViewChild, computed, effect, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { SignInTransitionService } from '../../../core/services/signin-transition.service';
import { MusubiSymbolComponent, MusubiWordmarkComponent } from '../musubi-logo/musubi-logo.component';

/**
 * Full-screen overlay for the post-sign-in animation (see SignInTransitionService). It covers the page while the
 * workspace loads behind it, then plays: the logo appears in the middle with "Musubi" and "Everything connected" beside
 * it, level with the logo; the logo turns a little while the two lines of text roll back to the left, into the logo,
 * and vanish; then the logo moves to the top-left of the app, where the workspace is revealed.
 */
@Component({
  selector: 'crm-signin-transition',
  standalone: true,
  imports: [CommonModule, MusubiSymbolComponent, MusubiWordmarkComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="st" *ngIf="tr.running()" [class.st--dark]="tr.dark()" (click)="tr.skip()" aria-hidden="true">
      <div class="st-cover" [style.opacity]="coverOpacity()"></div>

      <!-- The line-up: an empty slot where the logo sits, and the two lines of text beside it -->
      <div class="st-lock" #lock>
        <span class="st-slot"></span>
        <div class="st-clip">
          <div class="st-text" [style.transform]="textTransform()" [style.opacity]="textOpacity()" [style.transition]="textTransition()">
            <crm-musubi-wordmark [height]="58" class="st-ink"></crm-musubi-wordmark>
            <div class="st-eyebrow">Everything connected</div>
          </div>
        </div>
      </div>

      <div class="st-sym" [style.transform]="symbolTransform()" [style.opacity]="symbolOpacity()" [style.transition]="symbolTransition()">
        <crm-musubi-symbol [size]="120" [decorative]="true"></crm-musubi-symbol>
      </div>

    </div>
  `,
  styles: [`
    .st { position: fixed; inset: 0; z-index: 100000; font-family: 'Inter', system-ui, sans-serif; cursor: pointer;
          --st-bg: #F5F7FB; --st-ink: #0A0E23; --st-eyebrow: #0B7A5A; --st-hint: #5F6985; }
    .st--dark { --st-bg: #0B1F2E; --st-ink: #F2F7FB; --st-eyebrow: #3DDC84; --st-hint: #8DA2B0; }
    .st-cover { position: absolute; inset: 0; background: var(--st-bg); transition: opacity 0.7s ease; }
    .st-lock { position: absolute; left: 50%; top: 46%; transform: translate(-50%, -50%); display: flex; align-items: center; pointer-events: none; }
    .st-slot { flex: none; width: 120px; height: 120px; }
    /* The text slides back through this window's left edge, which is the logo's right edge, so it disappears into the logo */
    .st-clip { overflow: hidden; padding: 6px 4px 6px 0; }
    .st-text { display: flex; flex-direction: column; align-items: flex-start; gap: 10px; padding-left: 26px; will-change: transform; }
    .st-ink { color: var(--st-ink); display: block; }
    .st-eyebrow { font-size: 14px; font-weight: 600; letter-spacing: 0.18em; text-transform: uppercase; color: var(--st-eyebrow); white-space: nowrap; padding-left: 3px; }
    .st-sym { position: absolute; left: 0; top: 0; width: 120px; height: 120px; transform-origin: 60px 60px; pointer-events: none; will-change: transform; z-index: 2; }
    .st-hint { position: absolute; right: 24px; bottom: 20px; font-size: 12px; color: var(--st-hint); opacity: 0.8; }
    @media (prefers-reduced-motion: reduce) { .st { display: none; } }
  `],
})
export class SignInTransitionComponent {
  readonly tr = inject(SignInTransitionService);
  private cdr = inject(ChangeDetectorRef);
  @ViewChild('lock') lock?: ElementRef<HTMLElement>;

  /** Centre of the empty logo slot in the line-up, measured once the overlay is on screen. */
  private readonly slot = signal<{ x: number; y: number } | null>(null);

  constructor() {
    effect(() => {
      if (this.tr.running()) setTimeout(() => this.measureSlot(), 0);
      else this.slot.set(null);
    });
  }

  @HostListener('window:resize')
  measureSlot(): void {
    const el = this.lock?.nativeElement.querySelector('.st-slot') as HTMLElement | null;
    if (!el) return;
    const r = el.getBoundingClientRect();
    this.slot.set({ x: r.left + r.width / 2, y: r.top + r.height / 2 });
    this.cdr.markForCheck();
  }

  @HostListener('document:keydown.escape')
  onEscape(): void {
    if (this.tr.running()) this.tr.skip();
  }

  /** The cover fades out from stage 3, revealing the workspace that loaded behind it. */
  readonly coverOpacity = computed(() => (this.tr.stage() >= 3 ? 0 : 1));

  readonly symbolOpacity = computed(() => (this.tr.stage() === 0 || !this.slot() ? 0 : 1));

  /** Stage 1: text in place beside the logo. Stage 2: it rolls back to the left, into the logo, and is gone. */
  readonly textTransform = computed(() => (this.tr.stage() >= 2 ? 'translateX(-110%)' : 'translateX(0)'));
  readonly textOpacity = computed(() => (this.tr.stage() === 0 ? 0 : this.tr.stage() >= 3 ? 0 : 1));
  readonly textTransition = computed(() => {
    switch (this.tr.stage()) {
      case 1: return 'opacity 0.4s ease';
      case 2: return 'transform 0.75s cubic-bezier(0.65, 0, 0.35, 1)';
      default: return 'none';
    }
  });

  readonly symbolTransform = computed(() => {
    const s = this.slot() ?? { x: (typeof window !== 'undefined' ? window.innerWidth : 1280) / 2, y: (typeof window !== 'undefined' ? window.innerHeight : 800) * 0.46 };
    const at = (x: number, y: number, rot: number, scale: number) => `translate(${x - 60}px, ${y - 60}px) rotate(${rot}deg) scale(${scale})`;
    switch (this.tr.stage()) {
      case 0: return at(s.x, s.y, 0, 0.6);
      case 1: return at(s.x, s.y, 0, 1);
      // A little turn while the text rolls back into it.
      case 2: return at(s.x, s.y, 180, 1);
      default: {
        // Settle into the header. If the header is not there (a small screen, a slow load), shrink at the left edge.
        const t = this.tr.target();
        return t ? at(t.x, t.y, 360, t.size / 120) : at(40, 34, 360, 0.25);
      }
    }
  });

  readonly symbolTransition = computed(() => {
    switch (this.tr.stage()) {
      case 1: return 'transform 0.6s cubic-bezier(0.22, 1, 0.36, 1), opacity 0.4s ease';
      case 2: return 'transform 0.8s cubic-bezier(0.65, 0, 0.35, 1)';
      case 3: return 'transform 1.0s cubic-bezier(0.22, 1, 0.36, 1)';
      default: return 'none';
    }
  });
}
