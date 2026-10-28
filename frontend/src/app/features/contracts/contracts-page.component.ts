import { Component, OnInit, inject, signal, computed } from '@angular/core';
import { CommonModule, DatePipe, CurrencyPipe } from '@angular/common';
import { RouterModule, Router } from '@angular/router';
import { FormsModule } from '@angular/forms';
import { ContractMockService } from './services/contract-mock.service';
import { Contract, ContractFilter, ContractStatus, ContractType } from './models/contract.model';
import { ContractFormComponent } from './components/contract-form/contract-form.component';
import { ToastService } from '../../core/services/toast.service';
import { ConfirmationDialogComponent } from '../../shared/components/confirmation-dialog/confirmation-dialog.component';

import { CrmDatePipe } from '../../shared/pipes/crm-date.pipe';
import { CrmCurrencyPipe } from '../../shared/pipes/crm-currency.pipe';

@Component({
  selector: 'crm-contracts-page',
  standalone: true,
  imports: [
    CommonModule,
    RouterModule,
    FormsModule,
    CrmDatePipe,
    CrmCurrencyPipe,
    ContractFormComponent,
    ConfirmationDialogComponent
  ],
  template: `
    <div class="workspace-page-container">
      
      <!-- Top Page Header -->
      <div class="workspace-top-bar">
        <div class="header-titles">
          <h1 class="page-main-title">Contracts</h1>
          <p class="page-subtitle">Manage customer agreements and commercial commitments.</p>
        </div>
        <div class="workspace-actions">
          <button class="btn btn-primary btn-sm" (click)="openCreateModal()">
            <svg class="btn-icon-svg" width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><line x1="12" y1="5" x2="12" y2="19"></line><line x1="5" y1="12" x2="19" y2="12"></line></svg>
            Create Contract
          </button>
        </div>
      </div>

      <!-- 4 KPI Summary Cards -->
      <div class="kpi-cards-grid">
        <div class="kpi-card">
          <div class="kpi-card-meta">
            <span class="kpi-card-label">Total Contracts</span>
            <div class="kpi-icon-pill icon-slate">
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="4" y="2" width="16" height="20" rx="2" ry="2"></rect><line x1="9" y1="6" x2="15" y2="6"></line><line x1="9" y1="10" x2="15" y2="10"></line><line x1="9" y1="14" x2="13" y2="14"></line></svg>
            </div>
          </div>
          <div class="kpi-card-value">{{ metrics().totalContracts }}</div>
          <div class="kpi-card-sub">All active & archived</div>
        </div>

        <div class="kpi-card">
          <div class="kpi-card-meta">
            <span class="kpi-card-label">Active Contracts</span>
            <div class="kpi-icon-pill icon-green">
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M22 11.08V12a10 10 0 1 1-5.93-9.14"></path><polyline points="22 4 12 14.01 9 11.01"></polyline></svg>
            </div>
          </div>
          <div class="kpi-card-value text-green">{{ metrics().activeContracts }}</div>
          <div class="kpi-card-sub">In-force customer agreements</div>
        </div>

        <div class="kpi-card">
          <div class="kpi-card-meta">
            <span class="kpi-card-label">Expiring Soon</span>
            <div class="kpi-icon-pill icon-amber">
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="10"></circle><line x1="12" y1="8" x2="12" y2="12"></line><line x1="12" y1="16" x2="12.01" y2="16"></line></svg>
            </div>
          </div>
          <div class="kpi-card-value text-amber">{{ metrics().expiringSoon }}</div>
          <div class="kpi-card-sub">Within next 45 days</div>
        </div>

        <div class="kpi-card">
          <div class="kpi-card-meta">
            <span class="kpi-card-label">Total Contract Value</span>
            <div class="kpi-icon-pill icon-green">
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><line x1="12" y1="1" x2="12" y2="23"></line><path d="M17 5H9.5a3.5 3.5 0 0 0 0 7h5a3.5 3.5 0 0 1 0 7H6"></path></svg>
            </div>
          </div>
          <div class="kpi-card-value">{{ metrics().totalContractValue | crmCurrency:'INR' }}</div>
          <div class="kpi-card-sub">Cumulative portfolio ARR</div>
        </div>
      </div>

      <!-- Filter / Search Toolbar -->
      <div class="filter-toolbar-card">
        <div class="search-input-wrap">
          <svg class="search-icon" width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="11" cy="11" r="8"></circle><line x1="21" y1="21" x2="16.65" y2="16.65"></line></svg>
          <input
            type="text"
            [(ngModel)]="searchQuery"
            (ngModelChange)="onFilterChange()"
            placeholder="Search contracts..."
            class="crm-compact-input search-input"
          />
        </div>

        <div class="filter-dropdowns">
          <select [(ngModel)]="statusFilter" (ngModelChange)="onFilterChange()" class="crm-compact-select">
            <option value="ALL">All Statuses</option>
            <option value="Draft">Draft</option>
            <option value="Pending Approval">Pending Approval</option>
            <option value="Active">Active</option>
            <option value="Expiring Soon">Expiring Soon</option>
            <option value="Expired">Expired</option>
            <option value="Terminated">Terminated</option>
          </select>

          <select [(ngModel)]="typeFilter" (ngModelChange)="onFilterChange()" class="crm-compact-select">
            <option value="ALL">All Types</option>
            <option value="Service Agreement">Service Agreement</option>
            <option value="Subscription">Subscription</option>
            <option value="SLA">SLA</option>
            <option value="Master Service Agreement">MSA</option>
            <option value="NDA">NDA</option>
            <option value="Partnership">Partnership</option>
            <option value="Other">Other</option>
          </select>

          <select [(ngModel)]="ownerFilter" (ngModelChange)="onFilterChange()" class="crm-compact-select">
            <option value="ALL">All Owners</option>
            <option value="Rahul Sharma">Rahul Sharma</option>
            <option value="Sarah Johnson">Sarah Johnson</option>
            <option value="Pardhesh M">Pardhesh M</option>
          </select>

          <button *ngIf="hasActiveFilters()" class="btn btn-ghost btn-xs" (click)="resetFilters()">
            Reset
          </button>
        </div>
      </div>

      <!-- Contracts Table Card -->
      <div class="crm-table-container">
        <table class="crm-compact-table">
          <thead>
            <tr>
              <th (click)="sort('name')" class="sortable-th">
                Contract
                <span class="sort-indicator" *ngIf="sortField === 'name'">{{ sortAsc ? '▲' : '▼' }}</span>
              </th>
              <th (click)="sort('companyName')" class="sortable-th">
                Company
                <span class="sort-indicator" *ngIf="sortField === 'companyName'">{{ sortAsc ? '▲' : '▼' }}</span>
              </th>
              <th>Type</th>
              <th>Status</th>
              <th (click)="sort('value')" class="sortable-th text-right">
                Value
                <span class="sort-indicator" *ngIf="sortField === 'value'">{{ sortAsc ? '▲' : '▼' }}</span>
              </th>
              <th>Start Date</th>
              <th>End Date</th>
              <th>Owner</th>
              <th>Associated Deal</th>
              <th class="text-right">Actions</th>
            </tr>
          </thead>
          <tbody>
            <tr *ngFor="let c of filteredContracts()" (click)="viewDetail(c.id)" class="clickable-row">
              <td>
                <div class="contract-primary-cell">
                  <span class="contract-title-link">{{ c.name }}</span>
                  <span class="contract-code-sub">{{ c.contractNumber }}</span>
                </div>
              </td>
              <td>
                <span class="company-name-text">{{ c.companyName }}</span>
              </td>
              <td>
                <span class="type-badge">{{ c.type }}</span>
              </td>
              <td>
                <span class="status-badge" [ngClass]="getStatusBadgeClass(c.status)">
                  {{ c.status }}
                </span>
              </td>
              <td class="text-right font-medium">
                {{ c.value ? (c.value | crmCurrency:'INR') : '—' }}
              </td>
              <td class="text-muted">{{ c.startDate | crmDate }}</td>
              <td class="text-muted">{{ c.endDate | crmDate }}</td>
              <td>{{ c.ownerName }}</td>
              <td>
                <span class="deal-pill" *ngIf="c.associatedDealName">
                  {{ c.associatedDealName }}
                </span>
                <span class="text-muted" *ngIf="!c.associatedDealName">—</span>
              </td>
              <td class="text-right" (click)="$event.stopPropagation()">
                <div class="row-actions-group">
                  <button class="btn-row-action" (click)="openEditModal(c)" title="Edit Contract">
                    <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"></path><path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z"></path></svg>
                  </button>
                  <button class="btn-row-action btn-delete-row" (click)="confirmDelete(c)" title="Delete">
                    <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="3 6 5 6 21 6"></polyline><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"></path></svg>
                  </button>
                </div>
              </td>
            </tr>

            <!-- Empty State -->
            <tr *ngIf="filteredContracts().length === 0">
              <td colspan="10" class="empty-table-cell">
                <div class="empty-state-wrap">
                  <svg width="32" height="32" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" style="color: #94a3b8;"><rect x="4" y="2" width="16" height="20" rx="2" ry="2"></rect><line x1="9" y1="6" x2="15" y2="6"></line><line x1="9" y1="10" x2="15" y2="10"></line><line x1="9" y1="14" x2="13" y2="14"></line></svg>
                  <h4 class="empty-state-title">No contracts found</h4>
                  <p class="empty-state-text">Create customer agreements to track commercial commitments.</p>
                  <button class="btn btn-primary btn-sm" (click)="openCreateModal()">+ Create Contract</button>
                </div>
              </td>
            </tr>
          </tbody>
        </table>
      </div>

    </div>

    <!-- Create/Edit Modal -->
    <div *ngIf="showModal()" class="modal-backdrop" (click)="closeModal()">
      <div class="crm-modal-container" style="max-width: 580px; max-height: 90vh; display: flex; flex-direction: column;" (click)="$event.stopPropagation()">
        <div class="crm-modal-header">
          <div class="crm-header-left">
            <div class="crm-type-badge-icon" style="background: #f0f7fb; color: #114f83;">
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="4" y="2" width="16" height="20" rx="2" ry="2"></rect><line x1="9" y1="6" x2="15" y2="6"></line><line x1="9" y1="10" x2="15" y2="10"></line></svg>
            </div>
            <div class="crm-header-text-block">
              <div class="crm-modal-main-title">{{ editingContract() ? 'Edit Contract' : 'Create Contract' }}</div>
              <div class="crm-modal-main-subtitle">Commercial agreements, SLA commitments, and terms</div>
            </div>
          </div>
          <button type="button" class="crm-modal-close-btn" (click)="closeModal()" title="Close">×</button>
        </div>
        <div style="padding: 14px 18px; overflow-y: auto;">
          <crm-contract-form
            [initialData]="editingContract()"
            [submitting]="submitting()"
            (save)="saveContract($event)"
            (cancel)="closeModal()"
          ></crm-contract-form>
        </div>
      </div>
    </div>

    <!-- Delete Confirmation -->
    <crm-confirmation-dialog
      *ngIf="contractToDelete()"
      title="Delete Contract"
      message="Are you sure you want to delete '{{ contractToDelete()?.name }}'? This action cannot be undone."
      confirmText="Delete"
      confirmTheme="danger"
      [loading]="submitting()"
      (confirm)="deleteContract()"
      (cancel)="contractToDelete.set(null)"
    ></crm-confirmation-dialog>
  `,
  styles: [`
    .workspace-page-container {
      display: flex;
      flex-direction: column;
      gap: 10px;
      padding: 12px 16px;
      background: var(--bg-body, #f8fafc);
      min-height: calc(100vh - 48px);
    }
    .workspace-top-bar {
      display: flex;
      align-items: center;
      justify-content: space-between;
      padding: 6px 0;
    }
    .page-main-title {
      font-size: 15px;
      font-weight: 700;
      color: var(--text-primary, #0a2342);
      margin: 0;
      line-height: 1.2;
    }
    .page-subtitle {
      font-size: 11px;
      color: var(--text-muted, #64748b);
      margin: 2px 0 0 0;
    }
    .kpi-cards-grid {
      display: grid;
      grid-template-columns: repeat(4, 1fr);
      gap: 10px;
    }
    @media (max-width: 900px) {
      .kpi-cards-grid {
        grid-template-columns: repeat(2, 1fr);
      }
    }
    .kpi-card {
      background: var(--bg-surface, #ffffff);
      border: 1px solid var(--border, #e2e8f0);
      border-radius: var(--radius-sm, 4px);
      padding: 8px 12px;
      display: flex;
      flex-direction: column;
      gap: 2px;
    }
    .kpi-card-meta {
      display: flex;
      align-items: center;
      justify-content: space-between;
    }
    .kpi-card-label {
      font-size: 9.5px;
      font-weight: 600;
      color: var(--text-muted, #64748b);
      text-transform: uppercase;
      letter-spacing: 0.03em;
    }
    .kpi-icon-pill {
      width: 20px;
      height: 20px;
      border-radius: 4px;
      display: flex;
      align-items: center;
      justify-content: center;
    }
    .icon-slate { background: #f1f5f9; color: #475569; }
    .icon-green { background: #f0f7fb; color: #114f83; }
    .icon-amber { background: #fffbeb; color: #b45309; }
    .kpi-card-value {
      font-size: 16px;
      font-weight: 700;
      color: var(--text-primary, #0a2342);
      line-height: 1.2;
    }
    .text-green { color: #114f83; }
    .text-amber { color: #b45309; }
    .kpi-card-sub {
      font-size: 9px;
      color: var(--text-muted, #94a3b8);
    }
    .filter-toolbar-card {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 10px;
      padding: 6px 10px;
      background: var(--bg-surface, #ffffff);
      border: 1px solid var(--border, #e2e8f0);
      border-radius: var(--radius-sm, 4px);
      flex-wrap: wrap;
    }
    .search-input-wrap {
      display: flex;
      align-items: center;
      position: relative;
      flex: 1;
      max-width: 300px;
      min-width: 180px;
    }
    .search-icon {
      position: absolute;
      left: 8px;
      color: var(--text-muted, #94a3b8);
      pointer-events: none;
    }
    .search-input {
      padding-left: 26px !important;
    }
    .filter-dropdowns {
      display: flex;
      align-items: center;
      gap: 6px;
      flex-wrap: wrap;
    }
    .crm-table-container {
      background: var(--bg-surface, #ffffff);
      border: 1px solid var(--border, #e2e8f0);
      border-radius: var(--radius-sm, 4px);
      overflow-x: auto;
    }
    .crm-compact-table {
      width: 100%;
      border-collapse: collapse;
      font-size: 11px;
      text-align: left;
    }
    .crm-compact-table th {
      background: #f8fafc;
      padding: 6px 10px;
      font-size: 9.5px;
      font-weight: 650;
      color: var(--text-muted, #64748b);
      text-transform: uppercase;
      letter-spacing: 0.03em;
      border-bottom: 1px solid var(--border, #e2e8f0);
      white-space: nowrap;
      user-select: none;
    }
    .sortable-th {
      cursor: pointer;
    }
    .sortable-th:hover {
      color: var(--text-primary, #0a2342);
    }
    .sort-indicator {
      font-size: 8px;
      margin-left: 3px;
    }
    .crm-compact-table td {
      padding: 6px 10px;
      border-bottom: 1px solid var(--border-light, #f1f5f9);
      color: var(--text-primary, #0a2342);
      vertical-align: middle;
      white-space: nowrap;
    }
    .clickable-row {
      cursor: pointer;
      transition: background 0.12s;
    }
    .clickable-row:hover {
      background: #f8fafc;
    }
    .contract-primary-cell {
      display: flex;
      flex-direction: column;
    }
    .contract-title-link {
      font-weight: 600;
      color: var(--text-primary, #0a2342);
    }
    .clickable-row:hover .contract-title-link {
      color: #114f83;
    }
    .contract-code-sub {
      font-size: 9px;
      color: var(--text-muted, #64748b);
    }
    .company-name-text {
      font-weight: 500;
    }
    .type-badge {
      font-size: 9px;
      color: #475569;
      background: #f1f5f9;
      padding: 1px 6px;
      border-radius: 4px;
    }
    .deal-pill {
      font-size: 9px;
      color: #104b7f;
      background: #f0f7fb;
      padding: 1px 6px;
      border-radius: 4px;
      border: 1px solid #ddecf7;
    }
    .status-badge {
      display: inline-flex;
      align-items: center;
      font-size: 9px;
      font-weight: 600;
      padding: 1px 6px;
      border-radius: 999px;
    }
    .badge-active { background: #f0f7fb; color: #114f83; border: 1px solid #ddecf7; }
    .badge-pending { background: #eff6ff; color: #1d4ed8; border: 1px solid #bfdbfe; }
    .badge-expiring { background: #fffbeb; color: #b45309; border: 1px solid #fde68a; }
    .badge-expired { background: #fef2f2; color: #b91c1c; border: 1px solid #fecaca; }
    .badge-draft { background: #f8fafc; color: #64748b; border: 1px solid #e2e8f0; }
    .badge-terminated { background: #f1f5f9; color: #475569; border: 1px solid #cbd5e1; }
    .badge-gray { background: #f1f5f9; color: #475569; border: 1px solid #e2e8f0; }
    .row-actions-group {
      display: flex;
      align-items: center;
      justify-content: flex-end;
      gap: 3px;
    }
    .btn-row-action {
      background: none;
      border: none;
      color: var(--text-muted, #94a3b8);
      cursor: pointer;
      padding: 3px;
      border-radius: 4px;
      transition: all 0.12s;
    }
    .btn-row-action:hover {
      color: var(--text-primary, #0a2342);
      background: #f1f5f9;
    }
    .btn-delete-row:hover {
      color: #dc2626;
      background: #fef2f2;
    }
    .text-right { text-align: right; }
    .font-medium { font-weight: 600; }
    .text-muted { color: var(--text-muted, #64748b); }
    .empty-table-cell {
      padding: 30px !important;
      text-align: center;
    }
    .empty-state-wrap {
      display: flex;
      flex-direction: column;
      align-items: center;
      gap: 6px;
    }
    .empty-state-title {
      font-size: 13px;
      font-weight: 700;
      color: var(--text-primary, #0a2342);
      margin: 0;
    }
    .empty-state-text {
      font-size: 11px;
      color: var(--text-muted, #64748b);
      margin: 0 0 6px 0;
    }
    .crm-compact-input, .crm-compact-select {
      height: 28px;
      font-size: 11px;
      padding: 2px 8px;
      border: 1px solid var(--border, #cbd5e1);
      border-radius: var(--radius-sm, 4px);
      color: var(--text-primary, #0a2342);
      background: #ffffff;
      outline: none;
    }
    .crm-compact-input:focus, .crm-compact-select:focus {
      border-color: #104b7f;
    }
    .modal-backdrop {
      position: fixed;
      top: 0;
      left: 0;
      width: 100vw;
      height: 100vh;
      background: rgba(15, 23, 42, 0.45);
      backdrop-filter: blur(2px);
      display: flex;
      align-items: center;
      justify-content: center;
      z-index: 1000;
    }
    .crm-modal-container {
      background: #ffffff;
      border-radius: 8px;
      box-shadow: 0 10px 25px rgba(0,0,0,0.15);
      border: 1px solid #e2e8f0;
      width: 90%;
    }
    .crm-modal-header {
      padding: 10px 14px;
      border-bottom: 1px solid #e2e8f0;
      display: flex;
      align-items: center;
      justify-content: space-between;
    }
    .crm-header-left {
      display: flex;
      align-items: center;
      gap: 8px;
    }
    .crm-type-badge-icon {
      width: 28px;
      height: 28px;
      border-radius: 6px;
      display: flex;
      align-items: center;
      justify-content: center;
    }
    .crm-modal-main-title {
      font-size: 12px;
      font-weight: 700;
      color: #0a2342;
    }
    .crm-modal-main-subtitle {
      font-size: 9.5px;
      color: #64748b;
    }
    .crm-modal-close-btn {
      background: none;
      border: none;
      font-size: 16px;
      cursor: pointer;
      color: #64748b;
    }
    .btn {
      display: inline-flex;
      align-items: center;
      gap: 4px;
      font-size: 11px;
      font-weight: 600;
      padding: 4px 10px;
      border-radius: 4px;
      border: 1px solid transparent;
      cursor: pointer;
      transition: all 0.15s;
      height: 28px;
    }
    .btn-sm { height: 26px; }
    .btn-xs { height: 20px; font-size: 9.5px; padding: 2px 6px; }
    .btn-primary { background: #104b7f; color: #ffffff; }
    .btn-primary:hover { background: #0b3a6b; }
    .btn-secondary { background: #ffffff; border-color: #cbd5e1; color: #0a2342; }
    .btn-secondary:hover { background: #f8fafc; }
    .btn-ghost { background: transparent; color: #475569; }
    .btn-ghost:hover { background: #f1f5f9; }
  `]
})
export class ContractsPageComponent implements OnInit {
  private contractService = inject(ContractMockService);
  private router = inject(Router);
  private toast = inject(ToastService);

  contracts = signal<Contract[]>([]);
  metrics = this.contractService.summaryMetrics;

  searchQuery = '';
  statusFilter = 'ALL';
  typeFilter = 'ALL';
  ownerFilter = 'ALL';

  sortField: keyof Contract = 'name';
  sortAsc = true;

  showModal = signal(false);
  editingContract = signal<Contract | undefined>(undefined);
  contractToDelete = signal<Contract | null>(null);
  submitting = signal(false);

  filteredContracts = computed(() => {
    let list = [...this.contracts()];

    if (this.searchQuery.trim()) {
      const q = this.searchQuery.toLowerCase().trim();
      list = list.filter(c =>
        c.name.toLowerCase().includes(q) ||
        c.contractNumber.toLowerCase().includes(q) ||
        c.companyName.toLowerCase().includes(q) ||
        c.ownerName.toLowerCase().includes(q)
      );
    }

    if (this.statusFilter !== 'ALL') {
      list = list.filter(c => c.status.toLowerCase() === this.statusFilter.toLowerCase());
    }

    if (this.typeFilter !== 'ALL') {
      list = list.filter(c => c.type.toLowerCase() === this.typeFilter.toLowerCase());
    }

    if (this.ownerFilter !== 'ALL') {
      list = list.filter(c => c.ownerName.toLowerCase().includes(this.ownerFilter.toLowerCase()));
    }

    list.sort((a, b) => {
      const valA = (a[this.sortField] ?? '') as any;
      const valB = (b[this.sortField] ?? '') as any;
      if (typeof valA === 'number' && typeof valB === 'number') {
        return this.sortAsc ? valA - valB : valB - valA;
      }
      return this.sortAsc
        ? String(valA).localeCompare(String(valB))
        : String(valB).localeCompare(String(valA));
    });

    return list;
  });

  ngOnInit(): void {
    this.loadContracts();
  }

  loadContracts(): void {
    this.contractService.getContracts().subscribe(data => {
      this.contracts.set(data);
    });
  }

  onFilterChange(): void {
    // Reactive computed automatically updates
  }

  hasActiveFilters(): boolean {
    return !!this.searchQuery.trim() || this.statusFilter !== 'ALL' || this.typeFilter !== 'ALL' || this.ownerFilter !== 'ALL';
  }

  resetFilters(): void {
    this.searchQuery = '';
    this.statusFilter = 'ALL';
    this.typeFilter = 'ALL';
    this.ownerFilter = 'ALL';
  }

  sort(field: keyof Contract): void {
    if (this.sortField === field) {
      this.sortAsc = !this.sortAsc;
    } else {
      this.sortField = field;
      this.sortAsc = true;
    }
  }

  viewDetail(id: string): void {
    this.router.navigate(['/contracts', id]);
  }

  openCreateModal(): void {
    this.editingContract.set(undefined);
    this.showModal.set(true);
  }

  openEditModal(contract: Contract): void {
    this.editingContract.set(contract);
    this.showModal.set(true);
  }

  closeModal(): void {
    this.showModal.set(false);
    this.editingContract.set(undefined);
  }

  saveContract(formVal: Partial<Contract>): void {
    this.submitting.set(true);
    const editing = this.editingContract();
    if (editing) {
      this.contractService.updateContract(editing.id, formVal).subscribe({
        next: updated => {
          this.submitting.set(false);
          this.toast.success('Contract updated successfully');
          this.loadContracts();
          this.closeModal();
        },
        error: () => {
          this.submitting.set(false);
          this.toast.error('Failed to update contract');
        }
      });
    } else {
      this.contractService.createContract(formVal).subscribe({
        next: created => {
          this.submitting.set(false);
          this.toast.success('Contract created successfully');
          this.loadContracts();
          this.closeModal();
        },
        error: () => {
          this.submitting.set(false);
          this.toast.error('Failed to create contract');
        }
      });
    }
  }

  confirmDelete(contract: Contract): void {
    this.contractToDelete.set(contract);
  }

  deleteContract(): void {
    const item = this.contractToDelete();
    if (!item) return;
    this.submitting.set(true);
    this.contractService.deleteContract(item.id).subscribe(() => {
      this.submitting.set(false);
      this.toast.success('Contract deleted');
      this.contractToDelete.set(null);
      this.loadContracts();
    });
  }

  getStatusBadgeClass(status: ContractStatus): string {
    switch (status) {
      case 'Active': return 'badge-active';
      case 'Pending Approval': return 'badge-pending';
      case 'Expiring Soon': return 'badge-expiring';
      case 'Expired': return 'badge-expired';
      case 'Draft': return 'badge-draft';
      case 'Terminated': return 'badge-terminated';
      default: return 'badge-gray';
    }
  }
}
