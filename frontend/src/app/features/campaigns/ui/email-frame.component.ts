import { AfterViewInit, ChangeDetectionStrategy, Component, ElementRef, Input, OnDestroy, inject, signal } from '@angular/core';
import { DomSanitizer, SafeHtml } from '@angular/platform-browser';

/**
 * Shows an email exactly as written, inside a sandboxed frame (no scripts, no access to the CRM page).
 *
 * - full: fills the space; "mobile" narrows it to a phone width.
 * - thumb: a small, non-interactive picture of the email, scaled down to fit the box it is placed in.
 */
@Component({
  selector: 'cmp-email-frame',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="stage" [class.stage--thumb]="thumb" [class.stage--mobile]="device === 'mobile'">
      <iframe
        title="Email preview"
        sandbox="allow-popups allow-popups-to-escape-sandbox"
        referrerpolicy="no-referrer"
        [srcdoc]="safeDoc"
        [style.width.px]="thumb ? THUMB_WIDTH : null"
        [style.height.px]="thumb ? thumbHeight() : null"
        [style.transform]="thumb ? 'scale(' + scale() + ')' : null"
        [attr.tabindex]="thumb ? -1 : null"></iframe>
    </div>
  `,
  styles: [`
    :host { display: block; height: 100%; min-height: 0; }
    .stage { height: 100%; display: flex; justify-content: center; align-items: stretch; overflow: auto; background: #e8eee9; padding: 16px; box-sizing: border-box; transition: padding 0.3s; }
    iframe { border: 0; background: #fff; width: 100%; height: 100%; box-shadow: 0 6px 24px -10px rgba(15, 42, 27, 0.35); border-radius: 6px; transition: width 0.35s cubic-bezier(0.16, 1, 0.3, 1), border-radius 0.3s; }
    .stage--mobile iframe { width: 375px; max-width: 100%; border-radius: 22px; box-shadow: 0 0 0 8px #1f2937, 0 14px 30px -12px rgba(15, 42, 27, 0.55); }
    .stage--mobile { padding: 24px 16px; }

    .stage--thumb { padding: 0; background: #f4f6f4; overflow: hidden; display: block; position: relative; }
    .stage--thumb iframe { position: absolute; left: 0; top: 0; transform-origin: 0 0; border-radius: 0; box-shadow: none; pointer-events: none; }
  `]
})
export class EmailFrameComponent implements AfterViewInit, OnDestroy {
  readonly THUMB_WIDTH = 640;

  private sanitizer = inject(DomSanitizer);
  private host = inject<ElementRef<HTMLElement>>(ElementRef);
  private observer?: ResizeObserver;

  @Input() thumb = false;
  @Input() device: 'desktop' | 'mobile' = 'desktop';

  safeDoc: SafeHtml = '';
  /** The width of the box a thumbnail is drawn in decides how far the email is scaled down. */
  readonly scale = signal(0.5);
  readonly thumbHeight = signal(400);

  @Input() set doc(value: string) {
    // Safe to trust: the frame is sandboxed and the document carries a policy against scripts.
    this.safeDoc = this.sanitizer.bypassSecurityTrustHtml(value ?? '');
  }

  ngAfterViewInit(): void {
    if (!this.thumb || typeof ResizeObserver === 'undefined') return;
    this.observer = new ResizeObserver(() => this.fit());
    this.observer.observe(this.host.nativeElement);
    this.fit();
  }

  ngOnDestroy(): void {
    this.observer?.disconnect();
  }

  private fit(): void {
    const el = this.host.nativeElement;
    const s = el.clientWidth / this.THUMB_WIDTH;
    if (s > 0) {
      this.scale.set(s);
      this.thumbHeight.set(Math.ceil(el.clientHeight / s));
    }
  }
}
