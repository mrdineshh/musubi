import { ChangeDetectionStrategy, Component, ElementRef, EventEmitter, Input, OnChanges, Output, ViewChild, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { SignatureValue } from '../../../features/contracts/models/contract.model';

/**
 * Collects a signature: drawn with a finger, stylus or mouse, or typed. Emits null until there is something to sign
 * with. A drawn signature leaves as a PNG; a typed one as the name.
 */
@Component({
  selector: 'crm-signature-pad',
  standalone: true,
  imports: [CommonModule, FormsModule],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="sp">
      <div class="sp-tabs" role="tablist">
        <button type="button" role="tab" class="sp-tab" [class.on]="mode() === 'DRAWN'" (click)="setMode('DRAWN')" id="sig-tab-draw">Draw</button>
        <button type="button" role="tab" class="sp-tab" [class.on]="mode() === 'TYPED'" (click)="setMode('TYPED')" id="sig-tab-type">Type</button>
      </div>

      <div class="sp-draw" [hidden]="mode() !== 'DRAWN'">
        <canvas #canvas width="640" height="200" class="sp-canvas" aria-label="Signature area"
                (pointerdown)="down($event)" (pointermove)="move($event)" (pointerup)="up($event)" (pointerleave)="up($event)" (pointercancel)="up($event)"></canvas>
        <div class="sp-hint">{{ hasInk() ? '' : 'Sign here with your finger, stylus or mouse' }}</div>
        <button type="button" class="sp-clear" (click)="clear()" [disabled]="!hasInk()" id="sig-clear">Clear</button>
      </div>

      <div class="sp-type" *ngIf="mode() === 'TYPED'">
        <input class="sp-input" [(ngModel)]="typed" (ngModelChange)="emitTyped()" placeholder="Type your full name" maxlength="120" aria-label="Type your full name" id="sig-typed" />
        <div class="sp-preview" [class.empty]="!typed.trim()">{{ typed.trim() || 'Your signature' }}</div>
      </div>
    </div>
  `,
  styles: [`
    .sp { display: flex; flex-direction: column; gap: 8px; }
    .sp-tabs { display: inline-flex; border: 1px solid #d8dee6; border-radius: 9px; overflow: hidden; align-self: flex-start; }
    .sp-tab { border: 0; background: #fff; padding: 6px 16px; font: inherit; font-weight: 700; font-size: 12.5px; color: #475569; cursor: pointer; }
    .sp-tab.on { background: #eef6fb; color: #104b7f; }
    .sp-draw { position: relative; }
    .sp-canvas { width: 100%; height: 150px; display: block; background: #fff; border: 1px dashed #94a3b8; border-radius: 10px; touch-action: none; cursor: crosshair; }
    .sp-hint { position: absolute; inset: 0; display: grid; place-items: center; pointer-events: none; color: #94a3b8; font-size: 13px; }
    .sp-clear { position: absolute; right: 8px; bottom: 8px; border: 1px solid #d8dee6; background: #fff; border-radius: 9px; padding: 3px 10px; font: inherit; font-size: 12px; cursor: pointer; }
    .sp-clear:disabled { opacity: .5; cursor: default; }
    .sp-input { width: 100%; box-sizing: border-box; height: 38px; padding: 0 12px; border: 1px solid #d8dee6; border-radius: 9px; font: inherit; }
    .sp-preview { margin-top: 8px; min-height: 64px; display: grid; place-items: center; border: 1px dashed #94a3b8; border-radius: 10px; background: #fff;
      font-family: 'Brush Script MT', 'Segoe Script', 'Snell Roundhand', cursive; font-size: 34px; color: #0a2342; padding: 4px 12px; }
    .sp-preview.empty { color: #cbd5e1; }
  `]
})
export class SignaturePadComponent implements OnChanges {
  /** Pre-fills the typed name. */
  @Input() defaultName = '';
  @Output() changed = new EventEmitter<SignatureValue | null>();

  @ViewChild('canvas') canvasRef?: ElementRef<HTMLCanvasElement>;

  readonly mode = signal<'DRAWN' | 'TYPED'>('DRAWN');
  readonly hasInk = signal(false);
  typed = '';
  private drawing = false;
  private last: { x: number; y: number } | null = null;

  ngOnChanges(): void {
    if (!this.typed && this.defaultName) this.typed = this.defaultName;
  }

  setMode(m: 'DRAWN' | 'TYPED'): void {
    this.mode.set(m);
    if (m === 'TYPED') this.emitTyped();
    else this.emitDrawn();
  }

  // ─── Drawing ───────────────────────────────────────────────────────────────

  private point(e: PointerEvent): { x: number; y: number } {
    const c = this.canvasRef!.nativeElement;
    const r = c.getBoundingClientRect();
    return { x: ((e.clientX - r.left) / r.width) * c.width, y: ((e.clientY - r.top) / r.height) * c.height };
  }

  down(e: PointerEvent): void {
    const c = this.canvasRef?.nativeElement;
    if (!c) return;
    e.preventDefault();
    c.setPointerCapture?.(e.pointerId);
    this.drawing = true;
    this.last = this.point(e);
    this.dot(this.last);
  }

  move(e: PointerEvent): void {
    if (!this.drawing || !this.last) return;
    e.preventDefault();
    const p = this.point(e);
    const ctx = this.canvasRef!.nativeElement.getContext('2d')!;
    ctx.strokeStyle = '#0a2342';
    ctx.lineWidth = 3;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.beginPath();
    ctx.moveTo(this.last.x, this.last.y);
    ctx.lineTo(p.x, p.y);
    ctx.stroke();
    this.last = p;
  }

  up(_e: PointerEvent): void {
    if (!this.drawing) return;
    this.drawing = false;
    this.last = null;
    this.hasInk.set(true);
    this.emitDrawn();
  }

  private dot(p: { x: number; y: number }): void {
    const ctx = this.canvasRef!.nativeElement.getContext('2d')!;
    ctx.fillStyle = '#0a2342';
    ctx.beginPath();
    ctx.arc(p.x, p.y, 1.6, 0, Math.PI * 2);
    ctx.fill();
  }

  clear(): void {
    const c = this.canvasRef?.nativeElement;
    if (!c) return;
    c.getContext('2d')!.clearRect(0, 0, c.width, c.height);
    this.hasInk.set(false);
    this.changed.emit(null);
  }

  // ─── Output ────────────────────────────────────────────────────────────────

  private emitDrawn(): void {
    const c = this.canvasRef?.nativeElement;
    if (!c || !this.hasInk()) { this.changed.emit(null); return; }
    this.changed.emit({ type: 'DRAWN', typedName: this.typed.trim() || this.defaultName || null, pngBase64: c.toDataURL('image/png') });
  }

  emitTyped(): void {
    const name = this.typed.trim();
    this.changed.emit(name.length >= 2 ? { type: 'TYPED', typedName: name, pngBase64: null } : null);
  }
}
