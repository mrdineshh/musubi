import { Component, EventEmitter, HostListener, Input, OnInit, Output, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { HttpErrorResponse } from '@angular/common/http';
import { CampaignApiService } from '../../../../core/services/api/campaign-api.service';
import { GoogleConnectionService } from '../../../../core/services/google-connection.service';
import { ToastService } from '../../../../core/services/toast.service';
import { CampaignEmail } from '../../models/campaign.model';
import { EmailFrameComponent } from '../../ui/email-frame.component';
import { AvatarComponent } from '../../ui/avatar.component';
import { buildPreviewDoc, fillMergeFields } from '../../ui/email-preview';

/** A saved email, shown as a recipient would see it (desktop or phone), with a way to send yourself a test. */
@Component({
  selector: 'crm-campaign-email-preview',
  standalone: true,
  imports: [CommonModule, EmailFrameComponent, AvatarComponent],
  styleUrls: ['../../ui/campaign-theme.css'],
  template: `
    <div class="overlay" (mousedown)="onBackdrop($event)">
      <div class="panel" role="dialog" aria-modal="true" [attr.aria-label]="'Preview of ' + email.name">
        <header class="head">
          <div class="who">
            <cmp-avatar [name]="email.senderName || ownerName" [size]="36" />
            <div class="who-text">
              <b class="subj">{{ subject }}</b>
              <span>From {{ email.senderName || ownerName }} · to <i>Asha Rao</i> (sample recipient)</span>
            </div>
          </div>
          <div class="right">
            <span class="cmp-chip" [class.cmp-chip--indigo]="email.contentType === 'HTML'">{{ email.contentType === 'HTML' ? 'HTML design' : 'Written' }}</span>
            <div class="seg" role="group" aria-label="Preview size">
              <button type="button" class="seg-btn" [class.on]="device() === 'desktop'" (click)="device.set('desktop')">Desktop</button>
              <button type="button" class="seg-btn" [class.on]="device() === 'mobile'" (click)="device.set('mobile')">Phone</button>
              <span class="seg-ink" [style.transform]="device() === 'mobile' ? 'translateX(100%)' : 'translateX(0)'"></span>
            </div>
            <button type="button" class="x" (click)="close.emit()" aria-label="Close">
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"><path d="M18 6 6 18M6 6l12 12"/></svg>
            </button>
          </div>
        </header>

        <div class="body"><cmp-email-frame [doc]="doc" [device]="device()"></cmp-email-frame></div>

        <footer class="foot" *ngIf="canTest">
          <button type="button" class="cmp-btn" (click)="sendTest()" [disabled]="testing() || google.needsAttention()"
                  [title]="google.needsAttention() ? 'Reconnect Google first' : 'Send this email to yourself'">
            <svg *ngIf="!testing()" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="m22 2-7 20-4-9-9-4z"/><path d="M22 2 11 13"/></svg>
            <svg *ngIf="testing()" class="spin" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round"><path d="M21 12a9 9 0 1 1-6.2-8.55"/></svg>
            {{ testing() ? 'Sending…' : 'Send me a test' }}
          </button>
          <span class="note" *ngIf="!testedTo()">Goes only to you, from your Gmail.</span>
          <span class="note note--ok" *ngIf="testedTo() as to">Sent to {{ to }}. Check your inbox (and Promotions).</span>
        </footer>
      </div>
    </div>
  `,
  styles: [`
    :host { display: contents; }
    .overlay { position: fixed; inset: 0; z-index: 1200; display: flex; align-items: center; justify-content: center; padding: 20px; background: rgba(10, 31, 19, 0.5); backdrop-filter: blur(5px); animation: cmpFade 0.25s both; }
    .panel { width: min(980px, 100%); height: min(860px, 100%); background: #fff; border-radius: 20px; box-shadow: 0 30px 80px -20px rgba(10, 31, 19, 0.6); display: flex; flex-direction: column; overflow: hidden; animation: cmpPop 0.4s var(--c-ease) both; }
    .head { display: flex; align-items: center; justify-content: space-between; gap: 12px; padding: 14px 20px; border-bottom: 1px solid var(--c-line-2); flex-wrap: wrap; }
    .who { display: flex; align-items: center; gap: 12px; min-width: 0; }
    .who-text { display: flex; flex-direction: column; min-width: 0; }
    .subj { font-size: 15px; letter-spacing: -0.01em; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
    .who-text span { font-size: 12px; color: var(--c-muted); }
    .who-text i { font-style: normal; font-weight: 600; color: var(--c-ink-2); }
    .right { display: flex; align-items: center; gap: 10px; }
    .seg { position: relative; display: inline-flex; padding: 3px; border-radius: 10px; background: #eef3ef; }
    .seg-ink { position: absolute; top: 3px; bottom: 3px; left: 3px; width: calc(50% - 3px); border-radius: 8px; background: #fff; box-shadow: 0 2px 8px -2px rgba(15, 42, 27, 0.2); transition: transform 0.3s var(--c-ease); }
    .seg-btn { position: relative; z-index: 1; min-width: 78px; height: 28px; padding: 0 12px; border: 0; border-radius: 8px; background: transparent; color: var(--c-muted); font: inherit; font-size: 12px; font-weight: 700; cursor: pointer; transition: color 0.2s; }
    .seg-btn.on { color: var(--c-brand); }
    .x { width: 32px; height: 32px; border: 0; border-radius: 10px; background: transparent; color: var(--c-muted); cursor: pointer; display: inline-flex; align-items: center; justify-content: center; transition: background 0.15s, color 0.15s, transform 0.2s var(--c-ease); }
    .x:hover { background: var(--c-danger-soft); color: var(--c-danger); transform: rotate(90deg); }
    .body { flex: 1; min-height: 0; }
    .foot { display: flex; align-items: center; gap: 12px; padding: 12px 20px; border-top: 1px solid var(--c-line-2); }
    .note { font-size: 12px; color: var(--c-muted); }
    .note--ok { color: var(--c-send); font-weight: 600; animation: cmpFadeUp 0.3s both; }
    .spin { animation: cmpSpin 0.8s linear infinite; }
  `]
})
export class CampaignEmailPreviewComponent implements OnInit {
  private api = inject(CampaignApiService);
  private toast = inject(ToastService);
  readonly google = inject(GoogleConnectionService);

  @Input({ required: true }) email!: CampaignEmail;
  @Input({ required: true }) campaignId!: string;
  @Input() ownerName = '';
  @Input() canTest = false;

  @Output() close = new EventEmitter<void>();

  readonly device = signal<'desktop' | 'mobile'>('desktop');
  readonly testing = signal(false);
  readonly testedTo = signal<string | null>(null);

  doc = '';
  subject = '';

  ngOnInit(): void {
    const sender = this.email.senderName || this.ownerName || 'Your name';
    this.doc = buildPreviewDoc(this.email.bodyHtml, this.email.contentType ?? 'RICH_TEXT', sender);
    this.subject = fillMergeFields(this.email.subject, sender);
    this.google.load();
  }

  sendTest(): void {
    if (this.testing()) return;
    this.testing.set(true);
    this.api.testEmail(this.campaignId, {
      name: this.email.name,
      subject: this.email.subject,
      senderUserId: this.email.senderId,
      bodyHtml: this.email.bodyHtml,
      contentType: this.email.contentType
    }).subscribe({
      next: res => {
        this.testing.set(false);
        this.testedTo.set(res.data.sentTo);
      },
      error: (err: HttpErrorResponse) => {
        this.testing.set(false);
        this.toast.error(err.error?.error?.message ?? 'Could not send the test');
      }
    });
  }

  onBackdrop(event: MouseEvent): void {
    if (event.target === event.currentTarget) this.close.emit();
  }

  @HostListener('document:keydown.escape')
  onEscape(): void {
    this.close.emit();
  }
}
