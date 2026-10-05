import { Component, Input, OnInit, inject, signal, computed, SecurityContext } from '@angular/core';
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
}

@Component({
  selector: 'crm-email-html-renderer',
  standalone: true,
  imports: [CommonModule],
  template: `
    <div class="email-renderer-container">
      <!-- Rich HTML / Plain Text Render Area -->
      <div class="email-html-body" [innerHTML]="renderedContent()"></div>

      <!-- Attachments Section (if present) -->
      <div class="email-attachments-section" *ngIf="parsedAttachments().length > 0">
        <div class="attachments-header">
          <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
            <path d="M21.44 11.05l-9.19 9.19a6 6 0 0 1-8.49-8.49l9.19-9.19a4 4 0 0 1 5.66 5.66l-9.2 9.19a2 2 0 0 1-2.83-2.83l8.49-8.48"></path>
          </svg>
          <span class="attachments-title">Attachments ({{ parsedAttachments().length }})</span>
        </div>

        <div class="attachments-grid">
          <div
            *ngFor="let att of parsedAttachments()"
            class="attachment-card"
            (click)="downloadAttachment(att)"
            [title]="'Download ' + att.name">
            <div class="attachment-icon-box" [ngClass]="getAttachmentTypeClass(att.mimeType)">
              <svg *ngIf="isImage(att.mimeType)" width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                <rect x="3" y="3" width="18" height="18" rx="2" ry="2"></rect>
                <circle cx="8.5" cy="8.5" r="1.5"></circle>
                <polyline points="21 15 16 10 5 21"></polyline>
              </svg>
              <svg *ngIf="isPdf(att.mimeType)" width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"></path>
                <polyline points="14 2 14 8 20 8"></polyline>
                <line x1="16" y1="13" x2="8" y2="13"></line>
                <line x1="16" y1="17" x2="8" y2="17"></line>
              </svg>
              <svg *ngIf="!isImage(att.mimeType) && !isPdf(att.mimeType)" width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                <path d="M13 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V9z"></path>
                <polyline points="13 2 13 9 20 9"></polyline>
              </svg>
            </div>
            <div class="attachment-info">
              <span class="attachment-name">{{ att.name }}</span>
              <span class="attachment-size">{{ formatSize(att.size) }}</span>
            </div>
            <button type="button" class="attachment-download-btn" [disabled]="downloadingId() === att.id" title="Download">
              <svg *ngIf="downloadingId() !== att.id" width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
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
    .email-renderer-container {
      font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif;
      font-size: 13.5px;
      line-height: 1.55;
      color: #1f2937;
      word-break: break-word;
      overflow-x: auto;
    }

    /* Email HTML Body Scoped Styles */
    .email-html-body {
      padding: 2px 0;
      color: inherit;
    }

    .email-html-body ::ng-deep img {
      max-width: 100%;
      height: auto;
      border-radius: 4px;
    }

    .email-html-body ::ng-deep a {
      color: #2563eb;
      text-decoration: underline;
    }

    .email-html-body ::ng-deep a:hover {
      color: #1d4ed8;
    }

    .email-html-body ::ng-deep table {
      max-width: 100% !important;
      border-collapse: collapse;
      margin: 8px 0;
    }

    .email-html-body ::ng-deep td,
    .email-html-body ::ng-deep th {
      padding: 4px 8px;
    }

    .email-html-body ::ng-deep blockquote {
      margin: 10px 0 10px 12px;
      padding-left: 12px;
      border-left: 3px solid #cbd5e1;
      color: #64748b;
    }

    .email-html-body ::ng-deep p {
      margin: 0 0 10px 0;
    }

    .email-html-body ::ng-deep p:last-child {
      margin-bottom: 0;
    }

    .email-html-body ::ng-deep ul,
    .email-html-body ::ng-deep ol {
      margin: 8px 0;
      padding-left: 24px;
    }

    .email-html-body ::ng-deep hr {
      border: 0;
      border-top: 1px solid #e2e8f0;
      margin: 14px 0;
    }

    /* Mention Tag Chips */
    .email-html-body ::ng-deep .mention-tag-link {
      display: inline-flex;
      align-items: center;
      gap: 2px;
      padding: 1px 6px;
      border-radius: 4px;
      font-size: 12px;
      font-weight: 600;
      text-decoration: none !important;
      line-height: 1.4;
    }

    .email-html-body ::ng-deep .mention-tag-link.mention-at {
      background: #eff6ff;
      color: #2563eb !important;
      border: 1px solid #bfdbfe;
    }

    .email-html-body ::ng-deep .mention-tag-link.mention-plus {
      background: #f0fdf4;
      color: #16a34a !important;
      border: 1px solid #bbf7d0;
    }

    /* Attachments Area */
    .email-attachments-section {
      margin-top: 14px;
      padding-top: 12px;
      border-top: 1px solid #f1f5f9;
    }

    .attachments-header {
      display: flex;
      align-items: center;
      gap: 6px;
      font-size: 11.5px;
      font-weight: 600;
      color: #64748b;
      margin-bottom: 8px;
    }

    .attachments-grid {
      display: grid;
      grid-template-columns: repeat(auto-fill, minmax(200px, 1fr));
      gap: 8px;
    }

    .attachment-card {
      display: flex;
      align-items: center;
      gap: 8px;
      padding: 6px 10px;
      background: #f8fafc;
      border: 1px solid #e2e8f0;
      border-radius: 6px;
      cursor: pointer;
      transition: all 0.15s ease;
      user-select: none;
    }

    .attachment-card:hover {
      background: #f1f5f9;
      border-color: #cbd5e1;
      transform: translateY(-1px);
      box-shadow: 0 2px 4px rgba(0,0,0,0.04);
    }

    .attachment-icon-box {
      width: 28px;
      height: 28px;
      border-radius: 4px;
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
      background: #dbeafe;
      color: #2563eb;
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
      font-size: 12px;
      font-weight: 500;
      color: #1e293b;
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
    }

    .attachment-size {
      font-size: 10px;
      color: #94a3b8;
    }

    .attachment-download-btn {
      background: none;
      border: none;
      color: #64748b;
      padding: 4px;
      border-radius: 4px;
      cursor: pointer;
      display: flex;
      align-items: center;
      justify-content: center;
    }

    .attachment-download-btn:hover {
      color: #2563eb;
      background: #e2e8f0;
    }

    .attachment-spinner {
      width: 12px;
      height: 12px;
      border: 2px solid #cbd5e1;
      border-top-color: #2563eb;
      border-radius: 50%;
      animation: spin 0.8s linear infinite;
    }

    @keyframes spin {
      100% { transform: rotate(360deg); }
    }
  `]
})
export class EmailHtmlRendererComponent {
  private sanitizer = inject(DomSanitizer);
  private api = inject(ApiClientService);
  private authService = inject(AuthService);
  private toast = inject(ToastService);

  @Input() htmlContent?: string;
  @Input() fallbackText?: string;
  @Input() attachmentMetadata?: string;
  @Input() gmailMessageId?: string;

  downloadingId = signal<string | null>(null);

  renderedContent = computed<SafeHtml>(() => {
    let content = this.htmlContent;
    if (!content || content.trim().length === 0) {
      content = this.fallbackText || '';
    }

    if (!content) return '';

    // If content does not contain HTML tags, format mentions and newlines
    if (!content.includes('<') && !content.includes('>')) {
      // Auto-link @email
      content = content.replace(/(?:^|\s)@([a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,})/gi, (m, email) => {
        return ` <a href="mailto:${email}" class="mention-tag-link mention-at">@${email}</a>`;
      });
      // Auto-link +email
      content = content.replace(/(?:^|\s)\+([a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,})/gi, (m, email) => {
        return ` <a href="mailto:${email}" class="mention-tag-link mention-plus">+${email}</a>`;
      });
      content = content.replace(/\n/g, '<br/>');
    }

    return this.sanitizer.bypassSecurityTrustHtml(content);
  });

  parsedAttachments = computed<EmailAttachmentItem[]>(() => {
    if (!this.attachmentMetadata) return [];
    try {
      const parsed = JSON.parse(this.attachmentMetadata);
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

    let token = this.authService.getCachedGoogleToken();
    if (!token) {
      try {
        token = await this.authService.getGmailAccessToken();
      } catch {
        // Continue without popup; backend will use stored token
      }
    }

    const url = `/communications/email/attachments/${this.gmailMessageId}/${att.id}${token ? `?accessToken=${encodeURIComponent(token)}` : ''}`;
    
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
        this.toast.error(err.error?.message || 'Failed to download attachment');
      }
    });
  }
}
