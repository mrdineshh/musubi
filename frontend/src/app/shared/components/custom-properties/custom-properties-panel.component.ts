import { Component, Input, OnInit, inject, signal, ChangeDetectionStrategy, ChangeDetectorRef } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import {
  CustomPropertyApiService, CustomPropertyValue, EntityType
} from '../../../core/services/api/custom-property-api.service';
import { ToastService } from '../../../core/services/toast.service';
import { RbacService } from '../../../core/auth/rbac.service';

/**
 * Reusable panel that renders all active custom properties for an entity record.
 * Embed in Company, Contact, and Deal detail pages with:
 *   <crm-custom-properties-panel entityType="COMPANY" [entityId]="company().id" />
 *
 * Save behaviour: explicit Save button per user decision.
 */
@Component({
  selector: 'crm-custom-properties-panel',
  standalone: true,
  imports: [CommonModule, FormsModule],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="card" style="margin-top:24px;">
      <div class="card-header" style="padding:16px 20px;border-bottom:1px solid var(--border);display:flex;align-items:center;justify-content:space-between;">
        <h3 style="font-size:15px;font-weight:700;margin:0;color:var(--text-primary);">Custom Properties</h3>
        <button *ngIf="canEdit && hasChanges()" class="btn btn-primary btn-sm" (click)="saveAll()" [disabled]="isSaving()">
          {{ isSaving() ? 'Saving...' : 'Save Changes' }}
        </button>
      </div>

      <div class="card-body" style="padding:20px;">

        <!-- Loading -->
        <div *ngIf="isLoading()" style="color:var(--text-muted);font-size:14px;">Loading...</div>

        <!-- Empty state -->
        <div *ngIf="!isLoading() && props().length === 0"
             style="text-align:center;padding:24px;color:var(--text-muted);font-size:14px;">
          No custom properties defined for this entity type.
          <a routerLink="/admin/properties" style="margin-left:4px;color:var(--primary);">Add properties in Admin</a>
        </div>

        <!-- Property fields -->
        <div *ngIf="!isLoading() && props().length > 0"
             style="display:grid;grid-template-columns:repeat(auto-fill,minmax(280px,1fr));gap:16px;">

          <div *ngFor="let prop of props()" class="form-group" style="margin:0;">
            <label class="form-label" style="display:flex;align-items:center;gap:6px;">
              {{ prop.label }}
              <span *ngIf="prop.description" [title]="prop.description"
                    style="display:inline-flex;align-items:center;justify-content:center;width:14px;height:14px;border-radius:50%;background:var(--border);font-size:10px;color:var(--text-muted);cursor:help;">?</span>
            </label>

            <!-- TEXT -->
            <input *ngIf="prop.dataType === 'TEXT'"
                   type="text" class="form-control"
                   [id]="'prop-' + prop.internalName"
                   [value]="localValues[prop.internalName] ?? ''"
                   (input)="onInput(prop.internalName, $event)"
                   [readonly]="!canEdit"
                   [placeholder]="prop.description || prop.label">

            <!-- URL -->
            <div *ngIf="prop.dataType === 'URL'" style="display:flex;gap:6px;">
              <input type="url" class="form-control"
                     [id]="'prop-' + prop.internalName"
                     [value]="localValues[prop.internalName] ?? ''"
                     (input)="onInput(prop.internalName, $event)"
                     [readonly]="!canEdit"
                     placeholder="https://" style="flex:1;">
              <a *ngIf="localValues[prop.internalName]"
                 [href]="localValues[prop.internalName]" target="_blank"
                 class="btn btn-ghost btn-sm" style="padding:6px 8px;" title="Open URL">
                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6"/><polyline points="15 3 21 3 21 9"/><line x1="10" y1="14" x2="21" y2="3"/></svg>
              </a>
            </div>

            <!-- PHONE -->
            <input *ngIf="prop.dataType === 'PHONE'"
                   type="tel" class="form-control"
                   [id]="'prop-' + prop.internalName"
                   [value]="localValues[prop.internalName] ?? ''"
                   (input)="onInput(prop.internalName, $event)"
                   [readonly]="!canEdit"
                   placeholder="+1 (555) 000-0000">

            <!-- NUMBER -->
            <input *ngIf="prop.dataType === 'NUMBER'"
                   type="number" class="form-control"
                   [id]="'prop-' + prop.internalName"
                   [value]="localValues[prop.internalName] ?? ''"
                   (input)="onInput(prop.internalName, $event)"
                   [readonly]="!canEdit">

            <!-- BOOLEAN -->
            <div *ngIf="prop.dataType === 'BOOLEAN'" style="display:flex;align-items:center;gap:10px;margin-top:4px;">
              <input type="checkbox" [id]="'prop-' + prop.internalName"
                     [checked]="!!localValues[prop.internalName]"
                     (change)="onCheckbox(prop.internalName, $event)"
                     [disabled]="!canEdit"
                     style="width:16px;height:16px;cursor:pointer;">
              <label [for]="'prop-' + prop.internalName" style="font-size:13px;color:var(--text-primary);margin:0;cursor:pointer;">
                {{ localValues[prop.internalName] ? 'Yes' : 'No' }}
              </label>
            </div>

            <!-- DATE -->
            <input *ngIf="prop.dataType === 'DATE'"
                   type="date" class="form-control"
                   [id]="'prop-' + prop.internalName"
                   [value]="localValues[prop.internalName] ?? ''"
                   (input)="onInput(prop.internalName, $event)"
                   [readonly]="!canEdit">

            <!-- DATETIME -->
            <input *ngIf="prop.dataType === 'DATETIME'"
                   type="datetime-local" class="form-control"
                   [id]="'prop-' + prop.internalName"
                   [value]="localValues[prop.internalName] ?? ''"
                   (input)="onInput(prop.internalName, $event)"
                   [readonly]="!canEdit">

            <!-- ENUM -->
            <select *ngIf="prop.dataType === 'ENUM'"
                    class="form-control"
                    [id]="'prop-' + prop.internalName"
                    [value]="localValues[prop.internalName] ?? ''"
                    (change)="onSelect(prop.internalName, $event)"
                    [disabled]="!canEdit">
              <option value="">— Select —</option>
              <option *ngFor="let opt of prop.enumOptions" [value]="opt">{{ opt }}</option>
            </select>

          </div>
        </div>

      </div>
    </div>
  `,
})
export class CustomPropertiesPanelComponent implements OnInit {
  @Input({ required: true }) entityType!: EntityType;
  @Input({ required: true }) entityId!: string;

  private propertyApi = inject(CustomPropertyApiService);
  private toast = inject(ToastService);
  private rbac = inject(RbacService);
  private cdr = inject(ChangeDetectorRef);

  props = signal<CustomPropertyValue[]>([]);
  isLoading = signal(true);
  isSaving = signal(false);
  hasChanges = signal(false);

  /** Mutable local copy of values keyed by internalName */
  localValues: Record<string, unknown> = {};
  /** Original values snapshot for change detection */
  private originalValues: Record<string, unknown> = {};

  get canEdit(): boolean {
    const permMap: Record<EntityType, string> = {
      COMPANY: 'company.edit',
      CONTACT: 'contact.edit',
      DEAL: 'deal.edit',
    };
    return this.rbac.can(permMap[this.entityType]);
  }

  ngOnInit() { this.loadValues(); }

  loadValues() {
    this.isLoading.set(true);
    this.cdr.markForCheck();
    this.propertyApi.getValues(this.entityType, this.entityId).subscribe({
      next: (res: { data: CustomPropertyValue[] }) => {
        const sorted = (res.data || []).sort((a, b) => a.displayOrder - b.displayOrder);
        this.props.set(sorted);
        this.localValues = {};
        sorted.forEach((p: CustomPropertyValue) => { this.localValues[p.internalName] = p.value; });
        this.originalValues = { ...this.localValues };
        this.hasChanges.set(false);
        this.isLoading.set(false);
        this.cdr.markForCheck();
      },
      error: () => {
        this.isLoading.set(false);
        this.cdr.markForCheck();
      }
    });
  }

  onInput(key: string, event: Event) {
    this.localValues[key] = (event.target as HTMLInputElement).value || null;
    this.markChanged();
  }

  onCheckbox(key: string, event: Event) {
    this.localValues[key] = (event.target as HTMLInputElement).checked;
    this.markChanged();
  }

  onSelect(key: string, event: Event) {
    this.localValues[key] = (event.target as HTMLSelectElement).value || null;
    this.markChanged();
  }

  private markChanged() {
    this.hasChanges.set(true);
    this.cdr.markForCheck();
  }

  saveAll() {
    this.isSaving.set(true);
    this.cdr.markForCheck();

    this.propertyApi.setValues(this.entityType, this.entityId, this.localValues as Record<string, unknown>).subscribe({
      next: (res: { data: CustomPropertyValue[] }) => {
        const sorted = (res.data || []).sort((a, b) => a.displayOrder - b.displayOrder);
        this.props.set(sorted);
        sorted.forEach((p: CustomPropertyValue) => { this.localValues[p.internalName] = p.value; });
        this.originalValues = { ...this.localValues };
        this.hasChanges.set(false);
        this.isSaving.set(false);
        this.toast.success('Custom properties saved');
        this.cdr.markForCheck();
      },
      error: (err: { error?: { error?: { message?: string } } }) => {
        this.isSaving.set(false);
        this.toast.error(err?.error?.error?.message ?? 'Failed to save properties');
        this.cdr.markForCheck();
      }
    });
  }
}
