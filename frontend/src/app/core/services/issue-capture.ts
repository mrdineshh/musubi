import { HttpClient, HttpErrorResponse, HttpInterceptorFn, HttpResponse } from '@angular/common/http';
import { ErrorHandler, Injectable, Injector, inject } from '@angular/core';
import { tap } from 'rxjs';
import { environment } from '../../../environments/environment';
import { AuthService } from '../auth/auth.service';
import { AppVersionService } from './app-version.service';

export type ClientIssueKind = 'CRASH' | 'REQUEST_FAILED' | 'SLOW_REQUEST' | 'OUTDATED_PAGE';

const ENDPOINT = '/client-issues';
const WINDOW_MS = 10 * 60_000;
const PER_WINDOW = 20;
const REPEAT_MS = 5 * 60_000;
const SLOW_MS = 15_000;
/** Work that is expected to take a while. */
const LONG_BY_NATURE = /\/(assistant|ai|sync|import|generate|preview|word|pdf|download|connect)(\/|-|\?|$)/;

/**
 * Tells the server about problems this browser runs into, so nobody has to report them: crashes, requests that never
 * got an answer and very slow ones. Only signed-in people report, nothing typed or shown on screen is sent (a click is
 * remembered as the element's id and classes, never its text), and a failure to report is ignored.
 */
@Injectable({ providedIn: 'root' })
export class ClientIssueService {
  private injector = inject(Injector);
  private clicks: string[] = [];
  private sent = new Map<string, number>();
  private windowStart = 0;
  private count = 0;
  /** True while the page is being closed or reloaded: requests cut off then are not failures. */
  leaving = false;

  start(): void {
    if (typeof document === 'undefined') return;
    document.addEventListener('click', e => this.remember(e.target), true);
    window.addEventListener('pagehide', () => (this.leaving = true));
    window.addEventListener('beforeunload', () => (this.leaving = true));
    window.addEventListener('pageshow', () => (this.leaving = false));
  }

  private remember(target: EventTarget | null): void {
    const el = (target as Element | null)?.closest?.('button, a, [role="button"], input, select, tr');
    if (!el) return;
    const safe = (v: string) => /^[A-Za-z_][A-Za-z_-]{0,60}$/.test(v);   // no digits: ids built from record ids are left out
    const classes = Array.from(el.classList).filter(c => safe(c) && !c.startsWith('ng-')).slice(0, 3);
    this.clicks.push(el.tagName.toLowerCase() + (safe(el.id) ? '#' + el.id : '') + classes.map(c => '.' + c).join(''));
    if (this.clicks.length > 8) this.clicks.shift();
  }

  report(kind: ClientIssueKind, message: string, stack?: string): void {
    try {
      if (!message || !this.injector.get(AuthService).user()) return;
      const now = Date.now();
      if (now - this.windowStart > WINDOW_MS) { this.windowStart = now; this.count = 0; }
      const key = kind + '|' + message;
      if (now - (this.sent.get(key) ?? 0) < REPEAT_MS || this.count >= PER_WINDOW) return;
      this.sent.set(key, now);
      this.count++;
      this.injector.get(HttpClient).post(environment.apiBaseUrl + ENDPOINT, {
        kind,
        message: message.slice(0, 600),
        stack: stack?.split('\n').slice(0, 12).join('\n'),
        page: window.location.pathname,
        clicks: this.clicks
      }).subscribe({ error: () => {} });
    } catch {
      // reporting a problem must never cause one
    }
  }
}

/** Every error nothing else caught: still logged to the console, and reported. */
@Injectable()
export class ReportingErrorHandler implements ErrorHandler {
  private issues = inject(ClientIssueService);
  private appVersion = inject(AppVersionService);

  handleError(error: unknown): void {
    console.error(error);
    if (error instanceof HttpErrorResponse) return;   // requests are looked at by the interceptor
    const e = ((error as { rejection?: unknown })?.rejection ?? error) as { name?: string; message?: string; stack?: string };
    if (e instanceof HttpErrorResponse) return;
    const message = `${e?.name || 'Error'}: ${e?.message || String(e)}`;
    const stack = e?.stack || '';
    if (/chrome-extension:|moz-extension:|ResizeObserver loop/.test(message + stack)) return;
    // after a new release an open tab can ask for a file that is gone
    const outdated = /dynamically imported module|ChunkLoadError|Importing a module script failed/i.test(message);
    if (outdated) this.appVersion.markOutdated();   // the user is asked to reload
    this.issues.report(outdated ? 'OUTDATED_PAGE' : 'CRASH',
      outdated ? 'A page file could not be loaded (usually an open tab after a new release)' : message, stack);
  }
}

/** Requests that got no answer from the application, and very slow ones. (Errors it answered with are seen by the server.) */
export const issueCaptureInterceptor: HttpInterceptorFn = (req, next) => {
  if (!req.url.includes('/api/') || req.url.includes(ENDPOINT)) return next(req);
  const issues = inject(ClientIssueService);
  const started = Date.now();
  const path = req.url.replace(/^.*\/api\/v\d+/, '').split('?')[0]
    .replace(/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/gi, '{id}')
    .replace(/\/[^/]*\d[^/]{11,}/g, '/{value}');
  const what = `${req.method} ${path}`;

  return next(req).pipe(tap({
    next: event => {
      const took = Date.now() - started;
      // a tab in the background is slowed by the browser itself
      if (event instanceof HttpResponse && took > SLOW_MS && !LONG_BY_NATURE.test(path) && document.visibilityState === 'visible') {
        issues.report('SLOW_REQUEST', `Slow in the browser: ${what}`, `Took ${Math.round(took / 1000)} seconds`);
      }
    },
    error: (err: unknown) => {
      if (!(err instanceof HttpErrorResponse) || issues.leaving || !navigator.onLine) return;
      if (err.status === 0 && document.visibilityState === 'visible') {
        issues.report('REQUEST_FAILED', `No answer from the server: ${what}`);
      } else if ([502, 503, 504].includes(err.status) && !(err.error as { error?: { code?: string } })?.error?.code) {
        issues.report('REQUEST_FAILED', `Server unavailable (${err.status}): ${what}`);
      }
    }
  }));
};
