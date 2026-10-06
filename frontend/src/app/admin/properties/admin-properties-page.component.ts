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
      <div class="page-header" style="display:flex;align-items:center;justify-content:space-between;margin-bottom:14px;">
        <div>
          <h1 class="page-title">Custom Properties</h1>
          <p class="page-subtitle">Define extra fields for Companies, Contacts and Deals</p>
        </div>
        <button class="btn-new" id="btn-create-property" (click)="openCreatePanel()">
          <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><line x1="12" y1="5" x2="12" y2="19"/><line x1="5" y1="12" x2="19" y2="12"/></svg>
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
                  <span class="type-icon">{{ typeIcon(prop.dataType) }}</span>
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
                <span class="type-radio-icon">{{ dt.icon }}</span>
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
      .page-container { padding: 16px; max-width: 1100px; }

      /* ── New Property button ── */
      .btn-new {
        display: inline-flex; align-items: center; gap: 4px;
        padding: 4px 12px; height: 26px; border-radius: 4px; border: none; cursor: pointer;
        background: linear-gradient(135deg, var(--primary, #6366f1), #818cf8);
        color: #fff; font-size: 11px; font-weight: 600;
        box-shadow: 0 1px 4px rgba(99,102,241,0.25);
        transition: all 0.2s;
      }
      .btn-new:hover { transform: translateY(-1px); box-shadow: 0 2px 8px rgba(99,102,241,0.35); }

      /* ── Entity tabs ── */
      .entity-tabs { display: flex; gap: 4px; margin-bottom: 14px; border-bottom: 2px solid var(--border, #e2e8f0); padding-bottom: 0; }
      .entity-tab {
        display: inline-flex; align-items: center; gap: 6px; padding: 6px 14px;
        border: none; background: transparent; font-size: 11.5px; font-weight: 600;
        color: var(--text-muted, #64748b); cursor: pointer; border-bottom: 2px solid transparent;
        margin-bottom: -2px; transition: all 0.2s; border-radius: 6px 6px 0 0;
      }
      .entity-tab:hover { color: var(--text-primary, #1e293b); background: var(--surface-alt, #f8fafc); }
      .entity-tab.active { color: var(--primary, #6366f1); border-bottom-color: var(--primary, #6366f1); background: transparent; }
      .tab-dot { width: 6px; height: 6px; border-radius: 50%; }
      .dot-company { background: #3b82f6; }
      .dot-contact { background: #10b981; }
      .dot-deal { background: #f59e0b; }
      .tab-count {
        font-size: 10px; font-weight: 600; padding: 1px 5px; border-radius: 20px;
        background: var(--surface-alt, #f1f5f9); color: var(--text-muted, #64748b);
      }
      .entity-tab.active .tab-count { background: rgba(99,102,241,0.12); color: var(--primary, #6366f1); }

      /* ── Loading ── */
      .loading-state {
        display: flex; align-items: center; justify-content: center; gap: 8px;
        padding: 32px; color: var(--text-muted, #64748b); font-size: 11.5px;
      }
      .spinner {
        width: 18px; height: 18px; border: 2px solid var(--border, #e2e8f0);
        border-top-color: var(--primary, #6366f1); border-radius: 50%; animation: spin 0.8s linear infinite;
      }
      @keyframes spin { to { transform: rotate(360deg); } }

      /* ── Properties table ── */
      .props-card {
        background: var(--surface, #fff); border-radius: 6px;
        border: 1px solid var(--border, #e2e8f0); box-shadow: 0 1px 4px rgba(0,0,0,0.04);
        overflow: hidden;
      }
      .props-table { width: 100%; border-collapse: collapse; font-size: 11px; }
      .props-table th {
        text-align: left; padding: 6px 10px; font-size: 10px; font-weight: 600;
        color: var(--text-muted, #64748b); text-transform: uppercase; letter-spacing: 0.05em;
        background: var(--surface-alt, #f8fafc); border-bottom: 1px solid var(--border, #e2e8f0);
      }
      .prop-row { border-bottom: 1px solid var(--border, #f1f5f9); transition: background 0.15s; }
      .prop-row:last-child { border-bottom: none; }
      .prop-row:hover { background: var(--surface-alt, #f8fafc); }
      .prop-row.inactive { opacity: 0.55; }
      .props-table td { padding: 6px 10px; vertical-align: middle; }

      .prop-label { font-weight: 600; color: var(--text-primary, #1e293b); font-size: 11.5px; }
      .prop-desc { font-size: 10px; color: var(--text-muted, #94a3b8); margin-top: 1px; }
      .internal-name {
        font-family: monospace; font-size: 10.5px; padding: 1px 5px; border-radius: 3px;
        background: var(--surface-alt, #f1f5f9); color: #475569; border: 1px solid var(--border, #e2e8f0);
      }

      /* Type badge */
      .type-badge {
        display: inline-flex; align-items: center; gap: 3px;
        padding: 2px 6px; border-radius: 4px; font-size: 10px; font-weight: 600;
      }
      .type-icon { font-size: 10px; }
      .type-text     { background: #f1f5f9; color: #475569; }
      .type-number   { background: #ecfdf5; color: #065f46; }
      .type-boolean  { background: #eff6ff; color: #1d4ed8; }
      .type-date     { background: #fdf4ff; color: #86198f; }
      .type-datetime { background: #faf5ff; color: #6b21a8; }
      .type-url      { background: #fff7ed; color: #9a3412; }
      .type-phone    { background: #f0fdf4; color: #166534; }
      .type-enum     { background: #eef2ff; color: #3730a3; }
      .enum-preview  { font-size: 10px; color: var(--text-muted, #94a3b8); margin-top: 2px; }

      /* Status */
      .status-dot {
        display: inline-flex; align-items: center; gap: 4px; font-size: 10.5px; font-weight: 500;
      }
      .status-dot::before {
        content: ''; width: 5px; height: 5px; border-radius: 50%;
      }
      .status-active { color: #059669; }
      .status-active::before { background: #10b981; }
      .status-inactive { color: var(--text-muted, #94a3b8); }
      .status-inactive::before { background: #cbd5e1; }

      /* Actions */
      .action-cell { display: flex; align-items: center; gap: 4px; }
      .action-btn {
        display: inline-flex; align-items: center; gap: 3px;
        padding: 2px 6px; border-radius: 4px; border: 1px solid var(--border, #e2e8f0);
        background: var(--surface, #fff); font-size: 10.5px; font-weight: 500; height: 22px;
        color: var(--text-primary, #1e293b); cursor: pointer; transition: all 0.15s;
      }
      .action-btn:hover { background: var(--surface-alt, #f8fafc); border-color: #cbd5e1; }
      .action-btn.deactivate { color: #d97706; }
      .action-btn.deactivate:hover { background: #fffbeb; border-color: #fde68a; }
      .delete-btn { color: #dc2626; }
      .delete-btn:hover { background: #fef2f2; border-color: #fecaca; }

      /* Empty state */
      .empty-state {
        text-align: center; padding: 32px 16px;
        color: var(--text-muted, #64748b);
      }
      .empty-icon {
        width: 44px; height: 44px; border-radius: 8px; background: var(--surface-alt, #f1f5f9);
        display: flex; align-items: center; justify-content: center; margin: 0 auto 10px;
        color: var(--text-muted, #94a3b8);
      }
      .empty-state h3 { font-size: 13.5px; font-weight: 600; color: var(--text-primary, #1e293b); margin: 0 0 4px; }
      .empty-state p { font-size: 11px; margin: 0; }

      /* ── Overlay ── */
      .panel-overlay {
        position: fixed; inset: 0; background: rgba(15,23,42,0.45);
        backdrop-filter: blur(3px); z-index: 998;
        animation: fadeIn 0.2s ease;
      }
      @keyframes fadeIn { from { opacity: 0; } to { opacity: 1; } }

      /* ── Slide panel ── */
      .slide-panel {
        position: fixed; top: 0; right: 0; bottom: 0; width: 380px; max-width: 90vw;
        background: var(--surface, #fff); z-index: 999;
        box-shadow: -8px 0 32px rgba(0,0,0,0.12);
        display: flex; flex-direction: column;
        transform: translateX(100%);
        transition: transform 0.25s cubic-bezier(0.16, 1, 0.3, 1);
      }
      .slide-panel.open { transform: translateX(0); }

      /* Panel header */
      .panel-header {
        display: flex; align-items: center; justify-content: space-between;
        padding: 12px 16px; border-bottom: 1px solid var(--border, #e2e8f0);
      }
      .panel-title-group { display: flex; align-items: center; gap: 8px; }
      .panel-icon {
        width: 28px; height: 28px; border-radius: 6px;
        background: linear-gradient(135deg, rgba(99,102,241,0.12), rgba(129,140,248,0.12));
        color: var(--primary, #6366f1); display: flex; align-items: center; justify-content: center;
      }
      .panel-title { font-size: 13.5px; font-weight: 700; color: var(--text-primary, #1e293b); margin: 0; }
      .panel-subtitle { font-size: 10.5px; color: var(--text-muted, #94a3b8); margin: 1px 0 0; }
      .panel-close {
        width: 24px; height: 24px; border-radius: 4px; border: 1px solid var(--border, #e2e8f0);
        background: transparent; cursor: pointer; display: flex; align-items: center; justify-content: center;
        color: var(--text-muted, #94a3b8); transition: all 0.15s;
      }
      .panel-close:hover { background: var(--surface-alt, #f8fafc); color: var(--text-primary, #1e293b); }

      /* Panel body */
      .panel-body {
        flex: 1; overflow-y: auto; padding: 16px;
        display: flex; flex-direction: column; gap: 14px;
        scrollbar-width: thin; scrollbar-color: var(--border, #e2e8f0) transparent;
      }

      /* Field group */
      .field-group { display: flex; flex-direction: column; gap: 4px; }
      .field-label {
        font-size: 11px; font-weight: 600; color: var(--text-primary, #1e293b);
        display: flex; align-items: center; gap: 4px;
      }
      .required-star { color: #ef4444; }
      .field-hint { font-size: 10px; font-weight: 400; color: var(--text-muted, #94a3b8); margin-left: auto; }
      .field-input {
        width: 100%; padding: 4px 8px; height: 26px; border-radius: 4px;
        border: 1.5px solid var(--border, #e2e8f0); background: var(--surface, #fff);
        font-size: 11px; color: var(--text-primary, #1e293b); outline: none; transition: border 0.15s;
        box-sizing: border-box;
      }
      .field-input:focus { border-color: var(--primary, #6366f1); box-shadow: 0 0 0 2px rgba(99,102,241,0.1); }
      .field-textarea { resize: vertical; min-height: 48px; height: auto !important; font-family: inherit; padding: 6px 8px; }
      .field-number { width: 80px; }
      .field-hint-block { font-size: 10.5px; color: var(--text-muted, #94a3b8); }

      /* Internal name preview */
      .internal-preview {
        display: flex; align-items: center; gap: 4px;
        font-size: 10.5px; color: var(--text-muted, #94a3b8);
        padding: 4px 8px; border-radius: 4px;
        background: var(--surface-alt, #f8fafc); border: 1px solid var(--border, #e2e8f0);
      }
      .preview-icon { color: var(--primary, #6366f1); }
      .key-code { font-family: monospace; color: var(--primary, #6366f1); font-weight: 600; }

      /* Locked input */
      .locked-input {
        display: flex; align-items: center; gap: 6px;
        padding: 4px 8px; border-radius: 4px;
        border: 1.5px solid var(--border, #e2e8f0);
        background: var(--surface-alt, #f8fafc); color: var(--text-muted, #94a3b8);
        font-family: monospace; font-size: 11px;
      }
      .locked-badge { font-size: 9.5px; padding: 1px 5px; border-radius: 3px; background: var(--surface-alt, #f1f5f9); color: var(--text-muted); font-weight: 600; text-transform: uppercase; letter-spacing: 0.05em; }

      /* Entity selector (radio cards) */
      .entity-selector { display: flex; gap: 6px; }
      .entity-radio {
        flex: 1; display: flex; align-items: center; gap: 6px;
        padding: 6px 10px; border-radius: 6px; cursor: pointer;
        border: 1.5px solid var(--border, #e2e8f0); background: var(--surface, #fff);
        font-size: 11px; font-weight: 600; color: var(--text-muted, #94a3b8);
        transition: all 0.15s; user-select: none;
      }
      .entity-radio:hover { border-color: var(--primary, #6366f1); color: var(--text-primary); }
      .entity-radio.selected { border-color: var(--primary, #6366f1); background: rgba(99,102,241,0.06); color: var(--primary, #6366f1); }
      .radio-dot { width: 6px; height: 6px; border-radius: 50%; flex-shrink: 0; }

      /* Type grid */
      .type-grid { display: grid; grid-template-columns: repeat(4, 1fr); gap: 6px; }
      .type-radio {
        display: flex; flex-direction: column; align-items: center; gap: 3px;
        padding: 6px 4px; border-radius: 6px; cursor: pointer;
        border: 1.5px solid var(--border, #e2e8f0); background: var(--surface, #fff);
        transition: all 0.15s; user-select: none; text-align: center;
      }
      .type-radio:hover { border-color: var(--primary, #6366f1); background: rgba(99,102,241,0.04); }
      .type-radio.selected { border-color: var(--primary, #6366f1); background: rgba(99,102,241,0.08); }
      .type-radio-icon { font-size: 14px; }
      .type-radio-label { font-size: 10px; font-weight: 600; color: var(--text-muted, #94a3b8); }
      .type-radio.selected .type-radio-label { color: var(--primary, #6366f1); }

      /* Enum options */
      .enum-section { }
      .enum-list { display: flex; flex-direction: column; gap: 6px; }
      .enum-item {
        display: flex; align-items: center; gap: 6px; background: #fff;
        border-radius: 6px; transition: box-shadow 0.2s, transform 0.2s;
      }
      .enum-drag-handle {
        color: var(--text-muted, #94a3b8); cursor: grab; flex-shrink: 0;
        display: flex; align-items: center; justify-content: center; padding: 4px 2px;
        border-radius: 4px; user-select: none;
      }
      .enum-drag-handle:hover { color: var(--text-primary, #1e293b); background: var(--surface-alt, #f8fafc); }
      .enum-drag-handle:active { cursor: grabbing; }
      .enum-input { flex: 1; }
      .enum-remove {
        width: 22px; height: 22px; border-radius: 4px; border: 1.5px solid var(--border, #e2e8f0);
        background: transparent; cursor: pointer; display: flex; align-items: center; justify-content: center;
        color: var(--text-muted, #94a3b8); transition: all 0.15s; flex-shrink: 0;
      }
      .enum-remove:hover:not(:disabled) { background: rgba(239,68,68,0.08); border-color: #ef4444; color: #ef4444; }
      .enum-remove:disabled { opacity: 0.35; cursor: not-allowed; }
      .add-option-btn {
        display: inline-flex; align-items: center; gap: 4px;
        padding: 4px 10px; border-radius: 4px; border: 1.5px dashed var(--border, #e2e8f0);
        background: transparent; cursor: pointer; font-size: 11px; font-weight: 500;
        color: var(--primary, #6366f1); margin-top: 4px; transition: all 0.15s;
      }
      .add-option-btn:hover { background: rgba(99,102,241,0.06); border-color: var(--primary, #6366f1); }
      .cdk-drag-preview {
        box-sizing: border-box; border-radius: 6px;
        box-shadow: 0 4px 14px rgba(0,0,0,0.12);
        background: #ffffff !important; display: flex; align-items: center; gap: 6px; padding: 2px 0;
        z-index: 9999;
      }
      .cdk-drag-placeholder {
        opacity: 0.4; background: #f8fafc; border: 1.5px dashed var(--primary, #6366f1);
        border-radius: 6px; min-height: 28px;
      }
      .cdk-drag-animating { transition: transform 250ms cubic-bezier(0, 0, 0.2, 1); }
      .enum-list.cdk-drop-list-dragging .enum-item:not(.cdk-drag-placeholder) {
        transition: transform 250ms cubic-bezier(0, 0, 0.2, 1);
      }

      /* Divider */
      .panel-divider { height: 1px; background: var(--border, #e2e8f0); margin: 2px 0; }

      /* Panel action buttons */
      .panel-actions { display: flex; gap: 8px; }
      .btn-save {
        flex: 1; display: inline-flex; align-items: center; justify-content: center; gap: 4px;
        padding: 4px 14px; height: 26px; border-radius: 4px; border: none; cursor: pointer;
        background: linear-gradient(135deg, var(--primary, #6366f1), #818cf8);
        color: #fff; font-size: 11px; font-weight: 600;
        box-shadow: 0 1px 4px rgba(99,102,241,0.25); transition: all 0.2s;
      }
      .btn-save:hover:not(:disabled) { transform: translateY(-1px); box-shadow: 0 2px 8px rgba(99,102,241,0.35); }
      .btn-save:disabled { opacity: 0.65; cursor: not-allowed; transform: none; }
      .btn-spinner {
        width: 12px; height: 12px; border: 2px solid rgba(255,255,255,0.4);
        border-top-color: #fff; border-radius: 50%; animation: spin 0.7s linear infinite;
      }
      .btn-cancel {
        padding: 4px 14px; height: 26px; border-radius: 4px; border: 1.5px solid var(--border, #e2e8f0);
        background: transparent; cursor: pointer; font-size: 11px; font-weight: 500;
        color: var(--text-muted, #64748b); transition: all 0.15s;
      }
      .btn-cancel:hover { background: var(--surface-alt, #f8fafc); color: var(--text-primary); border-color: var(--text-muted); }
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
    { value: 'TEXT',     label: 'Text',     icon: '𝐓' },
    { value: 'NUMBER',   label: 'Number',   icon: '＃' },
    { value: 'BOOLEAN',  label: 'Boolean',  icon: '☑' },
    { value: 'DATE',     label: 'Date',     icon: '📅' },
    { value: 'DATETIME', label: 'DateTime', icon: '🕐' },
    { value: 'URL',      label: 'URL',      icon: '🔗' },
    { value: 'PHONE',    label: 'Phone',    icon: '📞' },
    { value: 'ENUM',     label: 'Dropdown', icon: '▾' },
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

  typeIcon(dt: DataType): string {
    return this.dataTypes.find(d => d.value === dt)?.icon ?? '·';
  }

  previewInternalName(): string {
    return this.form.label.trim().toLowerCase()
      .replace(/[^a-z0-9]+/g, '_')
      .replace(/^_+|_+$/g, '');
  }

  ngOnInit() { this.loadAll(); }

  loadAll() {
    this.isLoading.set(true);
    this.cdr.markForCheck();
    this.propertyApi.getDefinitions().subscribe({
      next: r => {
        this.allProps.set(r.data);
        this.isLoading.set(false);
        this.cdr.markForCheck();
      },
      error: () => {
        this.toast.error('Failed to load properties');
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
      error: () => {
        this.toast.error('Failed to update property status');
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
