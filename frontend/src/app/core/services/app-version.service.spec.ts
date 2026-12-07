import { TestBed } from '@angular/core/testing';
import { AppVersionService, mainBundleOf } from './app-version.service';

const page = (bundle: string) => `<!doctype html><html><head><script src="theme-init.js"></script></head>
  <body><app-root></app-root><script src="polyfills-AAAA1111.js" type="module"></script><script src="${bundle}" type="module"></script></body></html>`;

/** After a deploy, an open tab is told that a newer Musubi is available; never on the same version. */
describe('app version check', () => {
  let script: HTMLScriptElement;
  let served: string;

  beforeEach(() => {
    // The page under test was loaded with main-OLD11111.js
    script = document.createElement('script');
    script.setAttribute('src', 'main-OLD11111.js');
    script.type = 'text/plain';   // not run, only read
    document.body.appendChild(script);
    served = page('main-OLD11111.js');
    vi.stubGlobal('fetch', vi.fn(async () => ({ ok: true, text: async () => served })));
    Object.defineProperty(document, 'visibilityState', { value: 'visible', configurable: true });
    TestBed.configureTestingModule({});
  });

  afterEach(() => {
    script.remove();
    vi.unstubAllGlobals();
  });

  it('reads the hashed main bundle from a page', () => {
    expect(mainBundleOf(page('main-LKJBNQ42.js'))).toBe('main-LKJBNQ42.js');
    expect(mainBundleOf(page('/app/main-LKJBNQ42.js'))).toBe('main-LKJBNQ42.js');
    expect(mainBundleOf('<script src="main.js" type="module"></script>')).toBeNull();   // ng serve: no hash, no checks
  });

  it('stays quiet while the deployed version is the one running', async () => {
    const v = TestBed.inject(AppVersionService);
    await v.check(true);
    expect(v.updateAvailable()).toBe(false);
    expect(v.showNotice()).toBe(false);
  });

  it('shows the notice once a new version is deployed, and Later hides it', async () => {
    const v = TestBed.inject(AppVersionService);
    served = page('main-NEW22222.js');
    await v.check(true);
    expect(v.updateAvailable()).toBe(true);
    expect(v.showNotice()).toBe(true);
    v.snooze();
    expect(v.showNotice()).toBe(false);
    await v.check(true);
    expect(v.showNotice()).toBe(false);   // snoozed for a while
  });

  it('does not check more than once a minute when the tab comes back into view', async () => {
    const v = TestBed.inject(AppVersionService);
    await v.check(true);
    await v.check();
    expect(fetch).toHaveBeenCalledTimes(1);
  });

  it('a page file that cannot be loaded any more shows the notice', () => {
    const v = TestBed.inject(AppVersionService);
    v.markOutdated();
    expect(v.showNotice()).toBe(true);
  });

  it('a failed check changes nothing', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => { throw new TypeError('offline'); }));
    const v = TestBed.inject(AppVersionService);
    await v.check(true);
    expect(v.updateAvailable()).toBe(false);
  });
});
