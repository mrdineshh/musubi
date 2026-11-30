import { ChangeDetectionStrategy, Component, ElementRef, EventEmitter, Input, OnChanges, Output, ViewChild, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { SignatureValue } from '../../../features/contracts/models/contract.model';

/**
 * Collects a signature: drawn with a finger, stylus or mouse, typed, or uploaded as an image of the signer's own
 * signature. Emits null until there is something to sign with. A drawn or uploaded signature leaves as a PNG (an
 * uploaded image is cropped, its white background made transparent and scaled down here); a typed one as the name.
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
        <button type="button" role="tab" class="sp-tab" [class.on]="mode() === 'UPLOADED'" (click)="setMode('UPLOADED')" id="sig-tab-upload">Upload</button>
      </div>

      <div class="sp-draw" [hidden]="mode() !== 'DRAWN'">
        <canvas #canvas width="640" height="200" class="sp-canvas" aria-label="Signature area"
                (pointerdown)="down($event)" (pointermove)="move($event)" (pointerup)="up($event)" (pointerleave)="up($event)" (pointercancel)="up($event)"></canvas>
        <div class="sp-hint">{{ hasInk() ? '' : 'Sign here with your finger, stylus or mouse' }}</div>
        <button type="button" class="sp-clear" (click)="clear()" [disabled]="!hasInk()" id="sig-clear">Clear</button>
      </div>

      <div class="sp-upload" *ngIf="mode() === 'UPLOADED'">
        <label class="sp-drop" [class.has]="uploaded()" (dragover)="$event.preventDefault()" (drop)="dropped($event)" for="sig-file">
          <img *ngIf="uploaded() as src" [src]="src" alt="Your uploaded signature" class="sp-img" />
          <span *ngIf="!uploaded()" class="sp-drop-text"><strong>Choose an image of your signature</strong><small>PNG or JPG, up to 5 MB. A white background is removed.</small></span>
        </label>
        <input #file type="file" accept="image/png,image/jpeg" class="sp-file" (change)="picked($event)" id="sig-file" aria-label="Upload your signature image" />
        <div class="sp-upload-row" *ngIf="uploaded()">
          <span class="sp-ok">Signature image ready</span>
          <button type="button" class="sp-clear-inline" (click)="file.click()">Choose another</button>
          <button type="button" class="sp-clear-inline" (click)="clearUpload(file)">Remove</button>
        </div>
        <p class="sp-err" *ngIf="uploadError()" role="alert">{{ uploadError() }}</p>
      </div>

      <div class="sp-type" *ngIf="mode() === 'TYPED'">
        <input class="sp-input" [(ngModel)]="typed" (ngModelChange)="emitTyped()" placeholder="Type your full name" maxlength="120" aria-label="Type your full name" id="sig-typed" />
        <div class="sp-preview" [class.empty]="!typed.trim()">{{ typed.trim() || 'Your signature' }}</div>
      </div>
    </div>
  `,
  styles: [`
    .sp { display: flex; flex-direction: column; gap: 8px; }
    /* Where someone signs is always white with dark ink, in light and dark mode, in the CRM and on the customer's page: a signature
       is dark ink on paper, and the saved image has a transparent background. !important beats the dark theme's rules. */
    .sp-canvas, .sp-preview, .sp-drop, .sp-drop.has, .sp-input { background: var(--bg-surface) !important; color: var(--text-primary) !important; color-scheme: light; }
    .sp-canvas, .sp-preview, .sp-drop { border-color: var(--border-dark) !important; }
    .sp-input { border-color: var(--border-dark) !important; }
    .sp-hint { color: var(--text-muted) !important; }
    .sp-drop-text, .sp-drop-text small { color: var(--text-secondary) !important; }
    .sp-preview.empty { color: var(--brand-text) !important; }
    .sp-clear, .sp-clear-inline { background: var(--bg-surface) !important; color: var(--text-secondary) !important; border: 1px solid var(--border-dark) !important; }
    .sp-clear-inline:hover, .sp-clear:hover:not(:disabled) { background: var(--primary-50) !important; color: var(--text-primary) !important; }
    .sp-ok { color: var(--success) !important; }
    .sp-tabs { display: inline-flex; border: 1px solid var(--primary-200); border-radius: 9px; overflow: hidden; align-self: flex-start; }
    .sp-tab { border: 0; background: var(--bg-surface); padding: 6px 16px; font: inherit; font-weight: 700; font-size: 12.5px; color: var(--text-secondary); cursor: pointer; }
    .sp-tab.on { background: var(--primary-50); color: var(--brand-text); }
    .sp-draw { position: relative; }
    .sp-canvas { width: 100%; height: 150px; display: block; background: var(--bg-surface); border: 1px dashed var(--border-dark); border-radius: 10px; touch-action: none; cursor: crosshair; }
    .sp-hint { position: absolute; inset: 0; display: grid; place-items: center; pointer-events: none; color: var(--text-muted); font-size: 13px; }
    .sp-clear { position: absolute; right: 8px; bottom: 8px; border: 1px solid var(--primary-200); background: var(--bg-surface); border-radius: 9px; padding: 3px 10px; font: inherit; font-size: 12px; cursor: pointer; }
    .sp-clear:disabled { opacity: .5; cursor: default; }
    .sp-input { width: 100%; box-sizing: border-box; height: 38px; padding: 0 12px; border: 1px solid var(--primary-200); border-radius: 9px; font: inherit; }
    .sp-preview { margin-top: 8px; min-height: 64px; display: grid; place-items: center; border: 1px dashed var(--border-dark); border-radius: 10px; background: var(--bg-surface);
      /* the same italic serif the agreement and the signed PDF use, so what is seen here is what gets signed */
      font-family: 'Times New Roman', Times, serif; font-style: italic; font-size: 30px; color: var(--text-primary); padding: 4px 12px; }
    .sp-preview.empty { color: var(--brand-text); }
    .sp-drop { display: grid; place-items: center; min-height: 150px; border: 1px dashed var(--border-dark); border-radius: 10px; background: var(--bg-surface); cursor: pointer;
      padding: 12px; text-align: center; transition: border-color .15s, background .15s; box-sizing: border-box; }
    .sp-drop:hover { border-color: var(--primary); background: var(--bg-surface); }
    .sp-drop-text { display: flex; flex-direction: column; gap: 4px; color: var(--text-secondary); font-size: 13px; }
    .sp-drop-text small { color: var(--text-muted); font-size: 12px; }
    .sp-img { max-width: 100%; max-height: 130px; display: block; }
    .sp-file { position: absolute; width: 1px; height: 1px; opacity: 0; pointer-events: none; }
    .sp-upload-row { display: flex; align-items: center; gap: 10px; margin-top: 6px; font-size: 12.5px; }
    .sp-ok { color: var(--success); font-weight: 700; flex: 1; }
    .sp-clear-inline { border: 1px solid var(--primary-200); background: var(--bg-surface); border-radius: 9px; padding: 3px 10px; font: inherit; font-size: 12px; cursor: pointer; }
    .sp-err { margin: 6px 0 0; color: var(--danger); font-size: 12.5px; }
  `]
})
export class SignaturePadComponent implements OnChanges {
  /** Pre-fills the typed name. */
  @Input() defaultName = '';
  @Output() changed = new EventEmitter<SignatureValue | null>();

  @ViewChild('canvas') canvasRef?: ElementRef<HTMLCanvasElement>;

  readonly mode = signal<'DRAWN' | 'TYPED' | 'UPLOADED'>('DRAWN');
  /** The uploaded signature as a PNG data URL, ready to send. */
  readonly uploaded = signal<string | null>(null);
  readonly uploadError = signal('');
  readonly hasInk = signal(false);
  typed = '';
  private drawing = false;
  private last: { x: number; y: number } | null = null;

  ngOnChanges(): void {
    if (!this.typed && this.defaultName) this.typed = this.defaultName;
  }

  setMode(m: 'DRAWN' | 'TYPED' | 'UPLOADED'): void {
    this.mode.set(m);
    if (m === 'TYPED') this.emitTyped();
    else if (m === 'UPLOADED') this.emitUploaded();
    else this.emitDrawn();
  }

  // ─── Uploading ─────────────────────────────────────────────────────────────

  picked(e: Event): void {
    const input = e.target as HTMLInputElement;
    const file = input.files?.[0];
    if (file) this.load(file);
  }

  dropped(e: DragEvent): void {
    e.preventDefault();
    const file = e.dataTransfer?.files?.[0];
    if (file) this.load(file);
  }

  clearUpload(input: HTMLInputElement): void {
    input.value = '';
    this.uploaded.set(null);
    this.uploadError.set('');
    this.emitUploaded();
  }

  /** Reads the image, crops it to the signature, makes a white background transparent and keeps it small. */
  private load(file: File): void {
    this.uploadError.set('');
    if (!/^image\/(png|jpeg)$/.test(file.type)) { this.uploadFailed('Choose a PNG or JPG image.'); return; }
    if (file.size > 5 * 1024 * 1024) { this.uploadFailed('That image is larger than 5 MB.'); return; }
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(url);
      const png = SignaturePadComponent.toSignaturePng(img);
      if (!png) { this.uploadFailed('No signature could be found in that image. Use a clear image on a light background.'); return; }
      this.uploaded.set(png);
      this.emitUploaded();
    };
    img.onerror = () => { URL.revokeObjectURL(url); this.uploadFailed('That image could not be read.'); };
    img.src = url;
  }

  private uploadFailed(message: string): void {
    this.uploaded.set(null);
    this.uploadError.set(message);
    this.emitUploaded();
  }

  /** The paper (its brightest tone) becomes transparent, the image is cropped to what is left and scaled to fit 600 x 200. */
  static toSignaturePng(img: HTMLImageElement): string | null {
    const scale = Math.min(1, 1600 / Math.max(img.naturalWidth, img.naturalHeight));
    const w = Math.max(1, Math.round(img.naturalWidth * scale));
    const h = Math.max(1, Math.round(img.naturalHeight * scale));
    const work = document.createElement('canvas');
    work.width = w; work.height = h;
    const ctx = work.getContext('2d', { willReadFrequently: true });
    if (!ctx) return null;
    ctx.drawImage(img, 0, 0, w, h);
    const data = ctx.getImageData(0, 0, w, h);
    const px = data.data;
    // The paper is the brightest large area of the picture, white on a scan and grey on a photo: take its tone as the background.
    const hist = new Array<number>(256).fill(0);
    for (let i = 0; i < px.length; i += 4) hist[Math.min(px[i], px[i + 1], px[i + 2])]++;
    let seen = 0, paper = 255;
    for (let v = 255; v >= 0; v--) { seen += hist[v]; if (seen >= (px.length / 4) * 0.15) { paper = v; break; } }
    paper = Math.max(paper, 120);
    let minX = w, minY = h, maxX = -1, maxY = -1;
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const i = (y * w + x) * 4;
        const diff = paper - Math.min(px[i], px[i + 1], px[i + 2]);
        if (diff < 30) px[i + 3] = 0;                                                  // paper
        else if (diff < 75) px[i + 3] = Math.round(px[i + 3] * (diff - 30) / 45);      // soften the edge of the strokes
        if (px[i + 3] > 24) { if (x < minX) minX = x; if (x > maxX) maxX = x; if (y < minY) minY = y; if (y > maxY) maxY = y; }
      }
    }
    if (maxX < 0) return null;
    ctx.putImageData(data, 0, 0);
    const pad = 6;
    minX = Math.max(0, minX - pad); minY = Math.max(0, minY - pad);
    maxX = Math.min(w - 1, maxX + pad); maxY = Math.min(h - 1, maxY + pad);
    const cw = maxX - minX + 1, ch = maxY - minY + 1;
    const fit = Math.min(1, 600 / cw, 200 / ch);
    const out = document.createElement('canvas');
    out.width = Math.max(1, Math.round(cw * fit)); out.height = Math.max(1, Math.round(ch * fit));
    out.getContext('2d')!.drawImage(work, minX, minY, cw, ch, 0, 0, out.width, out.height);
    return out.toDataURL('image/png');
  }

  private emitUploaded(): void {
    const png = this.uploaded();
    this.changed.emit(png ? { type: 'UPLOADED', typedName: this.typed.trim() || this.defaultName || null, pngBase64: png } : null);
  }

  // ─── Drawing ───────────────────────────────────────────────────────────────

  private point(e: PointerEvent): { x: number; y: number } {
    const c = this.canvasRef!.nativeElement;
    const r = c.getBoundingClientRect();
    return { x: ((e.clientX - r.left) / r.width) * c.width, y: ((e.clientY - r.top) / r.height) * c.height };
  }

  /** Canvas pixels per CSS pixel. */
  private readonly density = 2;

  /**
   * Gives the canvas the same shape as the box it is shown in. Without this the drawing surface is stretched to the box on
   * screen but saved at its own shape, so the signature in the document looks squeezed compared with what was drawn.
   */
  private matchScreenSize(c: HTMLCanvasElement): void {
    const w = Math.round(c.clientWidth * this.density), h = Math.round(c.clientHeight * this.density);
    if (w > 0 && h > 0 && (c.width !== w || c.height !== h)) { c.width = w; c.height = h; }
  }

  /** The strokes only (the empty space around them cut away), in the same proportions, no larger than 600 x 200. */
  private inkPng(c: HTMLCanvasElement): string {
    const data = c.getContext('2d')!.getImageData(0, 0, c.width, c.height).data;
    let minX = c.width, minY = c.height, maxX = -1, maxY = -1;
    for (let y = 0; y < c.height; y++) {
      for (let x = 0; x < c.width; x++) {
        if (data[(y * c.width + x) * 4 + 3] > 24) { if (x < minX) minX = x; if (x > maxX) maxX = x; if (y < minY) minY = y; if (y > maxY) maxY = y; }
      }
    }
    if (maxX < 0) return c.toDataURL('image/png');
    const pad = 4 * this.density;
    minX = Math.max(0, minX - pad); minY = Math.max(0, minY - pad);
    maxX = Math.min(c.width - 1, maxX + pad); maxY = Math.min(c.height - 1, maxY + pad);
    const cw = maxX - minX + 1, ch = maxY - minY + 1;
    const fit = Math.min(1, 600 / cw, 200 / ch);
    const out = document.createElement('canvas');
    out.width = Math.max(1, Math.round(cw * fit)); out.height = Math.max(1, Math.round(ch * fit));
    out.getContext('2d')!.drawImage(c, minX, minY, cw, ch, 0, 0, out.width, out.height);
    return out.toDataURL('image/png');
  }

  down(e: PointerEvent): void {
    const c = this.canvasRef?.nativeElement;
    if (!c) return;
    e.preventDefault();
    c.setPointerCapture?.(e.pointerId);
    if (!this.hasInk()) this.matchScreenSize(c);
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
    ctx.lineWidth = 2.2 * this.density;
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
    ctx.arc(p.x, p.y, 1.1 * this.density, 0, Math.PI * 2);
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
    this.changed.emit({ type: 'DRAWN', typedName: this.typed.trim() || this.defaultName || null, pngBase64: this.inkPng(c) });
  }

  emitTyped(): void {
    const name = this.typed.trim();
    this.changed.emit(name.length >= 2 ? { type: 'TYPED', typedName: name, pngBase64: null } : null);
  }
}
