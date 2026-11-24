import {
  Component,
  Input,
  OnInit,
  OnChanges,
  OnDestroy,
  AfterViewInit,
  SimpleChanges,
  ElementRef,
  inject,
  signal,
  computed
} from '@angular/core';
import { CommonModule } from '@angular/common';
import { DomSanitizer, SafeHtml } from '@angular/platform-browser';
import { ApiClientService } from '../../../core/services/api/api-client.service';
import { AuthService } from '../../../core/auth/auth.service';
import { ToastService } from '../../../core/services/toast.service';

export interface EmailAttachmentItem {
  id: string;
  name: string;
  mimeType: string;
  size: number;
  contentId?: string;
}

@Component({
  selector: 'crm-email-html-renderer',
  standalone: true,
  imports: [CommonModule],
  template: `
    <div class="email-renderer-container">
      <!-- Rich HTML / Plain Text Render Area -->
      <div class="email-html-body" [innerHTML]="renderedContent()" (click)="onBodyClick($event)"></div>

      <!-- Attachments Section (if present) -->
      <div class="email-attachments-section" *ngIf="parsedAttachments().length > 0">
        <div class="attachments-header">
          <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
            <path d="M21.44 11.05l-9.19 9.19a6 6 0 0 1-8.49-8.49l9.19-9.19a4 4 0 0 1 5.66 5.66l-9.2 9.19a2 2 0 0 1-2.83-2.83l8.49-8.48"></path>
          </svg>
          <span class="attachments-title">{{ parsedAttachments().length }} {{ parsedAttachments().length === 1 ? 'Attachment' : 'Attachments' }}</span>
        </div>

        <div class="attachments-grid">
          <div
            *ngFor="let att of parsedAttachments()"
            class="attachment-card"
            (click)="downloadAttachment(att)"
            [title]="'Download ' + att.name">
            <div class="attachment-icon-box" [ngClass]="getAttachmentTypeClass(att.mimeType)">
              <svg *ngIf="isImage(att.mimeType)" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                <rect x="3" y="3" width="18" height="18" rx="2" ry="2"></rect>
                <circle cx="8.5" cy="8.5" r="1.5"></circle>
                <polyline points="21 15 16 10 5 21"></polyline>
              </svg>
              <svg *ngIf="isPdf(att.mimeType)" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"></path>
                <polyline points="14 2 14 8 20 8"></polyline>
                <line x1="16" y1="13" x2="8" y2="13"></line>
                <line x1="16" y1="17" x2="8" y2="17"></line>
              </svg>
              <svg *ngIf="!isImage(att.mimeType) && !isPdf(att.mimeType)" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                <path d="M13 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V9z"></path>
                <polyline points="13 2 13 9 20 9"></polyline>
              </svg>
            </div>
            <div class="attachment-info">
              <span class="attachment-name">{{ att.name }}</span>
              <span class="attachment-size">{{ formatSize(att.size) }}</span>
            </div>
            <button type="button" class="attachment-download-btn" [disabled]="downloadingId() === att.id" title="Download">
              <svg *ngIf="downloadingId() !== att.id" width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"></path>
                <polyline points="7 10 12 15 17 10"></polyline>
                <line x1="12" y1="15" x2="12" y2="3"></line>
              </svg>
              <span *ngIf="downloadingId() === att.id" class="attachment-spinner"></span>
            </button>
          </div>
        </div>
      </div>
    </div>
  `,
  styles: [`
    /* Keep an email inside its own box: whatever its HTML positions (absolute, oversized, or classes borrowed from the
       app) is clipped here and cannot cover the rest of the CRM. */
    .email-html-body { position: relative; overflow-x: auto; overflow-y: hidden; max-width: 100%; contain: paint; isolation: isolate; scrollbar-width: thin; }
    /* A wide email (fixed-width layouts, big tables, long lines) scrolls sideways inside its own paper instead of being cut off. */
    .email-html-body::-webkit-scrollbar { height: 8px; }
    .email-html-body::-webkit-scrollbar-thumb { background: rgba(100, 116, 139, 0.55); border-radius: 8px; }
    .email-html-body::-webkit-scrollbar-track { background: transparent; }
    .email-renderer-container {
      font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif;
      font-size: 10px;
      line-height: 1.4;
      color: #14304f;
      word-break: break-word;
      overflow-x: auto;
    }

    /* Email HTML Body Scoped Styles */
    /* The white paper: roomy padding and rounded corners so the sender's content never touches or is cut by the edge
       (it sits flush against the dark card otherwise). Wins over the global rule in modern.css. */
    .email-html-body {
      padding: 4px 8px;
      margin: 0;
      border-radius: 10px;
      color: inherit;
    }

    .email-html-body ::ng-deep img {
      max-width: 100%;
      height: auto;
      display: inline-block;
      vertical-align: middle;
      border-radius: 4px;
      margin: 4px 0;
    }

    /* Signatures: a signature is a block with the logo and the contact table. It is scaled down to match the body text
       instead of towering over it: Gmail's own signature block, and any outermost table that carries an image. */
    .email-html-body ::ng-deep .gmail_signature,
    .email-html-body ::ng-deep [data-smartmail='gmail_signature'],
    .email-html-body ::ng-deep table:has(img):not(table table) { zoom: 0.68; }
    .email-html-body ::ng-deep .trim-dots { display: inline-block; margin: 2px 0; padding: 0 7px; height: 14px; line-height: 9px; border: 0; border-radius: 7px; background: #e8eaed; color: #444746; font-size: 10px; font-weight: 700; letter-spacing: 1px; cursor: pointer; }
    .email-html-body ::ng-deep .trim-dots:hover { background: #dadce0; }
    .email-html-body ::ng-deep .trimmed-quote[hidden] { display: none; }
    .email-html-body ::ng-deep table img { max-width: 120px; height: auto; }

    .email-html-body ::ng-deep a {
      color: var(--color-brand-primary, #104b7f);
      text-decoration: underline;
    }

    .email-html-body ::ng-deep a:hover {
      color: var(--color-brand-header, #0b3a6b);
    }

    .email-html-body ::ng-deep table {
      max-width: 100% !important;
      border-collapse: collapse;
      margin: 6px 0;
    }

    .email-html-body ::ng-deep td,
    .email-html-body ::ng-deep th {
      padding: 3px 6px;
      vertical-align: top;
    }

    .email-html-body ::ng-deep blockquote {
      margin: 6px 0 6px 6px;
      padding-left: 8px;
      border-left: 2px solid #cbd5e1;
      color: #64748b;
    }

    .email-html-body ::ng-deep p {
      margin: 0 0 6px 0;
    }

    .email-html-body ::ng-deep p:last-child {
      margin-bottom: 0;
    }

    .email-html-body ::ng-deep ul,
    .email-html-body ::ng-deep ol {
      margin: 6px 0;
      padding-left: 18px;
    }

    .email-html-body ::ng-deep hr {
      border: 0;
      border-top: 1px solid #e2e8f0;
      margin: 8px 0;
    }

    /* Mention Tag Chips */
    .email-html-body ::ng-deep .mention-tag-link {
      display: inline-flex;
      align-items: center;
      gap: 2px;
      padding: 1px 5px;
      border-radius: 4px;
      font-size: 10px;
      font-weight: 600;
      text-decoration: none !important;
      line-height: 1.35;
    }

    .email-html-body ::ng-deep .mention-tag-link.mention-at {
      background: var(--color-brand-mint, #e1e7ee);
      color: var(--color-brand-text, #062e57) !important;
      border: 1px solid var(--color-brand-border, #c7d2de);
    }

    .email-html-body ::ng-deep .mention-tag-link.mention-plus {
      background: #f0f7fb;
      color: #1a6ca4 !important;
      border: 1px solid #ddecf7;
    }

    /* Attachments Area */
    .email-attachments-section {
      margin-top: 2px;
      padding-top: 4px;
      border-top: 1px solid #f1f5f9;
    }

    .attachments-header {
      display: flex;
      align-items: center;
      gap: 4px;
      font-size: 9.5px;
      font-weight: 600;
      color: #64748b;
      margin-bottom: 4px;
    }

    .attachments-grid {
      display: flex;
      flex-wrap: wrap;
      gap: 5px;
    }

    .attachment-card {
      display: flex;
      align-items: center;
      gap: 5px;
      padding: 3px 6px;
      background: #f8fafc;
      border: 1px solid #e2e8f0;
      border-radius: 3px;
      cursor: pointer;
      transition: all 0.15s ease;
      user-select: none;
      max-width: 170px;
    }

    .attachment-card:hover {
      background: #f1f5f9;
      border-color: #cbd5e1;
      transform: translateY(-1px);
      box-shadow: 0 1px 3px rgba(0,0,0,0.04);
    }

    .attachment-icon-box {
      width: 18px;
      height: 18px;
      border-radius: 3px;
      display: flex;
      align-items: center;
      justify-content: center;
      flex-shrink: 0;
      background: #e2e8f0;
      color: #475569;
    }

    .attachment-icon--pdf {
      background: #fee2e2;
      color: #dc2626;
    }

    .attachment-icon--image {
      background: #e5f1f9;
      color: #14598e;
    }

    .attachment-icon--doc {
      background: #fef3c7;
      color: #d97706;
    }

    .attachment-info {
      flex: 1;
      min-width: 0;
      display: flex;
      flex-direction: column;
    }

    .attachment-name {
      font-size: 9.5px;
      font-weight: 500;
      color: #14304f;
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
    }

    .attachment-size {
      font-size: 8.5px;
      color: #94a3b8;
    }

    .attachment-download-btn {
      background: none;
      border: none;
      color: #64748b;
      padding: 2px;
      border-radius: 3px;
      cursor: pointer;
      display: flex;
      align-items: center;
      justify-content: center;
    }

    .attachment-download-btn:hover {
      color: var(--color-brand-primary, #104b7f);
      background: var(--bg-surface-hover, #f1f5f9);
    }

    .attachment-spinner {
      width: 10px;
      height: 10px;
      border: 2px solid #cbd5e1;
      border-top-color: var(--color-brand-primary, #104b7f);
      border-radius: 50%;
      animation: spin 0.8s linear infinite;
    }

    @keyframes spin {
      100% { transform: rotate(360deg); }
    }
  `]
})
export class EmailHtmlRendererComponent implements OnInit, OnChanges, AfterViewInit, OnDestroy {
  private sanitizer = inject(DomSanitizer);
  private api = inject(ApiClientService);
  private authService = inject(AuthService);
  private toast = inject(ToastService);
  private el = inject(ElementRef);

  @Input() htmlContent?: string;
  @Input() fallbackText?: string;
  @Input() attachmentMetadata?: string;
  @Input() gmailMessageId?: string;
  /** Hide the quoted earlier messages behind a "•••" button, like Gmail. */
  @Input() trimQuote = true;

  private _htmlContentSignal = signal<string>('');
  private _fallbackTextSignal = signal<string>('');
  private _attachmentMetadataSignal = signal<string>('');
  private _resolvedContentSignal = signal<string>('');

  downloadingId = signal<string | null>(null);

  // Cache for resolved Object URLs: (cid or attId) -> blobUrl
  private blobCache = new Map<string, string>();
  private activeFetches = new Set<string>();
  private errorHandlerBound = (event: Event) => this.onImageError(event);

  ngOnInit() {
    this.syncInputs();
  }

  ngAfterViewInit() {
    // Capture-phase error listener on container to catch failing images
    this.el.nativeElement.addEventListener('error', this.errorHandlerBound, true);
  }

  ngOnChanges(changes: SimpleChanges) {
    this.syncInputs();
  }

  ngOnDestroy() {
    this.el.nativeElement.removeEventListener('error', this.errorHandlerBound, true);
    // Revoke object URLs to prevent memory leaks
    this.blobCache.forEach((url) => {
      if (url && url.startsWith('blob:')) {
        URL.revokeObjectURL(url);
      }
    });
    this.blobCache.clear();
  }

  private syncInputs() {
    this._htmlContentSignal.set(this.htmlContent || '');
    this._fallbackTextSignal.set(this.fallbackText || '');
    this._attachmentMetadataSignal.set(this.attachmentMetadata || '');
    this.resolveHtmlAndInlineImages();
  }

  private resolveHtmlAndInlineImages() {
    let content = this._htmlContentSignal();
    if (!content || content.trim().length === 0) {
      content = this._fallbackTextSignal() || '';
    }

    if (!content) {
      this._resolvedContentSignal.set('');
      return;
    }

    // Format plain text if no HTML tags
    if (!content.includes('<') && !content.includes('>')) {
      content = content.replace(/(?:^|\s)@([a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,})/gi, (m, email) => {
        return ` <span class="mention-tag-link mention-at">@${email}</span>`;
      });
      content = content.replace(/(?:^|\s)\+([a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,})/gi, (m, email) => {
        return ` <span class="mention-tag-link mention-plus">+${email}</span>`;
      });
      content = content.replace(/\n/g, '<br/>');
    }

    // Check for inline CID images and substitute with cached blob URLs or trigger fetch
    const attachments = this.parsedAttachments();
    if (attachments.length > 0 && this.gmailMessageId) {
      // 1. Substitute known CID references
      attachments.forEach((att) => {
        if (att.contentId) {
          const cidPattern = new RegExp(`cid:<${att.contentId}>|cid:${att.contentId}`, 'gi');
          if (cidPattern.test(content)) {
            const cached = this.blobCache.get(att.contentId) || this.blobCache.get(att.id);
            if (cached) {
              content = content.replace(cidPattern, cached);
            } else {
              this.fetchAndReplaceAttachment(att);
            }
          }
        }
      });

      // 2. Check for broken proxy attachment URLs or mail.google.com URLs matching attachments
      attachments.forEach((att) => {
        const cached = this.blobCache.get(att.id) || (att.contentId ? this.blobCache.get(att.contentId) : null);
        if (cached) {
          // Replace matching attachment proxy URLs
          const proxyPattern = new RegExp(`/api/v1/communications/email/attachments/[^/]+/${att.id}`, 'g');
          content = content.replace(proxyPattern, cached);
        }
      });
    }

    this._resolvedContentSignal.set(content);
  }

  private async fetchAndReplaceAttachment(att: EmailAttachmentItem) {
    if (!this.gmailMessageId || !att.id || this.activeFetches.has(att.id)) return;

    this.activeFetches.add(att.id);

    try {
      const url = `/communications/email/attachments/${this.gmailMessageId}/${att.id}`;

      this.api.getBlob(url).subscribe({
        next: (blob) => {
          this.activeFetches.delete(att.id);
          const objectUrl = URL.createObjectURL(blob);
          this.blobCache.set(att.id, objectUrl);
          if (att.contentId) {
            this.blobCache.set(att.contentId, objectUrl);
          }
          // Re-trigger resolution with newly cached blob
          this.resolveHtmlAndInlineImages();
        },
        error: () => {
          this.activeFetches.delete(att.id);
        }
      });
    } catch {
      this.activeFetches.delete(att.id);
    }
  }

  private onImageError(event: Event) {
    const target = event.target as HTMLElement;
    if (!target || target.tagName !== 'IMG') return;

    const img = target as HTMLImageElement;
    if (img.dataset['fixAttempted'] === 'true') return;
    img.dataset['fixAttempted'] = 'true';

    const src = img.getAttribute('src') || '';
    const alt = img.getAttribute('alt') || '';
    const attachments = this.parsedAttachments().filter((a) => this.isImage(a.mimeType));

    if (attachments.length === 0 || !this.gmailMessageId) return;

    // Match attachment by contentId in src/alt, or by name/alt, or pick the first available
    let matchedAtt = attachments.find((a) => {
      if (a.contentId && (src.includes(a.contentId) || alt.includes(a.contentId))) return true;
      if (a.id && src.includes(a.id)) return true;
      if (a.name && (alt.includes(a.name) || a.name.includes(alt))) return true;
      return false;
    });

    if (!matchedAtt && attachments.length === 1) {
      matchedAtt = attachments[0];
    }

    if (matchedAtt) {
      const cached = this.blobCache.get(matchedAtt.id) || (matchedAtt.contentId ? this.blobCache.get(matchedAtt.contentId) : null);
      if (cached) {
        img.src = cached;
      } else {
        // Fetch on demand
        const url = `/communications/email/attachments/${this.gmailMessageId}/${matchedAtt.id}`;
        this.api.getBlob(url).subscribe({
          next: (blob) => {
            const objectUrl = URL.createObjectURL(blob);
            this.blobCache.set(matchedAtt!.id, objectUrl);
            if (matchedAtt!.contentId) {
              this.blobCache.set(matchedAtt!.contentId, objectUrl);
            }
            img.src = objectUrl;
          },
          error: () => {}
        });
      }
    }
  }

  renderedContent = computed<SafeHtml>(() => {
    const content = this._resolvedContentSignal() || this._htmlContentSignal() || this._fallbackTextSignal() || '';
    return this.sanitizer.bypassSecurityTrustHtml(this.trimQuoted(content));
  });

  /** Wraps the quoted history (and what follows it) in a hidden block with a "•••" button in front of it. */
  private trimQuoted(content: string): string {
    if (!this.trimQuote || !content || typeof DOMParser === 'undefined' || !/<[a-z][\s\S]*>/i.test(content)) return content;
    try {
      const doc = new DOMParser().parseFromString('<div id="r">' + content + '</div>', 'text/html');
      const root = doc.getElementById('r');
      const q = root?.querySelector('.gmail_quote, blockquote[type="cite"], #divRplyFwdMsg, #appendonsend, .moz-cite-prefix, blockquote');
      if (!root || !q || !q.parentElement) return content;
      const parent = q.parentElement;
      let start: Element = q;
      const prev = start.previousElementSibling;
      if (prev && prev.parentElement === parent && /wrote:\s*$/i.test((prev.textContent || '').trim()) && (prev.textContent || '').length < 300) start = prev;
      const moved: Node[] = [];
      for (let n: Node | null = start; n; n = n.nextSibling) moved.push(n);
      const hidden = doc.createElement('div');
      hidden.className = 'trimmed-quote';
      hidden.setAttribute('hidden', '');
      const movedText = moved.map(n => n.textContent || '').join('');
      const remaining = (root.textContent || '').length - movedText.length;
      const hasImgBefore = !!root.querySelector('img') && moved.every(n => !(n as Element).querySelector || !(n as Element).querySelector('img'));
      if (remaining < 2 && !hasImgBefore) return content;
      const btn = doc.createElement('button');
      btn.type = 'button'; btn.className = 'trim-dots'; btn.title = 'Show trimmed content'; btn.textContent = '•••';
      parent.insertBefore(btn, start);
      parent.insertBefore(hidden, start);
      moved.forEach(n => hidden.appendChild(n));
      return root.innerHTML;
    } catch { return content; }
  }

  onBodyClick(event: MouseEvent) {
    const btn = (event.target as HTMLElement).closest('.trim-dots');
    if (!btn) return;
    event.stopPropagation();
    const hidden = btn.nextElementSibling;
    if (hidden && hidden.classList.contains('trimmed-quote')) hidden.toggleAttribute('hidden');
  }

  parsedAttachments = computed<EmailAttachmentItem[]>(() => {
    const meta = this._attachmentMetadataSignal();
    if (!meta) return [];
    try {
      const parsed = JSON.parse(meta);
      if (Array.isArray(parsed)) {
        return parsed as EmailAttachmentItem[];
      }
    } catch {
      // Ignore JSON parse errors
    }
    return [];
  });

  isImage(mimeType?: string): boolean {
    return !!mimeType && mimeType.startsWith('image/');
  }

  isPdf(mimeType?: string): boolean {
    return !!mimeType && (mimeType.includes('pdf') || mimeType.includes('application/pdf'));
  }

  getAttachmentTypeClass(mimeType?: string): string {
    if (this.isPdf(mimeType)) return 'attachment-icon--pdf';
    if (this.isImage(mimeType)) return 'attachment-icon--image';
    return 'attachment-icon--doc';
  }

  formatSize(bytes?: number): string {
    if (!bytes || bytes <= 0) return '0 B';
    if (bytes < 1024) return `${bytes} B`;
    if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
    return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  }

  async downloadAttachment(att: EmailAttachmentItem) {
    if (!this.gmailMessageId || !att.id || this.downloadingId()) return;

    this.downloadingId.set(att.id);

    const url = `/communications/email/attachments/${this.gmailMessageId}/${att.id}`;

    // Trigger download via ApiClient blob fetch
    this.api.getBlob(url).subscribe({
      next: (blob) => {
        this.downloadingId.set(null);
        const downloadUrl = window.URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = downloadUrl;
        a.download = att.name || 'attachment';
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
        window.URL.revokeObjectURL(downloadUrl);
        this.toast.success(`Downloaded ${att.name}`);
      },
      error: (err) => {
        this.downloadingId.set(null);
        this.toast.error(err, 'Failed to download attachment');
      }
    });
  }
}
