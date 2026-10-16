import { AfterViewChecked, Directive, ElementRef, NgZone, OnDestroy } from '@angular/core';

/**
 * Animates the numbers inside an element from 0 to their final value whenever the rendered text changes
 * (first render, new data, date-range change). Formatting - currency symbols, suffixes, decimals and the
 * Indian/US digit grouping the pipes produced - is preserved, and the element always ends on the exact text
 * Angular rendered. It animates the text node in place, so Angular's own bindings keep working.
 *
 * Usage: <h2 class="kpi-value" crmCountUp>{{ value | crmNumber }}</h2>
 */
@Directive({ selector: '[crmCountUp]', standalone: true })
export class CountUpDirective implements AfterViewChecked, OnDestroy {
  private static readonly NUMBER = /\d[\d,]*(?:\.\d+)?/g;
  private static readonly DURATION_MS = 900;

  private lastFinal = '';
  private lastWritten: string | null = null;
  private raf = 0;
  private reduceMotion = typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;

  constructor(private el: ElementRef<HTMLElement>, private zone: NgZone) {}

  ngAfterViewChecked(): void {
    const node = this.textNode();
    if (!node) return;
    const text = node.nodeValue ?? '';
    // Ignore our own intermediate frames.
    if (this.lastWritten !== null && text === this.lastWritten) return;
    if (text === this.lastFinal) return;

    // Angular wrote a new final value (possibly mid-animation): restart from it.
    cancelAnimationFrame(this.raf);
    this.lastWritten = null;
    this.lastFinal = text;
    if (this.reduceMotion) return;

    const matches = text.match(CountUpDirective.NUMBER);
    if (!matches || matches.every(m => parseFloat(m.replace(/,/g, '')) === 0)) return;
    this.zone.runOutsideAngular(() => this.animate(node, text));
  }

  ngOnDestroy(): void {
    cancelAnimationFrame(this.raf);
  }

  private textNode(): Text | null {
    for (const n of Array.from(this.el.nativeElement.childNodes)) {
      if (n.nodeType === Node.TEXT_NODE && (n.nodeValue ?? '').trim()) return n as Text;
    }
    return null;
  }

  private animate(node: Text, finalText: string): void {
    const start = performance.now();
    const ease = (t: number) => 1 - Math.pow(1 - t, 4);
    const step = (now: number) => {
      // Angular replaced the text meanwhile -> stop, it owns the value.
      if (this.lastWritten !== null && node.nodeValue !== this.lastWritten) return;
      const p = Math.min(1, (now - start) / CountUpDirective.DURATION_MS);
      if (p >= 1) {
        node.nodeValue = finalText;
        this.lastWritten = null;
        return;
      }
      const next = finalText.replace(CountUpDirective.NUMBER, m => this.format(m, ease(p)));
      node.nodeValue = next;
      this.lastWritten = next;
      this.raf = requestAnimationFrame(step);
    };
    this.raf = requestAnimationFrame(step);
  }

  /** Format `progress * target` the same way `target` was formatted (decimals, grouping style). */
  private format(original: string, progress: number): string {
    const target = parseFloat(original.replace(/,/g, ''));
    const decimals = original.includes('.') ? original.split('.')[1].length : 0;
    const value = target * progress;
    if (!original.includes(',')) return value.toFixed(decimals);
    const indian = /^\d{1,2}(,\d{2})+,\d{3}(\.\d+)?$/.test(original);
    return value.toLocaleString(indian ? 'en-IN' : 'en-US', {
      minimumFractionDigits: decimals,
      maximumFractionDigits: decimals,
    });
  }
}
