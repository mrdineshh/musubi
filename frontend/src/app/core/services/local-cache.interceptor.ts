import { HttpEvent, HttpInterceptorFn, HttpResponse } from '@angular/common/http';
import { Observable, of, tap } from 'rxjs';

/**
 * A small in-memory cache in the browser for reference data that many screens ask for again and again (people, teams,
 * property definitions, catalogues, template lists). Records, activities, permissions and the signed-in person's own
 * profile are never cached.
 *
 * Kept safe by: a short life (60 seconds); everything is dropped as soon as this browser changes anything; it lives in
 * memory only (nothing is written to disk) and is keyed per sign-in.
 */
const LIFE_MS = 60_000;

const CACHEABLE: RegExp[] = [
  /\/api\/v1\/users$/, /\/api\/v1\/users\/(assignable|campaign-senders|contract-owners)$/,
  /\/api\/v1\/teams$/,
  /\/api\/v1\/properties$/, /\/api\/v1\/admin\/properties$/,
  /\/api\/v1\/associations\/types$/,
  /\/api\/v1\/contracts\/(catalog|fx-rates)$/,
  /\/api\/v1\/contract-templates\/(options|reference)$/,
  /\/api\/v1\/report-builder\/(metadata|options)$/
];

interface Entry { at: number; response: HttpResponse<unknown>; }
const store = new Map<string, Entry>();

export function clearLocalCache(): void { store.clear(); }

export const localCacheInterceptor: HttpInterceptorFn = (req, next): Observable<HttpEvent<unknown>> => {
  if (!req.url.includes('/api/')) return next(req);

  if (req.method !== 'GET') {
    store.clear();
    return next(req).pipe(tap({ next: e => { if (e instanceof HttpResponse) store.clear(); }, error: () => store.clear() }));
  }

  const path = req.url.split('?')[0];
  if (!CACHEABLE.some(r => r.test(path))) return next(req);

  const key = req.urlWithParams;
  const hit = store.get(key);
  // A copy is handed out, so a screen that sorts or edits the list cannot change what the next one receives
  if (hit && Date.now() - hit.at < LIFE_MS) return of(hit.response.clone({ body: structuredClone(hit.response.body) }));

  return next(req).pipe(tap(e => {
    if (e instanceof HttpResponse && e.ok) store.set(key, { at: Date.now(), response: e.clone({ body: structuredClone(e.body) }) });
  }));
};
