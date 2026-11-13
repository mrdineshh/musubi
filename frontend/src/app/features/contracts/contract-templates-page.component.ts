import { ChangeDetectionStrategy, ChangeDetectorRef, Component, DestroyRef, ElementRef, OnInit, ViewChild, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { ContractApiService, TemplateAnnexure, TemplateReference, TemplateVersion } from '../../core/services/api/contract-api.service';
import { ToastService } from '../../core/services/toast.service';
import { CrmDatePipe } from '../../shared/pipes/crm-date.pipe';
import { ContractsSubnavComponent } from './components/contracts-subnav.component';
import { ContractKind } from './models/contract.model';

/**
 * Contracts > Templates: the wording of the order agreement and the NDA, edited as text with {{fields}} the CRM fills in,
 * and the annexures each product category brings. Every save is a new version; a contract keeps the version its first
 * document was drawn with, so signed agreements never change.
 */
@Component({
  selector: 'crm-contract-templates-page',
  standalone: true,
  imports: [CommonModule, FormsModule, CrmDatePipe, ContractsSubnavComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="page">
      <ctr-subnav />
      <h1 class="title">Agreement templates</h1>
      <p class="subtitle">The wording of the documents customers sign. The CRM fills in the {{ '{{' }}fields{{ '}}' }} from each contract.
        Saving makes a new version; contracts already prepared keep the version they were drawn with.</p>

      <div class="tabs" role="tablist">
        <button type="button" role="tab" *ngFor="let k of kinds" [class.on]="kind() === k.value" [attr.aria-selected]="kind() === k.value"
                (click)="switchKind(k.value)" [id]="'tpl-tab-' + k.value">{{ k.label }}</button>
      </div>

      <div class="grid">
        <section class="cmp-card box editor-box">
          <div class="box-head">
            <h2 class="sec">{{ kind() === 'NDA' ? 'NDA' : 'Order agreement' }}<span class="ver" *ngIf="current() as cur"> · version {{ cur.version }}</span></h2>
            <span class="dirty" *ngIf="dirty()">Unsaved changes</span>
          </div>
          <p class="viewing" *ngIf="viewing() as v">Showing version {{ v.version }} from {{ v.createdAt | crmDate: 'datetime' }}. Save it to make it the current wording again.</p>
          <textarea #editor class="cmp-input editor" [(ngModel)]="text" (ngModelChange)="dirty.set(true)" spellcheck="false" aria-label="Template text" id="tpl-editor"></textarea>
          <div class="actions">
            <input class="cmp-input note-in" [(ngModel)]="note" maxlength="500" placeholder="What changed (optional)" aria-label="What changed" id="tpl-note" />
            <button class="cmp-btn" (click)="preview()" [disabled]="busy()" id="tpl-preview">Preview PDF</button>
            <button class="cmp-btn" (click)="revert()" [disabled]="busy() || !dirty()" id="tpl-revert">Discard changes</button>
            <button class="cmp-btn cmp-btn--primary" (click)="save()" [disabled]="busy() || !text.trim()" id="tpl-save">Save as version {{ nextVersion() }}</button>
          </div>
        </section>

        <aside class="side">
          <section class="cmp-card box ref-box">
            <h2 class="sec">How to write it</h2>
            <div class="scroll">
              <table class="rules">
                <tr><td><code># TITLE</code></td><td>Document title, centred</td></tr>
                <tr><td><code>## 1. HEADING</code></td><td>Section heading</td></tr>
                <tr><td><code>### Heading</code></td><td>Smaller heading</td></tr>
                <tr><td><code>&gt;&gt; text</code></td><td>Centred subtitle</td></tr>
                <tr><td><code>1.1 text</code></td><td>Numbered clause</td></tr>
                <tr><td><code>(a) text</code></td><td>Sub-clause</td></tr>
                <tr><td><code>**bold**</code> <code>*italic*</code></td><td>Styles; web links are underlined</td></tr>
                <tr><td><code>| a | b |</code></td><td>Table row (first row is the header)</td></tr>
                <tr><td><code>{{ '{{' }}#if x{{ '}}' }}…{{ '{{' }}else{{ '}}' }}…{{ '{{' }}/if{{ '}}' }}</code></td><td>Text only when x has a value</td></tr>
                <tr><td><code>{{ '{{' }}pagebreak{{ '}}' }}</code></td><td>New page</td></tr>
              </table>
              <h3 class="sub">Fields <span class="muted">(click to insert)</span></h3>
              <button type="button" class="field" *ngFor="let f of reference()?.fields ?? []" (click)="insert('{{' + f.name + '}}')" [title]="f.meaning">
                <code>{{ '{{' }}{{ f.name }}{{ '}}' }}</code><span>{{ f.meaning }}</span>
              </button>
              <h3 class="sub">Parts the CRM draws</h3>
              <button type="button" class="field" *ngFor="let b of reference()?.blocks ?? []" (click)="insert('{{block:' + b + '}}')">
                <code>{{ '{{' }}block:{{ b }}{{ '}}' }}</code><span>{{ blockMeaning(b) }}</span>
              </button>
            </div>
          </section>

          <section class="cmp-card box ver-box">
            <h2 class="sec">Versions</h2>
            <div class="scroll">
              <div class="v-row" *ngFor="let v of versions(); let first = first">
                <div class="v-main"><strong>Version {{ v.version }}</strong><span class="cur" *ngIf="first">current</span>
                  <span class="v-sub">{{ v.createdAt | crmDate: 'datetime' }}{{ v.createdBy ? ' · ' + v.createdBy : '' }}</span>
                  <span class="v-note" *ngIf="v.note">{{ v.note }}</span></div>
                <button class="cmp-btn cmp-btn--sm" *ngIf="!first" (click)="open(v)" [disabled]="busy()">Open</button>
              </div>
              <p class="muted" *ngIf="!versions().length">No versions yet.</p>
            </div>
          </section>
        </aside>
      </div>

      <section class="cmp-card box annex" *ngIf="kind() === 'ORDER'">
        <h2 class="sec">Product annexures</h2>
        <p class="hint">Added to an order agreement where <code>{{ '{{' }}block:product-annexures{{ '}}' }}</code> stands, for each product category on the order
          (Google Workspace: support guidelines, SLA, terms of service, features). Leave a category empty if its products bring no annexures.</p>
        <div class="annex-grid">
          <div class="annex-item" *ngFor="let a of annexures()">
            <div class="annex-head"><strong>{{ a.category }}</strong>
              <button class="cmp-btn cmp-btn--sm cmp-btn--primary" (click)="saveAnnexure(a)" [disabled]="busy()">Save</button></div>
            <textarea class="cmp-input annex-text" [(ngModel)]="a.text" spellcheck="false" [attr.aria-label]="'Annexures for ' + a.category"
                      placeholder="No annexures for these products"></textarea>
          </div>
        </div>
      </section>
    </div>
  `,
  styles: [`
    .page { padding: 4px 4px 28px; max-width: 1280px; margin: 0 auto; zoom: 0.8; }
    .title { margin: 4px 0 0; font-size: 22px; font-weight: 800; letter-spacing: -0.02em; }
    .subtitle { margin: 3px 0 14px; color: var(--c-muted); max-width: 900px; }
    .tabs { display: flex; gap: 6px; margin-bottom: 12px; }
    .tabs button { font: inherit; font-weight: 700; font-size: 13px; padding: 7px 16px; border-radius: 999px; border: 1px solid var(--c-line-2);
      background: var(--c-surface, transparent); color: inherit; cursor: pointer; }
    .tabs button.on { background: var(--c-brand-3, #1a6fa7); border-color: var(--c-brand-3, #1a6fa7); color: #fff; }
    .grid { display: grid; grid-template-columns: minmax(0, 1fr) 380px; gap: 14px; align-items: start; }
    .box { padding: 16px 18px; }
    .box-head { display: flex; align-items: baseline; justify-content: space-between; gap: 10px; }
    .sec { margin: 0 0 10px; font-size: 15px; font-weight: 800; }
    .ver { font-weight: 600; color: var(--c-muted); font-size: 13px; }
    .dirty { font-size: 12px; font-weight: 700; color: #b45309; }
    .viewing { margin: 0 0 8px; padding: 6px 10px; border-radius: 8px; background: var(--c-info-soft); font-size: 12.5px; }
    .editor { width: 100%; box-sizing: border-box; height: 640px; resize: vertical; font-family: ui-monospace, SFMono-Regular, Consolas, monospace;
      font-size: 12.5px; line-height: 1.55; white-space: pre-wrap; padding: 12px; }
    .actions { display: flex; gap: 8px; align-items: center; margin-top: 10px; flex-wrap: wrap; }
    .note-in { flex: 1; min-width: 200px; }
    .side { display: flex; flex-direction: column; gap: 14px; }
    .ref-box .scroll { height: 430px; overflow-y: auto; padding-right: 4px; }
    .ver-box .scroll { height: 230px; overflow-y: auto; padding-right: 4px; }
    .rules { width: 100%; border-collapse: collapse; font-size: 12px; margin-bottom: 8px; }
    .rules td { padding: 4px 4px; border-bottom: 1px solid var(--c-line-2); vertical-align: top; }
    .rules td:first-child { white-space: nowrap; }
    code { font-family: ui-monospace, SFMono-Regular, Consolas, monospace; font-size: 11.5px; }
    .sub { margin: 12px 0 6px; font-size: 12.5px; font-weight: 800; }
    .muted { color: var(--c-muted); font-weight: 500; }
    .field { display: flex; flex-direction: column; gap: 2px; width: 100%; text-align: left; font: inherit; background: none; border: 0;
      border-bottom: 1px solid var(--c-line-2); padding: 6px 2px; cursor: pointer; color: inherit; }
    .field:hover code { text-decoration: underline; }
    .field span { font-size: 11.5px; color: var(--c-muted); }
    .v-row { display: flex; justify-content: space-between; align-items: center; gap: 8px; padding: 8px 0; border-bottom: 1px solid var(--c-line-2); }
    .v-main { display: flex; flex-direction: column; gap: 2px; font-size: 13px; }
    .v-sub { font-size: 11.5px; color: var(--c-muted); }
    .v-note { font-size: 12px; }
    .cur { margin-left: 8px; font-size: 10.5px; font-weight: 800; text-transform: uppercase; color: #15803d; }
    .annex { margin-top: 14px; }
    .hint { color: var(--c-muted); font-size: 12.5px; margin: 0 0 10px; }
    .annex-grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(380px, 1fr)); gap: 12px; }
    .annex-head { display: flex; justify-content: space-between; align-items: center; margin-bottom: 6px; }
    .annex-text { width: 100%; box-sizing: border-box; height: 220px; resize: vertical; font-family: ui-monospace, SFMono-Regular, Consolas, monospace; font-size: 12px; }
    @media (max-width: 1100px) { .grid { grid-template-columns: 1fr; } }
  `]
})
export class ContractTemplatesPageComponent implements OnInit {
  private api = inject(ContractApiService);
  private toast = inject(ToastService);
  private destroyRef = inject(DestroyRef);
  private cdr = inject(ChangeDetectorRef);

  @ViewChild('editor') editor?: ElementRef<HTMLTextAreaElement>;

  readonly kinds: { value: ContractKind; label: string }[] = [{ value: 'ORDER', label: 'Order agreement' }, { value: 'NDA', label: 'NDA' }];
  readonly kind = signal<ContractKind>('ORDER');
  readonly versions = signal<TemplateVersion[]>([]);
  readonly current = signal<TemplateVersion | null>(null);
  readonly viewing = signal<TemplateVersion | null>(null);
  readonly reference = signal<TemplateReference | null>(null);
  readonly annexures = signal<TemplateAnnexure[]>([]);
  readonly busy = signal(false);
  readonly dirty = signal(false);

  text = '';
  note = '';

  ngOnInit(): void {
    this.api.templateReference().pipe(takeUntilDestroyed(this.destroyRef)).subscribe({ next: r => this.reference.set(r.data) });
    this.loadVersions();
    this.loadAnnexures();
  }

  nextVersion(): number { return (this.current()?.version ?? 0) + 1; }

  switchKind(k: ContractKind): void {
    if (k === this.kind()) return;
    if (this.dirty() && !confirm('Discard the unsaved changes?')) return;
    this.kind.set(k);
    this.loadVersions();
  }

  private loadVersions(): void {
    this.api.templateVersions(this.kind()).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: r => {
        this.versions.set(r.data);
        const cur = r.data[0] ?? null;
        this.current.set(cur);
        this.viewing.set(null);
        this.text = cur?.body ?? '';
        this.note = '';
        this.dirty.set(false);
        this.cdr.markForCheck();
      },
      error: err => this.toast.error(err, 'Could not load the template')
    });
  }

  private loadAnnexures(): void {
    this.api.templateAnnexures().pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: r => { this.annexures.set(r.data.map(a => ({ ...a }))); this.cdr.markForCheck(); }
    });
  }

  open(v: TemplateVersion): void {
    if (this.dirty() && !confirm('Discard the unsaved changes?')) return;
    this.api.templateVersion(v.id).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: r => { this.text = r.data.body ?? ''; this.viewing.set(r.data); this.dirty.set(true); this.cdr.markForCheck(); },
      error: err => this.toast.error(err, 'Could not open that version')
    });
  }

  revert(): void {
    this.text = this.current()?.body ?? '';
    this.viewing.set(null);
    this.dirty.set(false);
  }

  /** Puts a field at the cursor. */
  insert(token: string): void {
    const el = this.editor?.nativeElement;
    if (!el) { this.text += token; return; }
    const start = el.selectionStart ?? this.text.length;
    const end = el.selectionEnd ?? start;
    this.text = this.text.slice(0, start) + token + this.text.slice(end);
    this.dirty.set(true);
    setTimeout(() => { el.focus(); el.selectionStart = el.selectionEnd = start + token.length; });
  }

  preview(): void {
    this.busy.set(true);
    this.api.previewTemplate(this.kind(), this.text).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: blob => {
        this.busy.set(false);
        const url = URL.createObjectURL(blob);
        window.open(url, '_blank');
        setTimeout(() => URL.revokeObjectURL(url), 60_000);
        this.cdr.markForCheck();
      },
      error: err => { this.busy.set(false); this.toast.error(err, 'Could not make the preview'); this.cdr.markForCheck(); }
    });
  }

  save(): void {
    this.busy.set(true);
    this.api.saveTemplate(this.kind(), this.text, this.note.trim() || null).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: r => { this.busy.set(false); this.toast.success(`Version ${r.data.version} saved`); this.loadVersions(); },
      error: err => { this.busy.set(false); this.toast.error(err, 'Could not save the template'); this.cdr.markForCheck(); }
    });
  }

  saveAnnexure(a: TemplateAnnexure): void {
    this.busy.set(true);
    this.api.saveTemplateAnnexure(a.categoryId, a.text).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: () => { this.busy.set(false); this.toast.success(`Annexures saved for ${a.category}`); this.cdr.markForCheck(); },
      error: err => { this.busy.set(false); this.toast.error(err, 'Could not save the annexures'); this.cdr.markForCheck(); }
    });
  }

  blockMeaning(b: string): string {
    return ({
      'title-box': 'Order title, subtitle, agreement number and execution date',
      'signatures': 'The two signature tables (customer and Econz)',
      'schedule-A1': 'Licences: products, quantity, unit price, totals and tax',
      'schedule-A2': 'Professional services, same columns',
      'schedule-A3': 'Technical support services, same columns',
      'product-annexures': 'The annexures of the product categories on the order'
    } as Record<string, string>)[b] ?? '';
  }
}
