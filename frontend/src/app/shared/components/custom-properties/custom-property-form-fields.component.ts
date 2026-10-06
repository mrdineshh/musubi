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
  imports: [CommonModule, FormsModule],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div *ngIf="fields().length > 0" class="custom-fields-section">
      <div class="custom-fields-header">
        <h4 class="custom-fields-title">Custom Properties</h4>
        <div class="custom-fields-line"></div>
      </div>

      <div class="form-grid">
        <div *ngFor="let field of fields()" class="form-group" [class.form-group--full]="field.dataType === 'TEXT' && ((field.description?.length ?? 0) > 40)">
          <label class="form-label" [for]="'form-cp-' + field.internalName">
            {{ field.label }}
          </label>

          <!-- TEXT -->
          <input *ngIf="field.dataType === 'TEXT'"
                 type="text" class="input"
                 [id]="'form-cp-' + field.internalName"
                 [(ngModel)]="fieldValues[field.internalName]"
                 [placeholder]="field.description || field.label">

          <!-- NUMBER -->
          <input *ngIf="field.dataType === 'NUMBER'"
                 type="number" class="input"
                 [id]="'form-cp-' + field.internalName"
                 [(ngModel)]="fieldValues[field.internalName]"
                 [placeholder]="field.label">

          <!-- URL -->
          <input *ngIf="field.dataType === 'URL'"
                 type="url" class="input"
                 [id]="'form-cp-' + field.internalName"
                 [(ngModel)]="fieldValues[field.internalName]"
                 placeholder="https://...">

          <!-- PHONE -->
          <input *ngIf="field.dataType === 'PHONE'"
                 type="tel" class="input"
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
          <input *ngIf="field.dataType === 'DATE'"
                 type="date" class="input"
                 [id]="'form-cp-' + field.internalName"
                 [(ngModel)]="fieldValues[field.internalName]">

          <!-- DATETIME -->
          <input *ngIf="field.dataType === 'DATETIME'"
                 type="datetime-local" class="input"
                 [id]="'form-cp-' + field.internalName"
                 [(ngModel)]="fieldValues[field.internalName]">

          <!-- ENUM -->
          <select *ngIf="field.dataType === 'ENUM'"
                  class="input filter-select"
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
      margin-top: 12px;
      margin-bottom: 8px;
      grid-column: 1 / -1;
    }
    .custom-fields-header {
      display: flex;
      align-items: center;
      gap: 8px;
      margin-bottom: 10px;
    }
    .custom-fields-title {
      font-size: 10.5px;
      font-weight: 700;
      text-transform: uppercase;
      letter-spacing: 0.05em;
      color: var(--text-secondary, #64748b);
      margin: 0;
      white-space: nowrap;
    }
    .custom-fields-line {
      flex: 1;
      height: 1px;
      background: var(--border, #e2e8f0);
    }
    .boolean-toggle-row {
      display: flex;
      align-items: center;
      gap: 4px;
      padding: 1px 0;
    }
    .bool-btn {
      display: inline-flex;
      align-items: center;
      gap: 3px;
      padding: 3px 8px;
      border: 1px solid var(--border, #e2e8f0);
      background: var(--bg-surface, #fff);
      border-radius: var(--radius-sm, 4px);
      font-size: 10.5px;
      font-weight: 500;
      color: var(--text-secondary, #64748b);
      cursor: pointer;
      transition: all 0.15s ease;
    }
    .bool-btn:hover {
      border-color: #cbd5e1;
      background: #f8fafc;
      color: var(--text-primary, #1e293b);
    }
    .bool-btn.active-yes {
      background: #ecfdf5;
      border-color: #10b981;
      color: #065f46;
      font-weight: 600;
    }
    .bool-btn.active-yes .bool-dot {
      background: #10b981;
    }
    .bool-btn.active-no {
      background: #fef2f2;
      border-color: #ef4444;
      color: #991b1b;
      font-weight: 600;
    }
    .bool-btn.active-no .bool-dot {
      background: #ef4444;
    }
    .bool-dot {
      width: 5px;
      height: 5px;
      border-radius: 50%;
      background: #cbd5e1;
    }
    .bool-clear-btn {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      width: 16px;
      height: 16px;
      border-radius: 50%;
      border: 1px solid var(--border, #e2e8f0);
      background: #f8fafc;
      color: var(--text-muted, #94a3b8);
      font-size: 9px;
      cursor: pointer;
      transition: all 0.15s ease;
    }
    .bool-clear-btn:hover {
      background: #e2e8f0;
      color: var(--text-primary, #1e293b);
    }
    .bool-unset-label {
      font-size: 9.5px;
      color: var(--text-muted, #94a3b8);
      font-style: italic;
      margin-left: 2px;
    }
  `]
})
export class CustomPropertyFormFieldsComponent implements OnInit, OnChanges {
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

