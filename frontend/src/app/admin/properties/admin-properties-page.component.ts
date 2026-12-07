import { Component, OnInit, inject, signal, ChangeDetectionStrategy, ChangeDetectorRef } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { DragDropModule, CdkDragDrop, moveItemInArray } from '@angular/cdk/drag-drop';
import {
  CustomPropertyApiService, CustomPropertyDef, CreatePropertyRequest,
  UpdatePropertyRequest, EntityType, DataType
} from '../../core/services/api/custom-property-api.service';
import { ToastService } from '../../core/services/toast.service';
import { ConfirmationDialogComponent } from '../../shared/components/confirmation-dialog/confirmation-dialog.component';
import { LiveUpdatesService, onLiveChanges } from '../../core/services/live-updates.service';

export interface OptionItem {
  id: string;
  value: string;
}

@Component({
  selector: 'crm-admin-properties-page',
  standalone: true,
  imports: [CommonModule, FormsModule, DragDropModule, ConfirmationDialogComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="page-container">
      <!-- Header -->
      <div class="page-header">
        <div>
          <h1 class="page-title">Custom Properties</h1>
          <p class="page-subtitle">Define extra fields for Companies, Contacts and Deals</p>
        </div>
        <button class="btn-new" id="btn-create-property" (click)="openCreatePanel()">
          <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><line x1="12" y1="5" x2="12" y2="19"/><line x1="5" y1="12" x2="19" y2="12"/></svg>
          New Property
        </button>
      </div>

      <!-- Entity type tabs -->
      <div class="entity-tabs">
        <button *ngFor="let t of entityTabs" class="entity-tab"
          [class.active]="activeTab() === t.value"
          [id]="'tab-' + t.value.toLowerCase()"
          (click)="setTab(t.value)">
          <span class="tab-dot" [class]="'dot-' + t.value.toLowerCase()"></span>
          {{ t.label }}
          <span class="tab-count">{{ countFor(t.value) }}</span>
        </button>
      </div>

      <!-- Loading -->
      <div *ngIf="isLoading()" class="loading-state">
        <div class="spinner"></div>
        <span>Loading properties…</span>
      </div>

      <!-- Properties table -->
      <div class="props-card" *ngIf="!isLoading()">
        <table class="props-table" *ngIf="filteredProps().length > 0">
          <thead>
            <tr>
              <th>Label</th>
              <th>Internal Name</th>
              <th>Type</th>
              <th>Status</th>
              <th>Actions</th>
            </tr>
          </thead>
          <tbody>
            <tr *ngFor="let prop of filteredProps()" class="prop-row" [class.inactive]="!prop.isActive">
              <td>
                <div class="prop-label">{{ prop.label }}</div>
                <div *ngIf="prop.description" class="prop-desc">{{ prop.description }}</div>
              </td>
              <td>
                <code class="internal-name">{{ prop.internalName }}</code>
              </td>
              <td>
                <span class="type-badge" [class]="'type-' + prop.dataType.toLowerCase()">
                  <svg class="type-icon" width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path *ngFor="let d of typeIcon(prop.dataType)" [attr.d]="d"></path></svg>
                  {{ prop.dataType }}
                </span>
                <div *ngIf="prop.dataType === 'ENUM' && prop.enumOptions.length" class="enum-preview">
                  {{ prop.enumOptions.slice(0, 3).join(' · ') }}{{ prop.enumOptions.length > 3 ? ' +' + (prop.enumOptions.length - 3) : '' }}
                </div>
              </td>
              <td>
                <span class="status-dot" [class.status-active]="prop.isActive" [class.status-inactive]="!prop.isActive">
                  {{ prop.isActive ? 'Active' : 'Inactive' }}
                </span>
              </td>
              <td class="action-cell">
                <button class="action-btn" (click)="openEditPanel(prop)" title="Edit">
                  <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"/><path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z"/></svg>
                  Edit
                </button>
                <button class="action-btn" [class.deactivate]="prop.isActive" (click)="toggleActive(prop)">
                  {{ prop.isActive ? 'Deactivate' : 'Activate' }}
                </button>
                <button class="action-btn delete-btn" (click)="deleteProperty(prop)" title="Delete">
                  <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="3 6 5 6 21 6"></polyline><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"></path></svg>
                  Delete
                </button>
              </td>
            </tr>
          </tbody>
        </table>

        <!-- Empty state -->
        <div *ngIf="filteredProps().length === 0" class="empty-state">
          <div class="empty-icon">
            <svg width="32" height="32" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5"><rect x="3" y="3" width="18" height="18" rx="3"/><path d="M8 12h8M12 8v8"/></svg>
          </div>
          <h3>No properties for {{ activeTab() | titlecase }}</h3>
          <p>Custom properties let you capture extra data tailored to your business.</p>
          <button class="btn-new" style="margin-top:12px;" (click)="openCreatePanel()">Create First Property</button>
        </div>
      </div>

      <!-- ─── Overlay ─────────────────────────────────────────────────────────── -->
      <div class="panel-overlay" *ngIf="panelOpen()" (click)="closePanel()"></div>

      <!-- ─── Slide Panel ──────────────────────────────────────────────────────── -->
      <div class="slide-panel" [class.open]="panelOpen()">

        <!-- Panel Header -->
        <div class="panel-header">
          <div class="panel-title-group">
            <div class="panel-icon">
              <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M12 2L2 7l10 5 10-5-10-5z"/><path d="M2 17l10 5 10-5"/><path d="M2 12l10 5 10-5"/></svg>
            </div>
            <div>
              <h2 class="panel-title">{{ editingProp() ? 'Edit Property' : 'New Property' }}</h2>
              <p class="panel-subtitle">{{ editingProp() ? 'Update field configuration' : 'Define a custom field' }}</p>
            </div>
          </div>
          <button class="panel-close" (click)="closePanel()">
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>
          </button>
        </div>

        <!-- Panel Body -->
        <form class="panel-body" (ngSubmit)="saveProperty()" autocomplete="off">

          <!-- Entity Type (create only) -->
          <div class="field-group" *ngIf="!editingProp()">
            <label class="field-label">Entity Type <span class="required-star">*</span></label>
            <div class="entity-selector">
              <label *ngFor="let t of entityTabs" class="entity-radio"
                     [class.selected]="form.entityType === t.value"
                     [class]="'entity-radio entity-' + t.value.toLowerCase() + (form.entityType === t.value ? ' selected' : '')">
                <input type="radio" [(ngModel)]="form.entityType" [value]="t.value" name="entityType" style="display:none;">
                <span class="radio-dot" [class]="'dot-' + t.value.toLowerCase()"></span>
                {{ t.label }}
              </label>
            </div>
          </div>

          <!-- Label -->
          <div class="field-group">
            <label class="field-label">Label <span class="required-star">*</span></label>
            <input class="field-input" type="text" [(ngModel)]="form.label" name="label"
                   placeholder="e.g. Account Region" required maxlength="255">
            <div *ngIf="!editingProp() && form.label" class="internal-preview">
              <span class="preview-icon">
                <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="9 11 12 14 22 4"/><path d="M21 12v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11"/></svg>
              </span>
              Internal key: <code class="key-code">{{ previewInternalName() }}</code>
            </div>
          </div>

          <!-- Internal name (read-only on edit) -->
          <div class="field-group" *ngIf="editingProp()">
            <label class="field-label">Internal Key <span class="locked-badge">locked</span></label>
            <div class="locked-input">
              <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="3" y="11" width="18" height="11" rx="2"/><path d="M7 11V7a5 5 0 0 1 10 0v4"/></svg>
              <span>{{ editingProp()!.internalName }}</span>
            </div>
          </div>

          <!-- Data Type (create only) -->
          <div class="field-group" *ngIf="!editingProp()">
            <label class="field-label">Data Type <span class="required-star">*</span></label>
            <div class="type-grid">
              <label *ngFor="let dt of dataTypes" class="type-radio"
                     [class.selected]="form.dataType === dt.value">
                <input type="radio" [(ngModel)]="form.dataType" [value]="dt.value" name="dataType" style="display:none;">
                <svg class="type-radio-icon" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path *ngFor="let d of dt.icon" [attr.d]="d"></path></svg>
                <span class="type-radio-label">{{ dt.label }}</span>
              </label>
            </div>
          </div>

          <!-- Enum Options (ENUM type only) -->
          <div class="field-group enum-section" *ngIf="form.dataType === 'ENUM'">
            <label class="field-label">
              Dropdown Options <span class="required-star">*</span>
              <span class="field-hint">{{ form.enumOptions.length }} option{{ form.enumOptions.length !== 1 ? 's' : '' }}</span>
            </label>
            <div class="enum-list" cdkDropList (cdkDropListDropped)="onDropOption($event)">
              <div *ngFor="let opt of form.enumOptions; let i = index; trackBy: trackOptionById" class="enum-item" cdkDrag>
                <span class="enum-drag-handle" cdkDragHandle title="Drag to reorder">
                  <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="9" cy="5" r="1.5"/><circle cx="9" cy="12" r="1.5"/><circle cx="9" cy="19" r="1.5"/><circle cx="15" cy="5" r="1.5"/><circle cx="15" cy="12" r="1.5"/><circle cx="15" cy="19" r="1.5"/></svg>
                </span>
                <input class="field-input enum-input" type="text" [(ngModel)]="opt.value" [name]="'opt_' + opt.id"
                       [placeholder]="'Option ' + (i + 1)">
                <button type="button" class="enum-remove" (click)="removeOption(i)" [disabled]="form.enumOptions.length === 1" title="Remove option">
                  <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>
                </button>
              </div>
            </div>
            <button type="button" class="add-option-btn" (click)="addOption()">
              <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><line x1="12" y1="5" x2="12" y2="19"/><line x1="5" y1="12" x2="19" y2="12"/></svg>
              Add Option
            </button>
          </div>

          <!-- Description -->
          <div class="field-group">
            <label class="field-label">
              Description
              <span class="field-hint">shown as tooltip below the field</span>
            </label>
            <textarea class="field-input field-textarea" [(ngModel)]="form.description" name="description"
                      rows="2" placeholder="e.g. The geographic region for this account" maxlength="2000"></textarea>
          </div>

          <!-- Divider -->
          <div class="panel-divider"></div>

          <!-- Actions -->
          <div class="panel-actions">
            <button type="submit" class="btn-save" [disabled]="isSaving()">
              <span *ngIf="isSaving()" class="btn-spinner"></span>
              {{ isSaving() ? 'Saving…' : (editingProp() ? 'Save Changes' : 'Create Property') }}
            </button>
            <button type="button" class="btn-cancel" (click)="closePanel()">Cancel</button>
          </div>

        </form>
      </div>
    </div>

    <!-- Delete Confirmation Modal -->
    <crm-confirmation-dialog
      *ngIf="showDeleteConfirm()"
      title="Delete Custom Property"
      [message]="'Are you sure you want to permanently delete &quot;' + (propertyToDelete()?.label || '') + '&quot;? All saved values for this field will also be removed.'"
      confirmText="Delete"
      confirmTheme="danger"
      [loading]="isDeleting()"
      (confirm)="confirmDeleteProperty()"
      (cancel)="cancelDeleteProperty()">
    </crm-confirmation-dialog>

    <style>
      /* ── Layout ── */
      .page-container { padding: 0; }

      /* ── New Property button ── */
      .btn-new {
        display: inline-flex; align-items: center; gap: 5px;
        padding: 0 10px; height: 28px; border-radius: 4px; border: none; cursor: pointer;
        background: var(--primary);
        color: var(--text-on-primary); font-size: 11.5px; font-weight: 600;
        box-shadow: 0 1px 3px rgba(10, 14, 35, 0.2);
        transition: background 0.15s ease;
      }
      .btn-new:hover { background: var(--primary-hover); }

      /* ── Entity tabs ── */
      .entity-tabs { display: flex; gap: 6px; margin-bottom: 12px; border-bottom: 2px solid var(--border); padding-bottom: 0; }
      .entity-tab {
        display: inline-flex; align-items: center; gap: 5px; padding: 3px 8px;
        border: none; background: transparent; font-size: 10px; font-weight: 600;
        color: var(--text-secondary); cursor: pointer; border-bottom: 2px solid transparent;
        margin-bottom: -2px; transition: all 0.15s ease; border-radius: 4px 4px 0 0;
      }
      .entity-tab:hover { color: var(--brand-text); background: var(--bg-surface-hover); }
      .entity-tab.active { color: var(--brand-text); border-bottom-color: var(--primary); background: transparent; }
      .tab-dot { width: 5px; height: 5px; border-radius: 50%; background: var(--primary); }
      .tab-count {
        font-size: 9px; font-weight: 600; padding: 1px 5px; border-radius: 8px;
        background: var(--border); color: var(--text-secondary);
      }
      .entity-tab.active .tab-count { background: var(--primary-100); color: var(--brand-text); }

      /* ── Loading ── */
      .loading-state {
        display: flex; align-items: center; justify-content: center; gap: 6px;
        padding: 24px; color: var(--text-muted); font-size: 10px;
      }
      .spinner {
        width: 15px; height: 15px; border: 2px solid var(--border);
        border-top-color: var(--primary); border-radius: 50%; animation: spin 0.8s linear infinite;
      }
      @keyframes spin { to { transform: rotate(360deg); } }

      /* ── Properties table ── */
      .props-card {
        background: var(--bg-surface); border-radius: 6px;
        border: 1px solid var(--border); box-shadow: 0 1px 3px rgba(0,0,0,0.03);
        overflow: hidden;
      }
      .props-table { width: 100%; border-collapse: collapse; font-size: 10px; }
      .props-table th {
        text-align: left; padding: 4px 8px; font-size: 8.5px; font-weight: 600;
        color: var(--text-secondary); text-transform: uppercase; letter-spacing: 0.04em;
        background: var(--bg-surface-subtle); border-bottom: 1px solid var(--border);
      }
      .prop-row { border-bottom: 1px solid var(--border); transition: background 0.12s ease; }
      .prop-row:last-child { border-bottom: none; }
      .prop-row:hover { background: var(--bg-surface-hover); }
      .prop-row.inactive { opacity: 0.55; }
      .props-table td { padding: 4.5px 8px; vertical-align: middle; }

      .prop-label { font-weight: 600; color: var(--text-primary); font-size: 10px; }
      .prop-desc { font-size: 9px; color: var(--text-secondary); margin-top: 1px; }
      .internal-name {
        font-family: monospace; font-size: 9px; padding: 1px 4px; border-radius: 3px;
        background: var(--bg-surface-subtle); color: var(--text-secondary); border: 1px solid var(--border);
      }

      /* Type badge */
      .type-badge {
        display: inline-flex; align-items: center; gap: 3px;
        padding: 1px 5px; border-radius: 4px; font-size: 8.5px; font-weight: 600;
        background: var(--primary-100); color: var(--brand-text);
        border: 1px solid var(--border-dark);
      }
      .type-icon { flex: none; color: var(--brand-text); }
      .type-text, .type-number, .type-boolean, .type-date, .type-datetime, .type-url, .type-phone, .type-enum {
        background: var(--primary-50); color: var(--text-heading); border: 1px solid var(--border-dark);
      }
      .enum-preview { font-size: 9px; color: var(--text-secondary); margin-top: 1px; }

      /* Status */
      .status-dot {
        display: inline-flex; align-items: center; gap: 4px; font-size: 9.5px; font-weight: 500;
      }
      .status-dot::before {
        content: ''; width: 4px; height: 4px; border-radius: 50%;
      }
      .status-active { color: var(--brand-text); }
      .status-active::before { background: var(--viz-blue); }
      .status-inactive { color: var(--text-muted); }
      .status-inactive::before { background: var(--primary-100); }

      /* Actions */
      .action-cell { display: flex; align-items: center; gap: 4px; }
      .action-btn {
        display: inline-flex; align-items: center; gap: 3px;
        padding: 0 6px; border-radius: 4px; border: 1px solid var(--border);
        background: var(--bg-surface); font-size: 9.5px; font-weight: 500; height: 21px;
        color: var(--text-primary); cursor: pointer; transition: all 0.15s;
      }
      .action-btn:hover { background: var(--bg-surface-hover); border-color: var(--border-dark); }
      .action-btn.deactivate { color: var(--warning); }
      .action-btn.deactivate:hover { background: var(--warning-bg); border-color: var(--warning-border); }
      .delete-btn { color: var(--danger); }
      .delete-btn:hover { background: var(--danger-light); border-color: var(--danger-border); }

      /* Empty state */
      .empty-state {
        text-align: center; padding: 24px 14px;
        color: var(--text-muted);
      }
      .empty-icon {
        width: 30px; height: 30px; border-radius: 6px; background: var(--bg-surface-subtle);
        display: flex; align-items: center; justify-content: center; margin: 0 auto 6px;
        color: var(--brand-text);
      }
      .empty-state h3 { font-size: 11.5px; font-weight: 700; color: var(--text-primary); margin: 0 0 3px; }
      .empty-state p { font-size: 9.5px; margin: 0; color: var(--text-secondary); }

      /* ── Overlay ── */
      .panel-overlay {
        position: fixed; inset: 0; background: var(--bg-overlay);
        backdrop-filter: blur(2px); z-index: 998;
        animation: fadeIn 0.2s ease;
      }
      @keyframes fadeIn { from { opacity: 0; } to { opacity: 1; } }

      /* ── Slide panel ── */
      .slide-panel {
        position: fixed; top: 0; right: 0; bottom: 0; width: 380px; max-width: 92vw;
        background: var(--bg-surface); z-index: 999;
        box-shadow: -8px 0 32px rgba(10, 14, 35, 0.16);
        display: flex; flex-direction: column;
        transform: translateX(100%);
        transition: transform 0.25s cubic-bezier(0.16, 1, 0.3, 1);
      }
      .slide-panel.open { transform: translateX(0); }

      /* Panel header */
      .panel-header {
        display: flex; align-items: center; justify-content: space-between;
        padding: 12px 18px; border-bottom: 1px solid var(--border-light);
        background: var(--bg-surface);
      }
      .panel-title-group { display: flex; align-items: center; gap: 12px; }
      .panel-icon {
        width: 32px; height: 32px; border-radius: 8px;
        background: var(--bg-surface-subtle);
        color: var(--brand-text); display: flex; align-items: center; justify-content: center;
        flex-shrink: 0;
      }
      .panel-title { font-size: 14px; font-weight: 700; color: var(--text-heading); margin: 0; letter-spacing: -0.01em; }
      .panel-subtitle { font-size: 11px; color: var(--text-muted); margin: 1px 0 0; }
      .panel-close {
        width: 28px; height: 28px; border-radius: 6px; border: none;
        background: transparent; cursor: pointer; display: flex; align-items: center; justify-content: center;
        color: var(--text-muted); transition: all 0.15s; font-size: 14px;
      }
      .panel-close:hover { background: var(--bg-surface-subtle); color: var(--text-primary); }

      /* Panel body */
      .panel-body {
        flex: 1; overflow-y: auto; padding: 14px 18px;
        display: flex; flex-direction: column; gap: 12px;
        scrollbar-width: thin; scrollbar-color: var(--border) transparent;
      }

      /* Field group */
      .field-group { display: flex; flex-direction: column; gap: 3px; }
      .field-label {
        font-size: 10px; font-weight: 600; color: var(--text-label);
        display: flex; align-items: center; gap: 3px;
      }
      .required-star { color: var(--danger); }
      .field-hint { font-size: 9px; font-weight: 400; color: var(--text-muted); margin-left: auto; }
      .field-input {
        width: 100%; padding: 0 9px; height: 28px; border-radius: 6px;
        border: 1px solid var(--border-dark); background: var(--bg-surface);
        font-size: 10.5px; color: var(--text-primary); outline: none; transition: border-color 0.15s ease, box-shadow 0.15s ease;
        box-sizing: border-box;
      }
      .field-input:hover { border-color: var(--border-dark); }
      .field-input:focus { border-color: var(--primary); box-shadow: 0 0 0 2px rgba(10, 14, 35, 0.14); }
      .field-textarea { resize: vertical; min-height: 56px; height: auto !important; font-family: inherit; padding: 6px 9px; font-size: 10.5px; }
      .field-number { width: 80px; }
      .field-hint-block { font-size: 9.5px; color: var(--text-muted); }

      /* Internal name preview */
      .internal-preview {
        display: flex; align-items: center; gap: 6px;
        font-size: 11px; color: var(--text-muted);
        padding: 5px 10px; border-radius: 6px;
        background: var(--bg-surface-subtle); border: 1px solid var(--border);
      }
      .preview-icon { color: var(--brand-text); }
      .key-code { font-family: monospace; color: var(--brand-text); font-weight: 600; }

      /* Locked input */
      .locked-input {
        display: flex; align-items: center; gap: 6px;
        padding: 4px 8px; border-radius: 4px;
        border: 1px solid var(--border);
        background: var(--bg-surface-subtle); color: var(--text-secondary);
        font-family: monospace; font-size: 11px;
      }
      .locked-badge { font-size: 9px; padding: 1.5px 5px; border-radius: 3px; background: var(--border); color: var(--brand-text); font-weight: 600; text-transform: uppercase; letter-spacing: 0.05em; }

      /* Entity selector (radio cards) */
      .entity-selector { display: flex; gap: 6px; }
      .entity-radio {
        flex: 1; display: flex; align-items: center; gap: 6px;
        padding: 5px 8px; border-radius: 4px; cursor: pointer;
        border: 1px solid var(--border); background: var(--bg-surface);
        font-size: 11px; font-weight: 600; color: var(--text-secondary);
        transition: all 0.15s; user-select: none;
      }
      .entity-radio:hover { border-color: var(--primary); color: var(--text-primary); }
      .entity-radio.selected { border-color: var(--primary); background: var(--primary-100); color: var(--primary-800); }
      .radio-dot { width: 6px; height: 6px; border-radius: 50%; flex-shrink: 0; background: var(--primary); }

      /* Type grid */
      .type-grid { display: grid; grid-template-columns: repeat(4, 1fr); gap: 6px; }
      .type-radio {
        display: flex; flex-direction: column; align-items: center; gap: 3px;
        padding: 5px 4px; border-radius: 4px; cursor: pointer;
        border: 1px solid var(--border); background: var(--bg-surface);
        transition: all 0.15s; user-select: none; text-align: center;
      }
      .type-radio:hover { border-color: var(--border-dark); background: var(--bg-surface-hover); }
      .type-radio.selected { border-color: var(--primary); background: var(--primary-100); }
      .type-radio-icon { color: var(--brand-text); }
      .type-radio-label { font-size: 10px; font-weight: 600; color: var(--text-secondary); }
      .type-radio.selected .type-radio-label { color: var(--primary-800); }

      /* Enum options */
      .enum-section { }
      .enum-list { display: flex; flex-direction: column; gap: 6px; }
      .enum-item {
        display: flex; align-items: center; gap: 6px; background: var(--bg-surface);
        border-radius: 4px; transition: box-shadow 0.2s, transform 0.2s;
      }
      .enum-drag-handle {
        color: var(--text-muted); cursor: grab; flex-shrink: 0;
        display: flex; align-items: center; justify-content: center; padding: 4px 3px;
        border-radius: 3px; user-select: none;
      }
      .enum-drag-handle:hover { color: var(--text-primary); background: var(--bg-surface-hover); }
      .enum-drag-handle:active { cursor: grabbing; }
      .enum-input { flex: 1; }
      .enum-remove {
        width: 24px; height: 24px; border-radius: 4px; border: 1px solid var(--border);
        background: transparent; cursor: pointer; display: flex; align-items: center; justify-content: center;
        color: var(--text-muted); transition: all 0.15s; flex-shrink: 0;
      }
      .enum-remove:hover:not(:disabled) { background: color-mix(in srgb, var(--danger) 8%, transparent); border-color: var(--danger); color: var(--danger); }
      .enum-remove:disabled { opacity: 0.35; cursor: not-allowed; }
      .add-option-btn {
        display: inline-flex; align-items: center; gap: 5px;
        padding: 4px 10px; border-radius: 4px; border: 1.5px dashed var(--border);
        background: transparent; cursor: pointer; font-size: 11px; font-weight: 600;
        color: var(--brand-text); margin-top: 4px; transition: all 0.15s;
      }
      .add-option-btn:hover { background: var(--primary-100); border-color: var(--border-dark); }
      .cdk-drag-preview {
        box-sizing: border-box; border-radius: 4px;
        box-shadow: 0 4px 14px rgba(0,0,0,0.12);
        background: var(--bg-surface) !important; display: flex; align-items: center; gap: 5px; padding: 2px 0;
        z-index: 9999;
      }
      .cdk-drag-placeholder {
        opacity: 0.4; background: var(--bg-surface-subtle); border: 1.5px dashed var(--primary);
        border-radius: 4px; min-height: 28px;
      }
      .cdk-drag-animating { transition: transform 250ms cubic-bezier(0, 0, 0.2, 1); }
      .enum-list.cdk-drop-list-dragging .enum-item:not(.cdk-drag-placeholder) {
        transition: transform 250ms cubic-bezier(0, 0, 0.2, 1);
      }

      /* Divider */
      .panel-divider { height: 1px; background: var(--border); margin: 3px 0; }

      /* Panel action buttons */
      .panel-actions { display: flex; gap: 8px; }
      .btn-save {
        flex: 1; display: inline-flex; align-items: center; justify-content: center; gap: 5px;
        padding: 0 14px; height: 28px; border-radius: 6px; border: none; cursor: pointer;
        background: var(--primary);
        color: var(--text-on-primary); font-size: 11px; font-weight: 600;
        box-shadow: 0 1px 3px rgba(10, 14, 35, 0.2); transition: background 0.15s ease;
      }
      .btn-save:hover:not(:disabled) { background: var(--primary); }
      .btn-save:disabled { opacity: 0.65; cursor: not-allowed; }
      .btn-spinner {
        width: 12px; height: 12px; border: 2px solid rgba(255,255,255,0.4);
        border-top-color: var(--bg-surface); border-radius: 50%; animation: spin 0.7s linear infinite;
      }
      .btn-cancel {
        padding: 0 14px; height: 28px; border-radius: 6px; border: 1px solid var(--border);
        background: var(--bg-surface); cursor: pointer; font-size: 11px; font-weight: 600;
        color: var(--text-secondary); transition: all 0.15s;
      }
      .btn-cancel:hover { background: var(--bg-surface-subtle); color: var(--text-primary); border-color: var(--border-dark); }
    </style>
  `,
})
export class AdminPropertiesPageComponent implements OnInit {
  private propertyApi = inject(CustomPropertyApiService);
  private toast = inject(ToastService);
  private cdr = inject(ChangeDetectorRef);

  entityTabs = [
    { label: 'Companies', value: 'COMPANY' as EntityType },
    { label: 'Contacts', value: 'CONTACT' as EntityType },
    { label: 'Deals', value: 'DEAL' as EntityType },
  ];

  dataTypes = [
    // Line icons (24 x 24, drawn with a 2px stroke), the same style as Note, Call and Email on the record pages.
    { value: 'TEXT',     label: 'Text',     icon: ['M4 7V4h16v3', 'M9 20h6', 'M12 4v16'] },
    { value: 'NUMBER',   label: 'Number',   icon: ['M4 9h16', 'M4 15h16', 'M10 3 8 21', 'M16 3l-2 18'] },
    { value: 'BOOLEAN',  label: 'Boolean',  icon: ['M9 11l3 3L22 4', 'M21 12v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11'] },
    { value: 'DATE',     label: 'Date',     icon: ['M5 4h14a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2z', 'M16 2v4', 'M8 2v4', 'M3 10h18'] },
    { value: 'DATETIME', label: 'DateTime', icon: ['M12 22a10 10 0 1 0 0-20 10 10 0 0 0 0 20z', 'M12 6v6l4 2'] },
    { value: 'URL',      label: 'URL',      icon: ['M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71', 'M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71'] },
    { value: 'PHONE',    label: 'Phone',    icon: ['M22 16.92v3a2 2 0 0 1-2.18 2 19.79 19.79 0 0 1-8.63-3.07 19.5 19.5 0 0 1-6-6 19.79 19.79 0 0 1-3.07-8.67A2 2 0 0 1 4.11 2h3a2 2 0 0 1 2 1.72 12.84 12.84 0 0 0 .7 2.81 2 2 0 0 1-.45 2.11L8.09 9.91a16 16 0 0 0 6 6l1.27-1.27a2 2 0 0 1 2.11-.45 12.84 12.84 0 0 0 2.81.7A2 2 0 0 1 22 16.92z'] },
    { value: 'ENUM',     label: 'Dropdown', icon: ['M5 4h14a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2z', 'M8 10l4 4 4-4'] },
  ];

  allProps = signal<CustomPropertyDef[]>([]);
  isLoading = signal(true);
  panelOpen = signal(false);
  editingProp = signal<CustomPropertyDef | null>(null);
  isSaving = signal(false);
  activeTab = signal<EntityType>('COMPANY');

  showDeleteConfirm = signal(false);
  propertyToDelete = signal<CustomPropertyDef | null>(null);
  isDeleting = signal(false);

  form: {
    entityType: EntityType;
    label: string;
    dataType: DataType;
    enumOptions: OptionItem[];
    description: string;
  } = this.defaultForm();

  filteredProps() {
    return this.allProps().filter(p => p.entityType === this.activeTab());
  }

  countFor(et: EntityType): number {
    return this.allProps().filter(p => p.entityType === et).length;
  }

  typeIcon(dt: DataType): string[] {
    return this.dataTypes.find(d => d.value === dt)?.icon ?? [];
  }

  previewInternalName(): string {
    return this.form.label.trim().toLowerCase()
      .replace(/[^a-z0-9]+/g, '_')
      .replace(/^_+|_+$/g, '');
  }

  private live = inject(LiveUpdatesService);

  constructor() {
    // Properties another admin added or changed.
    onLiveChanges(this.live.watch(c => c.type === 'PROPERTY'), () => { this.loadAll(true); });
  }

  ngOnInit() { this.loadAll(); }

  /** @param quiet live update: no loading state */
  loadAll(quiet = false) {
    if (!quiet) this.isLoading.set(true);
    this.cdr.markForCheck();
    this.propertyApi.getDefinitions().subscribe({
      next: r => {
        this.allProps.set(r.data);
        this.isLoading.set(false);
        this.cdr.markForCheck();
      },
      error: (err) => {
        this.toast.error(err, 'Failed to load properties');
        this.isLoading.set(false);
        this.cdr.markForCheck();
      }
    });
  }

  setTab(t: EntityType) {
    this.activeTab.set(t);
    this.cdr.markForCheck();
  }

  openCreatePanel() {
    this.editingProp.set(null);
    this.form = { ...this.defaultForm(), entityType: this.activeTab() };
    this.panelOpen.set(true);
    this.cdr.markForCheck();
  }

  openEditPanel(prop: CustomPropertyDef) {
    this.editingProp.set(prop);
    const existing = (prop.enumOptions && prop.enumOptions.length > 0) ? prop.enumOptions : [''];
    this.form = {
      entityType: prop.entityType,
      label: prop.label,
      dataType: prop.dataType,
      enumOptions: existing.map((val, idx) => ({ id: `opt_${idx}_${Date.now()}_${Math.random()}`, value: val })),
      description: prop.description ?? '',
    };
    this.panelOpen.set(true);
    this.cdr.markForCheck();
  }

  closePanel() {
    this.panelOpen.set(false);
    this.cdr.markForCheck();
  }

  addOption() {
    this.form.enumOptions.push({ id: `opt_${Date.now()}_${Math.random()}`, value: '' });
    this.cdr.markForCheck();
  }

  removeOption(i: number) {
    if (this.form.enumOptions.length > 1) {
      this.form.enumOptions.splice(i, 1);
      this.cdr.markForCheck();
    }
  }

  onDropOption(event: CdkDragDrop<OptionItem[]>) {
    moveItemInArray(this.form.enumOptions, event.previousIndex, event.currentIndex);
    this.cdr.markForCheck();
  }

  trackOptionById(index: number, item: OptionItem): string {
    return item.id;
  }

  saveProperty() {
    const trimmedLabel = (this.form.label || '').trim();
    if (!trimmedLabel) {
      this.toast.error('Property label is required.');
      return;
    }

    const mappedOptions = this.form.dataType === 'ENUM'
      ? this.form.enumOptions.map(o => o.value.trim()).filter(Boolean)
      : undefined;

    if (this.form.dataType === 'ENUM' && (!mappedOptions || mappedOptions.length === 0)) {
      this.toast.error('Dropdown properties must have at least one valid option.');
      return;
    }

    const editing = this.editingProp();
    const entityType = editing ? editing.entityType : this.form.entityType;
    const internalKey = this.previewInternalName();

    // Check duplicate label or internalName
    const isDuplicate = this.allProps().some(p => 
      p.entityType === entityType &&
      (!editing || p.id !== editing.id) &&
      (p.label.toLowerCase() === trimmedLabel.toLowerCase() || p.internalName.toLowerCase() === internalKey.toLowerCase())
    );

    if (isDuplicate) {
      this.toast.error(`A property with name "${trimmedLabel}" already exists for ${entityType}.`);
      return;
    }

    this.isSaving.set(true);

    if (editing) {
      const req: UpdatePropertyRequest = {
        label: trimmedLabel,
        enumOptions: mappedOptions,
        description: this.form.description ? this.form.description.trim() : undefined,
      };
      this.propertyApi.updateDefinition(editing.id, req).subscribe({
        next: () => {
          this.toast.success('Property updated');
          this.isSaving.set(false);
          this.closePanel();
          this.loadAll();
        },
        error: err => {
          this.toast.error(err?.error?.error?.message ?? err?.error?.message ?? 'Failed to update property');
          this.isSaving.set(false);
          this.cdr.markForCheck();
        }
      });
    } else {
      const req: CreatePropertyRequest = {
        entityType: this.form.entityType,
        label: trimmedLabel,
        dataType: this.form.dataType,
        enumOptions: mappedOptions,
        description: this.form.description ? this.form.description.trim() : undefined,
      };
      this.propertyApi.createDefinition(req).subscribe({
        next: () => {
          this.toast.success('Property created');
          this.isSaving.set(false);
          this.closePanel();
          this.loadAll();
        },
        error: err => {
          this.toast.error(err?.error?.error?.message ?? err?.error?.message ?? 'Failed to create property');
          this.isSaving.set(false);
          this.cdr.markForCheck();
        }
      });
    }
  }

  toggleActive(prop: CustomPropertyDef) {
    const req: UpdatePropertyRequest = { isActive: !prop.isActive };
    this.propertyApi.updateDefinition(prop.id, req).subscribe({
      next: r => {
        this.toast.success(r.data.isActive ? 'Property activated' : 'Property deactivated');
        this.loadAll();
      },
      error: (err) => {
        this.toast.error(err, 'Failed to update property status');
        this.cdr.markForCheck();
      }
    });
  }

  deleteProperty(prop: CustomPropertyDef) {
    this.propertyToDelete.set(prop);
    this.showDeleteConfirm.set(true);
    this.cdr.markForCheck();
  }

  cancelDeleteProperty() {
    this.showDeleteConfirm.set(false);
    this.propertyToDelete.set(null);
    this.cdr.markForCheck();
  }

  confirmDeleteProperty() {
    const prop = this.propertyToDelete();
    if (!prop) return;
    this.isDeleting.set(true);
    this.cdr.markForCheck();
    this.propertyApi.deleteDefinition(prop.id).subscribe({
      next: () => {
        this.toast.success(`Property "${prop.label}" deleted`);
        this.isDeleting.set(false);
        this.showDeleteConfirm.set(false);
        this.propertyToDelete.set(null);
        this.loadAll();
      },
      error: (err) => {
        this.toast.error(err?.error?.error?.message ?? 'Failed to delete property');
        this.isDeleting.set(false);
        this.cdr.markForCheck();
      }
    });
  }

  private defaultForm() {
    return {
      entityType: 'COMPANY' as EntityType,
      label: '',
      dataType: 'TEXT' as DataType,
      enumOptions: [{ id: `opt_0_${Date.now()}`, value: '' }],
      description: '',
    };
  }
}
