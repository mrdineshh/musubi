import { Component, Input, OnInit, OnChanges, SimpleChanges, inject, signal, ChangeDetectionStrategy, ChangeDetectorRef } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import {
  CustomPropertyApiService,
  CustomPropertyValue,
  CustomPropertyDef,
  EntityType,
  DataType
} from '../../../core/services/api/custom-property-api.service';
import { DateInputComponent } from '../date-input/date-input.component';

export interface FormPropertyField {
  propertyId: string;
  internalName: string;
  label: string;
  dataType: DataType;
  enumOptions: string[];
  displayOrder: number;
  description: string | null;
  value: any;
}

@Component({
  selector: 'crm-custom-property-form-fields',
  standalone: true,
  imports: [DateInputComponent, CommonModule, FormsModule],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div *ngIf="fields().length > 0" class="custom-fields-section" [class.crm-form-section]="!card" [class.rf-section]="card">
      <header *ngIf="card" class="rf-section-head">
        <span class="rf-section-icon"><svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><line x1="4" y1="21" x2="4" y2="14"/><line x1="4" y1="10" x2="4" y2="3"/><line x1="12" y1="21" x2="12" y2="12"/><line x1="12" y1="8" x2="12" y2="3"/><line x1="20" y1="21" x2="20" y2="16"/><line x1="20" y1="12" x2="20" y2="3"/><line x1="1" y1="14" x2="7" y2="14"/><line x1="9" y1="8" x2="15" y2="8"/><line x1="17" y1="16" x2="23" y2="16"/></svg></span>
        <div class="rf-section-text">
          <h4 class="rf-section-title">Additional information</h4>
          <p class="rf-section-sub">More details about this record</p>
        </div>
      </header>
      <div *ngIf="!card" class="custom-fields-header crm-section-header">
        <h4 class="custom-fields-title crm-section-title">Additional information</h4>
        <div class="custom-fields-line crm-section-line"></div>
      </div>

      <div class="form-grid crm-form-grid">
        <div *ngFor="let field of fields()" class="form-group crm-form-group" [class.form-group--full]="field.dataType === 'TEXT' && ((field.description?.length ?? 0) > 40)">
          <label class="form-label crm-form-label" [for]="'form-cp-' + field.internalName">
            {{ field.label }}
          </label>

          <!-- TEXT -->
          <input *ngIf="field.dataType === 'TEXT'"
                 type="text" class="input crm-form-input"
                 [id]="'form-cp-' + field.internalName"
                 [(ngModel)]="fieldValues[field.internalName]"
                 [placeholder]="field.description || field.label">

          <!-- NUMBER -->
          <input *ngIf="field.dataType === 'NUMBER'"
                 type="number" class="input crm-form-input"
                 [id]="'form-cp-' + field.internalName"
                 [(ngModel)]="fieldValues[field.internalName]"
                 [placeholder]="field.label">

          <!-- URL -->
          <input *ngIf="field.dataType === 'URL'"
                 type="url" class="input crm-form-input"
                 [id]="'form-cp-' + field.internalName"
                 [(ngModel)]="fieldValues[field.internalName]"
                 placeholder="https://...">

          <!-- PHONE -->
          <input *ngIf="field.dataType === 'PHONE'"
                 type="tel" class="input crm-form-input"
                 [id]="'form-cp-' + field.internalName"
                 [(ngModel)]="fieldValues[field.internalName]"
                 placeholder="+1 (555) 000-0000">

          <!-- BOOLEAN -->
          <div *ngIf="field.dataType === 'BOOLEAN'" class="boolean-toggle-row">
            <button type="button" class="bool-btn"
                    [class.active-yes]="fieldValues[field.internalName] === true"
                    (click)="setBoolean(field.internalName, true)">
              <span class="bool-dot"></span> Yes
            </button>
            <button type="button" class="bool-btn"
                    [class.active-no]="fieldValues[field.internalName] === false"
                    (click)="setBoolean(field.internalName, false)">
              <span class="bool-dot"></span> No
            </button>
            <button type="button" class="bool-clear-btn"
                    *ngIf="fieldValues[field.internalName] !== null && fieldValues[field.internalName] !== undefined"
                    (click)="setBoolean(field.internalName, null)"
                    title="Clear / Unset value">
              ✕
            </button>
            <span *ngIf="fieldValues[field.internalName] === null || fieldValues[field.internalName] === undefined" class="bool-unset-label">Not set</span>
          </div>

          <!-- DATE -->
          <crm-date-input *ngIf="field.dataType === 'DATE'" class="input crm-form-input"
                 [inputId]="'form-cp-' + field.internalName"
                 [(ngModel)]="fieldValues[field.internalName]"></crm-date-input>

          <!-- DATETIME -->
          <crm-date-input *ngIf="field.dataType === 'DATETIME'" class="input crm-form-input"
                 [inputId]="'form-cp-' + field.internalName"
                 [(ngModel)]="fieldValues[field.internalName]" datetime></crm-date-input>

          <!-- ENUM -->
          <select *ngIf="field.dataType === 'ENUM'"
                  class="input filter-select crm-form-select"
                  [id]="'form-cp-' + field.internalName"
                  [(ngModel)]="fieldValues[field.internalName]">
            <option [value]="''">— Select —</option>
            <option *ngFor="let opt of (field.enumOptions || [])" [value]="opt">{{ opt }}</option>
          </select>
        </div>
      </div>
    </div>
  `,
  styles: [`
    .custom-fields-section {
      margin-top: 10px;
      margin-bottom: 6px;
      grid-column: 1 / -1;
    }
    .custom-fields-header {
      display: flex;
      align-items: center;
      gap: 8px;
      padding-bottom: 4px;
      border-bottom: 1px solid var(--border-light);
      margin-bottom: 6px;
    }
    .custom-fields-title {
      font-size: 9.5px;
      font-weight: 750;
      text-transform: uppercase;
      letter-spacing: 0.04em;
      color: var(--text-heading);
      margin: 0;
      white-space: nowrap;
    }
    .custom-fields-line {
      flex: 1;
      height: 1px;
      background: var(--border);
    }
    .form-grid {
      display: grid;
      grid-template-columns: repeat(2, minmax(0, 1fr));
      gap: 8px 12px;
      align-items: start;
    }
    .form-group {
      display: flex;
      flex-direction: column;
      gap: 3px;
      min-width: 0;
    }
    .form-group--full {
      grid-column: 1 / -1;
    }
    .form-label {
      font-size: 10px;
      font-weight: 600;
      color: var(--text-label);
      display: flex;
      align-items: center;
      gap: 3px;
      line-height: 1.3;
    }
    .input {
      width: 100%;
      height: 28px;
      padding: 0 9px;
      background-color: var(--bg-surface);
      border: 1px solid var(--border-dark);
      border-radius: 8px;
      color: var(--text-primary);
      font-family: inherit;
      font-size: 10.5px;
      font-weight: 450;
      transition: border-color 0.15s ease, box-shadow 0.15s ease;
      box-sizing: border-box;
    }
    .input:hover {
      border-color: var(--border-dark);
    }
    .input:focus {
      outline: none;
      border-color: var(--primary);
      box-shadow: 0 0 0 2px rgba(10, 14, 35, 0.14);
      background-color: var(--bg-surface);
    }
    .input::placeholder {
      color: var(--text-muted);
      font-weight: 400;
    }
    select.filter-select {
      appearance: none;
      -webkit-appearance: none;
      background-image: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='12' height='12' viewBox='0 0 24 24' fill='none' stroke='%23334155' stroke-width='2.2' stroke-linecap='round' stroke-linejoin='round'%3E%3Cpolyline points='6 9 12 15 18 9'%3E%3C/polyline%3E%3C/svg%3E");
      background-repeat: no-repeat;
      background-position: right 8px center;
      padding-right: 24px;
      cursor: pointer;
    }
    select.filter-select:hover:not(:disabled) {
      border-color: var(--border-dark);
      background-image: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='12' height='12' viewBox='0 0 24 24' fill='none' stroke='%230f172a' stroke-width='2.4' stroke-linecap='round' stroke-linejoin='round'%3E%3Cpolyline points='6 9 12 15 18 9'%3E%3C/polyline%3E%3C/svg%3E");
    }
    .boolean-toggle-row {
      display: flex;
      align-items: center;
      gap: 5px;
      height: 28px;
    }
    .bool-btn {
      display: inline-flex;
      align-items: center;
      gap: 4px;
      height: 26px;
      padding: 0 8px;
      border: 1px solid var(--border-dark);
      background: var(--bg-surface);
      border-radius: 8px;
      font-size: 9.5px;
      font-weight: 550;
      color: var(--text-secondary);
      cursor: pointer;
      transition: all 0.15s ease;
    }
    .bool-btn:hover {
      border-color: var(--border-dark);
      background: var(--bg-surface-hover);
      color: var(--text-primary);
    }
    .bool-btn.active-yes {
      background: var(--primary-50);
      border-color: var(--primary-300);
      color: var(--brand-text);
      font-weight: 600;
    }
    .bool-btn.active-yes .bool-dot {
      background: var(--primary);
    }
    .bool-btn.active-no {
      background: var(--danger-light);
      border-color: var(--danger-border);
      color: var(--danger);
      font-weight: 600;
    }
    .bool-btn.active-no .bool-dot {
      background: var(--danger);
    }
    .bool-dot {
      width: 5px;
      height: 5px;
      border-radius: 50%;
      background: var(--primary-100);
    }
    .bool-clear-btn {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      width: 18px;
      height: 18px;
      border-radius: 50%;
      border: 1px solid var(--border);
      background: var(--bg-surface-subtle);
      color: var(--text-muted);
      font-size: 9px;
      cursor: pointer;
      transition: all 0.15s ease;
    }
    .bool-clear-btn:hover {
      background: var(--bg-surface-hover);
      color: var(--text-primary);
    }
    .bool-unset-label {
      font-size: 9px;
      color: var(--text-muted);
      font-style: italic;
      margin-left: 2px;
    }
    @media (max-width: 640px) {
      .form-grid {
        grid-template-columns: 1fr;
      }
    }
  `]
})
export class CustomPropertyFormFieldsComponent implements OnInit, OnChanges {
  /** Draw as a section card (record forms) instead of a plain heading. */
  @Input() card = false;
  @Input({ required: true }) entityType!: EntityType;
  @Input() entityId?: string;

  private propApi = inject(CustomPropertyApiService);
  private cdr = inject(ChangeDetectorRef);

  fields = signal<FormPropertyField[]>([]);
  fieldValues: Record<string, any> = {};

  hasDescription(desc: string | null | undefined): boolean {
    return typeof desc === 'string' && desc.trim().length > 0;
  }

  ngOnInit() {
    this.loadFields();
  }

  ngOnChanges(changes: SimpleChanges) {
    if (changes['entityId'] && !changes['entityId'].firstChange) {
      this.loadFields();
    }
  }

  setBoolean(internalName: string, value: boolean | null) {
    this.fieldValues[internalName] = value;
    this.cdr.markForCheck();
  }

  private loadFields() {
    if (this.entityId) {
      // Edit mode: load existing property values
      this.propApi.getValues(this.entityType, this.entityId).subscribe({
        next: (res) => {
          if (res.data && res.data.length > 0) {
            this.fieldValues = {};
            const mapped: FormPropertyField[] = res.data.map((p) => {
              let val = p.value;
              if (p.dataType === 'BOOLEAN') {
                val = (typeof p.value === 'boolean') ? p.value : null;
              } else {
                val = (p.value !== null && p.value !== undefined) ? p.value : '';
              }
              this.fieldValues[p.internalName] = val;
              return {
                propertyId: p.propertyId,
                internalName: p.internalName,
                label: p.label,
                dataType: p.dataType,
                enumOptions: p.enumOptions || [],
                displayOrder: p.displayOrder ?? 0,
                description: p.description,
                value: val,
              };
            });
            this.fields.set(mapped);
            this.cdr.markForCheck();
          } else {
            this.loadDefinitionsFallback();
          }
        },
        error: () => {
          this.loadDefinitionsFallback();
        }
      });
    } else {
      this.loadDefinitionsFallback();
    }
  }

  private loadDefinitionsFallback() {
    this.propApi.getDefinitions(this.entityType).subscribe({
      next: (res) => {
        const active = (res.data || []).filter((d) => d.isActive);
        this.fieldValues = {};
        const mapped: FormPropertyField[] = active.map((d) => {
          this.fieldValues[d.internalName] = null;
          return {
            propertyId: d.id,
            internalName: d.internalName,
            label: d.label,
            dataType: d.dataType,
            enumOptions: d.enumOptions || [],
            displayOrder: d.displayOrder ?? 0,
            description: d.description,
            value: null,
          };
        });
        this.fields.set(mapped);
        this.cdr.markForCheck();
      },
      error: () => {
        this.cdr.markForCheck();
      }
    });
  }

  /**
   * Returns a dictionary of all custom property values keyed by internalName.
   */
  getValues(): Record<string, unknown> {
    const result: Record<string, unknown> = {};
    for (const field of this.fields()) {
      const val = this.fieldValues[field.internalName];
      if (val === true || val === false) {
        result[field.internalName] = val;
      } else if (val !== undefined && val !== null && val !== '') {
        result[field.internalName] = val;
      } else {
        result[field.internalName] = null;
      }
    }
    return result;
  }
}

