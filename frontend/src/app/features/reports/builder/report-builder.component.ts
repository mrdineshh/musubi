import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { HttpErrorResponse } from '@angular/common/http';
import { ReportBuilderApiService } from '../../../core/services/api/report-builder-api.service';
import { AuthService } from '../../../core/auth/auth.service';
import { RbacService } from '../../../core/auth/rbac.service';
import { ToastService } from '../../../core/services/toast.service';
import { exportErrorMessage, googleAuthErrorMessage, openExportedSheet } from '../../../shared/utils/sheets-export.utils';
import { ConfirmDialogService } from '../../../core/services/confirm-dialog.service';
import { formatCrmCurrency, formatIndianNumber } from '../../../shared/utils/currency.utils';
import { formatCrmDate, formatCrmDateTime } from '../../../shared/utils/date.utils';
import { ReportChartComponent } from './report-chart.component';
import { ReportFilterEditorComponent } from './report-filter-editor.component';
import {
  AGGREGATION_LABELS,
  Aggregation,
  BuilderColumn,
  BuilderFieldInfo,
  BuilderMetadata,
  BuilderObjectInfo,
  BuilderResult,
  CHART_KIND_LABELS,
  ChartKind,
  DATE_PRESET_LABELS,
  FilterGroup,
  GRANULARITY_LABELS,
  Granularity,
  MetricSpec,
  REPORT_TEMPLATES,
  ReportDefinition,
  ReportTemplate,
  SavedReport,
  VALUELESS_OPERATORS,
  cloneDefinition,
  emptyDefinition
} from './report-builder.models';
import { DateInputComponent } from '../../../shared/components/date-input/date-input.component';

type Mode = 'list' | 'summary';

/**
 * Report Builder: pick an object, choose either a record list or a summary (group + metrics),
 * filter, run, chart, save and export. All field knowledge comes from the backend metadata so
 * new fields and custom properties appear here without frontend changes.
 */
@Component({
  selector: 'crm-report-builder',
  standalone: true,
  imports: [DateInputComponent, CommonModule, FormsModule, RouterLink, ReportChartComponent, ReportFilterEditorComponent],
  template: `
    @if (metaError()) {
      <div class="rb-state error">
        <p>The report builder could not be loaded.</p>
        <button class="btn btn-primary btn-sm" (click)="loadMetadata()">Try again</button>
      </div>
    } @else if (!meta()) {
      <div class="rb-state"><span class="rb-spinner"></span> Loading report builder…</div>
    } @else {
    <div class="rb">
      <!-- ─── Top bar ─────────────────────────────────────────────── -->
      <div class="rb-topbar">
        <div class="rb-title-wrap">
          <input class="rb-title" type="text" [(ngModel)]="def.title" maxlength="200"
                 placeholder="Untitled report" aria-label="Report name"/>
          @if (currentSaved(); as s) {
            <span class="rb-saved-chip" [class.shared]="s.sharing === 'EVERYONE'">
              {{ s.sharing === 'EVERYONE' ? 'Shared' : 'Private' }}{{ s.mine ? '' : ' · by ' + s.ownerName }}
            </span>
          }
        </div>

        <div class="rb-actions">
          <div class="rb-popover-wrap">
            <button class="btn btn-ghost btn-sm" (click)="toggleSavedMenu()" [class.active]="showSavedMenu()">
              <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M19 21l-7-5-7 5V5a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2z"/></svg>
              Saved reports <span class="rb-count">{{ saved().length }}</span>
            </button>
            @if (showSavedMenu()) {
              <div class="rb-menu-backdrop" (click)="showSavedMenu.set(false)"></div>
              <div class="rb-popover">
                <div class="rb-popover-head">Saved reports</div>
                @if (saved().length === 0) {
                  <div class="rb-popover-empty">Nothing saved yet. Build a report and press <strong>Save</strong>.</div>
                }
                <div class="rb-popover-list">
                  @for (s of saved(); track s.id) {
                    <div class="rb-saved-row" [class.current]="currentSaved()?.id === s.id">
                      <button class="rb-saved-open" (click)="openSaved(s)">
                        <span class="rb-saved-name">{{ s.name }}</span>
                        <span class="rb-saved-meta">
                          {{ objectLabel(s.objectType) }}
                          @if (s.sharing === 'EVERYONE') { · Shared }
                          @if (!s.mine) { · {{ s.ownerName }} }
                        </span>
                      </button>
                      @if (s.canEdit) {
                        <button class="rb-icon-btn danger" (click)="deleteSaved(s)" title="Delete report" aria-label="Delete report">
                          <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="3 6 5 6 21 6"/><path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6m5 0V4a1 1 0 0 1 1-1h2a1 1 0 0 1 1 1v2"/></svg>
                        </button>
                      }
                    </div>
                  }
                </div>
              </div>
            }
          </div>

          <button class="btn btn-ghost btn-sm" (click)="newReport()" title="Start a blank report">New</button>
          <button class="btn btn-ghost btn-sm" (click)="openSaveDialog()">Save</button>
          @if (rbac.can('report.export')) {
            <button class="btn btn-ghost btn-sm" (click)="exportToSheets()" [disabled]="exporting() || !result()">
              {{ exporting() ? 'Exporting…' : 'Export to Sheets' }}
            </button>
          }
          <button class="btn btn-primary btn-sm rb-run" (click)="run(true)" [disabled]="loading()">
            <svg width="12" height="12" viewBox="0 0 24 24" fill="currentColor"><polygon points="6 3 20 12 6 21 6 3"/></svg>
            {{ loading() ? 'Running…' : 'Run report' }}
          </button>
        </div>
      </div>

      <div class="rb-body">
        <!-- ─── Configuration ──────────────────────────────────────── -->
        <aside class="rb-config">
          <!-- Source -->
          <section class="rb-card">
            <h4 class="rb-card-title"><span class="rb-step">1</span> Data source</h4>
            <label class="rb-label">Report on</label>
            <select class="rb-select" [ngModel]="def.object" (ngModelChange)="onObjectChange($event)">
              @for (o of meta()!.objects; track o.key) { <option [value]="o.key">{{ o.label }}</option> }
            </select>

            <label class="rb-label">Report type</label>
            <div class="rb-seg">
              <button [class.on]="mode() === 'list'" (click)="setMode('list')">
                <strong>Record list</strong><span>One row per record</span>
              </button>
              <button [class.on]="mode() === 'summary'" (click)="setMode('summary')">
                <strong>Summary</strong><span>Group &amp; calculate</span>
              </button>
            </div>
          </section>

          <!-- Columns / Summarise -->
          @if (mode() === 'list') {
            <section class="rb-card">
              <h4 class="rb-card-title"><span class="rb-step">2</span> Columns <span class="rb-hint">{{ def.columns.length }} selected</span></h4>
              <div class="rb-col-list">
                @for (key of def.columns; track key; let i = $index) {
                  <div class="rb-col-item">
                    <span class="rb-col-name" [title]="fieldLabel(key)">{{ fieldLabel(key) }}</span>
                    <button class="rb-icon-btn" (click)="moveColumn(i, -1)" [disabled]="i === 0" title="Move up" aria-label="Move up"><svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"><polyline points="18 15 12 9 6 15"/></svg></button>
                    <button class="rb-icon-btn" (click)="moveColumn(i, 1)" [disabled]="i === def.columns.length - 1" title="Move down" aria-label="Move down"><svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"><polyline points="6 9 12 15 18 9"/></svg></button>
                    <button class="rb-icon-btn danger" (click)="removeColumn(i)" title="Remove" aria-label="Remove column">×</button>
                  </div>
                }
                @if (def.columns.length === 0) { <div class="rb-muted">Pick at least one column.</div> }
              </div>
              <button class="rb-dashed" (click)="showColumnPicker.set(!showColumnPicker())">
                {{ showColumnPicker() ? 'Done adding columns' : '+ Add or remove columns' }}
              </button>
              @if (showColumnPicker()) {
                <div class="rb-picker">
                  <input class="rb-input" type="search" placeholder="Search fields…" [ngModel]="columnSearch()" (ngModelChange)="columnSearch.set($event)"/>
                  <div class="rb-picker-list">
                    @for (g of pickerGroups(); track g.name) {
                      <div class="rb-picker-group">{{ g.name }}</div>
                      @for (f of g.fields; track f.key) {
                        <label class="rb-check">
                          <input type="checkbox" [checked]="def.columns.includes(f.key)" (change)="toggleColumn(f.key)"/>
                          <span>{{ f.label }}</span>
                          <em>{{ typeLabel(f.type) }}</em>
                        </label>
                      }
                    }
                    @if (pickerGroups().length === 0) { <div class="rb-muted">No fields match "{{ columnSearch() }}".</div> }
                  </div>
                </div>
              }
            </section>
          } @else {
            <section class="rb-card">
              <h4 class="rb-card-title"><span class="rb-step">2</span> Summarise</h4>

              <label class="rb-label">Group by <span class="rb-hint">up to two</span></label>
              @for (g of def.groupBy; track $index; let i = $index) {
                <div class="rb-row">
                  <select class="rb-select" [ngModel]="g.field" (ngModelChange)="setGroupField(i, $event)">
                    @for (f of groupableFields(); track f.key) { <option [value]="f.key">{{ f.label }}</option> }
                  </select>
                  @if (isTemporal(g.field)) {
                    <select class="rb-select rb-narrow" [ngModel]="g.granularity || 'MONTH'" (ngModelChange)="g.granularity = $event">
                      @for (gr of meta()!.granularities; track gr) { <option [value]="gr">{{ granularityLabel(gr) }}</option> }
                    </select>
                  }
                  <button class="rb-icon-btn danger" (click)="removeGroup(i)" title="Remove grouping" aria-label="Remove grouping">×</button>
                </div>
              }
              @if (def.groupBy.length < 2) {
                <button class="rb-dashed" (click)="addGroup()">+ {{ def.groupBy.length === 0 ? 'Add grouping' : 'Add second grouping' }}</button>
              }

              <label class="rb-label">Calculate</label>
              @for (m of def.metrics; track $index; let i = $index) {
                <div class="rb-row">
                  <select class="rb-select rb-narrow" [ngModel]="m.agg" (ngModelChange)="m.agg = $event">
                    @for (a of aggsFor(m); track a) { <option [value]="a">{{ aggLabel(a) }}</option> }
                  </select>
                  <select class="rb-select" [ngModel]="m.field || ''" (ngModelChange)="setMetricField(m, $event)">
                    <option value="">Number of records</option>
                    @for (f of metricFields(); track f.key) { <option [value]="f.key">{{ f.label }}</option> }
                  </select>
                  <button class="rb-icon-btn danger" (click)="removeMetric(i)" [disabled]="def.metrics.length === 1" title="Remove calculation" aria-label="Remove calculation">×</button>
                </div>
              }
              @if (def.metrics.length < 6) {
                <button class="rb-dashed" (click)="addMetric()">+ Add calculation</button>
              }
            </section>
          }

          <!-- Filters -->
          <section class="rb-card">
            <h4 class="rb-card-title"><span class="rb-step">3</span> Filters</h4>
            <crm-report-filter-editor [groups]="def.filters" [fields]="obj().fields" [objectKey]="def.object"/>
          </section>

          <!-- Date range -->
          <section class="rb-card">
            <h4 class="rb-card-title"><span class="rb-step">4</span> Date range</h4>
            <label class="rb-label">Filter dates by</label>
            <select class="rb-select" [(ngModel)]="def.dateField">
              @for (f of dateFields(); track f.key) { <option [value]="f.key">{{ f.label }}</option> }
            </select>
            <label class="rb-label">Period</label>
            <select class="rb-select" [(ngModel)]="def.datePreset">
              @for (p of meta()!.datePresets; track p) { <option [value]="p">{{ presetLabel(p) }}</option> }
            </select>
            @if (def.datePreset === 'CUSTOM') {
              <div class="rb-row">
                <crm-date-input class="rb-input" [(ngModel)]="def.dateFrom" ariaLabel="From date"></crm-date-input>
                <span class="rb-muted">to</span>
                <crm-date-input class="rb-input" [(ngModel)]="def.dateTo" ariaLabel="To date"></crm-date-input>
              </div>
            }
          </section>

          <!-- Sort -->
          <section class="rb-card">
            <h4 class="rb-card-title"><span class="rb-step">5</span> Order</h4>
            <label class="rb-label">Sort by</label>
            <div class="rb-row">
              <select class="rb-select" [(ngModel)]="def.sortKey">
                <option [ngValue]="undefined">{{ mode() === 'summary' ? 'Default (largest first)' : 'Default (newest first)' }}</option>
                @for (o of sortOptions(); track o.key) { <option [value]="o.key">{{ o.label }}</option> }
              </select>
              <select class="rb-select rb-narrow" [(ngModel)]="def.sortDirection">
                <option value="desc">High → low</option>
                <option value="asc">Low → high</option>
              </select>
            </div>
            @if (mode() === 'summary' && def.groupBy.length > 0) {
              <label class="rb-label">Show only the top</label>
              <select class="rb-select" [ngModel]="def.topN ?? 0" (ngModelChange)="def.topN = +$event || null">
                <option [ngValue]="0">All groups</option>
                @for (n of [5, 10, 15, 20, 30, 50]; track n) { <option [ngValue]="n">{{ n }} groups</option> }
              </select>
            }
          </section>
        </aside>

        <!-- ─── Results ───────────────────────────────────────────── -->
        <section class="rb-results">
          @if (error()) {
            <div class="rb-alert">{{ error() }}</div>
          }

          @if (!result() && !loading() && !error()) {
            <div class="rb-empty">
              <div class="rb-empty-icon">
                <svg width="30" height="30" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6"><line x1="18" y1="20" x2="18" y2="10"/><line x1="12" y1="20" x2="12" y2="4"/><line x1="6" y1="20" x2="6" y2="14"/></svg>
              </div>
              <h3>Build your report</h3>
              <p>Choose what to report on, add filters, then press <strong>Run report</strong>. Or start from a template:</p>
              <div class="rb-templates">
                @for (t of templates(); track t.name) {
                  <button class="rb-template" (click)="applyTemplate(t)">
                    <strong>{{ t.name }}</strong><span>{{ t.description }}</span>
                  </button>
                }
              </div>
            </div>
          }

          @if (loading() && !result()) {
            <div class="rb-state"><span class="rb-spinner"></span> Running report…</div>
          }

          @if (result(); as r) {
            <div class="rb-stats" [class.dim]="loading()">
              <div class="rb-stat">
                <span class="rb-stat-label">Records matched</span>
                <span class="rb-stat-value">{{ formatNumber(r.recordCount) }}</span>
              </div>
              @if (r.mode === 'SUMMARY') {
                <div class="rb-stat">
                  <span class="rb-stat-label">Groups</span>
                  <span class="rb-stat-value">{{ formatNumber(def.groupBy.length ? r.totalRows : 1) }}</span>
                </div>
              }
              @for (c of totalColumns(r); track c.key) {
                <div class="rb-stat">
                  <span class="rb-stat-label">{{ c.label }}</span>
                  <span class="rb-stat-value">{{ formatCell(c, r.totals[c.key]) }}</span>
                </div>
              }
            </div>

            @if (r.chart && r.mode === 'SUMMARY') {
              <div class="rb-card rb-chart-card" [class.dim]="loading()">
                <div class="rb-chart-head">
                  <h4 class="rb-card-title">{{ def.title || 'Chart' }}</h4>
                  <div class="rb-kinds" role="tablist">
                    @for (k of chartKinds(r); track k) {
                      <button [class.on]="chartKind() === k" (click)="chartKind.set(k); userPickedChart = true">{{ chartKindLabel(k) }}</button>
                    }
                  </div>
                </div>
                @if (chartKind() !== 'none') {
                  <crm-report-chart [chart]="r.chart" [kind]="chartKind()"/>
                }
              </div>
            }

            <div class="rb-card rb-table-card" [class.dim]="loading()">
              <div class="rb-table-scroll">
                <table class="rb-table">
                  <thead>
                    <tr>
                      @for (c of r.columns; track c.key) {
                        <th [class.num]="isNumeric(c)" (click)="sortBy(c)" [attr.aria-sort]="sortAria(c)">
                          <span>{{ c.label }}</span>
                          <i class="rb-sort" [class.on]="def.sortKey === c.key">{{ def.sortKey === c.key ? (def.sortDirection === 'asc' ? '▲' : '▼') : '⇅' }}</i>
                        </th>
                      }
                    </tr>
                  </thead>
                  <tbody>
                    @for (row of r.rows; track $index) {
                      <tr>
                        @for (c of r.columns; track c.key; let ci = $index) {
                          <td [class.num]="isNumeric(c)">
                            @if (ci === 0 && rowLink(row)) {
                              <a class="rb-link" [routerLink]="rowLink(row)!">{{ formatCell(c, row[c.key]) }}</a>
                            } @else {
                              {{ formatCell(c, row[c.key]) }}
                            }
                          </td>
                        }
                      </tr>
                    }
                    @if (r.rows.length === 0) {
                      <tr><td class="rb-no-rows" [attr.colspan]="r.columns.length">No records match these settings. Try widening the filters or date range.</td></tr>
                    }
                  </tbody>
                  @if (hasTotals(r) && r.rows.length > 0) {
                    <tfoot>
                      <tr>
                        @for (c of r.columns; track c.key; let ci = $index) {
                          <td [class.num]="isNumeric(c)">{{ r.totals[c.key] != null ? formatCell(c, r.totals[c.key]) : (ci === 0 ? 'Total' : '') }}</td>
                        }
                      </tr>
                    </tfoot>
                  }
                </table>
              </div>

              <div class="rb-pager">
                <span>{{ pageStart(r) }}–{{ pageEnd(r) }} of {{ formatNumber(r.totalRows) }}</span>
                <div class="rb-pager-ctrl">
                  <label>Rows
                    <select class="rb-select rb-tiny" [ngModel]="def.size" (ngModelChange)="onPageSize($event)">
                      @for (n of [25, 50, 100, 200]; track n) { <option [ngValue]="n">{{ n }}</option> }
                    </select>
                  </label>
                  <button class="btn btn-ghost btn-sm" (click)="goToPage(r.page - 1)" [disabled]="r.page === 0 || loading()">‹ Prev</button>
                  <span>Page {{ r.page + 1 }} / {{ Math.max(r.totalPages, 1) }}</span>
                  <button class="btn btn-ghost btn-sm" (click)="goToPage(r.page + 1)" [disabled]="r.page + 1 >= r.totalPages || loading()">Next ›</button>
                </div>
              </div>
            </div>
          }
        </section>
      </div>

      <!-- ─── Save dialog ─────────────────────────────────────────── -->
      @if (showSaveDialog()) {
        <div class="rb-modal-backdrop" (click)="showSaveDialog.set(false)">
          <div class="rb-modal" (click)="$event.stopPropagation()" role="dialog" aria-modal="true" aria-label="Save report">
            <h3>{{ saveAsNew() || !currentSaved() ? 'Save report' : 'Update saved report' }}</h3>
            <label class="rb-label">Name</label>
            <input class="rb-input" type="text" [(ngModel)]="saveName" maxlength="200" placeholder="e.g. Pipeline by owner" autofocus/>
            <label class="rb-label">Description <span class="rb-hint">optional</span></label>
            <textarea class="rb-input rb-textarea" [(ngModel)]="saveDescription" maxlength="1000" rows="2"></textarea>
            @if (rbac.can('report.create')) {
              <label class="rb-label">Who can open it</label>
              <select class="rb-select" [(ngModel)]="saveSharing">
                <option value="PRIVATE">Only me</option>
                <option value="EVERYONE">Everyone (each person still sees only the records they have access to)</option>
              </select>
            }
            @if (currentSaved()?.canEdit) {
              <label class="rb-check rb-check-inline">
                <input type="checkbox" [ngModel]="saveAsNew()" (ngModelChange)="saveAsNew.set($event)"/>
                <span>Save as a new report instead of replacing "{{ currentSaved()!.name }}"</span>
              </label>
            }
            <div class="rb-modal-actions">
              <button class="btn btn-ghost" (click)="showSaveDialog.set(false)">Cancel</button>
              <button class="btn btn-primary" (click)="confirmSave()" [disabled]="saving() || !saveName.trim()">{{ saving() ? 'Saving…' : 'Save' }}</button>
            </div>
          </div>
        </div>
      }
    </div>
    }
  `,
  styles: [`
    :host { display: block; }
    .rb { display: flex; flex-direction: column; gap: 10px; }
    .rb-state { display: flex; align-items: center; justify-content: center; gap: 10px; padding: 48px 0; color: var(--text-secondary); font-size: 11.5px; }
    .rb-state.error { flex-direction: column; }
    .rb-spinner { width: 16px; height: 16px; border-radius: 50%; border: 2px solid var(--green-100, #e4f1f9); border-top-color: var(--primary, #104b7f); animation: rb-spin 0.7s linear infinite; }
    @keyframes rb-spin { to { transform: rotate(360deg); } }

    /* Top bar */
    .rb-topbar { display: flex; align-items: center; justify-content: space-between; gap: 12px; flex-wrap: wrap; background: #fff; border: 1px solid var(--border); border-radius: 8px; padding: 8px 12px; box-shadow: var(--shadow-xs); }
    .rb-title-wrap { display: flex; align-items: center; gap: 10px; flex: 1; min-width: 240px; }
    .rb-title { flex: 1; max-width: 420px; border: 1px solid transparent; border-radius: 6px; padding: 5px 8px; font-size: 14px; font-weight: 700; color: var(--text-primary); background: transparent; outline: none; font-family: inherit; }
    .rb-title:hover { border-color: var(--border); }
    .rb-title:focus { border-color: var(--primary); box-shadow: 0 0 0 2px rgba(16, 75, 127, 0.14); background: #fff; }
    .rb-saved-chip { font-size: 9.5px; font-weight: 700; padding: 3px 8px; border-radius: 999px; background: var(--bg-surface-hover, #f2f4f6); color: var(--text-secondary); white-space: nowrap; }
    .rb-saved-chip.shared { background: var(--green-100, #e4f1f9); color: var(--green-800, #0b3a6b); }
    .rb-actions { display: flex; gap: 6px; align-items: center; flex-wrap: wrap; }
    .rb-run { gap: 6px; }
    .rb-count { background: var(--green-100, #e4f1f9); color: var(--green-800, #0b3a6b); border-radius: 999px; padding: 0 6px; font-size: 9.5px; font-weight: 700; margin-left: 4px; }
    .rb-popover-wrap { position: relative; }
    .rb-menu-backdrop { position: fixed; inset: 0; z-index: 40; }
    .rb-popover { position: absolute; right: 0; top: calc(100% + 6px); z-index: 41; width: 340px; background: #fff; border: 1px solid var(--green-100, #e4f1f9); border-radius: 10px; box-shadow: var(--shadow-lg); padding: 6px; }
    .rb-popover-head { padding: 6px 8px; font-size: 10px; font-weight: 700; letter-spacing: 0.05em; text-transform: uppercase; color: var(--text-muted); }
    .rb-popover-empty { padding: 10px 8px 12px; font-size: 11px; color: var(--text-muted); }
    .rb-popover-list { max-height: 320px; overflow-y: auto; scrollbar-width: thin; }
    .rb-saved-row { display: flex; align-items: center; border-radius: 6px; }
    .rb-saved-row:hover, .rb-saved-row.current { background: var(--green-50, #eef6fb); }
    .rb-saved-open { flex: 1; text-align: left; background: none; border: none; cursor: pointer; padding: 7px 8px; display: flex; flex-direction: column; gap: 1px; min-width: 0; font-family: inherit; }
    .rb-saved-name { font-size: 11.5px; font-weight: 600; color: var(--text-primary); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
    .rb-saved-meta { font-size: 9.5px; color: var(--text-muted); }

    /* Layout */
    .rb-body { display: grid; grid-template-columns: 340px minmax(0, 1fr); gap: 10px; align-items: start; }
    @media (max-width: 1100px) { .rb-body { grid-template-columns: 1fr; } }
    .rb-config { display: flex; flex-direction: column; gap: 8px; }
    .rb-results { display: flex; flex-direction: column; gap: 10px; min-width: 0; }

    .rb-card { background: #fff; border: 1px solid var(--border); border-radius: 8px; padding: 10px 12px; box-shadow: var(--shadow-xs); display: flex; flex-direction: column; gap: 6px; }
    .rb-card-title { margin: 0 0 2px; font-size: 11.5px; font-weight: 700; color: var(--text-primary); display: flex; align-items: center; gap: 7px; }
    .rb-step { width: 17px; height: 17px; border-radius: 50%; background: var(--green-100, #e4f1f9); color: var(--green-800, #0b3a6b); font-size: 9.5px; display: inline-flex; align-items: center; justify-content: center; font-weight: 800; }
    .rb-hint { margin-left: auto; font-size: 9.5px; font-weight: 500; color: var(--text-muted); }
    .rb-label { font-size: 10px; font-weight: 600; color: var(--text-secondary); margin-top: 4px; display: flex; gap: 6px; }
    .rb-label .rb-hint { margin-left: 0; }
    .rb-muted { font-size: 10.5px; color: var(--text-muted); }
    .rb-row { display: flex; gap: 5px; align-items: center; }
    .rb-select, .rb-input { height: 29px; font-size: 11px; border: 1px solid #d4d8dc; border-radius: 6px; background: #fff; color: var(--text-primary); padding: 0 8px; box-sizing: border-box; width: 100%; min-width: 0; font-family: inherit; outline: none; }
    .rb-input:focus { border-color: var(--primary); box-shadow: 0 0 0 2px rgba(16, 75, 127, 0.14); }
    .rb-textarea { height: auto; padding: 6px 8px; resize: vertical; }
    .rb-narrow { width: 128px; flex-shrink: 0; }
    .rb-tiny { width: 76px; display: inline-flex; height: 26px; white-space: nowrap; }

    .rb-seg { display: grid; grid-template-columns: 1fr 1fr; gap: 6px; }
    .rb-seg button { text-align: left; border: 1px solid var(--border); border-radius: 8px; background: #fff; padding: 7px 9px; cursor: pointer; display: flex; flex-direction: column; gap: 1px; font-family: inherit; transition: all 0.15s ease; }
    .rb-seg button strong { font-size: 11px; color: var(--text-primary); }
    .rb-seg button span { font-size: 9.5px; color: var(--text-muted); }
    .rb-seg button:hover { border-color: #9ba6b3; }
    .rb-seg button.on { border-color: var(--primary); background: var(--green-50, #eef6fb); box-shadow: 0 0 0 2px rgba(16, 75, 127, 0.12); }

    .rb-col-list { display: flex; flex-direction: column; gap: 3px; max-height: 250px; overflow-y: auto; scrollbar-width: thin; }
    .rb-col-item { display: flex; align-items: center; gap: 2px; background: var(--bg-surface-subtle, #f8fafc); border: 1px solid var(--border-light, #edeff2); border-radius: 6px; padding: 2px 3px 2px 9px; }
    .rb-col-name { flex: 1; font-size: 11px; font-weight: 500; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
    .rb-icon-btn { font-family: inherit; width: 22px; height: 22px; border: none; background: transparent; border-radius: 5px; cursor: pointer; color: var(--text-secondary); font-size: 13px; display: inline-flex; align-items: center; justify-content: center; flex-shrink: 0; }
    .rb-icon-btn:hover:not(:disabled) { background: var(--green-100, #e4f1f9); color: var(--green-800); }
    .rb-icon-btn.danger:hover:not(:disabled) { background: #fee2e2; color: #b91c1c; }
    .rb-icon-btn:disabled { opacity: 0.3; cursor: not-allowed; }
    .rb-dashed { background: transparent; border: 1px dashed rgba(16, 75, 127, 0.4); color: var(--primary); font-size: 10.5px; font-weight: 600; border-radius: 6px; cursor: pointer; padding: 6px 10px; text-align: center; font-family: inherit; }
    .rb-dashed:hover { background: var(--green-50, #eef6fb); }
    .rb-picker { border: 1px solid var(--border); border-radius: 8px; padding: 6px; display: flex; flex-direction: column; gap: 6px; background: var(--bg-surface-subtle, #f8fafc); }
    .rb-picker-list { max-height: 260px; overflow-y: auto; scrollbar-width: thin; }
    .rb-picker-group { font-size: 9px; font-weight: 800; letter-spacing: 0.06em; text-transform: uppercase; color: var(--text-muted); padding: 6px 4px 2px; }
    .rb-check { display: flex; align-items: center; gap: 7px; padding: 4px 4px; border-radius: 5px; font-size: 11px; cursor: pointer; }
    .rb-check:hover { background: var(--green-50, #eef6fb); }
    .rb-check input { accent-color: var(--primary, #104b7f); }
    .rb-check span { flex: 1; }
    .rb-check em { font-style: normal; font-size: 9px; color: var(--text-muted); }
    .rb-check-inline { margin-top: 6px; }

    /* Results */
    .rb-stats { display: grid; grid-template-columns: repeat(auto-fit, minmax(150px, 1fr)); gap: 8px; }
    .rb-stat { background: #fff; border: 1px solid var(--border); border-radius: 8px; padding: 8px 12px; display: flex; flex-direction: column; gap: 2px; box-shadow: var(--shadow-xs); min-width: 0; }
    .rb-stat-label { font-size: 9px; font-weight: 700; letter-spacing: 0.05em; text-transform: uppercase; color: var(--text-secondary); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
    .rb-stat-value { font-size: 17px; font-weight: 700; color: var(--text-primary); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
    .dim { opacity: 0.55; transition: opacity 0.15s ease; }

    .rb-chart-card { padding: 12px 14px 14px; }
    .rb-chart-head { display: flex; align-items: center; justify-content: space-between; gap: 10px; flex-wrap: wrap; margin-bottom: 6px; }
    .rb-kinds { display: inline-flex; background: var(--bg-surface-hover, #f2f4f6); border-radius: 8px; padding: 2px; flex-wrap: wrap; }
    .rb-kinds button { border: none; background: transparent; font-size: 10.5px; font-weight: 600; padding: 4px 10px; border-radius: 6px; cursor: pointer; color: var(--text-secondary); font-family: inherit; }
    .rb-kinds button.on { background: #fff; color: var(--primary); box-shadow: var(--shadow-xs); }

    .rb-table-card { padding: 0; overflow: hidden; gap: 0; }
    .rb-table-scroll { overflow: auto; max-height: 560px; scrollbar-width: thin; }
    .rb-table { width: 100%; border-collapse: separate; border-spacing: 0; font-size: 11px; }
    .rb-table th { position: sticky; top: 0; z-index: 1; background: var(--bg-surface-subtle, #f8fafc); text-align: left; font-size: 9.5px; font-weight: 700; letter-spacing: 0.04em; text-transform: uppercase; color: var(--text-secondary); padding: 9px 12px; border-bottom: 1px solid var(--border); cursor: pointer; white-space: nowrap; user-select: none; }
    .rb-table th:hover { color: var(--primary); }
    .rb-table th.num, .rb-table td.num { text-align: right; font-variant-numeric: tabular-nums; }
    .rb-sort { font-style: normal; font-size: 8.5px; margin-left: 5px; color: #b5bcc3; }
    .rb-sort.on { color: var(--primary); }
    .rb-table td { padding: 8px 12px; border-bottom: 1px solid var(--border-light, #edeff2); color: var(--text-primary); max-width: 320px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
    .rb-table tbody tr:hover td { background: var(--green-25, #f5f7f9); }
    .rb-table tfoot td { position: sticky; bottom: 0; background: var(--green-50, #eef6fb); font-weight: 700; border-top: 1px solid var(--green-200, #c4e0f2); border-bottom: 0; }
    .rb-no-rows { text-align: center; color: var(--text-muted); padding: 28px 12px !important; white-space: normal !important; }
    .rb-link { color: var(--primary); font-weight: 600; text-decoration: none; }
    .rb-link:hover { text-decoration: underline; }
    .rb-pager { display: flex; align-items: center; justify-content: space-between; flex-wrap: wrap; gap: 8px; padding: 8px 12px; border-top: 1px solid var(--border); font-size: 10.5px; color: var(--text-secondary); background: #fff; }
    .rb-pager-ctrl { display: flex; align-items: center; gap: 10px; }
    .rb-pager-ctrl label { display: inline-flex; align-items: center; gap: 6px; }

    .rb-alert { background: #fef2f2; border: 1px solid #fecaca; color: #b91c1c; border-radius: 8px; padding: 10px 12px; font-size: 11px; }
    .rb-empty { background: #fff; border: 1px dashed var(--green-200, #c4e0f2); border-radius: 10px; padding: 34px 20px 26px; text-align: center; }
    .rb-empty-icon { width: 54px; height: 54px; border-radius: 14px; background: var(--green-50, #eef6fb); color: var(--primary); display: inline-flex; align-items: center; justify-content: center; margin-bottom: 8px; }
    .rb-empty h3 { margin: 0 0 4px; font-size: 14px; }
    .rb-empty p { margin: 0 auto 16px; max-width: 460px; font-size: 11.5px; color: var(--text-secondary); }
    .rb-templates { display: grid; grid-template-columns: repeat(auto-fit, minmax(200px, 1fr)); gap: 8px; text-align: left; max-width: 760px; margin: 0 auto; }
    .rb-template { border: 1px solid var(--border); background: var(--bg-surface-subtle, #f8fafc); border-radius: 8px; padding: 10px 12px; cursor: pointer; display: flex; flex-direction: column; gap: 2px; font-family: inherit; transition: all 0.15s ease; }
    .rb-template:hover { border-color: var(--primary); background: var(--green-50, #eef6fb); transform: translateY(-1px); }
    .rb-template strong { font-size: 11.5px; color: var(--text-primary); }
    .rb-template span { font-size: 10px; color: var(--text-muted); }

    .rb-modal-backdrop { position: fixed; inset: 0; background: rgba(0, 24, 48, 0.45); backdrop-filter: blur(3px); z-index: 9999; display: flex; align-items: center; justify-content: center; padding: 12px; }
    .rb-modal { background: #fff; border-radius: 12px; width: 100%; max-width: 460px; padding: 18px 20px; box-shadow: var(--shadow-lg); display: flex; flex-direction: column; gap: 6px; }
    .rb-modal h3 { margin: 0 0 6px; font-size: 14px; }
    .rb-modal-actions { display: flex; justify-content: flex-end; gap: 8px; margin-top: 14px; }
  `]
})
export class ReportBuilderComponent implements OnInit {
  private api = inject(ReportBuilderApiService);
  private auth = inject(AuthService);
  private toast = inject(ToastService);
  private confirm = inject(ConfirmDialogService);
  readonly rbac = inject(RbacService);

  readonly Math = Math;
  /** Starting points for objects this user can report on (Campaigns needs its own permission). */
  readonly templates = computed(() => {
    const objects = this.meta()?.objects.map(o => o.key);
    return REPORT_TEMPLATES.filter(t => !objects || objects.includes(t.build().object));
  });

  meta = signal<BuilderMetadata | null>(null);
  metaError = signal(false);
  saved = signal<SavedReport[]>([]);
  currentSaved = signal<SavedReport | null>(null);

  mode = signal<Mode>('list');
  def!: ReportDefinition;

  result = signal<BuilderResult | null>(null);
  loading = signal(false);
  error = signal<string | null>(null);
  exporting = signal(false);

  chartKind = signal<ChartKind>('column');
  userPickedChart = false;

  showSavedMenu = signal(false);
  showColumnPicker = signal(false);
  columnSearch = signal('');

  showSaveDialog = signal(false);
  saveAsNew = signal(false);
  saving = signal(false);
  saveName = '';
  saveDescription = '';
  saveSharing: 'PRIVATE' | 'EVERYONE' = 'PRIVATE';

  /** Current object's metadata (falls back to a stub until metadata has loaded). */
  obj = computed<BuilderObjectInfo>(() => {
    const m = this.meta();
    const key = this.objectKey();
    return m?.objects.find(o => o.key === key) ?? { key, label: '', entityKind: '', defaultColumns: [], defaultDateField: '', fields: [] };
  });
  private objectKey = signal('DEALS');

  pickerGroups = computed(() => {
    const q = this.columnSearch().trim().toLowerCase();
    const groups = new Map<string, BuilderFieldInfo[]>();
    for (const f of this.obj().fields) {
      if (q && !f.label.toLowerCase().includes(q) && !f.group.toLowerCase().includes(q)) continue;
      if (!groups.has(f.group)) groups.set(f.group, []);
      groups.get(f.group)!.push(f);
    }
    return [...groups.entries()].map(([name, fields]) => ({ name, fields }));
  });

  ngOnInit(): void {
    this.loadMetadata();
    this.loadSaved();
  }

  // ─── Loading ────────────────────────────────────────────────────────────────

  loadMetadata(): void {
    this.metaError.set(false);
    this.api.getMetadata().subscribe({
      next: res => {
        this.meta.set(res.data);
        const first = res.data.objects.find(o => o.key === 'DEALS') ?? res.data.objects[0];
        this.startBlank(first.key);
      },
      error: () => this.metaError.set(true)
    });
  }

  private loadSaved(): void {
    this.api.listSaved().subscribe({
      next: res => this.saved.set(res.data ?? []),
      error: () => this.saved.set([])
    });
  }

  // ─── Report lifecycle ───────────────────────────────────────────────────────

  private startBlank(objectKey: string): void {
    const o = this.meta()!.objects.find(x => x.key === objectKey)!;
    this.objectKey.set(o.key);
    this.def = emptyDefinition(o.key, o.defaultColumns, o.defaultDateField);
    this.mode.set('list');
    this.currentSaved.set(null);
    this.result.set(null);
    this.error.set(null);
    this.userPickedChart = false;
  }

  newReport(): void {
    this.startBlank(this.def.object);
  }

  /** Switching what the report is on keeps the report type and the title, and re-runs when a result was on screen. */
  onObjectChange(key: string): void {
    const title = this.def.title;
    const wasSummary = this.mode() === 'summary';
    const hadResult = !!this.result();
    this.startBlank(key);
    this.def.title = title;
    if (wasSummary) {
      this.mode.set('summary');
      this.def.metrics = [{ field: null, agg: 'COUNT' }];
    }
    if (hadResult) this.run(true);
  }

  applyTemplate(t: ReportTemplate): void {
    const spec = t.build();
    this.startBlank(spec.object);
    const o = this.obj();
    Object.assign(this.def, spec, { title: t.name });
    if (!spec.columns) this.def.columns = [...o.defaultColumns];
    const isSummary = (spec.groupBy?.length ?? 0) > 0 || (spec.metrics?.length ?? 0) > 0;
    this.mode.set(isSummary ? 'summary' : 'list');
    if (!isSummary) this.def.metrics = [];
    this.run(true);
  }

  openSaved(s: SavedReport): void {
    const def = cloneDefinition(s.definition);
    this.objectKey.set(def.object);
    this.def = { ...emptyDefinition(def.object, this.obj().defaultColumns, this.obj().defaultDateField), ...def };
    this.def.filters = def.filters ?? [];
    this.def.groupBy = def.groupBy ?? [];
    this.def.metrics = def.metrics ?? [];
    this.def.columns = def.columns?.length ? def.columns : [...this.obj().defaultColumns];
    this.def.title = s.name;
    this.def.page = 0;
    this.mode.set(this.def.groupBy.length || this.def.metrics.length ? 'summary' : 'list');
    if (this.mode() === 'summary' && this.def.metrics.length === 0) this.def.metrics = [{ field: null, agg: 'COUNT' }];
    this.currentSaved.set(s);
    this.userPickedChart = false;
    this.showSavedMenu.set(false);
    this.run(true);
  }

  toggleSavedMenu(): void {
    this.showSavedMenu.update(v => !v);
    if (this.showSavedMenu()) this.loadSaved();
  }

  async deleteSaved(s: SavedReport): Promise<void> {
    const ok = await this.confirm.confirm({
      title: 'Delete saved report?',
      message: `"${s.name}" will be permanently deleted${s.sharing === 'EVERYONE' ? ' for everyone it is shared with' : ''}.`,
      confirmTheme: 'danger',
      confirmText: 'Delete'
    });
    if (!ok) return;
    this.api.deleteSaved(s.id).subscribe({
      next: () => {
        this.saved.update(list => list.filter(x => x.id !== s.id));
        if (this.currentSaved()?.id === s.id) this.currentSaved.set(null);
        this.toast.success('Report deleted');
      },
      error: err => this.toast.error(err, 'Could not delete the report.')
    });
  }

  // ─── Mode, columns, grouping, metrics ──────────────────────────────────────

  setMode(m: Mode): void {
    if (this.mode() === m) return;
    const hadResult = !!this.result();
    this.mode.set(m);
    this.def.sortKey = undefined;
    if (m === 'summary' && this.def.metrics.length === 0) this.def.metrics = [{ field: null, agg: 'COUNT' }];
    if (m === 'list' && this.def.columns.length === 0) this.def.columns = [...this.obj().defaultColumns];
    // Show the report in the new type right away instead of dropping back to the "Build your report" screen.
    if (hadResult) this.run(true);
    else this.result.set(null);
  }

  fieldLabel(key: string): string {
    return this.obj().fields.find(f => f.key === key)?.label ?? key;
  }

  typeLabel(t: string): string {
    return ({ TEXT: 'Text', ENUM: 'Choice', USER: 'User', NUMBER: 'Number', CURRENCY: 'Amount', DATE: 'Date', DATETIME: 'Date', BOOLEAN: 'Yes/No' } as Record<string, string>)[t] ?? t;
  }

  toggleColumn(key: string): void {
    const i = this.def.columns.indexOf(key);
    if (i >= 0) this.def.columns.splice(i, 1);
    else this.def.columns.push(key);
  }

  removeColumn(i: number): void {
    this.def.columns.splice(i, 1);
  }

  moveColumn(i: number, delta: number): void {
    const j = i + delta;
    if (j < 0 || j >= this.def.columns.length) return;
    [this.def.columns[i], this.def.columns[j]] = [this.def.columns[j], this.def.columns[i]];
  }

  groupableFields(): BuilderFieldInfo[] {
    return this.obj().fields.filter(f => f.groupable);
  }

  metricFields(): BuilderFieldInfo[] {
    return this.obj().fields.filter(f => f.type === 'CURRENCY' || f.type === 'NUMBER' || f.type === 'DATE' || f.type === 'DATETIME' || f.groupable);
  }

  dateFields(): BuilderFieldInfo[] {
    return this.obj().fields.filter(f => f.type === 'DATE' || f.type === 'DATETIME');
  }

  isTemporal(key: string): boolean {
    const t = this.obj().fields.find(f => f.key === key)?.type;
    return t === 'DATE' || t === 'DATETIME';
  }

  addGroup(): void {
    const taken = new Set(this.def.groupBy.map(g => g.field));
    const f = this.groupableFields().find(x => !taken.has(x.key)) ?? this.groupableFields()[0];
    if (!f) return;
    this.def.groupBy.push({ field: f.key, granularity: this.isTemporal(f.key) ? 'MONTH' : undefined });
  }

  setGroupField(i: number, key: string): void {
    this.def.groupBy[i] = { field: key, granularity: this.isTemporal(key) ? 'MONTH' : undefined };
  }

  removeGroup(i: number): void {
    this.def.groupBy.splice(i, 1);
    this.def.sortKey = undefined;
  }

  addMetric(): void {
    this.def.metrics.push({ field: null, agg: 'COUNT' });
  }

  removeMetric(i: number): void {
    if (this.def.metrics.length > 1) this.def.metrics.splice(i, 1);
    this.def.sortKey = undefined;
  }

  setMetricField(m: MetricSpec, key: string): void {
    m.field = key || null;
    const allowed = this.aggsFor(m);
    if (!allowed.includes(m.agg)) {
      m.agg = allowed.includes('SUM') ? 'SUM' : allowed[0];
    } else if (m.field && m.agg === 'COUNT' && allowed.includes('SUM')) {
      m.agg = 'SUM';
    }
  }

  aggsFor(m: MetricSpec): Aggregation[] {
    if (!m.field) return ['COUNT'];
    return this.obj().fields.find(f => f.key === m.field)?.aggregations ?? ['COUNT'];
  }

  aggLabel(a: Aggregation): string {
    return AGGREGATION_LABELS[a];
  }

  granularityLabel(g: Granularity): string {
    return GRANULARITY_LABELS[g];
  }

  presetLabel(p: string): string {
    return DATE_PRESET_LABELS[p] ?? p;
  }

  objectLabel(key: string): string {
    return this.meta()?.objects.find(o => o.key === key)?.label ?? key;
  }

  sortOptions(): { key: string; label: string }[] {
    if (this.mode() === 'list') {
      return this.def.columns.map(k => ({ key: k, label: this.fieldLabel(k) }));
    }
    const out: { key: string; label: string }[] = [];
    this.def.groupBy.forEach((g, i) => out.push({ key: `group_${i}`, label: this.fieldLabel(g.field) }));
    this.def.metrics.forEach((m, j) => out.push({ key: `metric_${j}`, label: this.metricLabel(m) }));
    return out;
  }

  private metricLabel(m: MetricSpec): string {
    const f = m.field ? this.fieldLabel(m.field) : 'records';
    return m.label || (m.field ? `${AGGREGATION_LABELS[m.agg]} of ${f}` : 'Number of records');
  }

  // ─── Running ────────────────────────────────────────────────────────────────

  private buildPayload(): ReportDefinition {
    const d = cloneDefinition(this.def);
    d.title = (d.title ?? '').trim();
    d.filters = this.cleanFilters(d.filters);
    if (this.mode() === 'list') {
      d.groupBy = [];
      d.metrics = [];
      d.topN = null;
    } else {
      d.columns = [];
      d.groupBy = d.groupBy.map(g => (this.isTemporal(g.field) ? g : { field: g.field }));
    }
    if (d.datePreset !== 'CUSTOM') {
      d.dateFrom = undefined;
      d.dateTo = undefined;
    }
    d.sortKey = d.sortKey || undefined;
    return d;
  }

  /** Drops half-filled conditions so a blank value never reaches the server. */
  private cleanFilters(groups: FilterGroup[]): FilterGroup[] {
    return groups
      .map(g => ({
        conditions: g.conditions.filter(c => {
          if (VALUELESS_OPERATORS.has(c.op)) return true;
          if (c.op === 'IN' || c.op === 'NOT_IN') return (c.values ?? []).length > 0;
          if (c.op === 'BETWEEN') return !!c.value && !!c.value2;
          return !!(c.value ?? '').trim();
        })
      }))
      .filter(g => g.conditions.length > 0);
  }

  run(resetPage: boolean): void {
    if (this.mode() === 'list' && this.def.columns.length === 0) {
      this.error.set('Pick at least one column to show.');
      return;
    }
    if (resetPage) this.def.page = 0;
    this.error.set(null);
    this.loading.set(true);
    const payload = this.buildPayload();
    payload.page = this.def.page;
    payload.size = this.def.size;

    this.api.run(payload).subscribe({
      next: res => {
        this.loading.set(false);
        this.result.set(res.data);
        this.pickDefaultChart(res.data);
      },
      error: (err: HttpErrorResponse) => {
        this.loading.set(false);
        this.error.set(err.error?.error?.message || err.error?.message || 'The report could not be run. Please check your settings and try again.');
      }
    });
  }

  private pickDefaultChart(r: BuilderResult): void {
    if (!r.chart) return;
    const kinds = this.chartKinds(r);
    if (this.userPickedChart && kinds.includes(this.chartKind())) return;
    const temporal = this.def.groupBy.length > 0 && this.isTemporal(this.def.groupBy[0].field);
    if (this.def.groupBy.length === 2) this.chartKind.set('stacked');
    else if (temporal) this.chartKind.set('column');
    else this.chartKind.set(r.chart.labels.length <= 6 && r.chart.series.length === 1 ? 'donut' : 'bar');
  }

  chartKinds(r: BuilderResult): ChartKind[] {
    const kinds: ChartKind[] = ['column', 'bar', 'line', 'area'];
    if (this.def.groupBy.length === 2) kinds.splice(1, 0, 'stacked');
    // Donut / pie show one series, so they only make sense when there is exactly one.
    if ((r.chart?.series.length ?? 0) <= 1) kinds.push('donut', 'pie');
    kinds.push('none');
    return kinds;
  }

  chartKindLabel(k: ChartKind): string {
    return CHART_KIND_LABELS[k];
  }

  sortBy(c: BuilderColumn): void {
    if (this.def.sortKey === c.key) {
      this.def.sortDirection = this.def.sortDirection === 'asc' ? 'desc' : 'asc';
    } else {
      this.def.sortKey = c.key;
      this.def.sortDirection = c.role === 'GROUP' || this.isTextual(c) ? 'asc' : 'desc';
    }
    this.run(true);
  }

  sortAria(c: BuilderColumn): string | null {
    if (this.def.sortKey !== c.key) return null;
    return this.def.sortDirection === 'asc' ? 'ascending' : 'descending';
  }

  goToPage(p: number): void {
    this.def.page = Math.max(0, p);
    this.run(false);
  }

  onPageSize(size: number): void {
    this.def.size = +size;
    this.run(true);
  }

  // ─── Save / export ──────────────────────────────────────────────────────────

  openSaveDialog(): void {
    const cur = this.currentSaved();
    this.saveName = (this.def.title ?? '').trim() || cur?.name || '';
    this.saveDescription = cur?.description ?? '';
    this.saveSharing = cur?.sharing ?? 'PRIVATE';
    this.saveAsNew.set(!cur?.canEdit);
    this.showSaveDialog.set(true);
  }

  confirmSave(): void {
    const name = this.saveName.trim();
    if (!name) return;
    const def = this.buildPayload();
    def.title = name;
    const body = {
      name,
      description: this.saveDescription.trim() || undefined,
      sharing: this.rbac.can('report.create') ? this.saveSharing : ('PRIVATE' as const),
      definition: def
    };
    const cur = this.currentSaved();
    const update = !!cur && cur.canEdit && !this.saveAsNew();

    this.saving.set(true);
    const call = update ? this.api.updateSaved(cur!.id, body) : this.api.createSaved(body);
    call.subscribe({
      next: res => {
        this.saving.set(false);
        this.showSaveDialog.set(false);
        this.currentSaved.set(res.data);
        this.def.title = res.data.name;
        this.loadSaved();
        this.toast.success(update ? 'Report updated' : 'Report saved');
      },
      error: err => {
        this.saving.set(false);
        this.toast.error(err, 'Could not save the report.');
      }
    });
  }

  async exportToSheets(): Promise<void> {
    if (this.exporting()) return;
    this.exporting.set(true);
    let token: string;
    try {
      token = await this.auth.getGoogleDriveAccessToken();
    } catch (e) {
      this.exporting.set(false);
      this.toast.show(googleAuthErrorMessage(e), 'error');
      return;
    }
    const payload = this.buildPayload();
    if (!payload.title) payload.title = `${this.objectLabel(payload.object)} report`;
    this.api.exportToSheets(token, payload).subscribe({
      next: res => {
        this.exporting.set(false);
        if (res.data) {
          openExportedSheet(res.data, this.toast, 'Report exported to Google Sheets.');
        }
      },
      error: (err: HttpErrorResponse) => {
        this.exporting.set(false);
        if (err.status === 409) this.auth.clearGoogleDriveToken();
        this.toast.show(exportErrorMessage(err), 'error');
      }
    });
  }

  // ─── Table helpers ──────────────────────────────────────────────────────────

  isNumeric(c: BuilderColumn): boolean {
    return c.type === 'NUMBER' || c.type === 'CURRENCY';
  }

  private isTextual(c: BuilderColumn): boolean {
    return c.type === 'TEXT' || c.type === 'ENUM' || c.type === 'USER';
  }

  formatNumber(n: number): string {
    return formatIndianNumber(n, 0);
  }

  formatCell(c: BuilderColumn, v: string | number | boolean | null | undefined): string {
    if (v === null || v === undefined || v === '') return '—';
    switch (c.type) {
      case 'CURRENCY': return formatCrmCurrency(v as number, 'INR');
      case 'NUMBER': return formatIndianNumber(v as number, 2);
      case 'DATE': return formatCrmDate(v as string);
      case 'DATETIME': return formatCrmDateTime(v as string);
      case 'BOOLEAN': return v === true ? 'Yes' : v === false ? 'No' : String(v);
      default: return String(v);
    }
  }

  totalColumns(r: BuilderResult): BuilderColumn[] {
    return r.columns.filter(c => c.role !== 'GROUP' && r.totals[c.key] != null && this.isNumeric(c)).slice(0, 4);
  }

  hasTotals(r: BuilderResult): boolean {
    return Object.keys(r.totals ?? {}).length > 0;
  }

  rowLink(row: Record<string, unknown>): string[] | null {
    const id = row['_id'];
    const kind = row['_kind'];
    if (typeof id !== 'string' || !id) return null;
    switch (kind) {
      case 'company': return ['/companies', id];
      case 'contact': return ['/contacts', id];
      case 'deal': return ['/deals', id];
      case 'campaign': return ['/campaigns', id];
      default: return null;
    }
  }

  pageStart(r: BuilderResult): number {
    return r.totalRows === 0 ? 0 : r.page * r.size + 1;
  }

  pageEnd(r: BuilderResult): number {
    return Math.min((r.page + 1) * r.size, r.totalRows);
  }
}
