import { ChangeDetectionStrategy, Component, EventEmitter, Input, OnChanges, Output, SimpleChanges, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { ReportBuilderApiService } from '../../../core/services/api/report-builder-api.service';
import {
  BuilderFieldInfo,
  FilterCondition,
  FilterGroup,
  OPERATOR_LABELS,
  VALUELESS_OPERATORS
} from './report-builder.models';
import { DateInputComponent } from '../../../shared/components/date-input/date-input.component';

interface FieldGroup { name: string; fields: BuilderFieldInfo[]; }

/**
 * Edits report filters: conditions inside a group are ANDed, groups are ORed.
 * Mutates the supplied array in place and emits `changed` after each edit.
 */
@Component({
  selector: 'crm-report-filter-editor',
  standalone: true,
  imports: [DateInputComponent, CommonModule, FormsModule],
  changeDetection: ChangeDetectionStrategy.Default,
  template: `
    <div class="fe-empty" *ngIf="groups.length === 0">
      No filters - the report includes every record you can access.
    </div>

    <ng-container *ngFor="let g of groups; let gi = index">
      <div class="fe-or" *ngIf="gi > 0"><span>OR</span></div>
      <div class="fe-group">
        <div class="fe-group-head">
          <span class="fe-group-title">{{ gi === 0 ? 'Match all of these' : 'Or match all of these' }}</span>
          <button type="button" class="fe-link danger" (click)="removeGroup(gi)">Remove group</button>
        </div>

        <div class="fe-cond" *ngFor="let c of g.conditions; let ci = index">
          <div class="fe-cond-row">
            <select class="fe-select fe-field" [ngModel]="c.field" (ngModelChange)="onFieldChange(c, $event)" aria-label="Field">
              <optgroup *ngFor="let fg of fieldGroups" [label]="fg.name">
                <option *ngFor="let f of fg.fields" [value]="f.key">{{ f.label }}</option>
              </optgroup>
            </select>

            <select class="fe-select fe-op" [ngModel]="c.op" (ngModelChange)="onOpChange(c, $event)" aria-label="Operator">
              <option *ngFor="let op of operatorsFor(c)" [value]="op">{{ opLabel(op) }}</option>
            </select>

            <button type="button" class="fe-x" (click)="removeCondition(g, ci, gi)" title="Remove condition" aria-label="Remove condition">
              <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>
            </button>
          </div>

          <div class="fe-value-row" *ngIf="!isValueless(c.op)">
            <!-- Multi-value -->
            <ng-container *ngIf="isMulti(c.op); else singleValue">
              <div class="fe-chips">
                <span class="fe-chip" *ngFor="let v of c.values; let vi = index">
                  {{ v === ME ? 'Me' : v }}
                  <button type="button" (click)="removeValue(c, vi)" aria-label="Remove value">×</button>
                </span>
                <select class="fe-select fe-add" *ngIf="optionsFor(c).length > 0" [ngModel]="''" (ngModelChange)="addValue(c, $event)" aria-label="Add value">
                  <option value="">+ Add value…</option>
                  <option *ngFor="let o of optionsFor(c)" [value]="o" [disabled]="(c.values || []).includes(o)">{{ o === ME ? 'Me (current user)' : o }}</option>
                </select>
                <input *ngIf="optionsFor(c).length === 0" class="fe-input" type="text" placeholder="Type a value and press Enter"
                       (keydown.enter)="addTyped(c, $event)"/>
              </div>
            </ng-container>

            <ng-template #singleValue>
              <ng-container [ngSwitch]="inputKind(c)">
                <select *ngSwitchCase="'options'" class="fe-select" [ngModel]="c.value" (ngModelChange)="c.value = $event; changed.emit()" aria-label="Value">
                  <option value="">Select…</option>
                  <option *ngIf="c.value && !optionsFor(c).includes(c.value)" [value]="c.value">{{ c.value }}</option>
                  <option *ngFor="let o of optionsFor(c)" [value]="o">{{ o === ME ? 'Me (current user)' : o }}</option>
                </select>

                <ng-container *ngSwitchCase="'number'">
                  <input class="fe-input" type="number" [ngModel]="c.value" (ngModelChange)="c.value = $event === null ? '' : '' + $event; changed.emit()" placeholder="Value"/>
                  <ng-container *ngIf="c.op === 'BETWEEN'">
                    <span class="fe-and">and</span>
                    <input class="fe-input" type="number" [ngModel]="c.value2" (ngModelChange)="c.value2 = $event === null ? '' : '' + $event; changed.emit()" placeholder="Value"/>
                  </ng-container>
                  <span class="fe-suffix" *ngIf="c.op === 'IN_LAST_DAYS'">days</span>
                </ng-container>

                <ng-container *ngSwitchCase="'date'">
                  <crm-date-input class="fe-input" [ngModel]="c.value" (ngModelChange)="c.value = $event; changed.emit()"></crm-date-input>
                  <ng-container *ngIf="c.op === 'BETWEEN'">
                    <span class="fe-and">and</span>
                    <crm-date-input class="fe-input" [ngModel]="c.value2" (ngModelChange)="c.value2 = $event; changed.emit()"></crm-date-input>
                  </ng-container>
                </ng-container>

                <input *ngSwitchDefault class="fe-input" type="text" [ngModel]="c.value" (ngModelChange)="c.value = $event; changed.emit()" placeholder="Value"/>
              </ng-container>
            </ng-template>
          </div>
        </div>

        <button type="button" class="fe-add-btn" (click)="addCondition(g)">+ Add condition</button>
      </div>
    </ng-container>

    <button type="button" class="fe-add-group" (click)="addGroup()">+ {{ groups.length === 0 ? 'Add filter' : 'Add OR group' }}</button>
  `,
  styles: [`
    :host { display: block; }
    .fe-empty { font-size: 10.5px; color: var(--text-muted); padding: 2px 0 8px; }
    .fe-group { border: 1px solid var(--border); border-radius: 10px; background: var(--bg-surface-subtle); padding: 8px 9px; display: flex; flex-direction: column; gap: 8px; }
    .fe-group-head { display: flex; justify-content: space-between; align-items: center; }
    .fe-group-title { font-size: 9.5px; font-weight: 700; letter-spacing: 0.04em; text-transform: uppercase; color: var(--text-secondary); }
    .fe-link { background: none; border: none; font-size: 10px; cursor: pointer; padding: 0; color: var(--brand-text); font-weight: 600; }
    .fe-link.danger { color: var(--danger); }
    .fe-link:hover { text-decoration: underline; }
    .fe-or { display: flex; align-items: center; gap: 8px; margin: 6px 0; }
    .fe-or::before, .fe-or::after { content: ''; flex: 1; height: 1px; background: var(--primary-200); }
    .fe-or span { font-size: 9px; font-weight: 800; color: var(--brand-text); letter-spacing: 0.08em; }

    .fe-cond { display: flex; flex-direction: column; gap: 5px; padding-bottom: 8px; border-bottom: 1px dashed var(--primary-100); }
    .fe-cond:last-of-type { border-bottom: 0; padding-bottom: 0; }
    .fe-cond-row { display: flex; gap: 5px; align-items: center; }
    .fe-value-row { display: flex; gap: 6px; align-items: center; flex-wrap: wrap; }
    .fe-select, .fe-input { height: 28px; font-size: 10.5px; border: 1px solid var(--border-dark); border-radius: 8px; background: var(--bg-surface); color: var(--text-primary); padding: 0 8px; box-sizing: border-box; min-width: 0; }
    .fe-input { flex: 1; outline: none; }
    .fe-input:focus { border-color: var(--primary); box-shadow: 0 0 0 2px rgba(10, 14, 35, 0.14); }
    .fe-field { flex: 1.6; }
    .fe-op { flex: 1; }
    .fe-value-row > .fe-select { flex: 1; }
    .fe-add { min-width: 130px; }
    .fe-and, .fe-suffix { font-size: 10px; color: var(--text-muted); }
    .fe-x { width: 24px; height: 24px; border: none; background: transparent; border-radius: 7px; color: var(--text-muted); cursor: pointer; display: flex; align-items: center; justify-content: center; flex-shrink: 0; }
    .fe-x:hover { background: var(--danger-light); color: var(--danger); }
    .fe-chips { display: flex; flex-wrap: wrap; gap: 5px; align-items: center; width: 100%; }
    .fe-chip { display: inline-flex; align-items: center; gap: 4px; background: var(--primary-100); color: var(--primary-800); font-size: 10px; font-weight: 600; padding: 3px 4px 3px 8px; border-radius: 999px; }
    .fe-chip button { border: none; background: transparent; color: inherit; cursor: pointer; font-size: 13px; line-height: 1; padding: 0 3px; border-radius: 50%; }
    .fe-chip button:hover { background: color-mix(in srgb, var(--text-muted) 8%, transparent); }
    .fe-add-btn, .fe-add-group { background: transparent; border: 1px dashed color-mix(in srgb, var(--primary) 40%, transparent); color: var(--brand-text); font-size: 10.5px; font-weight: 600; border-radius: 8px; cursor: pointer; padding: 5px 10px; align-self: flex-start; }
    .fe-add-btn:hover, .fe-add-group:hover { background: var(--primary-50); }
    .fe-add-group { margin-top: 8px; }
  `]
})
export class ReportFilterEditorComponent implements OnChanges {
  private api = inject(ReportBuilderApiService);

  @Input({ required: true }) groups!: FilterGroup[];
  @Input({ required: true }) fields!: BuilderFieldInfo[];
  @Input({ required: true }) objectKey!: string;
  @Output() changed = new EventEmitter<void>();

  readonly ME = '__ME__';
  fieldGroups: FieldGroup[] = [];

  private fieldMap = new Map<string, BuilderFieldInfo>();
  private options = signal<Record<string, string[]>>({});
  private requested = new Set<string>();

  ngOnChanges(changes: SimpleChanges): void {
    if (changes['fields'] || changes['objectKey']) {
      this.fieldMap = new Map(this.fields.map(f => [f.key, f]));
      const byGroup = new Map<string, BuilderFieldInfo[]>();
      for (const f of this.fields) {
        if (!byGroup.has(f.group)) byGroup.set(f.group, []);
        byGroup.get(f.group)!.push(f);
      }
      this.fieldGroups = [...byGroup.entries()].map(([name, fields]) => ({ name, fields }));
      if (changes['objectKey']) {
        this.requested.clear();
        this.options.set({});
      }
    }
    this.groups.forEach(g => g.conditions.forEach(c => this.ensureOptions(c.field)));
  }

  // ── Edits ──

  addGroup(): void {
    this.groups.push({ conditions: [this.newCondition()] });
    this.changed.emit();
  }

  removeGroup(gi: number): void {
    this.groups.splice(gi, 1);
    this.changed.emit();
  }

  addCondition(g: FilterGroup): void {
    g.conditions.push(this.newCondition());
    this.changed.emit();
  }

  removeCondition(g: FilterGroup, ci: number, gi: number): void {
    g.conditions.splice(ci, 1);
    if (g.conditions.length === 0) this.groups.splice(gi, 1);
    this.changed.emit();
  }

  onFieldChange(c: FilterCondition, key: string): void {
    c.field = key;
    const f = this.fieldMap.get(key);
    c.op = f ? this.defaultOp(f) : 'EQUALS';
    c.value = '';
    c.value2 = '';
    c.values = [];
    this.ensureOptions(key);
    this.changed.emit();
  }

  onOpChange(c: FilterCondition, op: string): void {
    c.op = op;
    if (!this.isMulti(op)) c.values = [];
    this.changed.emit();
  }

  addValue(c: FilterCondition, v: string): void {
    if (!v) return;
    c.values = [...(c.values ?? []), v];
    this.changed.emit();
  }

  addTyped(c: FilterCondition, e: Event): void {
    const input = e.target as HTMLInputElement;
    const v = input.value.trim();
    if (!v) return;
    c.values = [...(c.values ?? []), v];
    input.value = '';
    this.changed.emit();
  }

  removeValue(c: FilterCondition, i: number): void {
    c.values = (c.values ?? []).filter((_, idx) => idx !== i);
    this.changed.emit();
  }

  // ── View helpers ──

  operatorsFor(c: FilterCondition): string[] {
    const f = this.fieldMap.get(c.field);
    if (!f) return [];
    // Show the most useful operators first.
    const order = ['EQUALS', 'NOT_EQUALS', 'IN', 'NOT_IN', 'CONTAINS', 'NOT_CONTAINS', 'STARTS_WITH',
      'GT', 'GTE', 'LT', 'LTE', 'BETWEEN', 'ON', 'BEFORE', 'AFTER', 'IN_LAST_DAYS',
      'IS_TRUE', 'IS_FALSE', 'IS_EMPTY', 'IS_NOT_EMPTY'];
    return [...f.operators].sort((a, b) => order.indexOf(a) - order.indexOf(b));
  }

  opLabel(op: string): string {
    return OPERATOR_LABELS[op] ?? op;
  }

  isValueless(op: string): boolean {
    return VALUELESS_OPERATORS.has(op);
  }

  isMulti(op: string): boolean {
    return op === 'IN' || op === 'NOT_IN';
  }

  inputKind(c: FilterCondition): 'options' | 'number' | 'date' | 'text' {
    const f = this.fieldMap.get(c.field);
    if (!f) return 'text';
    if (f.type === 'NUMBER' || f.type === 'CURRENCY' || c.op === 'IN_LAST_DAYS') return 'number';
    if (f.type === 'DATE' || f.type === 'DATETIME') return 'date';
    const exact = c.op === 'EQUALS' || c.op === 'NOT_EQUALS';
    if (exact && this.optionsFor(c).length > 0) return 'options';
    return 'text';
  }

  optionsFor(c: FilterCondition): string[] {
    const f = this.fieldMap.get(c.field);
    if (!f) return [];
    const loaded = this.options()[c.field] ?? [];
    return f.type === 'USER' ? [this.ME, ...loaded] : loaded;
  }

  // ── Internals ──

  private newCondition(): FilterCondition {
    const f = this.fields[0];
    const c: FilterCondition = { field: f.key, op: this.defaultOp(f), value: '', value2: '', values: [] };
    this.ensureOptions(f.key);
    return c;
  }

  private defaultOp(f: BuilderFieldInfo): string {
    if (f.type === 'BOOLEAN') return 'IS_TRUE';
    if (f.type === 'NUMBER' || f.type === 'CURRENCY') return 'GTE';
    if (f.type === 'DATE' || f.type === 'DATETIME') return 'IN_LAST_DAYS';
    if (f.type === 'ENUM' || f.type === 'USER') return 'IN';
    return 'CONTAINS';
  }

  private ensureOptions(fieldKey: string): void {
    const f = this.fieldMap.get(fieldKey);
    if (!f || !(f.type === 'ENUM' || f.type === 'USER')) return;
    const key = `${this.objectKey}:${fieldKey}`;
    if (this.requested.has(key)) return;
    this.requested.add(key);
    this.api.getOptions(this.objectKey, fieldKey).subscribe({
      next: res => this.options.update(o => ({ ...o, [fieldKey]: res.data ?? [] })),
      error: () => this.requested.delete(key)
    });
  }
}
