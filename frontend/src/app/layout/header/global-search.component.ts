import { DestroyRef as __DestroyRef, inject as __inject } from '@angular/core';
import { ChangeDetectionStrategy, ChangeDetectorRef, Component, ElementRef, HostListener, ViewChild, computed, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { Router } from '@angular/router';
import { Subject, forkJoin, of } from 'rxjs';
import { catchError, debounceTime, distinctUntilChanged, map, switchMap } from 'rxjs/operators';
import { ContactApiService } from '../../core/services/api/contact-api.service';
import { CompanyApiService } from '../../core/services/api/company-api.service';
import { DealApiService } from '../../core/services/api/deal-api.service';
import { RbacService } from '../../core/auth/rbac.service';

interface Hit { kind: 'Contacts' | 'Companies' | 'Deals'; id: string; title: string; sub: string; link: string[]; }

/** The "Search in Musubi" bar in the header: contacts, companies and deals you can see, as you type. Ctrl K focuses it. */
@Component({
  selector: 'crm-global-search',
  standalone: true,
  imports: [CommonModule, FormsModule],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="gs" [class.open]="open()">
      <svg class="gs-ic" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><circle cx="11" cy="11" r="8"/><line x1="21" y1="21" x2="16.65" y2="16.65"/></svg>
      <input #box type="text" class="gs-input" placeholder="Search in Musubi..." [(ngModel)]="query" name="globalSearch" autocomplete="off"
             (ngModelChange)="onType($event)" (focus)="open.set(query.trim().length > 1)" (keydown.escape)="close()" (keydown.enter)="openFirst()" aria-label="Search in Musubi" />
      <span class="gs-kbd" *ngIf="!query">Ctrl&nbsp;K</span>
      <button type="button" class="gs-clear" *ngIf="query" (click)="clear()" aria-label="Clear search">✕</button>

      <div class="gs-pop" *ngIf="open()" (mousedown)="$event.preventDefault()">
        <div class="gs-state" *ngIf="loading()">Searching…</div>
        <div class="gs-state" *ngIf="!loading() && !hits().length">No contacts, companies or deals match "{{ query }}".</div>
        <ng-container *ngFor="let g of groups(); trackBy: trackGroup">
          <div class="gs-group">{{ g.name }}</div>
          <button type="button" class="gs-hit" *ngFor="let h of g.items; trackBy: trackHit" (click)="go(h)">
            <span class="gs-hit-ic" [attr.data-kind]="h.kind">{{ h.title.charAt(0).toUpperCase() }}</span>
            <span class="gs-hit-text"><b>{{ h.title }}</b><i>{{ h.sub }}</i></span>
          </button>
        </ng-container>
      </div>
    </div>
  `,
  styles: [`
    :host { display: block; flex: 1 1 auto; max-width: 560px; margin: 0 auto; min-width: 160px; }
    .gs { position: relative; display: flex; align-items: center; gap: 8px; height: 32px; padding: 0 12px; border-radius: 999px;
      background: var(--bg-surface); border: 1px solid var(--border); box-shadow: var(--shadow-sm); color: var(--text-muted); transition: box-shadow 0.2s, border-color 0.2s; }
    .gs:focus-within { border-color: var(--accent); box-shadow: var(--ring-focus), var(--shadow-sm); }
    .gs-input { flex: 1; min-width: 0; border: 0; outline: 0; background: transparent; font: inherit; font-size: 12px; color: var(--text-primary); }
    .gs-input::placeholder { color: var(--text-secondary); }
    .gs-kbd { font-size: 9.5px; font-weight: 700; color: var(--text-secondary); background: var(--bg-surface-subtle); border-radius: 8px; padding: 2px 8px; white-space: nowrap; }
    .gs-clear { border: 0; background: transparent; color: var(--text-muted); cursor: pointer; font-size: 11px; padding: 2px 4px; }
    .gs-pop { position: absolute; left: 0; right: 0; top: calc(100% + 8px); z-index: 300; max-height: 380px; overflow-y: auto; padding: 8px; border-radius: 18px;
      background: var(--bg-surface); border: 1px solid var(--border); box-shadow: var(--shadow-pop); animation: gs-in 0.18s var(--ease-out, ease); }
    @keyframes gs-in { from { opacity: 0; transform: translateY(-6px) scale(0.98); } to { opacity: 1; transform: none; } }
    .gs-state { padding: 14px 12px; font-size: 11.5px; color: var(--text-secondary); text-align: center; }
    .gs-group { padding: 8px 10px 4px; font-size: 9.5px; font-weight: 800; letter-spacing: 0.06em; text-transform: uppercase; color: var(--text-secondary); }
    .gs-hit { display: flex; align-items: center; gap: 10px; width: 100%; padding: 7px 10px; border: 0; border-radius: 12px; background: transparent; text-align: left; cursor: pointer; font: inherit; transition: background 0.15s, transform 0.18s; }
    .gs-hit:hover { background: var(--bg-surface-hover); transform: translateX(2px); }
    .gs-hit-ic { flex: none; width: 28px; height: 28px; border-radius: 50%; display: inline-flex; align-items: center; justify-content: center; font-size: 11px; font-weight: 800; color: var(--text-on-primary); background: var(--gradient-primary); }
    .gs-hit-text { display: flex; flex-direction: column; min-width: 0; }
    .gs-hit-text b { font-size: 12px; font-weight: 700; color: var(--text-primary); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
    .gs-hit-text i { font-style: normal; font-size: 10.5px; color: var(--text-secondary); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
    @media (max-width: 700px) {
      :host { display: none; }
      /* Opened from the header's search button: a full-width bar just under the header */
      :host(.gs-mobile-open) { display: block; position: absolute; left: 10px; right: 10px; top: calc(100% + 6px); max-width: none; min-width: 0; margin: 0; z-index: 310; animation: gs-in 0.18s var(--ease-out, ease); }
      :host(.gs-mobile-open) .gs { height: 42px; box-shadow: var(--shadow-pop); }
      :host(.gs-mobile-open) .gs-input { font-size: 16px; }
      :host(.gs-mobile-open) .gs-kbd { display: none; }
      .gs-pop { max-height: calc(100dvh - 140px); }
    }
  `]
})
export class GlobalSearchComponent {
  /** Closes on a click anywhere else: capture phase, so a dialog that stops click propagation cannot swallow it. */
  private readonly _outsideClick = (() => { const fn = (e: MouseEvent) => (this as any).outside(e); document.addEventListener('click', fn, true); __inject(__DestroyRef).onDestroy(() => document.removeEventListener('click', fn, true)); return fn; })();

  private contacts = inject(ContactApiService);
  private companies = inject(CompanyApiService);
  private deals = inject(DealApiService);
  private rbac = inject(RbacService);
  private router = inject(Router);
  private cdr = inject(ChangeDetectorRef);
  private host = inject(ElementRef);
  @ViewChild('box') box?: ElementRef<HTMLInputElement>;

  query = '';
  open = signal(false);
  loading = signal(false);
  hits = signal<Hit[]>([]);
  private typed = new Subject<string>();

  /** Computed, so the result rows are the same elements until the hits change: a click needs the button under the pointer to survive between press and release. */
  groups = computed(() => (['Contacts', 'Companies', 'Deals'] as const).map(name => ({ name, items: this.hits().filter(h => h.kind === name) })).filter(g => g.items.length));
  trackGroup = (_: number, g: { name: string }) => g.name;
  trackHit = (_: number, h: Hit) => h.kind + h.id;

  constructor() {
    this.typed.pipe(debounceTime(250), distinctUntilChanged(), switchMap(q => {
      if (q.trim().length < 2) { this.loading.set(false); return of<Hit[]>([]); }
      this.loading.set(true);
      const p = { search: q.trim(), size: 5, page: 0 } as never;
      const none = of<Hit[]>([]);
      return forkJoin([
        this.rbac.can('contact.view') ? this.contacts.list(p).pipe(map(r => (r.data?.content ?? []).map(c => ({ kind: 'Contacts' as const, id: c.id, title: `${c.firstName} ${c.lastName}`.trim(), sub: c.email || c.jobTitle || '', link: ['/contacts', c.id] }))), catchError(() => none)) : none,
        this.rbac.can('company.view') ? this.companies.list(p).pipe(map(r => (r.data?.content ?? []).map(c => ({ kind: 'Companies' as const, id: c.id, title: c.companyName, sub: c.domain || c.industry || '', link: ['/companies', c.id] }))), catchError(() => none)) : none,
        this.rbac.can('deal.view') ? this.deals.list(p).pipe(map(r => (r.data?.content ?? []).map(d => ({ kind: 'Deals' as const, id: d.id, title: d.dealName, sub: d.dealStage || '', link: ['/deals', d.id] }))), catchError(() => none)) : none
      ]).pipe(map(a => a.flat()));
    })).subscribe(h => { this.hits.set(h); this.loading.set(false); this.open.set(this.query.trim().length > 1); this.cdr.markForCheck(); });
  }

  onType(v: string) { this.typed.next(v); if (v.trim().length > 1) { this.open.set(true); this.loading.set(true); } else { this.open.set(false); } }
  clear() { this.query = ''; this.hits.set([]); this.open.set(false); this.box?.nativeElement.focus(); }
  close() { this.open.set(false); this.box?.nativeElement.blur(); }
  focus() { this.box?.nativeElement.focus(); }
  go(h: Hit) { this.open.set(false); this.query = ''; this.hits.set([]); this.router.navigate(h.link); }
  openFirst() { const h = this.hits()[0]; if (h) this.go(h); }

  @HostListener('document:keydown', ['$event']) onKey(e: KeyboardEvent) {
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); this.box?.nativeElement.focus(); this.box?.nativeElement.select(); }
  }
  outside(e: MouseEvent) { if (this.open() && !this.host.nativeElement.contains(e.target)) this.open.set(false); }
}
