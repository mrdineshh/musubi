import { DOCUMENT } from '@angular/common';
import { Injectable, inject } from '@angular/core';
import { Meta, Title } from '@angular/platform-browser';
import { NavigationEnd, Router } from '@angular/router';
import { filter } from 'rxjs';

const ORIGIN = 'https://musubi.econz.ai';

/**
 * What search engines are told about each page. Only the sign-in page (the front page) and the privacy policy are meant to
 * be found; the signed-in application and the customers' signing pages are marked "do not list" (and robots.txt keeps
 * crawlers out of them in the first place). The front page and the sign-in page are one page for a search engine, so
 * both name the front page as their address. index.html carries the same facts for crawlers that do not run scripts.
 */
@Injectable({ providedIn: 'root' })
export class SeoService {
  private router = inject(Router);
  private title = inject(Title);
  private meta = inject(Meta);
  private doc = inject(DOCUMENT);

  start(): void {
    this.router.events.pipe(filter((e): e is NavigationEnd => e instanceof NavigationEnd))
      .subscribe(e => this.apply(e.urlAfterRedirects));
  }

  apply(url: string): void {
    const path = url.split(/[?#]/)[0].replace(/\/+$/, '') || '/';
    if (path === '/' || path === '/login') {
      this.title.setTitle('Musubi by Econz: CRM for customers, deals and contracts');
      this.page('index, follow', ORIGIN + '/');
    } else if (path === '/privacy') {
      this.title.setTitle('Privacy policy | Musubi by Econz');
      this.page('index, follow', ORIGIN + '/privacy');
    } else {
      this.title.setTitle('Musubi');
      this.page('noindex, nofollow', null);
    }
  }

  private page(robots: string, canonical: string | null): void {
    this.meta.updateTag({ name: 'robots', content: robots });
    const link = this.doc.head.querySelector<HTMLLinkElement>('link[rel="canonical"]');
    if (!link) return;
    if (canonical) link.setAttribute('href', canonical);
    else link.setAttribute('href', ORIGIN + '/');
  }
}
