import { ChangeDetectionStrategy, Component, DestroyRef, OnInit, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { RouterModule } from '@angular/router';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { Subject, debounceTime } from 'rxjs';
import { ContractApiService } from '../../core/services/api/contract-api.service';
import { ToastService } from '../../core/services/toast.service';
import { PaginationComponent } from '../../shared/components/pagination/pagination.component';
import { CrmDatePipe } from '../../shared/pipes/crm-date.pipe';
import { ContractStatusPillComponent } from './components/contract-status-pill.component';
import { ContractsSubnavComponent } from './components/contracts-subnav.component';
import { CONTRACT_KIND_LABELS, DocumentRow } from './models/contract.model';
import { LiveUpdatesService, onLiveChanges } from '../../core/services/live-updates.service';

/** Every contract document the user may see, newest first: view or download the PDF. */
@Component({
  selector: 'crm-contract-documents-page',
  standalone: true,
  imports: [CommonModule, FormsModule, RouterModule, PaginationComponent, CrmDatePipe, ContractStatusPillComponent, ContractsSubnavComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  styleUrls: ['../campaigns/ui/campaign-theme.css'],
  template: `
    <div class="page">
      <h1 class="title">Documents</h1>
      <p class="subtitle">Contract documents, watermarked with their stage until both sides have signed.</p>
      <ctr-subnav />

      <section class="toolbar">
        <label class="search">
          <input type="text" class="search-input" placeholder="Search by contract number, title or customer…" [(ngModel)]="query" (ngModelChange)="search$.next($event)" aria-label="Search documents" />
        </label>
        <select class="cmp-select" [(ngModel)]="kind" (change)="reset()" aria-label="Kind">
          <option value="">Orders and NDAs</option>
          <option value="ORDER">Orders</option>
          <option value="NDA">NDAs</option>
        </select>
      </section>

      <div class="cmp-card tbl-box">
        <table class="tbl" *ngIf="rows().length">
          <thead><tr><th>Contract</th><th>Customer</th><th>Document</th><th>Stage</th><th>Made</th><th></th></tr></thead>
          <tbody>
            <tr *ngFor="let d of rows()">
              <td><a [routerLink]="['/contracts', d.contractId]" class="num">{{ d.contractNumber }}</a><div class="sub">{{ kindLabel(d) }} · {{ d.title }}</div></td>
              <td>{{ d.customerName }}</td>
              <td>{{ d.label }}<div class="sub">{{ sizeText(d) }}</div></td>
              <td><ctr-status-pill [status]="d.stage" /></td>
              <td>{{ d.createdAt | crmDate: 'datetime' }}</td>
              <td class="act"><button class="cmp-btn cmp-btn--sm" (click)="open(d)">View</button> <button class="cmp-btn cmp-btn--sm" (click)="download(d)">Download</button></td>
            </tr>
          </tbody>
        </table>
        <div class="cmp-empty" *ngIf="!rows().length && !loading()">
          <h3 class="cmp-empty-title">{{ query || kind ? 'No documents match' : 'No documents yet' }}</h3>
          <p class="cmp-empty-text">{{ query || kind ? 'Try a different search.' : 'A document is made when a contract is submitted for approval, signed, and completed. You can also make a preview from any contract.' }}</p>
        </div>
      </div>

      <crm-pagination [page]="page()" [size]="size" [totalElements]="total()" [totalPages]="pages()" (pageChange)="go($event)" />
    </div>
  `,
  styles: [`
    .page { padding: 4px 4px 28px; max-width: 1200px; margin: 0 auto; zoom: 0.8; }
    .title { margin: 0; font-size: 22px; font-weight: 800; letter-spacing: -0.02em; }
    .subtitle { margin: 3px 0 12px; color: var(--c-muted); }
    .toolbar { display: flex; gap: 10px; margin-bottom: 12px; flex-wrap: wrap; }
    .search { flex: 1 1 280px; display: flex; align-items: center; height: 34px; padding: 0 12px; background: var(--c-surface); border: 1px solid var(--c-line); border-radius: 9px; }
    .search-input { flex: 1; border: 0; outline: 0; background: transparent; font: inherit; color: var(--c-ink); }
    .tbl-box { max-height: 600px; overflow: auto; }
    .tbl { width: 100%; border-collapse: collapse; }
    .tbl th { position: sticky; top: 0; background: var(--c-surface); z-index: 1; text-align: left; font-size: 11.5px; color: var(--c-muted); padding: 10px 14px; border-bottom: 1px solid var(--c-line); }
    .tbl td { padding: 10px 14px; border-bottom: 1px solid var(--c-line-2); vertical-align: top; }
    .num { font-family: ui-monospace, Menlo, Consolas, monospace; font-size: 12px; font-weight: 700; color: var(--c-brand); text-decoration: none; }
    .sub { font-size: 11.5px; color: var(--c-muted); margin-top: 2px; }
    .act { white-space: nowrap; text-align: right; }
  `]
})
export class ContractDocumentsPageComponent implements OnInit {
  private api = inject(ContractApiService);
  private toast = inject(ToastService);
  private destroyRef = inject(DestroyRef);

  readonly size = 20;
  readonly rows = signal<DocumentRow[]>([]);
  readonly loading = signal(true);
  readonly page = signal(0);
  readonly total = signal(0);
  readonly pages = signal(0);
  readonly search$ = new Subject<string>();
  query = '';
  kind = '';

  private live = inject(LiveUpdatesService);

  constructor() {
    // New and updated contract documents.
    onLiveChanges(this.live.watch(c => c.type === 'CONTRACT'), () => { this.load(true); });
  }

  ngOnInit(): void {
    this.search$.pipe(debounceTime(300), takeUntilDestroyed(this.destroyRef)).subscribe(() => this.reset());
    this.load();
  }

  reset(): void { this.page.set(0); this.load(); }

  go(p: number): void { this.page.set(p); this.load(); }

  /** @param quiet live update: keep the list on screen while reloading */
  private load(quiet = false): void {
    if (!quiet) this.loading.set(true);
    this.api.documents({ page: this.page(), size: this.size, search: this.query.trim() || undefined, kind: this.kind || undefined })
      .pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
        next: r => { this.rows.set(r.data.content); this.total.set(r.data.totalElements); this.pages.set(r.data.totalPages); this.loading.set(false); },
        error: err => { this.loading.set(false); this.toast.error(err, 'Could not load the documents'); }
      });
  }

  kindLabel(d: DocumentRow): string { return CONTRACT_KIND_LABELS[d.kind]; }

  sizeText(d: DocumentRow): string {
    return d.sizeBytes < 1024 * 1024 ? Math.max(1, Math.round(d.sizeBytes / 1024)) + ' KB' : (d.sizeBytes / 1048576).toFixed(1) + ' MB';
  }

  open(d: DocumentRow): void {
    this.api.documentBlob(d.contractId, d.id).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: blob => { const url = URL.createObjectURL(blob); window.open(url, '_blank'); setTimeout(() => URL.revokeObjectURL(url), 60_000); },
      error: err => this.toast.error(err, 'Could not open the document')
    });
  }

  download(d: DocumentRow): void {
    this.api.documentBlob(d.contractId, d.id).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: blob => {
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `${d.contractNumber}-${d.stage.toLowerCase().replace(/_/g, '-')}.pdf`;
        a.click();
        setTimeout(() => URL.revokeObjectURL(url), 10_000);
      },
      error: err => this.toast.error(err, 'Could not download the document')
    });
  }
}
