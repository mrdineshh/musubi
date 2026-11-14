import { Injectable, inject } from '@angular/core';
import { DOCUMENT } from '@angular/common';
import { ToastService } from './toast.service';

/**
 * Stops `mailto:` links from launching the computer's default mail program (Outlook on most
 * Windows machines). Such links appear in received email bodies ("<x@y> wrote:", signatures),
 * pasted rich text and older markup; a stray click on one opened Outlook in the middle of CRM
 * work. Emails are sent from the CRM itself, so a click on an address copies it instead.
 */
@Injectable({ providedIn: 'root' })
export class MailtoGuardService {
  private document = inject(DOCUMENT);
  private toast = inject(ToastService);
  private started = false;

  start(): void {
    if (this.started) return;
    this.started = true;
    // Capture phase, so the guard runs before any handler deeper in the page can trigger navigation.
    this.document.addEventListener('click', this.onClick, true);
    this.document.addEventListener('auxclick', this.onClick, true);
  }

  private onClick = (event: MouseEvent): void => {
    const target = event.target as Element | null;
    const link = target?.closest?.('a[href]') as HTMLAnchorElement | null;
    if (!link) return;
    const href = (link.getAttribute('href') || '').trim();
    if (!/^mailto:/i.test(href)) return;

    event.preventDefault();
    const address = decodeURIComponent(href.replace(/^mailto:/i, '').split('?')[0] || '').trim();
    if (!address) return;
    this.copy(address);
  };

  private copy(address: string): void {
    const done = () => this.toast.success(`Copied ${address}`);
    try {
      if (navigator.clipboard?.writeText) {
        navigator.clipboard.writeText(address).then(done, () => this.toast.info(address));
        return;
      }
    } catch {
      /* fall through */
    }
    this.toast.info(address);
  }
}
