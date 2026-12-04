import { HttpRequest, HttpResponse, HttpEvent } from '@angular/common/http';
import { Observable, Subject, of, firstValueFrom } from 'rxjs';
import { describe, it, expect, beforeEach } from 'vitest';
import { cacheLife, clearLocalCache, localCacheInterceptor } from './local-cache.interceptor';

const ID = '0b8f3c1e-1234-4abc-9def-0123456789ab';
const API = 'https://musubi.econz.ai/api/v1';

/** A fake server that counts how often it is asked. */
function server() {
  let calls = 0;
  const next = (req: HttpRequest<unknown>): Observable<HttpEvent<unknown>> => {
    calls++;
    return of(new HttpResponse({ status: 200, body: { n: calls, url: req.url } }));
  };
  return { next, calls: () => calls };
}

function get(url: string) {
  return new HttpRequest<unknown>('GET', url);
}

async function body(o: Observable<HttpEvent<unknown>>) {
  return ((await firstValueFrom(o)) as HttpResponse<{ n: number }>).body!;
}

describe('local cache', () => {
  beforeEach(() => clearLocalCache());

  it('caches records and reference lists', () => {
    for (const p of ['/companies', `/companies/${ID}`, `/contacts/${ID}/deals`, `/deals/${ID}/activities`, '/contracts',
      `/contracts/${ID}`, '/contracts/overview', '/dashboard', '/views/preferences', '/users', '/contracts/catalog']) {
      expect(cacheLife(API + p), p).toBeGreaterThan(0);
    }
  });

  it('never caches campaigns, mail, calendar, notifications, permissions, audit logs, bugs or the live feed', () => {
    for (const p of ['/campaigns', `/campaigns/${ID}`, '/campaigns/summary', '/users/me', '/notifications', '/changes',
      '/audit-logs', '/system-issues', '/bugs', '/integrations/google/calendar/status', `/contacts/${ID}/campaign-impact`,
      '/admin/roles', `/contracts/${ID}/review`, '/contracts/documents']) {
      expect(cacheLife(API + p), p).toBe(0);
    }
  });

  it('serves a second visit from memory, and asks again after any change', async () => {
    const s = server();
    await body(localCacheInterceptor(get(API + '/companies'), s.next));
    await body(localCacheInterceptor(get(API + '/companies'), s.next));
    expect(s.calls()).toBe(1);

    await firstValueFrom(localCacheInterceptor(new HttpRequest('PUT', API + `/companies/${ID}`, {}), s.next));
    await body(localCacheInterceptor(get(API + '/companies'), s.next));
    expect(s.calls()).toBe(3);
  });

  it('asks again after a live change cleared the cache', async () => {
    const s = server();
    await body(localCacheInterceptor(get(API + '/dashboard'), s.next));
    clearLocalCache();
    await body(localCacheInterceptor(get(API + '/dashboard'), s.next));
    expect(s.calls()).toBe(2);
  });

  it('does not keep an answer that arrived after a clear', async () => {
    const pending = new Subject<HttpEvent<unknown>>();
    const first = localCacheInterceptor(get(API + '/deals'), () => pending);
    const done = firstValueFrom(first);
    clearLocalCache();
    pending.next(new HttpResponse({ status: 200, body: { n: 0 } }));
    pending.complete();
    await done;

    const s = server();
    await body(localCacheInterceptor(get(API + '/deals'), s.next));
    expect(s.calls()).toBe(1);
  });

  it('hands out copies, so one screen cannot change what the next receives', async () => {
    const s = server();
    const a = await body(localCacheInterceptor(get(API + '/teams'), s.next));
    a.n = 999;
    const b = await body(localCacheInterceptor(get(API + '/teams'), s.next));
    expect(b.n).toBe(1);
  });
});
