import { TestBed } from '@angular/core/testing';
import { Title } from '@angular/platform-browser';
import { provideRouter } from '@angular/router';
import { SeoService } from './seo.service';

/** What search engines are told about each page: only the front page and the privacy policy may be listed. */
describe('SeoService', () => {
  let seo: SeoService;
  let title: Title;
  const robots = () => document.head.querySelector('meta[name="robots"]')?.getAttribute('content');
  const canonical = () => document.head.querySelector('link[rel="canonical"]')?.getAttribute('href');

  beforeEach(() => {
    document.head.innerHTML = '<link rel="canonical" href="https://musubi.econz.ai/">';
    TestBed.configureTestingModule({ providers: [provideRouter([])] });
    seo = TestBed.inject(SeoService);
    title = TestBed.inject(Title);
  });

  it('lists the front page and the sign-in page as one page', () => {
    for (const url of ['/', '/login', '/login/', '/login?next=%2Fdeals', '/#top']) {
      seo.apply(url);
      expect(title.getTitle()).toBe('Musubi by Econz: CRM for customers, deals and contracts');
      expect(robots()).toBe('index, follow');
      expect(canonical()).toBe('https://musubi.econz.ai/');
    }
  });

  it('lists the privacy policy under its own address', () => {
    seo.apply('/privacy');
    expect(title.getTitle()).toBe('Privacy policy | Musubi by Econz');
    expect(robots()).toBe('index, follow');
    expect(canonical()).toBe('https://musubi.econz.ai/privacy');
  });

  it('keeps the signed-in application and the signing pages out of search results', () => {
    for (const url of ['/deals', '/admin/audit-logs', '/sign/abcdef', '/contacts/123?tab=emails']) {
      seo.apply(url);
      expect(title.getTitle()).toBe('Musubi');
      expect(robots()).toBe('noindex, nofollow');
      expect(canonical()).toBe('https://musubi.econz.ai/');
    }
  });

  it('does not break when the page has no canonical link', () => {
    document.head.innerHTML = '';
    expect(() => seo.apply('/privacy')).not.toThrow();
    expect(robots()).toBe('index, follow');
  });
});
