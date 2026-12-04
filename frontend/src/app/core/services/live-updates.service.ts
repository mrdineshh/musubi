import { DestroyRef, Injectable, inject } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { Observable, Subject, Subscription, filter, map, debounceTime, buffer } from 'rxjs';
import { ApiClientService, ApiResponse } from './api/api-client.service';
import { clearLocalCache } from './local-cache.interceptor';

export type LiveRecordType = 'COMPANY' | 'CONTACT' | 'DEAL' | 'CONTRACT' | 'CAMPAIGN'
  | 'USER' | 'ROLE' | 'TEAM' | 'BUG' | 'PROPERTY' | 'CATALOG' | 'TEMPLATE' | 'NOTIFICATION' | 'AUDIT';
/** RECORD: its own fields, owner, sharing. ACTIVITY: its timeline. RELATED: a record linked to it. */
export type LiveChangeKind = 'RECORD' | 'ACTIVITY' | 'RELATED';

export interface LiveChange {
  id: number;
  type: LiveRecordType | string;
  recordId: string;
  kind: LiveChangeKind | string;
}

interface FeedPage {
  cursor: number;
  changes: LiveChange[];
  overflow: boolean;
}

/** One poll's worth of news; `overflow` means "too much changed, reload whatever you show". */
export interface LiveBatch {
  changes: LiveChange[];
  overflow: boolean;
}

const POLL_MS = 6_000;
/** Settle time, so a burst of changes (one save writes several notes) causes one reload, not several. */
const SETTLE_MS = 400;

/**
 * Keeps open pages current while several people work at once: it polls the server's change feed every few seconds
 * (only while the tab is visible) and tells subscribed pages which records changed, so they reload just those.
 * Polling instead of a socket because the backend runs on Cloud Run with more than one instance.
 */
@Injectable({ providedIn: 'root' })
export class LiveUpdatesService {
  private api = inject(ApiClientService);

  /** Where the last poll ended; null until the first poll has told us where "now" is. */
  private cursor: number | null = null;
  /** Ids already handed out (the server repeats the last few seconds on purpose). */
  private seen = new Set<number>();
  private batches = new Subject<LiveBatch>();
  private timer?: ReturnType<typeof setInterval>;
  private inFlight?: Subscription;
  private polling = false;
  private onVisible = () => { if (document.visibilityState === 'visible') this.poll(); };

  /** Begin polling. Call once the user is signed in; safe to call again. */
  start(): void {
    if (this.timer) return;
    this.poll();
    this.timer = setInterval(() => this.poll(), POLL_MS);
    document.addEventListener('visibilitychange', this.onVisible);
  }

  stop(): void {
    if (this.timer) clearInterval(this.timer);
    this.timer = undefined;
    this.inFlight?.unsubscribe();
    this.inFlight = undefined;
    this.polling = false;
    document.removeEventListener('visibilitychange', this.onVisible);
    this.cursor = null;
    this.seen.clear();
  }

  /** Check right away (e.g. after the user saved something that changes other records). */
  pollNow(): void {
    this.poll();
  }

  private poll(): void {
    if (document.visibilityState !== 'visible' || this.polling) return;
    // The flag is set before subscribing: a response that arrives synchronously must still clear it.
    this.polling = true;
    const done = () => { this.polling = false; this.inFlight = undefined; };
    this.inFlight = this.api
      .get<ApiResponse<FeedPage>>('/changes', this.cursor !== null ? { after: this.cursor } : undefined)
      .subscribe({
        next: res => {
          done();
          const page = res.data;
          if (!page) return;
          const first = this.cursor === null;
          this.cursor = Math.max(this.cursor ?? 0, page.cursor || 0);
          if (first) return; // the first answer only tells us where "now" is
          const fresh = (page.changes || []).filter(c => !this.seen.has(c.id));
          fresh.forEach(c => this.seen.add(c.id));
          this.trimSeen();
          if (fresh.length > 0 || page.overflow) {
            // Someone changed something: drop the in-memory cache first, so the pages reloading now get fresh data.
            clearLocalCache();
            this.batches.next({ changes: fresh, overflow: !!page.overflow });
          }
        },
        error: () => done()
      });
    if (!this.polling) this.inFlight = undefined;
  }

  private trimSeen(): void {
    if (this.seen.size <= 2000) return;
    const keep = Array.from(this.seen).slice(-500);
    this.seen = new Set(keep);
  }

  /**
   * Changes that concern the given records, bundled per short burst. Emits on overflow too (with an empty list):
   * reload everything then.
   *
   * @param match which changes the caller cares about
   */
  watch(match: (c: LiveChange) => boolean): Observable<LiveBatch> {
    const relevant = this.batches.pipe(
      map(b => ({ changes: b.changes.filter(match), overflow: b.overflow })),
      filter(b => b.overflow || b.changes.length > 0)
    );
    return relevant.pipe(
      buffer(relevant.pipe(debounceTime(SETTLE_MS))),
      filter(list => list.length > 0),
      map(list => ({
        changes: list.flatMap(b => b.changes),
        overflow: list.some(b => b.overflow)
      }))
    );
  }

  /** Changes to one record (any kind). */
  watchRecord(type: LiveRecordType, recordId: () => string | null | undefined): Observable<LiveBatch> {
    return this.watch(c => c.type === type && !!recordId() && c.recordId === recordId());
  }

  /** Changes to any record of these types, e.g. for a list or board page. */
  watchTypes(...types: LiveRecordType[]): Observable<LiveBatch> {
    return this.watch(c => types.includes(c.type as LiveRecordType));
  }
}

/** Subscribe for the lifetime of a component. Call from an injection context (constructor or field initialiser). */
export function onLiveChanges(source: Observable<LiveBatch>, handler: (batch: LiveBatch) => void): void {
  const destroyRef = inject(DestroyRef);
  source.pipe(takeUntilDestroyed(destroyRef)).subscribe(handler);
}
