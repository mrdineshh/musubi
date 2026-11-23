import { Component, Input, OnInit, OnChanges, SimpleChanges, inject, signal, ChangeDetectionStrategy, ChangeDetectorRef } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { RouterModule } from '@angular/router';
import {
  CustomPropertyApiService, CustomPropertyValue, EntityType
} from '../../../core/services/api/custom-property-api.service';
import { ToastService } from '../../../core/services/toast.service';
import { RbacService } from '../../../core/auth/rbac.service';
import { DateInputComponent } from '../date-input/date-input.component';
import { LiveUpdatesService, onLiveChanges } from '../../../core/services/live-updates.service';

@Component({
  selector: 'crm-custom-properties-panel',
  standalone: true,
  imports: [DateInputComponent, CommonModule, FormsModule, RouterModule],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="custom-props-card">
      <div class="custom-props-header">
        <h3 class="custom-props-title">Custom Properties</h3>
        <button 
          *ngIf="canEdit && hasChanges()" 
          class="btn-save-props" 
          (click)="saveAll()" 
          [disabled]="isSaving()">
          {{ isSaving() ? 'Saving...' : 'Save Changes' }}
        </button>
      </div>

      <div class="custom-props-body">
        <!-- Loading -->
        <div *ngIf="isLoading()" class="props-status-text">
          Loading properties...
        </div>

        <!-- Empty state -->
        <div *ngIf="!isLoading() && props().length === 0" class="props-empty-state">
          <span>No custom properties defined.</span>
          <a routerLink="/admin/properties" class="props-admin-link">Add in Admin</a>
        </div>

        <!-- Property Fields List -->
        <div *ngIf="!isLoading() && props().length > 0" class="props-fields-list">
          <div *ngFor="let prop of props()" class="prop-field-group">
            <label class="prop-field-label" [for]="'prop-' + prop.internalName">
              {{ prop.label }}
            </label>

            <!-- TEXT -->
            <input *ngIf="prop.dataType === 'TEXT'"
                   type="text" class="prop-field-input"
                   [id]="'prop-' + prop.internalName"
                   [value]="localValues[prop.internalName] ?? ''"
                   (input)="onInput(prop.internalName, $event)"
                   [readonly]="!canEdit"
                   [placeholder]="prop.description || prop.label">

            <!-- URL -->
            <div *ngIf="prop.dataType === 'URL'" class="url-input-wrap">
              <input type="url" class="prop-field-input"
                     [id]="'prop-' + prop.internalName"
                     [value]="localValues[prop.internalName] ?? ''"
                     (input)="onInput(prop.internalName, $event)"
                     [readonly]="!canEdit"
                     placeholder="https://">
              <a *ngIf="localValues[prop.internalName]"
                 [href]="localValues[prop.internalName]" target="_blank"
                 class="url-open-btn" title="Open URL">
                <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6"/><polyline points="15 3 21 3 21 9"/><line x1="10" y1="14" x2="21" y2="3"/></svg>
              </a>
            </div>

            <!-- PHONE -->
            <input *ngIf="prop.dataType === 'PHONE'"
                   type="tel" class="prop-field-input"
                   [id]="'prop-' + prop.internalName"
                   [value]="localValues[prop.internalName] ?? ''"
                   (input)="onInput(prop.internalName, $event)"
                   [readonly]="!canEdit"
                   placeholder="+1 (555) 000-0000">

            <!-- NUMBER -->
            <input *ngIf="prop.dataType === 'NUMBER'"
                   type="number" class="prop-field-input"
                   [id]="'prop-' + prop.internalName"
                   [value]="localValues[prop.internalName] ?? ''"
                   (input)="onInput(prop.internalName, $event)"
                   [readonly]="!canEdit">

            <!-- BOOLEAN -->
            <div *ngIf="prop.dataType === 'BOOLEAN'" class="boolean-toggle-row">
              <button type="button" class="bool-btn"
                      [class.active-yes]="localValues[prop.internalName] === true"
                      (click)="setBoolean(prop.internalName, true)"
                      [disabled]="!canEdit">
                <span class="bool-dot"></span> Yes
              </button>
              <button type="button" class="bool-btn"
                      [class.active-no]="localValues[prop.internalName] === false"
                      (click)="setBoolean(prop.internalName, false)"
                      [disabled]="!canEdit">
                <span class="bool-dot"></span> No
              </button>
              <button type="button" class="bool-clear-btn"
                      *ngIf="localValues[prop.internalName] !== null && canEdit"
                      (click)="setBoolean(prop.internalName, null)"
                      title="Clear / Unset value">
                ✕
              </button>
              <span *ngIf="localValues[prop.internalName] === null" class="bool-unset-label">Not set</span>
            </div>

            <!-- DATE -->
            <crm-date-input *ngIf="prop.dataType === 'DATE'" class="prop-field-input"
                   [inputId]="'prop-' + prop.internalName"
                   [ngModel]="localValues[prop.internalName] ?? ''"
                   (ngModelChange)="localValues[prop.internalName] = $event; checkChanges()"
                   [readonly]="!canEdit"></crm-date-input>

            <!-- DATETIME -->
            <crm-date-input *ngIf="prop.dataType === 'DATETIME'" class="prop-field-input"
                   [inputId]="'prop-' + prop.internalName"
                   [ngModel]="localValues[prop.internalName] ?? ''"
                   (ngModelChange)="localValues[prop.internalName] = $event; checkChanges()"
                   [readonly]="!canEdit" datetime></crm-date-input>

            <!-- ENUM -->
            <select *ngIf="prop.dataType === 'ENUM'"
                    class="prop-field-input prop-field-select"
                    [id]="'prop-' + prop.internalName"
                    [(ngModel)]="localValues[prop.internalName]"
                    (ngModelChange)="checkChanges()"
                    [disabled]="!canEdit">
              <option [value]="''">— Select —</option>
              <option *ngFor="let opt of (prop.enumOptions || [])" [value]="opt">{{ opt }}</option>
            </select>
          </div>
        </div>
      </div>
    </div>
  `,
  styles: [`
    .custom-props-card {
      background: var(--bg-surface);
      border: 1px solid var(--border);
      border-radius: var(--radius-lg, 11px);
      padding: 6px 8px;
      box-shadow: var(--shadow-sm);
      width: 100%;
      box-sizing: border-box;
    }
    .custom-props-header {
      display: flex;
      align-items: center;
      justify-content: space-between;
      margin-bottom: 4px;
      padding-bottom: 3.5px;
      border-bottom: 1px solid var(--border-light);
    }
    .custom-props-title {
      font-size: 10px;
      font-weight: 650;
      color: var(--text-primary);
      margin: 0;
    }
    .btn-save-props {
      background: var(--primary);
      color: var(--text-on-primary);
      border: none;
      border-radius: var(--radius-sm, 3px);
      padding: 1.5px 6px;
      font-size: 9.5px;
      height: 20px;
      font-weight: 600;
      cursor: pointer;
      transition: background var(--transition);
    }
    .btn-save-props:hover {
      background: var(--primary-hover);
    }
    .btn-save-props:disabled {
      opacity: 0.5;
      cursor: not-allowed;
    }

    .custom-props-body {
      width: 100%;
    }
    .props-status-text {
      color: var(--text-muted);
      font-size: 9.5px;
      padding: 3px 0;
    }
    .props-empty-state {
      padding: 3px 0;
      color: var(--text-muted);
      font-size: 9.5px;
      display: flex;
      flex-direction: column;
      gap: 2px;
      font-style: italic;
    }
    .props-admin-link {
      color: var(--brand-text);
      text-decoration: none;
      font-weight: 600;
      font-size: 9.5px;
      font-style: normal;
    }
    .props-admin-link:hover {
      text-decoration: underline;
    }

    .props-fields-list {
      display: flex;
      flex-direction: column;
      gap: 4px;
      width: 100%;
    }
    .prop-field-group {
      display: flex;
      flex-direction: column;
      gap: 1.5px;
      width: 100%;
    }
    .prop-field-label {
      font-size: 10px;
      font-weight: 600;
      color: var(--text-label);
      display: flex;
      align-items: center;
      gap: 3px;
      margin: 0;
    }

    .prop-field-input {
      width: 100%;
      height: 26px;
      box-sizing: border-box;
      padding: 0 8px;
      border: 1px solid var(--border-dark);
      border-radius: 8px;
      background: var(--bg-surface);
      font-size: 10px;
      color: var(--text-primary);
      outline: none;
      transition: border-color var(--transition, 0.15s ease), box-shadow var(--transition, 0.15s ease);
    }
    .prop-field-input:focus {
      border-color: var(--primary);
      box-shadow: 0 0 0 2px rgba(10, 14, 35, 0.12);
    }
    .prop-field-input[readonly], .prop-field-input:disabled {
      background: var(--bg-surface-subtle);
      color: var(--text-secondary);
      cursor: default;
    }
    .prop-field-select {
      cursor: pointer;
    }

    .url-input-wrap {
      display: flex;
      gap: 4px;
      align-items: center;
      width: 100%;
    }
    .url-open-btn {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      padding: 2px 4px;
      font-size: 9px;
      background: var(--bg-surface-subtle);
      border: 1px solid var(--border);
      border-radius: var(--radius-sm);
      color: var(--brand-text);
      text-decoration: none;
    }
    .url-open-btn:hover {
      background: var(--bg-surface-hover);
    }

    .boolean-toggle-row {
      display: flex;
      align-items: center;
      gap: 3px;
      padding: 1px 0;
    }
    .bool-btn {
      display: inline-flex;
      align-items: center;
      gap: 2.5px;
      padding: 1.5px 5px;
      border: 1px solid var(--border);
      background: var(--bg-surface);
      border-radius: var(--radius-sm, 3px);
      font-size: 8.5px;
      font-weight: 500;
      color: var(--text-secondary);
      cursor: pointer;
      transition: all 0.15s ease;
    }
    .bool-btn:hover:not(:disabled) {
      border-color: var(--border-dark);
      background: var(--bg-surface-subtle);
      color: var(--text-primary);
    }
    .bool-btn.active-yes {
      background: var(--primary-50);
      border-color: var(--primary);
      color: var(--brand-text);
      font-weight: 600;
    }
    .bool-btn.active-yes .bool-dot {
      background: var(--viz-blue);
    }
    .bool-btn.active-no {
      background: var(--danger-light);
      border-color: var(--danger);
      color: var(--danger-hover);
      font-weight: 600;
    }
    .bool-btn.active-no .bool-dot {
      background: var(--danger);
    }
    .bool-dot {
      width: 4px;
      height: 4px;
      border-radius: 50%;
      background: var(--primary-100);
    }
    .bool-clear-btn {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      width: 14px;
      height: 14px;
      border-radius: 50%;
      border: 1px solid var(--border);
      background: var(--bg-surface-subtle);
      color: var(--text-muted);
      font-size: 8px;
      cursor: pointer;
      transition: all 0.15s ease;
    }
    .bool-clear-btn:hover {
      background: var(--bg-surface-hover);
      color: var(--text-primary);
    }
    .bool-unset-label {
      font-size: 8.5px;
      color: var(--text-muted);
      font-style: italic;
      margin-left: 2px;
    }
    .bool-btn:disabled {
      opacity: 0.6;
      cursor: default;
    }
  `]
})
export class CustomPropertiesPanelComponent implements OnInit, OnChanges {
  @Input({ required: true }) entityType!: EntityType;
  @Input({ required: true }) entityId!: string;

  private propertyApi = inject(CustomPropertyApiService);
  private toast = inject(ToastService);
  private rbac = inject(RbacService);
  private cdr = inject(ChangeDetectorRef);
  private live = inject(LiveUpdatesService);

  constructor() {
    // Values another user saved appear here, unless this user is in the middle of editing them.
    onLiveChanges(
      this.live.watch(c => c.kind === 'RECORD' && c.type === this.entityType && c.recordId === this.entityId),
      () => { if (!this.hasChanges() && !this.isSaving()) this.loadProperties(true); });
  }

  props = signal<CustomPropertyValue[]>([]);
  isLoading = signal(true);
  isSaving = signal(false);
  hasChanges = signal(false);

  localValues: Record<string, unknown> = {};
  private originalValues: Record<string, unknown> = {};

  get canEdit(): boolean {
    return this.rbac.can(`${this.entityType.toLowerCase()}.edit`);
  }

  hasDescription(desc: string | null | undefined): boolean {
    return typeof desc === 'string' && desc.trim().length > 0;
  }

  ngOnInit() {
    this.loadProperties();
  }

  ngOnChanges(changes: SimpleChanges) {
    if (changes['entityId'] && !changes['entityId'].firstChange) {
      this.loadProperties();
    }
  }

  /** @param quiet reload in the background (live update), without the loading placeholder */
  loadProperties(quiet = false) {
    if (!this.entityId) return;
    if (!quiet) this.isLoading.set(true);
    this.hasChanges.set(false);
    this.cdr.markForCheck();

    this.propertyApi.getValues(this.entityType, this.entityId).subscribe({
      next: (res) => {
        this.props.set(res.data);
        this.localValues = {};
        this.originalValues = {};
        for (const p of res.data) {
          let val = p.value;
          if (p.dataType === 'BOOLEAN') {
            val = (typeof p.value === 'boolean') ? p.value : null;
          } else {
            val = (p.value !== null && p.value !== undefined) ? p.value : '';
          }
          this.localValues[p.internalName] = val;
          this.originalValues[p.internalName] = val;
        }
        this.isLoading.set(false);
        this.cdr.markForCheck();
      },
      error: () => {
        this.isLoading.set(false);
        this.cdr.markForCheck();
      }
    });
  }

  onInput(internalName: string, event: Event) {
    const val = (event.target as HTMLInputElement).value;
    this.localValues[internalName] = val;
    this.checkChanges();
  }

  setBoolean(internalName: string, value: boolean | null) {
    if (!this.canEdit) return;
    this.localValues[internalName] = value;
    this.checkChanges();
  }

  checkChanges() {
    let changed = false;
    for (const key of Object.keys(this.localValues)) {
      if (this.localValues[key] !== this.originalValues[key]) {
        changed = true;
        break;
      }
    }
    this.hasChanges.set(changed);
    this.cdr.markForCheck();
  }

  saveAll() {
    if (!this.canEdit || !this.hasChanges()) return;

    this.isSaving.set(true);
    this.cdr.markForCheck();

    const payload: Record<string, unknown> = {};
    for (const key of Object.keys(this.localValues)) {
      const val = this.localValues[key];
      if (val === '' || val === null || val === undefined) {
        payload[key] = null;
      } else {
        payload[key] = val;
      }
    }

    this.propertyApi.setValues(this.entityType, this.entityId, payload).subscribe({
      next: (res) => {
        this.props.set(res.data);
        this.localValues = {};
        this.originalValues = {};
        for (const p of res.data) {
          let val = p.value;
          if (p.dataType === 'BOOLEAN') {
            val = (typeof p.value === 'boolean') ? p.value : null;
          } else {
            val = (p.value !== null && p.value !== undefined) ? p.value : '';
          }
          this.localValues[p.internalName] = val;
          this.originalValues[p.internalName] = val;
        }
        this.hasChanges.set(false);
        this.isSaving.set(false);
        this.toast.success('Custom properties saved successfully.');
        this.cdr.markForCheck();
      },
      error: (err) => {
        this.isSaving.set(false);
        this.toast.error(err?.error?.error?.message ?? err?.error?.message ?? 'Failed to save custom properties.');
        this.cdr.markForCheck();
      }
    });
  }
}

