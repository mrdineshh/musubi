import { Directive, ElementRef, Input, OnChanges, OnDestroy, SimpleChanges, inject } from '@angular/core';

/**
 * Animates a number up to its value, e.g. <span [cmpCountUp]="1280"></span> or with a percentage
 * <span [cmpCountUp]="0.42" [cmpFormat]="'percent'">. A new value animates from the one on screen.
 * Falls back to showing the number straight away for people who ask for reduced motion.
 */
@Directive({ selector: '[cmpCountUp]', standalone: true })
export class CountUpDirective implements OnChanges, OnDestroy {
  @Input('cmpCountUp') value: number | null | undefined = 0;
  /** number: 1,280 | percent: 42.1% (the value is a fraction) | compact: 1.3k */
  @Input() cmpFormat: 'number' | 'percent' | 'compact' = 'number';
  @Input() cmpDuration = 900;
  /** Shown instead of a number when the value is null. */
  @Input() cmpEmpty = '—';

  private el = inject<ElementRef<HTMLElement>>(ElementRef);
  private frame = 0;
  private shown = 0;

  ngOnChanges(changes: SimpleChanges): void {
    if (!changes['value'] && !changes['cmpFormat']) return;
    const target = this.value;
    if (target === null || target === undefined) {
      this.cancel();
      this.el.nativeElement.textContent = this.cmpEmpty;
      this.shown = 0;
      return;
    }
    const reduce = typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (reduce || this.cmpDuration <= 0) {
      this.cancel();
      this.render(target);
      return;
    }
    this.animate(this.shown, target);
  }

  ngOnDestroy(): void {
    this.cancel();
  }

  private animate(from: number, to: number): void {
    this.cancel();
    const start = performance.now();
    const step = (now: number) => {
      const t = Math.min(1, (now - start) / this.cmpDuration);
      const eased = 1 - Math.pow(1 - t, 3);
      this.render(from + (to - from) * eased);
      if (t < 1) this.frame = requestAnimationFrame(step);
      else this.render(to);
    };
    this.frame = requestAnimationFrame(step);
  }

  private cancel(): void {
    if (this.frame) cancelAnimationFrame(this.frame);
    this.frame = 0;
  }

  private render(n: number): void {
    this.shown = n;
    let text: string;
    switch (this.cmpFormat) {
      case 'percent':
        text = (n * 100).toFixed(n * 100 >= 10 || n === 0 ? 0 : 1) + '%';
        break;
      case 'compact':
        text = n >= 1000 ? (n / 1000).toFixed(n >= 10000 ? 0 : 1) + 'k' : String(Math.round(n));
        break;
      default:
        text = Math.round(n).toLocaleString('en-IN');
    }
    this.el.nativeElement.textContent = text;
  }
}
