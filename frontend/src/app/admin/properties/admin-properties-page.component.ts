import { Component, OnInit, inject, signal, ChangeDetectionStrategy, ChangeDetectorRef } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import {
  CustomPropertyApiService, CustomPropertyDef, CreatePropertyRequest,
  UpdatePropertyRequest, EntityType, DataType
} from '../../core/services/api/custom-property-api.service';
import { ToastService } from '../../core/services/toast.service';

@Component({
  selector: 'crm-admin-properties-page',
  standalone: true,
  imports: [CommonModule, FormsModule],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="page-container">
      <!-- Header -->
      <div class="page-header" style="display:flex;align-items:center;justify-content:space-between;margin-bottom:28px;">
        <div>
          <h1 class="page-title">Custom Properties</h1>
          <p class="page-subtitle">Define extra fields for Companies, Contacts and Deals</p>
        </div>
        <button class="btn-new" id="btn-create-property" (click)="openCreatePanel()">
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><line x1="12" y1="5" x2="12" y2="19"/><line x1="5" y1="12" x2="19" y2="12"/></svg>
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
                <div *ngIf="prop.dataType === 'ENUM' && prop.enumOptions?.length" class="enum-preview">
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
                  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"/><path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z"/></svg>
                  Edit
                </button>
                <button class="action-btn" [class.deactivate]="prop.isActive" (click)="toggleActive(prop)">
                  {{ prop.isActive ? 'Deactivate' : 'Activate' }}
                </button>
                <button class="action-btn delete-btn" (click)="deleteProperty(prop)" title="Delete">
                  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="3 6 5 6 21 6"></polyline><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"></path></svg>
                  Delete
                </button>
              </td>
            </tr>
          </tbody>
        </table>

        <!-- Empty state -->
        <div *ngIf="filteredProps().length === 0" class="empty-state">
          <div class="empty-icon">
            <svg width="40" height="40" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5"><rect x="3" y="3" width="18" height="18" rx="3"/><path d="M8 12h8M12 8v8"/></svg>
          </div>
          <h3>No properties for {{ activeTab() | titlecase }}</h3>
          <p>Custom properties let you capture extra data tailored to your business.</p>
          <button class="btn-new" style="margin-top:16px;" (click)="openCreatePanel()">Create First Property</button>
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
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M12 2L2 7l10 5 10-5-10-5z"/><path d="M2 17l10 5 10-5"/><path d="M2 12l10 5 10-5"/></svg>
            </div>
            <div>
              <h2 class="panel-title">{{ editingProp() ? 'Edit Property' : 'New Property' }}</h2>
              <p class="panel-subtitle">{{ editingProp() ? 'Update field configuration' : 'Define a custom field' }}</p>
            </div>
          </div>
          <button class="panel-close" (click)="closePanel()">
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>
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
                <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="9 11 12 14 22 4"/><path d="M21 12v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11"/></svg>
              </span>
              Internal key: <code class="key-code">{{ previewInternalName() }}</code>
            </div>
          </div>

          <!-- Internal name (read-only on edit) -->
          <div class="field-group" *ngIf="editingProp()">
            <label class="field-label">Internal Key <span class="locked-badge">locked</span></label>
            <div class="locked-input">
              <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="3" y="11" width="18" height="11" rx="2"/><path d="M7 11V7a5 5 0 0 1 10 0v4"/></svg>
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
            <div class="enum-list">
              <div *ngFor="let opt of form.enumOptions; let i = index" class="enum-item">
                <span class="enum-drag-handle">⠿</span>
                <input class="field-input enum-input" type="text" [(ngModel)]="form.enumOptions[i]" [name]="'opt' + i"
                       [placeholder]="'Option ' + (i + 1)">
                <button type="button" class="enum-remove" (click)="removeOption(i)" [disabled]="form.enumOptions.length === 1">
                  <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>
                </button>
              </div>
            </div>
            <button type="button" class="add-option-btn" (click)="addOption()">
              <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><line x1="12" y1="5" x2="12" y2="19"/><line x1="5" y1="12" x2="19" y2="12"/></svg>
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

          <!-- Display Order -->
          <div class="field-group">
            <label class="field-label">Display Order</label>
            <input class="field-input field-number" type="number" [(ngModel)]="form.displayOrder" name="displayOrder" min="0">
            <div class="field-hint-block">Lower numbers appear first in the property panel.</div>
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

    <style>
      /* ── Layout ── */
      .page-container { padding: 32px; max-width: 1100px; }

      /* ── New Property button ── */
      .btn-new {
        display: inline-flex; align-items: center; gap: 7px;
        padding: 10px 20px; border-radius: 10px; border: none; cursor: pointer;
        background: linear-gradient(135deg, var(--primary, #6366f1), #818cf8);
        color: #fff; font-size: 14px; font-weight: 600;
        box-shadow: 0 2px 8px rgba(99,102,241,0.35);
        transition: all 0.2s;
      }
      .btn-new:hover { transform: translateY(-1px); box-shadow: 0 4px 14px rgba(99,102,241,0.45); }

      /* ── Entity tabs ── */
      .entity-tabs { display: flex; gap: 6px; margin-bottom: 24px; border-bottom: 2px solid var(--border, #e2e8f0); padding-bottom: 0; }
      .entity-tab {
        display: inline-flex; align-items: center; gap: 8px; padding: 10px 20px;
        border: none; background: transparent; cursor: pointer;
        font-size: 13px; font-weight: 600; color: var(--text-muted, #94a3b8);
        border-bottom: 2px solid transparent; margin-bottom: -2px;
        transition: all 0.15s; border-radius: 6px 6px 0 0;
      }
      .entity-tab:hover { color: var(--text-primary, #1e293b); background: var(--surface-alt, #f8fafc); }
      .entity-tab.active { color: var(--primary, #6366f1); border-bottom-color: var(--primary, #6366f1); }
      .tab-dot { width: 8px; height: 8px; border-radius: 50%; }
      .dot-company { background: #6366f1; }
      .dot-contact { background: #10b981; }
      .dot-deal { background: #f59e0b; }
      .tab-count {
        font-size: 11px; padding: 1px 7px; border-radius: 999px;
        background: var(--surface-alt, #f1f5f9); color: var(--text-muted, #94a3b8); font-weight: 700;
      }

      /* ── Loading ── */
      .loading-state { display: flex; align-items: center; gap: 12px; padding: 64px; color: var(--text-muted); font-size: 14px; }
      .spinner { width: 20px; height: 20px; border: 2px solid var(--border); border-top-color: var(--primary, #6366f1); border-radius: 50%; animation: spin 0.7s linear infinite; }
      @keyframes spin { to { transform: rotate(360deg); } }

      /* ── Properties card ── */
      .props-card { background: var(--surface, #fff); border-radius: 14px; border: 1px solid var(--border, #e2e8f0); overflow: hidden; box-shadow: 0 1px 4px rgba(0,0,0,0.06); }
      .props-table { width: 100%; border-collapse: collapse; }
      .props-table thead tr { background: var(--surface-alt, #f8fafc); }
      .props-table th { padding: 11px 18px; text-align: left; font-size: 11px; font-weight: 700; text-transform: uppercase; letter-spacing: 0.06em; color: var(--text-muted, #94a3b8); border-bottom: 1px solid var(--border, #e2e8f0); }
      .props-table td { padding: 14px 18px; border-bottom: 1px solid var(--border-light, #f1f5f9); vertical-align: top; }
      .prop-row { transition: background 0.15s; }
      .prop-row:hover { background: var(--surface-alt, #fafbff); }
      .prop-row.inactive { opacity: 0.55; }
      .prop-label { font-weight: 600; color: var(--text-primary, #1e293b); font-size: 14px; }
      .prop-desc { font-size: 12px; color: var(--text-muted, #94a3b8); margin-top: 3px; }
      .internal-name { font-size: 12px; background: var(--surface-alt, #f1f5f9); padding: 3px 8px; border-radius: 6px; color: var(--text-muted, #64748b); font-family: monospace; }

      /* Type badge */
      .type-badge { display: inline-flex; align-items: center; gap: 5px; padding: 3px 10px; border-radius: 999px; font-size: 11px; font-weight: 700; text-transform: uppercase; letter-spacing: 0.04em; background: var(--surface-alt, #f1f5f9); color: var(--text-muted, #64748b); }
      .type-icon { font-size: 13px; }
      .enum-preview { font-size: 11px; color: var(--text-muted); margin-top: 4px; }
      .status-dot { display: inline-flex; align-items: center; gap: 6px; font-size: 12px; font-weight: 600; }
      .status-dot::before { content: ''; display: inline-block; width: 7px; height: 7px; border-radius: 50%; }
      .status-active { color: #059669; }
      .status-active::before { background: #10b981; }
      .status-inactive { color: var(--text-muted, #94a3b8); }
      .status-inactive::before { background: var(--border, #e2e8f0); }

      /* Action buttons */
      .action-cell { display: flex; gap: 6px; align-items: center; }
      .action-btn {
        display: inline-flex; align-items: center; gap: 5px;
        padding: 5px 11px; border-radius: 7px; border: 1px solid var(--border, #e2e8f0);
        background: var(--surface, #fff); cursor: pointer; font-size: 12px; font-weight: 500;
        color: var(--text-primary, #1e293b); transition: all 0.15s;
      }
      .action-btn:hover { background: var(--surface-alt, #f8fafc); border-color: var(--primary, #6366f1); color: var(--primary, #6366f1); }
      .action-btn.deactivate:hover { border-color: #f59e0b; color: #d97706; }
      .action-btn.delete-btn:hover { border-color: #ef4444; color: #ef4444; background: rgba(239,68,68,0.06); }

      /* Empty state */
      .empty-state { padding: 64px 32px; text-align: center; color: var(--text-muted, #94a3b8); }
      .empty-icon { margin-bottom: 16px; opacity: 0.4; }
      .empty-state h3 { font-size: 16px; font-weight: 700; color: var(--text-primary, #1e293b); margin-bottom: 8px; }
      .empty-state p { font-size: 14px; max-width: 380px; margin: 0 auto; }

      /* ── Overlay ── */
      .panel-overlay { position: fixed; inset: 0; background: rgba(15,23,42,0.35); backdrop-filter: blur(2px); z-index: 100; }

      /* ── Slide panel ── */
      .slide-panel {
        position: fixed; right: 0; top: 0; height: 100%; width: 500px; max-width: 95vw;
        background: var(--surface, #fff); box-shadow: -8px 0 40px rgba(0,0,0,0.14);
        z-index: 101; transform: translateX(100%); transition: transform 0.28s cubic-bezier(0.32,0.72,0,1);
        display: flex; flex-direction: column; overflow: hidden;
      }
      .slide-panel.open { transform: translateX(0); }

      /* Panel header */
      .panel-header {
        display: flex; align-items: center; justify-content: space-between;
        padding: 22px 24px; border-bottom: 1px solid var(--border, #e2e8f0);
        background: var(--surface, #fff); flex-shrink: 0;
      }
      .panel-title-group { display: flex; align-items: center; gap: 14px; }
      .panel-icon {
        width: 40px; height: 40px; border-radius: 10px; display: flex; align-items: center; justify-content: center;
        background: linear-gradient(135deg, rgba(99,102,241,0.12), rgba(129,140,248,0.08));
        color: var(--primary, #6366f1); flex-shrink: 0;
      }
      .panel-title { font-size: 17px; font-weight: 700; margin: 0; color: var(--text-primary, #1e293b); }
      .panel-subtitle { font-size: 12px; color: var(--text-muted, #94a3b8); margin: 2px 0 0; }
      .panel-close {
        width: 34px; height: 34px; border-radius: 8px; border: 1px solid var(--border, #e2e8f0);
        background: transparent; cursor: pointer; display: flex; align-items: center; justify-content: center;
        color: var(--text-muted, #94a3b8); transition: all 0.15s;
      }
      .panel-close:hover { background: var(--surface-alt, #f8fafc); color: var(--text-primary, #1e293b); }

      /* Panel body */
      .panel-body {
        flex: 1; overflow-y: auto; padding: 24px;
        display: flex; flex-direction: column; gap: 22px;
        scrollbar-width: thin; scrollbar-color: var(--border, #e2e8f0) transparent;
      }

      /* Field group */
      .field-group { display: flex; flex-direction: column; gap: 7px; }
      .field-label {
        font-size: 13px; font-weight: 600; color: var(--text-primary, #1e293b);
        display: flex; align-items: center; gap: 6px;
      }
      .required-star { color: #ef4444; }
      .field-hint { font-size: 11px; font-weight: 400; color: var(--text-muted, #94a3b8); margin-left: auto; }
      .field-input {
        width: 100%; padding: 10px 13px; border-radius: 9px;
        border: 1.5px solid var(--border, #e2e8f0); background: var(--surface, #fff);
        font-size: 14px; color: var(--text-primary, #1e293b); outline: none; transition: border 0.15s;
        box-sizing: border-box;
      }
      .field-input:focus { border-color: var(--primary, #6366f1); box-shadow: 0 0 0 3px rgba(99,102,241,0.1); }
      .field-textarea { resize: vertical; min-height: 68px; font-family: inherit; }
      .field-number { width: 100px; }
      .field-hint-block { font-size: 12px; color: var(--text-muted, #94a3b8); }

      /* Internal name preview */
      .internal-preview {
        display: flex; align-items: center; gap: 6px;
        font-size: 12px; color: var(--text-muted, #94a3b8);
        padding: 7px 10px; border-radius: 7px;
        background: var(--surface-alt, #f8fafc); border: 1px solid var(--border, #e2e8f0);
      }
      .preview-icon { color: var(--primary, #6366f1); }
      .key-code { font-family: monospace; color: var(--primary, #6366f1); font-weight: 600; }

      /* Locked input */
      .locked-input {
        display: flex; align-items: center; gap: 8px;
        padding: 10px 13px; border-radius: 9px;
        border: 1.5px solid var(--border, #e2e8f0);
        background: var(--surface-alt, #f8fafc); color: var(--text-muted, #94a3b8);
        font-family: monospace; font-size: 13px;
      }
      .locked-badge { font-size: 10px; padding: 2px 6px; border-radius: 4px; background: var(--surface-alt, #f1f5f9); color: var(--text-muted); font-weight: 600; text-transform: uppercase; letter-spacing: 0.05em; }

      /* Entity selector (radio cards) */
      .entity-selector { display: flex; gap: 8px; }
      .entity-radio {
        flex: 1; display: flex; align-items: center; gap: 8px;
        padding: 10px 14px; border-radius: 9px; cursor: pointer;
        border: 1.5px solid var(--border, #e2e8f0); background: var(--surface, #fff);
        font-size: 13px; font-weight: 600; color: var(--text-muted, #94a3b8);
        transition: all 0.15s; user-select: none;
      }
      .entity-radio:hover { border-color: var(--primary, #6366f1); color: var(--text-primary); }
      .entity-radio.selected { border-color: var(--primary, #6366f1); background: rgba(99,102,241,0.06); color: var(--primary, #6366f1); }
      .radio-dot { width: 8px; height: 8px; border-radius: 50%; flex-shrink: 0; }

      /* Type grid */
      .type-grid { display: grid; grid-template-columns: repeat(4, 1fr); gap: 8px; }
      .type-radio {
        display: flex; flex-direction: column; align-items: center; gap: 5px;
        padding: 10px 6px; border-radius: 9px; cursor: pointer;
        border: 1.5px solid var(--border, #e2e8f0); background: var(--surface, #fff);
        transition: all 0.15s; user-select: none; text-align: center;
      }
      .type-radio:hover { border-color: var(--primary, #6366f1); background: rgba(99,102,241,0.04); }
      .type-radio.selected { border-color: var(--primary, #6366f1); background: rgba(99,102,241,0.08); }
      .type-radio-icon { font-size: 18px; }
      .type-radio-label { font-size: 11px; font-weight: 600; color: var(--text-muted, #94a3b8); }
      .type-radio.selected .type-radio-label { color: var(--primary, #6366f1); }

      /* Enum options */
      .enum-section { }
      .enum-list { display: flex; flex-direction: column; gap: 6px; }
      .enum-item { display: flex; align-items: center; gap: 8px; }
      .enum-drag-handle { color: var(--border, #cbd5e1); font-size: 16px; cursor: grab; flex-shrink: 0; }
      .enum-input { flex: 1; }
      .enum-remove {
        width: 30px; height: 30px; border-radius: 7px; border: 1.5px solid var(--border, #e2e8f0);
        background: transparent; cursor: pointer; display: flex; align-items: center; justify-content: center;
        color: var(--text-muted, #94a3b8); transition: all 0.15s; flex-shrink: 0;
      }
      .enum-remove:hover:not(:disabled) { background: rgba(239,68,68,0.08); border-color: #ef4444; color: #ef4444; }
      .enum-remove:disabled { opacity: 0.35; cursor: not-allowed; }
      .add-option-btn {
        display: inline-flex; align-items: center; gap: 7px;
        padding: 7px 14px; border-radius: 8px; border: 1.5px dashed var(--border, #e2e8f0);
        background: transparent; cursor: pointer; font-size: 13px; font-weight: 500;
        color: var(--primary, #6366f1); margin-top: 4px; transition: all 0.15s;
      }
      .add-option-btn:hover { background: rgba(99,102,241,0.06); border-color: var(--primary, #6366f1); }

      /* Divider */
      .panel-divider { height: 1px; background: var(--border, #e2e8f0); margin: 4px 0; }

      /* Panel action buttons */
      .panel-actions { display: flex; gap: 10px; }
      .btn-save {
        flex: 1; display: inline-flex; align-items: center; justify-content: center; gap: 8px;
        padding: 11px 20px; border-radius: 10px; border: none; cursor: pointer;
        background: linear-gradient(135deg, var(--primary, #6366f1), #818cf8);
        color: #fff; font-size: 14px; font-weight: 600;
        box-shadow: 0 2px 8px rgba(99,102,241,0.3); transition: all 0.2s;
      }
      .btn-save:hover:not(:disabled) { transform: translateY(-1px); box-shadow: 0 4px 14px rgba(99,102,241,0.45); }
      .btn-save:disabled { opacity: 0.65; cursor: not-allowed; transform: none; }
      .btn-spinner {
        width: 14px; height: 14px; border: 2px solid rgba(255,255,255,0.4);
        border-top-color: #fff; border-radius: 50%; animation: spin 0.7s linear infinite;
      }
      .btn-cancel {
        padding: 11px 20px; border-radius: 10px; border: 1.5px solid var(--border, #e2e8f0);
        background: transparent; cursor: pointer; font-size: 14px; font-weight: 500;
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

  form: {
    entityType: EntityType;
    label: string;
    dataType: DataType;
    enumOptions: string[];
    description: string;
    displayOrder: number;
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
    this.form = {
      entityType: prop.entityType,
      label: prop.label,
      dataType: prop.dataType,
      enumOptions: [...(prop.enumOptions ?? ['']).concat(prop.enumOptions?.length ? [] : [''])],
      description: prop.description ?? '',
      displayOrder: prop.displayOrder,
    };
    this.panelOpen.set(true);
    this.cdr.markForCheck();
  }

  closePanel() {
    this.panelOpen.set(false);
    this.cdr.markForCheck();
  }

  addOption() { this.form.enumOptions.push(''); }
  removeOption(i: number) { if (this.form.enumOptions.length > 1) this.form.enumOptions.splice(i, 1); }

  saveProperty() {
    this.isSaving.set(true);
    const editing = this.editingProp();

    if (editing) {
      const req: UpdatePropertyRequest = {
        label: this.form.label,
        enumOptions: this.form.dataType === 'ENUM' ? this.form.enumOptions.filter(o => o.trim()) : undefined,
        description: this.form.description || undefined,
        displayOrder: this.form.displayOrder,
      };
      this.propertyApi.updateDefinition(editing.id, req).subscribe({
        next: () => {
          this.toast.success('Property updated');
          this.isSaving.set(false);
          this.closePanel();
          this.loadAll();
        },
        error: err => {
          this.toast.error(err?.error?.error?.message ?? 'Failed to update property');
          this.isSaving.set(false);
          this.cdr.markForCheck();
        }
      });
    } else {
      const req: CreatePropertyRequest = {
        entityType: this.form.entityType,
        label: this.form.label,
        dataType: this.form.dataType,
        enumOptions: this.form.dataType === 'ENUM' ? this.form.enumOptions.filter(o => o.trim()) : undefined,
        description: this.form.description || undefined,
        displayOrder: this.form.displayOrder,
      };
      this.propertyApi.createDefinition(req).subscribe({
        next: () => {
          this.toast.success('Property created');
          this.isSaving.set(false);
          this.closePanel();
          this.loadAll();
        },
        error: err => {
          this.toast.error(err?.error?.error?.message ?? 'Failed to create property');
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
    if (confirm(`Are you sure you want to permanently delete "${prop.label}"? All saved values for this field will also be removed.`)) {
      this.propertyApi.deleteDefinition(prop.id).subscribe({
        next: () => {
          this.toast.success(`Property "${prop.label}" deleted`);
          this.loadAll();
        },
        error: (err) => {
          this.toast.error(err?.error?.error?.message ?? 'Failed to delete property');
          this.cdr.markForCheck();
        }
      });
    }
  }

  private defaultForm() {
    return {
      entityType: 'COMPANY' as EntityType,
      label: '',
      dataType: 'TEXT' as DataType,
      enumOptions: [''],
      description: '',
      displayOrder: 0,
    };
  }
}
