import { ChangeDetectionStrategy, Component, ElementRef, HostListener, OnInit, ViewChild, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { Router } from '@angular/router';
import { HttpErrorResponse } from '@angular/common/http';
import { BugApiService } from '../../../core/services/api/bug-api.service';
import { BugReportUiService } from '../../../core/services/bug-report-ui.service';
import { ToastService } from '../../../core/services/toast.service';

const ALLOWED = ['image/jpeg', 'image/png', 'image/webp', 'image/gif'];
const MAX_BYTES = 2 * 1024 * 1024;
const MAX_CHARS = 4000;

/** The "Report a bug" dialog: what went wrong, an optional screenshot, and the current page (added automatically). */
@Component({
  selector: 'crm-bug-report-modal',
  standalone: true,
  imports: [CommonModule],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="br-backdrop" (click)="close()" role="dialog" aria-modal="true" aria-labelledby="br-title">
      <div class="br-card" (click)="$event.stopPropagation()">
        <button type="button" class="br-x" (click)="close()" aria-label="Close" [disabled]="sending()">
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"><path d="M18 6 6 18M6 6l12 12"/></svg>
        </button>

        <div class="br-head">
          <span class="br-ico">
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round">
              <path d="m8 2 1.9 1.9M16 2l-1.9 1.9"/><path d="M9 7.1V6a3 3 0 1 1 6 0v1.1"/>
              <path d="M12 20a6 6 0 0 1-6-6v-3a4 4 0 0 1 4-4h4a4 4 0 0 1 4 4v3a6 6 0 0 1-6 6z"/>
              <path d="M12 20v-9M6.5 13H2M17.5 13H22M7 19l-2.5 2M17 19l2.5 2M6.5 8.5 4 7M17.5 8.5 20 7"/>
            </svg>
          </span>
          <div>
            <h2 id="br-title" class="br-title">Report a bug</h2>
            <p class="br-sub">Help us improve Econz CRM. Your current page is included automatically.</p>
          </div>
        </div>

        <label class="br-label" for="br-text">Describe the issue <i>*</i></label>
        <textarea #box id="br-text" class="br-text" rows="5" [maxLength]="maxChars" [value]="description()"
                  placeholder="What went wrong? What did you expect to happen? Include any steps to reproduce the issue…"
                  (input)="description.set($any($event.target).value)"></textarea>
        <div class="br-meta">
          <span class="br-page" [title]="page">Page: {{ page }}</span>
          <span class="br-count" [class.br-count--warn]="description().length > maxChars - 200">{{ description().length }}/{{ maxChars }}</span>
        </div>

        <label class="br-label">Screenshot <em>(optional)</em></label>
        <div *ngIf="!image()" class="br-drop" [class.br-drop--over]="dragging()" tabindex="0" role="button"
             (click)="file.click()" (keydown.enter)="file.click()"
             (dragover)="$event.preventDefault(); dragging.set(true)" (dragleave)="dragging.set(false)" (drop)="onDrop($event)">
          <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="3" width="18" height="18" rx="3"/><circle cx="9" cy="9" r="1.6"/><path d="m21 15-5-5L5 21"/></svg>
          <strong>Click to upload a screenshot</strong>
          <span>or drag it here, or paste it with Ctrl+V</span>
          <small>JPEG, PNG, WebP, GIF · max 2MB</small>
        </div>
        <input #file type="file" accept="image/jpeg,image/png,image/webp,image/gif" hidden (change)="onPick($any($event.target))" />

        <div *ngIf="image() as img" class="br-preview">
          <img [src]="img.dataUrl" alt="Screenshot preview" />
          <div class="br-preview-info">
            <strong>{{ img.name }}</strong>
            <small>{{ sizeLabel(img.size) }}</small>
          </div>
          <button type="button" class="br-remove" (click)="image.set(null)" [disabled]="sending()">Remove</button>
        </div>

        <p class="br-error" *ngIf="error() as e" role="alert">{{ e }}</p>

        <div class="br-foot">
          <button type="button" class="br-btn" (click)="close()" [disabled]="sending()">Cancel</button>
          <button type="button" class="br-btn br-btn--primary" (click)="submit()" [disabled]="!canSubmit() || sending()">
            <svg *ngIf="!sending()" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="m22 2-7 20-4-9-9-4z"/><path d="M22 2 11 13"/></svg>
            <span *ngIf="sending()" class="br-spin"></span>
            {{ sending() ? 'Sending…' : 'Submit report' }}
          </button>
        </div>
      </div>
    </div>
  `,
  styles: [`
    .br-backdrop { position: fixed; inset: 0; z-index: 3000; display: flex; align-items: center; justify-content: center; padding: 20px;
      background: rgba(0, 25, 51, 0.42); backdrop-filter: blur(5px); animation: brFade 0.2s ease both; }
    .br-card { position: relative; width: 100%; max-width: 520px; max-height: calc(100vh - 40px); overflow-y: auto; background: #fff;
      border-radius: 24px; padding: 24px 26px 22px; box-shadow: 0 30px 80px -20px rgba(0, 32, 63, 0.55); animation: brPop 0.28s cubic-bezier(0.2, 0.8, 0.2, 1) both; }
    .br-x { position: absolute; top: 18px; right: 18px; width: 32px; height: 32px; border-radius: 50%; border: 1px solid #e3e6e9; background: #fff;
      color: #4a525b; display: inline-flex; align-items: center; justify-content: center; cursor: pointer; transition: background 0.15s, transform 0.2s; }
    .br-x:hover:not(:disabled) { background: #e4f0fa; transform: rotate(90deg); }
    .br-head { display: flex; gap: 14px; align-items: flex-start; padding-right: 40px; margin-bottom: 18px; }
    .br-ico { flex-shrink: 0; width: 44px; height: 44px; border-radius: 14px; display: inline-flex; align-items: center; justify-content: center;
      background: #ebf4fa; color: #104b7f; }
    .br-title { margin: 0; font-size: 20px; font-weight: 800; letter-spacing: -0.02em; color: #001f3e; }
    .br-sub { margin: 3px 0 0; font-size: 13px; color: #5c646e; line-height: 1.4; }
    .br-label { display: block; margin: 14px 0 7px; font-size: 11px; font-weight: 800; letter-spacing: 0.07em; text-transform: uppercase; color: #5c646e; }
    .br-label i { color: #d33; font-style: normal; }
    .br-label em { text-transform: none; letter-spacing: 0; font-weight: 500; font-style: normal; color: #7a828b; }
    .br-text { width: 100%; box-sizing: border-box; resize: vertical; min-height: 110px; padding: 13px 15px; border: 1px solid #dde1e5; border-radius: 14px;
      font: inherit; font-size: 14px; line-height: 1.5; color: #001f3e; background: #fff; transition: border-color 0.15s, box-shadow 0.15s; }
    .br-text:focus { outline: none; border-color: #1a6fa7; box-shadow: 0 0 0 4px rgba(26, 109, 165, 0.14); }
    .br-text::placeholder { color: #8a929b; }
    .br-meta { display: flex; justify-content: space-between; gap: 10px; margin-top: 6px; font-size: 11.5px; color: #7a828b; }
    .br-page { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
    .br-count--warn { color: #b45309; font-weight: 700; }
    .br-drop { display: flex; flex-direction: column; align-items: center; gap: 3px; padding: 22px 16px; border: 1.5px dashed #b8c2ce; border-radius: 16px;
      background: #eff7fb; color: #104b7f; cursor: pointer; text-align: center; transition: background 0.15s, border-color 0.15s, transform 0.15s; }
    .br-drop:hover, .br-drop--over, .br-drop:focus-visible { background: #ebf4fa; border-color: #1a6fa7; outline: none; }
    .br-drop--over { transform: scale(1.01); }
    .br-drop strong { font-size: 14px; color: #001f3e; margin-top: 4px; }
    .br-drop span { font-size: 12.5px; color: #5c646e; }
    .br-drop small { font-size: 11.5px; color: #7a828b; margin-top: 2px; }
    .br-preview { display: flex; align-items: center; gap: 12px; padding: 10px; border: 1px solid #dde1e5; border-radius: 14px; background: #f1f8fc; }
    .br-preview img { width: 72px; height: 56px; object-fit: cover; border-radius: 9px; border: 1px solid #e3e6e9; background: #fff; }
    .br-preview-info { flex: 1; min-width: 0; display: flex; flex-direction: column; }
    .br-preview-info strong { font-size: 13px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; color: #001f3e; }
    .br-preview-info small { color: #7a828b; font-size: 11.5px; }
    .br-remove { border: 0; background: transparent; color: #b91c1c; font: inherit; font-size: 12.5px; font-weight: 700; cursor: pointer; padding: 6px 8px; border-radius: 10px; }
    .br-remove:hover:not(:disabled) { background: #fef2f2; }
    .br-error { margin: 12px 0 0; padding: 9px 12px; border-radius: 10px; background: #fef2f2; color: #b91c1c; font-size: 13px; }
    .br-foot { display: flex; justify-content: flex-end; gap: 10px; margin-top: 20px; }
    .br-btn { display: inline-flex; align-items: center; justify-content: center; gap: 8px; min-width: 96px; height: 40px; padding: 0 20px; border-radius: 99px;
      border: 1px solid #dde1e5; background: #fff; color: #001f3e; font: inherit; font-size: 14px; font-weight: 700; cursor: pointer; transition: all 0.15s; }
    .br-btn:hover:not(:disabled) { background: #e4f0fa; }
    .br-btn--primary { border-color: transparent; background: linear-gradient(135deg, #104b7f, #165e94); color: #fff; box-shadow: 0 8px 18px -8px rgba(16, 75, 127, 0.8); }
    .br-btn--primary:hover:not(:disabled) { background: linear-gradient(135deg, #0b3a6b, #114e82); transform: translateY(-1px); }
    .br-btn:disabled { opacity: 0.5; cursor: not-allowed; }
    .br-spin { width: 14px; height: 14px; border-radius: 50%; border: 2px solid rgba(255, 255, 255, 0.4); border-top-color: #fff; animation: brSpin 0.7s linear infinite; }
    @keyframes brFade { from { opacity: 0; } }
    @keyframes brPop { from { opacity: 0; transform: translateY(14px) scale(0.97); } }
    @keyframes brSpin { to { transform: rotate(360deg); } }
    @media (prefers-reduced-motion: reduce) { .br-backdrop, .br-card, .br-spin { animation: none; } }
  `]
})
export class BugReportModalComponent implements OnInit {
  private api = inject(BugApiService);
  private ui = inject(BugReportUiService);
  private toast = inject(ToastService);
  private router = inject(Router);

  @ViewChild('box') box?: ElementRef<HTMLTextAreaElement>;

  readonly maxChars = MAX_CHARS;
  description = signal('');
  image = signal<{ dataUrl: string; name: string; size: number } | null>(null);
  dragging = signal(false);
  sending = signal(false);
  error = signal<string | null>(null);

  /** The page the user is on, taken when the dialog opens. */
  page = '';

  ngOnInit(): void {
    this.page = this.router.url.split('?')[0] || '/';
    setTimeout(() => this.box?.nativeElement.focus(), 60);
  }

  canSubmit(): boolean {
    return this.description().trim().length > 0;
  }

  close(): void {
    if (!this.sending()) this.ui.close();
  }

  @HostListener('document:keydown.escape')
  onEscape(): void {
    this.close();
  }

  @HostListener('document:paste', ['$event'])
  onPaste(e: ClipboardEvent): void {
    const item = Array.from(e.clipboardData?.items ?? []).find(i => i.kind === 'file' && i.type.startsWith('image/'));
    const file = item?.getAsFile();
    if (file) {
      e.preventDefault();
      this.read(file);
    }
  }

  onPick(input: HTMLInputElement): void {
    const file = input.files?.[0];
    input.value = '';
    if (file) this.read(file);
  }

  onDrop(e: DragEvent): void {
    e.preventDefault();
    this.dragging.set(false);
    const file = e.dataTransfer?.files?.[0];
    if (file) this.read(file);
  }

  private read(file: File): void {
    this.error.set(null);
    if (!ALLOWED.includes(file.type)) {
      this.error.set('The screenshot must be a JPEG, PNG, WebP or GIF image.');
      return;
    }
    if (file.size > MAX_BYTES) {
      this.error.set('The screenshot is too large. Please use an image up to 2MB.');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => this.image.set({ dataUrl: String(reader.result), name: file.name || 'screenshot', size: file.size });
    reader.onerror = () => this.error.set('The screenshot could not be read. Try another image.');
    reader.readAsDataURL(file);
  }

  sizeLabel(bytes: number): string {
    return bytes >= 1024 * 1024 ? (bytes / (1024 * 1024)).toFixed(1) + ' MB' : Math.max(1, Math.round(bytes / 1024)) + ' KB';
  }

  submit(): void {
    if (!this.canSubmit() || this.sending()) return;
    this.sending.set(true);
    this.error.set(null);
    this.api.report({
      description: this.description().trim(),
      pageUrl: this.page,
      screenshot: this.image()?.dataUrl ?? null
    }).subscribe({
      next: () => {
        this.sending.set(false);
        this.toast.success('Thanks! Your report was sent to the team.');
        this.ui.refreshCountIfManager();
        this.ui.close();
      },
      error: (err: HttpErrorResponse) => {
        this.sending.set(false);
        this.error.set(err.error?.error?.message ?? 'Could not send the report. Please try again.');
      }
    });
  }
}
