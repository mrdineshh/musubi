import { Injectable, inject, signal } from '@angular/core';
import { BugApiService } from './api/bug-api.service';
import { RbacService } from '../auth/rbac.service';

/**
 * Shared state of bug reporting: whether the "Report a bug" dialog is open (any page can open it, the shell shows it)
 * and, for people who manage bugs, how many are still open (the badge on the sidebar entry).
 */
@Injectable({ providedIn: 'root' })
export class BugReportUiService {
  private api = inject(BugApiService);
  private rbac = inject(RbacService);

  readonly isOpen = signal(false);
  readonly openCount = signal(0);

  open(): void {
    this.isOpen.set(true);
  }

  close(): void {
    this.isOpen.set(false);
  }

  /** Only for people with bug.manage; silent on failure because it is just a badge. */
  refreshCount(): void {
    this.api.summary().subscribe({
      next: res => this.openCount.set(res.data.open),
      error: () => {}
    });
  }

  refreshCountIfManager(): void {
    if (this.rbac.can('bug.manage')) this.refreshCount();
  }
}
