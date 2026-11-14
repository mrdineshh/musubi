import { ChangeDetectionStrategy, ChangeDetectorRef, Component, DestroyRef, ElementRef, OnInit, ViewChild, computed, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { Observable } from 'rxjs';
import { ContractApiService, TemplateDoc, TemplateReference, TemplateVersion } from '../../core/services/api/contract-api.service';
import { ToastService } from '../../core/services/toast.service';
import { CrmDatePipe } from '../../shared/pipes/crm-date.pipe';
import { ContractsSubnavComponent } from './components/contracts-subnav.component';
import { ContractKind } from './models/contract.model';
import { LiveUpdatesService, onLiveChanges } from '../../core/services/live-updates.service';

type KindFilter = 'ALL' | ContractKind;
type Pane = 'editor' | 'history';

/** One line of a comparison between two versions. */
interface DiffLine { kind: 'same' | 'added' | 'removed'; text: string; }

interface NewTemplate { kind: ContractKind; name: string; description: string; copyFrom: string; }

/**
 * Contracts > Templates. Named agreement templates for orders and NDAs, each with its own versions. RevOps admins write
 * the wording with {{fields}} the CRM fills in, preview it as a PDF, save versions with a note, compare any version with
 * the current one and restore an old one. The default template of each kind is used for new contracts unless another
 * one is chosen on the contract.
 */
@Component({
  selector: 'crm-contract-templates-page',
  standalone: true,
  imports: [CommonModule, FormsModule, CrmDatePipe, ContractsSubnavComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  styleUrls: ['../campaigns/ui/campaign-theme.css'],
  template: `
    <div class="page">
      <ctr-subnav />
      <header class="head">
        <div>
          <h1 class="title">Agreement templates</h1>
          <p class="subtitle">The documents customers sign. Each template has its own versions; a contract keeps the version its first document
            was made with, so signed agreements never change.</p>
        </div>
        <button class="cmp-btn cmp-btn--primary" (click)="startNew()" id="tpl-new">+ New template</button>
      </header>

      <div class="layout">
        <!-- ═══ list ═══ -->
        <aside class="list cmp-card">
          <div class="list-tools">
            <div class="seg" role="radiogroup" aria-label="Kind">
              <button type="button" *ngFor="let k of kindFilters" [class.on]="kindFilter() === k.value" (click)="kindFilter.set(k.value)" role="radio" [attr.aria-checked]="kindFilter() === k.value">{{ k.label }}</button>
            </div>
            <input class="cmp-input" [ngModel]="search()" (ngModelChange)="search.set($event)" placeholder="Search templates" aria-label="Search templates" id="tpl-search" />
            <label class="chk"><input type="checkbox" [ngModel]="showArchived()" (ngModelChange)="showArchived.set($event)" /> Show archived</label>
          </div>
          <div class="list-scroll">
            <button type="button" class="item" *ngFor="let d of filtered()" [class.on]="selected()?.id === d.id" [class.archived]="d.archived" (click)="select(d)" [id]="'tpl-' + d.id">
              <span class="item-top">
                <span class="kind" [attr.data-k]="d.kind">{{ d.kind === 'NDA' ? 'NDA' : 'Order' }}</span>
                <span class="badge" *ngIf="d.isDefault">Default</span>
                <span class="badge badge--muted" *ngIf="d.archived">Archived</span>
              </span>
              <span class="item-name">{{ d.name }}</span>
              <span class="item-meta">Version {{ d.currentVersion }} · {{ d.updatedAt | crmDate }}{{ d.updatedBy ? ' · ' + d.updatedBy : '' }}</span>
              <span class="item-meta">Used by {{ d.usedBy }} contract{{ d.usedBy === 1 ? '' : 's' }}</span>
            </button>
            <p class="empty" *ngIf="!filtered().length">No templates match.</p>
          </div>
        </aside>

        <!-- ═══ workspace ═══ -->
        <section class="work" *ngIf="selected() as d; else nothing">
          <div class="cmp-card doc-head">
            <div class="doc-title-row">
              <div>
                <div class="item-top">
                  <span class="kind" [attr.data-k]="d.kind">{{ d.kind === 'NDA' ? 'NDA' : 'Order agreement' }}</span>
                  <span class="badge" *ngIf="d.isDefault">Default for new {{ d.kind === 'NDA' ? 'NDAs' : 'orders' }}</span>
                  <span class="badge badge--muted" *ngIf="d.archived">Archived</span>
                </div>
                <h2 class="doc-title">{{ d.name }}</h2>
                <p class="doc-desc" *ngIf="d.description">{{ d.description }}</p>
                <p class="doc-meta">Version {{ d.currentVersion }} of {{ d.versionCount }} · saved {{ d.updatedAt | crmDate: 'datetime' }}{{ d.updatedBy ? ' by ' + d.updatedBy : '' }} · used by {{ d.usedBy }} contract{{ d.usedBy === 1 ? '' : 's' }}</p>
              </div>
              <div class="doc-actions">
                <button class="cmp-btn cmp-btn--sm" (click)="editDetails(d)" id="tpl-details">Edit details</button>
                <button class="cmp-btn cmp-btn--sm" (click)="duplicate(d)" id="tpl-duplicate">Duplicate</button>
                <button class="cmp-btn cmp-btn--sm" *ngIf="!d.isDefault && !d.archived" (click)="makeDefault(d)" [disabled]="busy()" id="tpl-default">Make default</button>
                <button class="cmp-btn cmp-btn--sm" *ngIf="!d.isDefault" (click)="archive(d, !d.archived)" [disabled]="busy()" id="tpl-archive">{{ d.archived ? 'Restore' : 'Archive' }}</button>
              </div>
            </div>
            <nav class="tabs" role="tablist">
              <button type="button" role="tab" [class.on]="pane() === 'editor'" (click)="pane.set('editor')" id="tpl-pane-editor">Editor<span class="dot" *ngIf="dirty()" title="Unsaved changes"></span></button>
              <button type="button" role="tab" [class.on]="pane() === 'history'" (click)="openHistory()" id="tpl-pane-history">History <span class="count">{{ d.versionCount }}</span></button>
            </nav>
          </div>

          <!-- editor -->
          <div class="editor-wrap" *ngIf="pane() === 'editor'">
            <div class="cmp-card editor-card">
              <div class="toolbar">
                <div class="tb-group">
                  <div class="menu-wrap">
                    <button type="button" class="tb" (click)="toggleMenu('insert')" [attr.aria-expanded]="menu() === 'insert'">Insert ▾</button>
                    <div class="menu cmp-card" *ngIf="menu() === 'insert'">
                      <button type="button" *ngFor="let s of snippets" (click)="insert(s.text)"><strong>{{ s.label }}</strong><span>{{ s.hint }}</span></button>
                    </div>
                  </div>
                  <div class="menu-wrap">
                    <button type="button" class="tb" (click)="toggleMenu('field')" [attr.aria-expanded]="menu() === 'field'">Field ▾</button>
                    <div class="menu menu--wide cmp-card" *ngIf="menu() === 'field'">
                      <input class="cmp-input" [(ngModel)]="fieldSearch" placeholder="Find a field" aria-label="Find a field" />
                      <button type="button" *ngFor="let f of fieldsMatching()" (click)="insert('{{' + f.name + '}}')"><code>{{ '{{' }}{{ f.name }}{{ '}}' }}</code><span>{{ f.meaning }}</span></button>
                    </div>
                  </div>
                  <div class="menu-wrap">
                    <button type="button" class="tb" (click)="toggleMenu('block')" [attr.aria-expanded]="menu() === 'block'">Part ▾</button>
                    <div class="menu menu--wide cmp-card" *ngIf="menu() === 'block'">
                      <button type="button" *ngFor="let b of reference()?.blocks ?? []" (click)="insert('{{block:' + b + '}}')"><code>{{ '{{' }}block:{{ b }}{{ '}}' }}</code><span>{{ blockMeaning(b) }}</span></button>
                    </div>
                  </div>
                  <button type="button" class="tb" (click)="wrapBold()" title="Bold the selection"><strong>B</strong></button>
                  <button type="button" class="tb" (click)="showGuide.set(!showGuide())" [class.on]="showGuide()">Writing guide</button>
                </div>
                <div class="tb-group">
                  <span class="unsaved" *ngIf="dirty()">Unsaved changes</span>
                  <button type="button" class="cmp-btn cmp-btn--sm" (click)="preview(text)" [disabled]="busy()" id="tpl-preview">Preview PDF</button>
                  <button type="button" class="cmp-btn cmp-btn--sm" (click)="discard()" [disabled]="busy() || !dirty()" id="tpl-discard">Discard</button>
                  <button type="button" class="cmp-btn cmp-btn--sm cmp-btn--primary" (click)="askNote()" [disabled]="busy() || !dirty() || !text.trim()" id="tpl-save">Save version {{ d.currentVersion + 1 }}</button>
                </div>
              </div>
              <p class="restoring" *ngIf="restoredFrom() as v">Restored from version {{ v }}. Save to make it the current wording.</p>
              <div class="editor-body" [class.with-guide]="showGuide()">
                <textarea #editor class="editor" [(ngModel)]="text" (ngModelChange)="onEdit()" spellcheck="false" aria-label="Template text" id="tpl-editor"></textarea>
                <aside class="guide" *ngIf="showGuide()">
                  <h3>Formatting</h3>
                  <dl>
                    <dt><code># TITLE</code></dt><dd>Document title, centred</dd>
                    <dt><code>## 1. HEADING</code></dt><dd>Section heading</dd>
                    <dt><code>### Heading</code></dt><dd>Smaller heading</dd>
                    <dt><code>&gt;&gt; text</code></dt><dd>Centred subtitle</dd>
                    <dt><code>1.1 text</code></dt><dd>Numbered clause</dd>
                    <dt><code>(a) text</code></dt><dd>Sub-clause</dd>
                    <dt><code>**bold** *italic*</code></dt><dd>Styles; links are underlined</dd>
                    <dt><code>| a | b |</code></dt><dd>Table row; the first row is the header</dd>
                    <dt><code>{{ '{{' }}#if x{{ '}}' }}…{{ '{{' }}/if{{ '}}' }}</code></dt><dd>Text only when x has a value; <code>{{ '{{' }}else{{ '}}' }}</code> for the other case</dd>
                    <dt><code>{{ '{{' }}pagebreak{{ '}}' }}</code></dt><dd>New page</dd>
                  </dl>
                  <p class="guide-note">Names the CRM does not know are refused when saving, so a misspelt field never reaches a customer.</p>
                </aside>
              </div>
            </div>
          </div>

          <!-- history -->
          <div class="history" *ngIf="pane() === 'history'">
            <div class="cmp-card versions">
              <div class="v-item" *ngFor="let v of versions(); let first = first" [class.on]="viewing()?.id === v.id" (click)="viewVersion(v)" [id]="'tpl-v-' + v.version">
                <span class="v-dot" [class.cur]="first"></span>
                <div class="v-main">
                  <div class="v-top"><strong>Version {{ v.version }}</strong><span class="badge" *ngIf="first">Current</span></div>
                  <div class="v-meta">{{ v.createdAt | crmDate: 'datetime' }}{{ v.createdBy ? ' · ' + v.createdBy : '' }}</div>
                  <div class="v-note" *ngIf="v.note">{{ v.note }}</div>
                </div>
              </div>
            </div>
            <div class="cmp-card viewer" *ngIf="viewing() as v; else pick">
              <div class="viewer-head">
                <div><strong>Version {{ v.version }}</strong><span class="muted"> · {{ v.createdAt | crmDate: 'datetime' }}</span></div>
                <div class="viewer-actions">
                  <div class="seg seg--sm" role="radiogroup" aria-label="Show">
                    <button type="button" [class.on]="!compare()" (click)="compare.set(false)">Text</button>
                    <button type="button" [class.on]="compare()" (click)="compare.set(true)" [disabled]="v.id === d.currentVersionId">Compare with current</button>
                  </div>
                  <button class="cmp-btn cmp-btn--sm" (click)="preview(v.body ?? '')" [disabled]="busy()">Preview PDF</button>
                  <button class="cmp-btn cmp-btn--sm cmp-btn--primary" *ngIf="v.id !== d.currentVersionId" (click)="restore(v)">Restore into editor</button>
                </div>
              </div>
              <p class="diff-sum" *ngIf="compare()">{{ diffSummary() }}</p>
              <pre class="plain" *ngIf="!compare()">{{ v.body }}</pre>
              <div class="diff" *ngIf="compare()">
                <div *ngFor="let l of diff()" class="dl" [attr.data-k]="l.kind"><span class="sign">{{ l.kind === 'added' ? '+' : l.kind === 'removed' ? '−' : ' ' }}</span><span>{{ l.text || ' ' }}</span></div>
              </div>
            </div>
            <ng-template #pick><div class="cmp-card viewer viewer--empty">Choose a version to read it, compare it with the current one, or restore it.</div></ng-template>
          </div>
        </section>
        <ng-template #nothing><section class="work"><div class="cmp-card viewer--empty">Choose a template on the left, or create one.</div></section></ng-template>
      </div>
    </div>

    <!-- ═══ dialogs (the app's modal system) ═══ -->
    <div class="modal-backdrop" *ngIf="creating() as n" (click)="closeDialogs()">
      <div class="crm-modal-container crm-modal-container--md" (click)="$event.stopPropagation()" role="dialog" aria-modal="true" aria-label="New template">
        <div class="crm-modal-header">
          <div class="crm-header-left">
            <div class="crm-type-badge-icon"><svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/><line x1="16" y1="13" x2="8" y2="13"/><line x1="16" y1="17" x2="8" y2="17"/></svg></div>
            <div class="crm-header-text-block">
              <div class="crm-modal-main-title">New template</div>
              <div class="crm-modal-main-subtitle">A named agreement with its own versions</div>
            </div>
          </div>
          <button type="button" class="crm-modal-close-btn" (click)="closeDialogs()" title="Close" aria-label="Close">×</button>
        </div>
        <div class="crm-modal-body">
          <div class="form-grid">
            <div class="form-group">
              <label class="form-label" for="tpl-new-kind">For</label>
              <select class="filter-select" [(ngModel)]="n.kind" (ngModelChange)="n.copyFrom = ''" id="tpl-new-kind">
                <option value="ORDER">Orders</option>
                <option value="NDA">NDAs</option>
              </select>
            </div>
            <div class="form-group">
              <label class="form-label" for="tpl-new-from">Start from</label>
              <select class="filter-select" [(ngModel)]="n.copyFrom" id="tpl-new-from">
                <option value="">The standard {{ n.kind === 'NDA' ? 'NDA' : 'order agreement' }} wording</option>
                <option *ngFor="let t of sameKind(n.kind)" [value]="t.id">A copy of "{{ t.name }}" (version {{ t.currentVersion }})</option>
              </select>
            </div>
            <div class="form-group form-group--full">
              <label class="form-label" for="tpl-new-name">Name <span class="required-star">*</span></label>
              <input class="input" [(ngModel)]="n.name" maxlength="200" placeholder="e.g. Order agreement – Microsoft" id="tpl-new-name" />
            </div>
            <div class="form-group form-group--full">
              <label class="form-label" for="tpl-new-desc">Description</label>
              <textarea class="input area" rows="3" [(ngModel)]="n.description" maxlength="1000" placeholder="When to use it" id="tpl-new-desc"></textarea>
            </div>
          </div>
        </div>
        <div class="crm-modal-footer mfoot">
          <button type="button" class="btn btn-ghost" (click)="closeDialogs()">Cancel</button>
          <button type="button" class="btn btn-primary" (click)="create(n)" [disabled]="busy() || !n.name.trim()" id="tpl-create">Create template</button>
        </div>
      </div>
    </div>

    <div class="modal-backdrop" *ngIf="details() as e" (click)="closeDialogs()">
      <div class="crm-modal-container crm-modal-container--md" (click)="$event.stopPropagation()" role="dialog" aria-modal="true" aria-label="Template details">
        <div class="crm-modal-header">
          <div class="crm-header-left">
            <div class="crm-type-badge-icon"><svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 20h9"/><path d="M16.5 3.5a2.121 2.121 0 0 1 3 3L7 19l-4 1 1-4L16.5 3.5z"/></svg></div>
            <div class="crm-header-text-block">
              <div class="crm-modal-main-title">Template details</div>
              <div class="crm-modal-main-subtitle">The name and description people see when choosing a template</div>
            </div>
          </div>
          <button type="button" class="crm-modal-close-btn" (click)="closeDialogs()" title="Close" aria-label="Close">×</button>
        </div>
        <div class="crm-modal-body">
          <div class="form-grid">
            <div class="form-group form-group--full">
              <label class="form-label" for="tpl-det-name">Name <span class="required-star">*</span></label>
              <input class="input" [(ngModel)]="e.name" maxlength="200" id="tpl-det-name" />
            </div>
            <div class="form-group form-group--full">
              <label class="form-label" for="tpl-det-desc">Description</label>
              <textarea class="input area" rows="3" [(ngModel)]="e.description" maxlength="1000" id="tpl-det-desc"></textarea>
            </div>
          </div>
        </div>
        <div class="crm-modal-footer mfoot">
          <button type="button" class="btn btn-ghost" (click)="closeDialogs()">Cancel</button>
          <button type="button" class="btn btn-primary" (click)="saveDetails(e)" [disabled]="busy() || !e.name.trim()">Save changes</button>
        </div>
      </div>
    </div>

    <div class="modal-backdrop" *ngIf="noting()" (click)="closeDialogs()">
      <div class="crm-modal-container crm-modal-container--sm" (click)="$event.stopPropagation()" role="dialog" aria-modal="true" aria-label="Save version">
        <div class="crm-modal-header">
          <div class="crm-header-left">
            <div class="crm-type-badge-icon"><svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="9"/><polyline points="12 7 12 12 15 14"/></svg></div>
            <div class="crm-header-text-block">
              <div class="crm-modal-main-title">Save version {{ (selected()?.currentVersion ?? 0) + 1 }}</div>
              <div class="crm-modal-main-subtitle">Contracts already prepared keep their version; new ones use this one</div>
            </div>
          </div>
          <button type="button" class="crm-modal-close-btn" (click)="closeDialogs()" title="Close" aria-label="Close">×</button>
        </div>
        <div class="crm-modal-body">
          <div class="form-group">
            <label class="form-label" for="tpl-note">What changed</label>
            <textarea class="input area" rows="3" [(ngModel)]="note" maxlength="500" placeholder="e.g. Payment terms in clause 4.2 updated" id="tpl-note"></textarea>
          </div>
        </div>
        <div class="crm-modal-footer mfoot">
          <button type="button" class="btn btn-ghost" (click)="closeDialogs()">Cancel</button>
          <button type="button" class="btn btn-primary" (click)="save()" [disabled]="busy()" id="tpl-save-confirm">Save version</button>
        </div>
      </div>
    </div>
  `,
  styles: [`
    .page { padding: 4px 4px 28px; max-width: 1360px; margin: 0 auto; zoom: 0.8; }
    .head { display: flex; justify-content: space-between; align-items: flex-end; gap: 16px; margin: 4px 0 14px; }
    .title { margin: 0; font-size: 22px; font-weight: 800; letter-spacing: -0.02em; color: var(--c-ink); }
    .subtitle { margin: 3px 0 0; color: var(--c-muted); max-width: 820px; }
    .layout { display: grid; grid-template-columns: 320px minmax(0, 1fr); gap: 14px; align-items: start; }
    .list { padding: 12px; display: flex; flex-direction: column; gap: 10px; height: 860px; }
    .list-tools { display: flex; flex-direction: column; gap: 8px; }
    .list-scroll { flex: 1; overflow-y: auto; display: flex; flex-direction: column; gap: 6px; padding-right: 2px; }
    .seg { display: inline-flex; gap: 4px; padding: 3px; border-radius: 10px; background: var(--c-surface-2); border: 1px solid var(--c-line-2); }
    .seg button { font: inherit; font-size: 12.5px; font-weight: 700; padding: 6px 12px; border-radius: 8px; border: 0; background: none; color: var(--c-muted); cursor: pointer; flex: 1; }
    .seg button.on { background: var(--c-surface); color: var(--c-ink); box-shadow: var(--c-shadow); }
    .seg button:disabled { opacity: .45; cursor: not-allowed; }
    .seg--sm button { padding: 5px 10px; font-size: 12px; }
    .chk { display: inline-flex; align-items: center; gap: 7px; font-size: 12.5px; color: var(--c-ink-2); cursor: pointer; }
    .item { text-align: left; font: inherit; color: inherit; border: 1px solid var(--c-line-2); background: var(--c-surface); border-radius: 12px;
      padding: 10px 12px; display: flex; flex-direction: column; gap: 3px; cursor: pointer; transition: border-color 140ms, background 140ms; }
    .item:hover { border-color: var(--c-brand-3); }
    .item.on { border-color: var(--c-brand-3); background: var(--c-brand-soft); }
    .item.archived { opacity: .68; }
    .item-top { display: flex; gap: 6px; align-items: center; flex-wrap: wrap; }
    .item-name { font-weight: 800; color: var(--c-ink); font-size: 14px; }
    .item-meta { font-size: 11.5px; color: var(--c-muted); }
    .kind { font-size: 10.5px; font-weight: 800; letter-spacing: .04em; text-transform: uppercase; padding: 2px 7px; border-radius: 6px;
      background: var(--c-info-soft); color: var(--c-info); }
    .kind[data-k='NDA'] { background: var(--c-cond-soft); color: var(--c-cond); }
    .badge { font-size: 10.5px; font-weight: 700; padding: 2px 8px; border-radius: 99px; background: var(--c-send-soft); color: var(--c-send); }
    .badge--muted { background: var(--c-end-soft); color: var(--c-muted); }
    .empty { color: var(--c-muted); font-size: 13px; padding: 8px; }
    .work { display: flex; flex-direction: column; gap: 12px; min-width: 0; }
    .doc-head { padding: 16px 18px 0; }
    .doc-title-row { display: flex; justify-content: space-between; gap: 16px; align-items: flex-start; flex-wrap: wrap; }
    .doc-title { margin: 6px 0 0; font-size: 20px; font-weight: 800; color: var(--c-ink); }
    .doc-desc { margin: 4px 0 0; color: var(--c-ink-2); max-width: 720px; }
    .doc-meta { margin: 6px 0 0; font-size: 12px; color: var(--c-muted); }
    .doc-actions { display: flex; gap: 6px; flex-wrap: wrap; }
    .tabs { display: flex; gap: 2px; margin-top: 12px; }
    .tabs button { font: inherit; font-weight: 700; font-size: 13.5px; color: var(--c-muted); background: none; border: 0; border-bottom: 2px solid transparent;
      padding: 9px 14px; cursor: pointer; display: inline-flex; align-items: center; gap: 6px; }
    .tabs button.on { color: var(--c-brand-3); border-bottom-color: var(--c-brand-3); }
    .dot { width: 7px; height: 7px; border-radius: 50%; background: var(--c-warn); }
    .count { font-size: 11px; padding: 0 6px; border-radius: 99px; background: var(--c-surface-2); color: var(--c-muted); }
    .editor-card { padding: 0; overflow: visible; }
    .toolbar { display: flex; justify-content: space-between; gap: 10px; align-items: center; padding: 10px 12px; border-bottom: 1px solid var(--c-line-2); flex-wrap: wrap; }
    .tb-group { display: flex; gap: 6px; align-items: center; flex-wrap: wrap; }
    .tb { font: inherit; font-size: 12.5px; font-weight: 600; color: var(--c-ink-2); background: var(--c-surface); border: 1px solid var(--c-line); border-radius: 8px;
      padding: 5px 10px; cursor: pointer; }
    .tb:hover, .tb.on { border-color: var(--c-brand-3); color: var(--c-brand-3); }
    .menu-wrap { position: relative; }
    .menu { position: absolute; top: calc(100% + 6px); left: 0; z-index: 50; width: 300px; max-height: 360px; overflow-y: auto; padding: 6px;
      display: flex; flex-direction: column; gap: 2px; }
    .menu--wide { width: 420px; }
    .menu .cmp-input { margin-bottom: 4px; }
    .menu button { text-align: left; font: inherit; background: none; border: 0; border-radius: 8px; padding: 7px 9px; cursor: pointer; color: var(--c-ink);
      display: flex; flex-direction: column; gap: 2px; }
    .menu button:hover { background: var(--c-brand-soft); }
    .menu button span { font-size: 11.5px; color: var(--c-muted); }
    .unsaved { font-size: 12px; font-weight: 700; color: var(--c-warn); margin-right: 4px; }
    .restoring { margin: 0; padding: 8px 14px; font-size: 12.5px; background: var(--c-info-soft); color: var(--c-info); }
    .editor-body { display: grid; grid-template-columns: 1fr; }
    .editor-body.with-guide { grid-template-columns: minmax(0, 1fr) 280px; }
    .editor { width: 100%; box-sizing: border-box; height: 680px; resize: vertical; border: 0; outline: none; padding: 16px 18px;
      font-family: ui-monospace, SFMono-Regular, Consolas, monospace; font-size: 12.8px; line-height: 1.65; color: var(--c-ink);
      background: var(--c-surface); border-radius: 0 0 var(--c-radius) var(--c-radius); }
    .guide { border-left: 1px solid var(--c-line-2); padding: 14px 16px; font-size: 12.5px; overflow-y: auto; max-height: 680px; }
    .guide h3 { margin: 0 0 8px; font-size: 13px; color: var(--c-ink); }
    .guide dl { margin: 0; display: grid; gap: 4px; }
    .guide dt { margin-top: 6px; }
    .guide dd { margin: 0; color: var(--c-muted); }
    .guide-note { margin: 12px 0 0; color: var(--c-muted); font-size: 12px; }
    code { font-family: ui-monospace, SFMono-Regular, Consolas, monospace; font-size: 11.8px; color: var(--c-ink); }
    .history { display: grid; grid-template-columns: 280px minmax(0, 1fr); gap: 12px; align-items: start; }
    .versions { padding: 8px; max-height: 740px; overflow-y: auto; }
    .v-item { display: flex; gap: 10px; padding: 10px; border-radius: 10px; cursor: pointer; position: relative; }
    .v-item:hover { background: var(--c-surface-2); }
    .v-item.on { background: var(--c-brand-soft); }
    .v-dot { width: 10px; height: 10px; border-radius: 50%; border: 2px solid var(--c-line); margin-top: 4px; flex: none; background: var(--c-surface); }
    .v-dot.cur { border-color: var(--c-send); background: var(--c-send); }
    .v-main { display: flex; flex-direction: column; gap: 2px; min-width: 0; }
    .v-top { display: flex; gap: 6px; align-items: center; color: var(--c-ink); }
    .v-meta { font-size: 11.5px; color: var(--c-muted); }
    .v-note { font-size: 12.5px; color: var(--c-ink-2); }
    .viewer { padding: 14px 16px; min-width: 0; }
    .viewer--empty { padding: 40px; text-align: center; color: var(--c-muted); }
    .viewer-head { display: flex; justify-content: space-between; align-items: center; gap: 10px; flex-wrap: wrap; margin-bottom: 10px; color: var(--c-ink); }
    .viewer-actions { display: flex; gap: 6px; align-items: center; flex-wrap: wrap; }
    .muted { color: var(--c-muted); }
    .small { font-size: 12px; }
    .plain, .diff { margin: 0; max-height: 640px; overflow: auto; font-family: ui-monospace, SFMono-Regular, Consolas, monospace; font-size: 12.3px;
      line-height: 1.6; white-space: pre-wrap; word-break: break-word; background: var(--c-surface-2); border-radius: 10px; padding: 12px; color: var(--c-ink); }
    .diff { padding: 6px 0; }
    .dl { display: grid; grid-template-columns: 22px 1fr; padding: 0 10px; }
    .dl .sign { color: var(--c-muted); user-select: none; }
    .dl[data-k='added'] { background: color-mix(in srgb, var(--c-send) 16%, transparent); }
    .dl[data-k='removed'] { background: color-mix(in srgb, var(--c-danger) 14%, transparent); text-decoration: line-through; text-decoration-color: color-mix(in srgb, var(--c-danger) 60%, transparent); }
    .diff-sum { margin: 0 0 8px; font-size: 12.5px; color: var(--c-muted); }
    .area { height: auto; padding: 7px 9px; line-height: 1.45; resize: vertical; }
    .mfoot { margin: 0; padding: 10px 18px; }
    @media (max-width: 1100px) { .layout, .history { grid-template-columns: 1fr; } .list { height: auto; max-height: 420px; } .editor-body.with-guide { grid-template-columns: 1fr; } }
  `]
})
export class ContractTemplatesPageComponent implements OnInit {
  private api = inject(ContractApiService);
  private toast = inject(ToastService);
  private destroyRef = inject(DestroyRef);
  private cdr = inject(ChangeDetectorRef);

  @ViewChild('editor') editor?: ElementRef<HTMLTextAreaElement>;

  readonly kindFilters: { value: KindFilter; label: string }[] = [{ value: 'ALL', label: 'All' }, { value: 'ORDER', label: 'Orders' }, { value: 'NDA', label: 'NDAs' }];
  readonly snippets = [
    { label: 'Section heading', hint: '## 1. HEADING', text: '## 1. HEADING\n' },
    { label: 'Smaller heading', hint: '### Heading', text: '### Heading\n' },
    { label: 'Numbered clause', hint: '1.1 text', text: '1.1 Text of the clause.\n' },
    { label: 'Sub-clause', hint: '(a) text', text: '(a) Text of the sub-clause.\n' },
    { label: 'Paragraph only for Indian customers', hint: '{{#if customer.indian}}…{{/if}}', text: '{{#if customer.indian}}Text for customers in India.{{else}}Text for customers elsewhere.{{/if}}\n' },
    { label: 'Table', hint: '| Header | Header |', text: '| Sl. No. | Item |\n| 1. | First |\n' },
    { label: 'Page break', hint: '{{pagebreak}}', text: '{{pagebreak}}\n' }
  ];

  readonly docs = signal<TemplateDoc[]>([]);
  readonly kindFilter = signal<KindFilter>('ALL');
  readonly search = signal('');
  readonly showArchived = signal(false);
  readonly selected = signal<TemplateDoc | null>(null);
  readonly pane = signal<Pane>('editor');
  readonly versions = signal<TemplateVersion[]>([]);
  readonly viewing = signal<TemplateVersion | null>(null);
  readonly compare = signal(false);
  readonly reference = signal<TemplateReference | null>(null);
  readonly busy = signal(false);
  readonly dirty = signal(false);
  readonly showGuide = signal(true);
  readonly menu = signal<'insert' | 'field' | 'block' | null>(null);
  readonly restoredFrom = signal<number | null>(null);
  readonly creating = signal<NewTemplate | null>(null);
  readonly details = signal<{ id: string; name: string; description: string } | null>(null);
  readonly noting = signal(false);

  /** The saved text of the current version, to know what changed in the editor. */
  private savedText = '';
  private currentBody = '';
  text = '';
  note = '';
  fieldSearch = '';

  readonly filtered = computed(() => {
    const q = this.search().trim().toLowerCase();
    return this.docs().filter(d => (this.kindFilter() === 'ALL' || d.kind === this.kindFilter())
      && (this.showArchived() || !d.archived)
      && (!q || d.name.toLowerCase().includes(q) || (d.description ?? '').toLowerCase().includes(q)));
  });

  readonly diff = computed<DiffLine[]>(() => {
    const v = this.viewing();
    return v ? lineDiff(v.body ?? '', this.currentBody) : [];
  });

  private live = inject(LiveUpdatesService);

  constructor() {
    // Templates added or changed by someone else; never while this user has unsaved changes or a dialog open.
    onLiveChanges(this.live.watch(c => c.type === 'TEMPLATE'), batch => {
      if (this.dirty() || this.busy() || this.creating() || this.details()) return;
      const sel = this.selected();
      if (sel && batch.changes.some(c => c.recordId === sel.id)) this.refreshSelected(sel.id);
      else this.loadDocs();
    });
  }

  ngOnInit(): void {
    this.api.templateReference().pipe(takeUntilDestroyed(this.destroyRef)).subscribe({ next: r => { this.reference.set(r.data); this.cdr.markForCheck(); } });
    this.loadDocs();
  }

  private loadDocs(selectId?: string): void {
    this.api.templates().pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: r => {
        this.docs.set(r.data);
        const want = selectId ?? this.selected()?.id;
        const next = r.data.find(d => d.id === want) ?? r.data.find(d => d.isDefault && d.kind === 'ORDER') ?? r.data[0] ?? null;
        if (next && next.id !== this.selected()?.id) this.load(next);
        else this.selected.set(next);
        this.cdr.markForCheck();
      },
      error: err => this.toast.error(err, 'Could not load the templates')
    });
  }

  // ─── Selecting and loading a template ──────────────────────────────────────

  select(d: TemplateDoc): void {
    if (d.id === this.selected()?.id) return;
    if (this.dirty() && !confirm('Discard the unsaved changes to this template?')) return;
    this.load(d);
  }

  private load(d: TemplateDoc): void {
    this.selected.set(d);
    this.pane.set('editor');
    this.viewing.set(null);
    this.compare.set(false);
    this.restoredFrom.set(null);
    this.menu.set(null);
    this.versions.set([]);
    if (!d.currentVersionId) { this.text = ''; this.savedText = ''; this.dirty.set(false); return; }
    this.api.templateVersion(d.currentVersionId).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: r => {
        this.text = r.data.body ?? '';
        this.savedText = this.text;
        this.currentBody = this.text;
        this.dirty.set(false);
        this.cdr.markForCheck();
      },
      error: err => this.toast.error(err, 'Could not load the template')
    });
  }

  openHistory(): void {
    this.pane.set('history');
    const d = this.selected();
    if (!d) return;
    this.api.templateVersions(d.id).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: r => { this.versions.set(r.data); this.cdr.markForCheck(); },
      error: err => this.toast.error(err, 'Could not load the history')
    });
  }

  viewVersion(v: TemplateVersion): void {
    if (v.body !== null) { this.viewing.set(v); return; }
    this.api.templateVersion(v.id).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: r => { this.viewing.set(r.data); this.cdr.markForCheck(); }
    });
  }

  restore(v: TemplateVersion): void {
    if (this.dirty() && !confirm('Replace the unsaved changes in the editor with version ' + v.version + '?')) return;
    this.text = v.body ?? '';
    this.restoredFrom.set(v.version);
    this.dirty.set(this.text !== this.savedText);
    this.pane.set('editor');
  }

  diffSummary(): string {
    const lines = this.diff();
    const added = lines.filter(l => l.kind === 'added').length;
    const removed = lines.filter(l => l.kind === 'removed').length;
    if (!added && !removed) return 'Same wording as the current version.';
    return `Compared with the current version: ${added} line${added === 1 ? '' : 's'} added, ${removed} removed (green: only in the current version, red: only in this one).`;
  }

  // ─── Editing ───────────────────────────────────────────────────────────────

  onEdit(): void { this.dirty.set(this.text !== this.savedText); }

  toggleMenu(m: 'insert' | 'field' | 'block'): void {
    this.menu.set(this.menu() === m ? null : m);
    this.fieldSearch = '';
  }

  fieldsMatching(): { name: string; meaning: string }[] {
    const q = this.fieldSearch.trim().toLowerCase();
    return (this.reference()?.fields ?? []).filter(f => !q || f.name.toLowerCase().includes(q) || f.meaning.toLowerCase().includes(q));
  }

  insert(token: string): void {
    this.menu.set(null);
    const el = this.editor?.nativeElement;
    const start = el?.selectionStart ?? this.text.length;
    const end = el?.selectionEnd ?? start;
    this.text = this.text.slice(0, start) + token + this.text.slice(end);
    this.onEdit();
    setTimeout(() => { if (el) { el.focus(); el.selectionStart = el.selectionEnd = start + token.length; } });
  }

  wrapBold(): void {
    const el = this.editor?.nativeElement;
    if (!el) return;
    const start = el.selectionStart, end = el.selectionEnd;
    const chosen = this.text.slice(start, end) || 'bold text';
    this.text = this.text.slice(0, start) + '**' + chosen + '**' + this.text.slice(end);
    this.onEdit();
    setTimeout(() => { el.focus(); el.selectionStart = start + 2; el.selectionEnd = start + 2 + chosen.length; });
  }

  discard(): void {
    this.text = this.savedText;
    this.restoredFrom.set(null);
    this.dirty.set(false);
  }

  askNote(): void { this.note = this.restoredFrom() ? `Restored version ${this.restoredFrom()}` : ''; this.noting.set(true); }

  save(): void {
    const d = this.selected();
    if (!d) return;
    this.run(this.api.saveTemplateVersion(d.id, this.text, this.note.trim() || null), r => {
      const v = (r as { data: TemplateVersion }).data;
      this.toast.success(`Version ${v.version} saved`);
      this.savedText = this.text;
      this.currentBody = this.text;
      this.dirty.set(false);
      this.restoredFrom.set(null);
      this.noting.set(false);
      this.versions.set([]);
      this.viewing.set(null);
      this.loadDocs(d.id);
    });
  }

  preview(body: string): void {
    const d = this.selected();
    if (!d) return;
    this.busy.set(true);
    this.api.previewTemplate(d.id, body).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: blob => {
        this.busy.set(false);
        const url = URL.createObjectURL(blob);
        window.open(url, '_blank');
        setTimeout(() => URL.revokeObjectURL(url), 60_000);
        this.cdr.markForCheck();
      },
      error: async err => {
        this.busy.set(false);
        // the error comes back as a file; read the message out of it
        let message = 'Could not make the preview';
        try { message = JSON.parse(await (err?.error as Blob).text())?.message ?? message; } catch { /* keep the general message */ }
        this.toast.error(message);
        this.cdr.markForCheck();
      }
    });
  }

  // ─── Template actions ──────────────────────────────────────────────────────

  startNew(): void {
    this.creating.set({ kind: this.kindFilter() === 'NDA' ? 'NDA' : 'ORDER', name: '', description: '', copyFrom: '' });
  }

  duplicate(d: TemplateDoc): void {
    this.creating.set({ kind: d.kind, name: d.name + ' (copy)', description: d.description ?? '', copyFrom: d.id });
  }

  sameKind(kind: ContractKind): TemplateDoc[] { return this.docs().filter(d => d.kind === kind); }

  create(n: NewTemplate): void {
    if (this.dirty() && !confirm('Discard the unsaved changes to the current template?')) return;
    this.run(this.api.createTemplate(n.kind, n.name.trim(), n.description.trim() || null, n.copyFrom || null), r => {
      const d = (r as { data: TemplateDoc }).data;
      this.toast.success(`"${d.name}" created`);
      this.creating.set(null);
      this.dirty.set(false);
      this.kindFilter.set('ALL');
      this.loadDocs(d.id);
    });
  }

  editDetails(d: TemplateDoc): void { this.details.set({ id: d.id, name: d.name, description: d.description ?? '' }); }

  saveDetails(e: { id: string; name: string; description: string }): void {
    this.run(this.api.updateTemplate(e.id, e.name.trim(), e.description.trim() || null), () => {
      this.toast.success('Details saved');
      this.details.set(null);
      this.refreshSelected(e.id);
    });
  }

  makeDefault(d: TemplateDoc): void {
    this.run(this.api.makeTemplateDefault(d.id), () => { this.toast.success(`"${d.name}" is now the default`); this.refreshSelected(d.id); });
  }

  archive(d: TemplateDoc, archived: boolean): void {
    if (archived && !confirm(`Archive "${d.name}"? It will no longer be offered for new contracts; contracts that used it keep it.`)) return;
    this.run(this.api.archiveTemplate(d.id, archived), () => {
      this.toast.success(archived ? 'Template archived' : 'Template restored');
      if (archived) this.showArchived.set(true);
      this.refreshSelected(d.id);
    });
  }

  /** Reloads the list but keeps the editor as it is (only the template's details changed). */
  private refreshSelected(id: string): void {
    this.api.templates().pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: r => { this.docs.set(r.data); this.selected.set(r.data.find(d => d.id === id) ?? null); this.cdr.markForCheck(); }
    });
  }

  closeDialogs(): void { this.creating.set(null); this.details.set(null); this.noting.set(false); }

  blockMeaning(b: string): string {
    return ({
      'title-box': 'Order title, subtitle, agreement number and execution date',
      'signatures': 'The two signature tables (customer and Econz)',
      'schedule-A1': 'Licences: products, quantity, unit price, totals and tax',
      'schedule-A2': 'Professional services, same columns',
      'schedule-A3': 'Technical support services, same columns',
      'product-annexures': 'The annexures of the product categories on the order (set per category in Products & rates)'
    } as Record<string, string>)[b] ?? '';
  }

  private run(call: Observable<unknown>, after: (r: unknown) => void): void {
    this.busy.set(true);
    call.pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: r => { this.busy.set(false); after(r); this.cdr.markForCheck(); },
      error: err => { this.busy.set(false); this.toast.error(err, 'That did not work'); this.cdr.markForCheck(); }
    });
  }
}

/** A line-by-line comparison (longest common subsequence): what the second text adds and what it drops from the first. */
export function lineDiff(from: string, to: string): DiffLine[] {
  const a = from.replace(/\r\n/g, '\n').split('\n');
  const b = to.replace(/\r\n/g, '\n').split('\n');
  const n = a.length, m = b.length;
  const lcs: number[][] = Array.from({ length: n + 1 }, () => new Array<number>(m + 1).fill(0));
  for (let i = n - 1; i >= 0; i--) {
    for (let j = m - 1; j >= 0; j--) {
      lcs[i][j] = a[i] === b[j] ? lcs[i + 1][j + 1] + 1 : Math.max(lcs[i + 1][j], lcs[i][j + 1]);
    }
  }
  const out: DiffLine[] = [];
  let i = 0, j = 0;
  while (i < n && j < m) {
    if (a[i] === b[j]) { out.push({ kind: 'same', text: a[i] }); i++; j++; }
    else if (lcs[i + 1][j] >= lcs[i][j + 1]) { out.push({ kind: 'removed', text: a[i] }); i++; }
    else { out.push({ kind: 'added', text: b[j] }); j++; }
  }
  while (i < n) out.push({ kind: 'removed', text: a[i++] });
  while (j < m) out.push({ kind: 'added', text: b[j++] });
  return out;
}
