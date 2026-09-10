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
        <div *ngFor="let field of fields()" class="form-group" [class.form-group--full]="field.dataType === 'TEXT' && (field.description?.length ?? 0) > 40">
          <label class="form-label" [for]="'form-cp-' + field.internalName">
            {{ field.label }}
            <span *ngIf="field.description" [title]="field.description" class="field-info-icon">?</span>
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
          <div *ngIf="field.dataType === 'BOOLEAN'" class="checkbox-container">
            <input type="checkbox"
                   [id]="'form-cp-' + field.internalName"
                   [(ngModel)]="fieldValues[field.internalName]"
                   class="checkbox-input">
            <label [for]="'form-cp-' + field.internalName" class="checkbox-label">
              {{ fieldValues[field.internalName] ? 'Yes' : 'No' }}
            </label>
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
                  class="filter-select"
                  [id]="'form-cp-' + field.internalName"
                  [(ngModel)]="fieldValues[field.internalName]">
            <option value="">— Select —</option>
            <option *ngFor="let opt of field.enumOptions" [value]="opt">{{ opt }}</option>
          </select>
        </div>
      </div>
    </div>
  `,
  styles: [`
    .custom-fields-section {
      margin-top: 20px;
      margin-bottom: 12px;
      grid-column: 1 / -1;
    }
    .custom-fields-header {
      display: flex;
      align-items: center;
      gap: 12px;
      margin-bottom: 16px;
    }
    .custom-fields-title {
      font-size: 13px;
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
    .field-info-icon {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      width: 14px;
      height: 14px;
      border-radius: 50%;
      background: var(--border, #e2e8f0);
      font-size: 10px;
      color: var(--text-muted, #94a3b8);
      cursor: help;
      margin-left: 4px;
    }
    .checkbox-container {
      display: flex;
      align-items: center;
      gap: 8px;
      padding: 6px 0;
    }
    .checkbox-input {
      width: 16px;
      height: 16px;
      cursor: pointer;
    }
    .checkbox-label {
      font-size: 13px;
      color: var(--text-primary, #1e293b);
      margin: 0;
      cursor: pointer;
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

  ngOnInit() {
    this.loadFields();
  }

  ngOnChanges(changes: SimpleChanges) {
    if (changes['entityId'] && !changes['entityId'].firstChange) {
      this.loadFields();
    }
  }

  private loadFields() {
    if (this.entityId) {
      // Edit mode: load existing property values
      this.propApi.getValues(this.entityType, this.entityId).subscribe({
        next: (res) => {
          if (res.data && res.data.length > 0) {
            const sorted = res.data.sort((a, b) => a.displayOrder - b.displayOrder);
            this.fieldValues = {};
            const mapped: FormPropertyField[] = sorted.map((p) => {
              this.fieldValues[p.internalName] = p.value;
              return {
                propertyId: p.propertyId,
                internalName: p.internalName,
                label: p.label,
                dataType: p.dataType,
                enumOptions: p.enumOptions || [],
                displayOrder: p.displayOrder,
                description: p.description,
                value: p.value,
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
        const active = (res.data || [])
          .filter((d) => d.isActive)
          .sort((a, b) => a.displayOrder - b.displayOrder);
        this.fieldValues = {};
        const mapped: FormPropertyField[] = active.map((d) => {
          this.fieldValues[d.internalName] = d.dataType === 'BOOLEAN' ? false : null;
          return {
            propertyId: d.id,
            internalName: d.internalName,
            label: d.label,
            dataType: d.dataType,
            enumOptions: d.enumOptions || [],
            displayOrder: d.displayOrder,
            description: d.description,
            value: d.dataType === 'BOOLEAN' ? false : null,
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
      if (val !== undefined && val !== null && val !== '') {
        result[field.internalName] = val;
      } else {
        result[field.internalName] = null;
      }
    }
    return result;
  }
}
