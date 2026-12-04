import { HttpEvent, HttpInterceptorFn, HttpResponse } from '@angular/common/http';
import { Observable, of, tap } from 'rxjs';

/**
 * An in-memory cache in the browser, so going back to a page already seen does not wait for the server again.
 *
 * Kept safe and current by:
 *  - memory only: nothing is written to disk, and everything is dropped on sign-out;
 *  - everything is dropped as soon as this browser changes anything (any POST, PUT, PATCH or DELETE);
 *  - everything is dropped as soon as the live-updates feed reports a change by anyone ({@link LiveUpdatesService}),
 *    before the open page is told to reload;
 *  - a short life: 60 seconds for reference lists, 3 minutes for records;
 *  - only listed addresses are cached. Campaigns (their figures change from background sending), mail, calendar,
 *    notifications, permissions, the signed-in person's own profile, audit logs and bugs are never cached.
 */
const ID = '[0-9a-fA-F-]{36}';
const REFERENCE_LIFE_MS = 60_000;
const RECORD_LIFE_MS = 180_000;

const REFERENCE: RegExp[] = [
  /\/api\/v1\/users$/, /\/api\/v1\/users\/(assignable|campaign-senders|contract-owners)$/,
  /\/api\/v1\/teams$/,
  /\/api\/v1\/properties$/, /\/api\/v1\/admin\/properties$/,
  /\/api\/v1\/associations\/types$/,
  /\/api\/v1\/contracts\/(catalog|fx-rates)$/,
  /\/api\/v1\/contract-templates\/(options|reference)$/,
  /\/api\/v1\/report-builder\/(metadata|options)$/
];

const RECORDS: RegExp[] = [
  new RegExp(`/api/v1/companies(/${ID}(/(contacts|deals|activities|account-profile))?)?$`),
  new RegExp(`/api/v1/contacts(/${ID}(/(company|deals|activities))?)?$`),
  new RegExp(`/api/v1/deals(/${ID}(/(company|contacts|activities))?)?$`),
  new RegExp(`/api/v1/activities(/${ID})?$`),
  new RegExp(`/api/v1/contracts(/${ID}|/overview|/dashboard|/awaiting-manager|/by-(company|contact|deal)/${ID})?$`),
  new RegExp(`/api/v1/associations/[A-Za-z_]+/${ID}$`),
  new RegExp(`/api/v1/views(/${ID}|/preferences)?$`),
  /\/api\/v1\/report-builder\/saved$/,
  /\/api\/v1\/dashboard$/
];

interface Entry { at: number; life: number; response: HttpResponse<unknown>; }
const store = new Map<string, Entry>();
/** Counts clears, so an answer that was on its way during a clear is not kept (it may already be out of date). */
let generation = 0;

export function clearLocalCache(): void {
  generation++;
  store.clear();
}

/** How long a GET of this address may be served from memory; 0 = never cached. */
export function cacheLife(path: string): number {
  if (REFERENCE.some(r => r.test(path))) return REFERENCE_LIFE_MS;
  if (RECORDS.some(r => r.test(path))) return RECORD_LIFE_MS;
  return 0;
}

export const localCacheInterceptor: HttpInterceptorFn = (req, next): Observable<HttpEvent<unknown>> => {
  if (!req.url.includes('/api/')) return next(req);

  if (req.method !== 'GET') {
    clearLocalCache();
    return next(req).pipe(tap({ next: e => { if (e instanceof HttpResponse) clearLocalCache(); }, error: () => clearLocalCache() }));
  }

  // Only JSON answers; files (PDFs, attachments) always come from the server.
  if (req.responseType !== 'json') return next(req);
  const life = cacheLife(req.url.split('?')[0]);
  if (!life) return next(req);

  const key = req.urlWithParams;
  const hit = store.get(key);
  // A copy is handed out, so a screen that sorts or edits the list cannot change what the next one receives
  if (hit && Date.now() - hit.at < hit.life) return of(hit.response.clone({ body: structuredClone(hit.response.body) }));

  const asked = generation;
  return next(req).pipe(tap(e => {
    if (e instanceof HttpResponse && e.ok && asked === generation) {
      store.set(key, { at: Date.now(), life, response: e.clone({ body: structuredClone(e.body) }) });
    }
  }));
};
