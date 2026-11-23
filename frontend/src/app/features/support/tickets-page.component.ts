import { Component, OnInit, inject, signal, computed } from '@angular/core';
import { CommonModule } from '@angular/common';
import { RouterModule, Router } from '@angular/router';
import { FormsModule } from '@angular/forms';
import { TicketMockService } from './services/ticket-mock.service';
import { Ticket, TicketStatus, TicketPriority, TicketCategory } from './models/ticket.model';
import { TicketFormComponent } from './components/ticket-form/ticket-form.component';
import { ToastService } from '../../core/services/toast.service';
import { ConfirmationDialogComponent } from '../../shared/components/confirmation-dialog/confirmation-dialog.component';
import { CrmDatePipe } from '../../shared/pipes/crm-date.pipe';

@Component({
  selector: 'crm-tickets-page',
  standalone: true,
  imports: [
    CommonModule,
    RouterModule,
    FormsModule,
    CrmDatePipe,
    TicketFormComponent,
    ConfirmationDialogComponent
  ],
  template: `
    <div class="workspace-page-container">
      
      <!-- Top Page Header -->
      <div class="workspace-top-bar">
        <div class="header-titles">
          <h1 class="page-main-title">Support</h1>
          <p class="page-subtitle">Manage customer issues and service requests.</p>
        </div>
        <div class="workspace-actions">
          <button class="btn btn-primary btn-sm" (click)="openCreateModal()">
            <svg class="btn-icon-svg" width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><line x1="12" y1="5" x2="12" y2="19"></line><line x1="5" y1="12" x2="19" y2="12"></line></svg>
            Create Ticket
          </button>
        </div>
      </div>

      <!-- 4 KPI Summary Cards -->
      <div class="kpi-cards-grid">
        <div class="kpi-card">
          <div class="kpi-card-meta">
            <span class="kpi-card-label">Open Tickets</span>
            <div class="kpi-icon-pill icon-blue">
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="10"></circle><polyline points="12 6 12 12 14 14"></polyline></svg>
            </div>
          </div>
          <div class="kpi-card-value text-blue">{{ metrics().openTickets }}</div>
          <div class="kpi-card-sub">Active support queue</div>
        </div>

        <div class="kpi-card">
          <div class="kpi-card-meta">
            <span class="kpi-card-label">High / Urgent Priority</span>
            <div class="kpi-icon-pill icon-rose">
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polygon points="7.86 2 16.14 2 22 7.86 22 16.14 16.14 22 7.86 22 2 16.14 2 7.86 7.86 2"></polygon><line x1="12" y1="8" x2="12" y2="12"></line><line x1="12" y1="16" x2="12.01" y2="16"></line></svg>
            </div>
          </div>
          <div class="kpi-card-value text-rose">{{ metrics().highPriority }}</div>
          <div class="kpi-card-sub">Urgent attention needed</div>
        </div>

        <div class="kpi-card">
          <div class="kpi-card-meta">
            <span class="kpi-card-label">Waiting for Customer</span>
            <div class="kpi-icon-pill icon-amber">
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"></path><circle cx="9" cy="7" r="4"></circle></svg>
            </div>
          </div>
          <div class="kpi-card-value text-amber">{{ metrics().waitingForCustomer }}</div>
          <div class="kpi-card-sub">Awaiting customer reply</div>
        </div>

        <div class="kpi-card">
          <div class="kpi-card-meta">
            <span class="kpi-card-label">Resolved / Closed</span>
            <div class="kpi-icon-pill icon-green">
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M22 11.08V12a10 10 0 1 1-5.93-9.14"></path><polyline points="22 4 12 14.01 9 11.01"></polyline></svg>
            </div>
          </div>
          <div class="kpi-card-value text-green">{{ metrics().resolvedToday }}</div>
          <div class="kpi-card-sub">Completed service cases</div>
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
            placeholder="Search tickets by ID, subject, customer, company..."
            class="crm-compact-input search-input"
          />
        </div>

        <div class="filter-dropdowns">
          <select [(ngModel)]="statusFilter" (ngModelChange)="onFilterChange()" class="crm-compact-select">
            <option value="ALL">All Statuses</option>
            <option value="New">New</option>
            <option value="Open">Open</option>
            <option value="Pending">Pending</option>
            <option value="Waiting on Customer">Waiting on Customer</option>
            <option value="Resolved">Resolved</option>
            <option value="Closed">Closed</option>
          </select>

          <select [(ngModel)]="priorityFilter" (ngModelChange)="onFilterChange()" class="crm-compact-select">
            <option value="ALL">All Priorities</option>
            <option value="Urgent">Urgent</option>
            <option value="High">High</option>
            <option value="Medium">Medium</option>
            <option value="Low">Low</option>
          </select>

          <select [(ngModel)]="categoryFilter" (ngModelChange)="onFilterChange()" class="crm-compact-select">
            <option value="ALL">All Categories</option>
            <option value="Technical Issue">Technical Issue</option>
            <option value="Billing">Billing</option>
            <option value="Account">Account</option>
            <option value="Product Question">Product Question</option>
            <option value="Feature Request">Feature Request</option>
          </select>

          <select [(ngModel)]="assigneeFilter" (ngModelChange)="onFilterChange()" class="crm-compact-select">
            <option value="ALL">All Assignees</option>
            <option value="Rahul Sharma">Rahul Sharma</option>
            <option value="Sarah Johnson">Sarah Johnson</option>
            <option value="Pardhesh M">Pardhesh M</option>
          </select>

          <button *ngIf="hasActiveFilters()" class="btn btn-ghost btn-xs" (click)="resetFilters()">
            Reset
          </button>
        </div>
      </div>

      <!-- Tickets Table Card -->
      <div class="crm-table-container">
        <table class="crm-compact-table">
          <thead>
            <tr>
              <th (click)="sort('subject')" class="sortable-th">
                Ticket
                <span class="sort-indicator" *ngIf="sortField === 'subject'">{{ sortAsc ? '▲' : '▼' }}</span>
              </th>
              <th (click)="sort('contactName')" class="sortable-th">
                Customer
                <span class="sort-indicator" *ngIf="sortField === 'contactName'">{{ sortAsc ? '▲' : '▼' }}</span>
              </th>
              <th (click)="sort('companyName')" class="sortable-th">
                Company
                <span class="sort-indicator" *ngIf="sortField === 'companyName'">{{ sortAsc ? '▲' : '▼' }}</span>
              </th>
              <th>Priority</th>
              <th>Status</th>
              <th>Category</th>
              <th>Assignee</th>
              <th>Created</th>
              <th>Last Updated</th>
              <th class="text-right">Actions</th>
            </tr>
          </thead>
          <tbody>
            <tr *ngFor="let t of filteredTickets()" (click)="viewDetail(t.id)" class="clickable-row">
              <td>
                <div class="ticket-primary-cell">
                  <span class="ticket-title-link">{{ t.subject }}</span>
                  <span class="ticket-code-sub">#{{ t.ticketNumber }}</span>
                </div>
              </td>
              <td>
                <div class="customer-cell">
                  <span class="font-medium">{{ t.contactName }}</span>
                  <span class="text-muted sub-email" *ngIf="t.contactEmail">{{ t.contactEmail }}</span>
                </div>
              </td>
              <td>
                <span class="company-name-text">{{ t.companyName }}</span>
              </td>
              <td>
                <span class="priority-badge" [ngClass]="getPriorityBadgeClass(t.priority)">
                  {{ t.priority }}
                </span>
              </td>
              <td>
                <span class="status-badge" [ngClass]="getStatusBadgeClass(t.status)">
                  {{ t.status }}
                </span>
              </td>
              <td>
                <span class="category-pill">{{ t.category }}</span>
              </td>
              <td>
                <div class="assignee-cell">
                  <div class="avatar-mini">{{ t.assigneeName.slice(0, 2).toUpperCase() }}</div>
                  <span>{{ t.assigneeName }}</span>
                </div>
              </td>
              <td class="text-muted">{{ t.createdAt | crmDate }}</td>
              <td class="text-muted">{{ t.updatedAt | crmDate:'datetime' }}</td>
              <td class="text-right" (click)="$event.stopPropagation()">
                <div class="row-actions-group">
                  <button class="btn-row-action" (click)="openEditModal(t)" title="Edit Ticket">
                    <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"></path><path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z"></path></svg>
                  </button>
                  <button class="btn-row-action btn-delete-row" (click)="confirmDelete(t)" title="Delete">
                    <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="3 6 5 6 21 6"></polyline><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"></path></svg>
                  </button>
                </div>
              </td>
            </tr>

            <!-- Empty State -->
            <tr *ngIf="filteredTickets().length === 0">
              <td colspan="10" class="empty-table-cell">
                <div class="empty-state-wrap">
                  <svg width="32" height="32" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" style="color: var(--text-muted);"><path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"></path></svg>
                  <h4 class="empty-state-title">No tickets found</h4>
                  <p class="empty-state-text">Create customer service tickets to track resolutions.</p>
                  <button class="btn btn-primary btn-sm" (click)="openCreateModal()">+ Create Ticket</button>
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
            <div class="crm-type-badge-icon" style="background: var(--info-bg); color: var(--brand-text);">
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"></path></svg>
            </div>
            <div class="crm-header-text-block">
              <div class="crm-modal-main-title">{{ editingTicket() ? 'Edit Ticket' : 'Create Ticket' }}</div>
              <div class="crm-modal-main-subtitle">Customer support case, inquiry or service request</div>
            </div>
          </div>
          <button type="button" class="crm-modal-close-btn" (click)="closeModal()" title="Close">×</button>
        </div>
        <div style="padding: 14px 18px; overflow-y: auto;">
          <crm-ticket-form
            [initialData]="editingTicket()"
            [submitting]="submitting()"
            (save)="saveTicket($event)"
            (cancel)="closeModal()"
          ></crm-ticket-form>
        </div>
      </div>
    </div>

    <!-- Delete Confirmation -->
    <crm-confirmation-dialog
      *ngIf="ticketToDelete()"
      title="Delete Ticket"
      message="Are you sure you want to delete '{{ ticketToDelete()?.subject }}'? This action cannot be undone."
      confirmText="Delete"
      confirmTheme="danger"
      [loading]="submitting()"
      (confirm)="deleteTicket()"
      (cancel)="ticketToDelete.set(null)"
    ></crm-confirmation-dialog>
  `,
  styles: [`
    .workspace-page-container {
      display: flex;
      flex-direction: column;
      gap: 10px;
      padding: 12px 16px;
      background: var(--bg-base);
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
      color: var(--text-primary);
      margin: 0;
      line-height: 1.2;
    }
    .page-subtitle {
      font-size: 11px;
      color: var(--text-muted);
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
      background: var(--bg-surface);
      border: 1px solid var(--border);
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
      color: var(--text-muted);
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
    .icon-blue { background: var(--info-bg); color: var(--brand-text); }
    .icon-rose { background: var(--danger-light); color: var(--danger); }
    .icon-amber { background: var(--warning-bg); color: var(--warning); }
    .icon-green { background: var(--bg-surface-subtle); color: var(--brand-text); }
    .kpi-card-value {
      font-size: 16px;
      font-weight: 700;
      color: var(--text-primary);
      line-height: 1.2;
    }
    .text-blue { color: var(--brand-text); }
    .text-rose { color: var(--danger); }
    .text-amber { color: var(--warning); }
    .text-green { color: var(--brand-text); }
    .kpi-card-sub {
      font-size: 9px;
      color: var(--text-muted);
    }
    .filter-toolbar-card {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 10px;
      padding: 6px 10px;
      background: var(--bg-surface);
      border: 1px solid var(--border);
      border-radius: var(--radius-sm, 4px);
      flex-wrap: wrap;
    }
    .search-input-wrap {
      display: flex;
      align-items: center;
      position: relative;
      flex: 1;
      max-width: 320px;
      min-width: 180px;
    }
    .search-icon {
      position: absolute;
      left: 8px;
      color: var(--text-muted);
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
      background: var(--bg-surface);
      border: 1px solid var(--border);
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
      background: var(--bg-surface-subtle);
      padding: 6px 10px;
      font-size: 9.5px;
      font-weight: 650;
      color: var(--text-muted);
      text-transform: uppercase;
      letter-spacing: 0.03em;
      border-bottom: 1px solid var(--border);
      white-space: nowrap;
      user-select: none;
    }
    .sortable-th {
      cursor: pointer;
    }
    .sortable-th:hover {
      color: var(--text-primary);
    }
    .sort-indicator {
      font-size: 8px;
      margin-left: 3px;
    }
    .crm-compact-table td {
      padding: 6px 10px;
      border-bottom: 1px solid var(--border-light);
      color: var(--text-primary);
      vertical-align: middle;
      white-space: nowrap;
    }
    .clickable-row {
      cursor: pointer;
      transition: background 0.12s;
    }
    .clickable-row:hover {
      background: var(--bg-surface-subtle);
    }
    .ticket-primary-cell {
      display: flex;
      flex-direction: column;
      max-width: 260px;
    }
    .ticket-title-link {
      font-weight: 600;
      color: var(--text-primary);
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
    }
    .clickable-row:hover .ticket-title-link {
      color: var(--brand-text);
    }
    .ticket-code-sub {
      font-size: 9px;
      font-family: monospace;
      color: var(--text-muted);
    }
    .customer-cell {
      display: flex;
      flex-direction: column;
    }
    .sub-email {
      font-size: 8.5px;
    }
    .company-name-text {
      font-weight: 500;
    }
    .category-pill {
      font-size: 9px;
      color: var(--text-secondary);
      background: var(--bg-surface-subtle);
      padding: 1px 6px;
      border-radius: 4px;
    }
    .assignee-cell {
      display: flex;
      align-items: center;
      gap: 5px;
    }
    .avatar-mini {
      width: 16px;
      height: 16px;
      border-radius: 50%;
      background: var(--border);
      color: var(--text-secondary);
      font-size: 7.5px;
      font-weight: 700;
      display: flex;
      align-items: center;
      justify-content: center;
    }
    .priority-badge {
      display: inline-flex;
      align-items: center;
      font-size: 9px;
      font-weight: 600;
      padding: 1px 6px;
      border-radius: 999px;
    }
    .p-urgent { background: var(--danger-light); color: var(--danger); border: 1px solid var(--danger-border); }
    .p-high { background: var(--warning-bg); color: var(--warning); border: 1px solid var(--warning-border); }
    .p-medium { background: var(--info-bg); color: var(--brand-text); border: 1px solid var(--primary-200); }
    .p-low { background: var(--bg-surface-subtle); color: var(--text-muted); border: 1px solid var(--border); }

    .status-badge {
      display: inline-flex;
      align-items: center;
      font-size: 9px;
      font-weight: 600;
      padding: 1px 6px;
      border-radius: 999px;
    }
    .badge-open { background: var(--info-bg); color: var(--brand-text); border: 1px solid var(--info-border); }
    .badge-new { background: var(--bg-surface); color: var(--viz-violet); border: 1px solid var(--border); }
    .badge-pending { background: var(--warning-bg); color: var(--warning); border: 1px solid var(--warning-border); }
    .badge-waiting { background: var(--warning-bg); color: var(--danger); border: 1px solid var(--warning-border); }
    .badge-resolved { background: var(--bg-surface-subtle); color: var(--brand-text); border: 1px solid var(--primary-200); }
    .badge-closed { background: var(--bg-surface-subtle); color: var(--text-secondary); border: 1px solid var(--border-dark); }
    .badge-gray { background: var(--bg-surface-subtle); color: var(--text-secondary); border: 1px solid var(--border); }

    .row-actions-group {
      display: flex;
      align-items: center;
      justify-content: flex-end;
      gap: 3px;
    }
    .btn-row-action {
      background: none;
      border: none;
      color: var(--text-muted);
      cursor: pointer;
      padding: 3px;
      border-radius: 4px;
      transition: all 0.12s;
    }
    .btn-row-action:hover {
      color: var(--text-primary);
      background: var(--bg-surface-subtle);
    }
    .btn-delete-row:hover {
      color: var(--danger);
      background: var(--danger-light);
    }
    .text-right { text-align: right; }
    .font-medium { font-weight: 600; }
    .text-muted { color: var(--text-muted); }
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
      color: var(--text-primary);
      margin: 0;
    }
    .empty-state-text {
      font-size: 11px;
      color: var(--text-muted);
      margin: 0 0 6px 0;
    }
    .crm-compact-input, .crm-compact-select {
      height: 28px;
      font-size: 11px;
      padding: 2px 8px;
      border: 1px solid var(--border);
      border-radius: var(--radius-sm, 4px);
      color: var(--text-primary);
      background: var(--bg-surface);
      outline: none;
    }
    .crm-compact-input:focus, .crm-compact-select:focus {
      border-color: var(--primary);
    }
    .modal-backdrop {
      position: fixed;
      top: 0;
      left: 0;
      width: 100vw;
      height: 100vh;
      background: var(--bg-overlay);
      backdrop-filter: blur(2px);
      display: flex;
      align-items: center;
      justify-content: center;
      z-index: 1000;
    }
    .crm-modal-container {
      background: var(--bg-surface);
      border-radius: 8px;
      box-shadow: 0 10px 25px rgba(0,0,0,0.15);
      border: 1px solid var(--border);
      width: 90%;
    }
    .crm-modal-header {
      padding: 10px 14px;
      border-bottom: 1px solid var(--border);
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
      color: var(--text-primary);
    }
    .crm-modal-main-subtitle {
      font-size: 9.5px;
      color: var(--text-muted);
    }
    .crm-modal-close-btn {
      background: none;
      border: none;
      font-size: 16px;
      cursor: pointer;
      color: var(--text-muted);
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
    .btn-primary { background: var(--primary); color: var(--text-on-primary); }
    .btn-primary:hover { background: var(--primary); }
    .btn-secondary { background: var(--bg-surface); border-color: var(--border-dark); color: var(--text-primary); }
    .btn-secondary:hover { background: var(--bg-surface-subtle); }
    .btn-ghost { background: transparent; color: var(--text-secondary); }
    .btn-ghost:hover { background: var(--bg-surface-subtle); }
  `]
})
export class TicketsPageComponent implements OnInit {
  private ticketService = inject(TicketMockService);
  private router = inject(Router);
  private toast = inject(ToastService);

  tickets = signal<Ticket[]>([]);
  metrics = this.ticketService.summaryMetrics;

  searchQuery = '';
  statusFilter = 'ALL';
  priorityFilter = 'ALL';
  categoryFilter = 'ALL';
  assigneeFilter = 'ALL';

  sortField: keyof Ticket = 'updatedAt';
  sortAsc = false;

  showModal = signal(false);
  editingTicket = signal<Ticket | undefined>(undefined);
  ticketToDelete = signal<Ticket | null>(null);
  submitting = signal(false);

  filteredTickets = computed(() => {
    let list = [...this.tickets()];

    if (this.searchQuery.trim()) {
      const q = this.searchQuery.toLowerCase().trim();
      list = list.filter(t =>
        t.subject.toLowerCase().includes(q) ||
        t.ticketNumber.toLowerCase().includes(q) ||
        t.contactName.toLowerCase().includes(q) ||
        t.companyName.toLowerCase().includes(q) ||
        t.assigneeName.toLowerCase().includes(q)
      );
    }

    if (this.statusFilter !== 'ALL') {
      list = list.filter(t => t.status.toLowerCase() === this.statusFilter.toLowerCase());
    }

    if (this.priorityFilter !== 'ALL') {
      list = list.filter(t => t.priority.toLowerCase() === this.priorityFilter.toLowerCase());
    }

    if (this.categoryFilter !== 'ALL') {
      list = list.filter(t => t.category.toLowerCase() === this.categoryFilter.toLowerCase());
    }

    if (this.assigneeFilter !== 'ALL') {
      list = list.filter(t => t.assigneeName.toLowerCase().includes(this.assigneeFilter.toLowerCase()));
    }

    list.sort((a, b) => {
      const valA = (a[this.sortField] ?? '') as any;
      const valB = (b[this.sortField] ?? '') as any;
      return this.sortAsc
        ? String(valA).localeCompare(String(valB))
        : String(valB).localeCompare(String(valA));
    });

    return list;
  });

  ngOnInit(): void {
    this.loadTickets();
  }

  loadTickets(): void {
    this.ticketService.getTickets().subscribe(data => {
      this.tickets.set(data);
    });
  }

  onFilterChange(): void {
    // Computed automatically updates
  }

  hasActiveFilters(): boolean {
    return !!this.searchQuery.trim() || this.statusFilter !== 'ALL' || this.priorityFilter !== 'ALL' || this.categoryFilter !== 'ALL' || this.assigneeFilter !== 'ALL';
  }

  resetFilters(): void {
    this.searchQuery = '';
    this.statusFilter = 'ALL';
    this.priorityFilter = 'ALL';
    this.categoryFilter = 'ALL';
    this.assigneeFilter = 'ALL';
  }

  sort(field: keyof Ticket): void {
    if (this.sortField === field) {
      this.sortAsc = !this.sortAsc;
    } else {
      this.sortField = field;
      this.sortAsc = true;
    }
  }

  viewDetail(id: string): void {
    this.router.navigate(['/support/tickets', id]);
  }

  openCreateModal(): void {
    this.editingTicket.set(undefined);
    this.showModal.set(true);
  }

  openEditModal(ticket: Ticket): void {
    this.editingTicket.set(ticket);
    this.showModal.set(true);
  }

  closeModal(): void {
    this.showModal.set(false);
    this.editingTicket.set(undefined);
  }

  saveTicket(formVal: Partial<Ticket>): void {
    this.submitting.set(true);
    const editing = this.editingTicket();
    if (editing) {
      this.ticketService.updateTicket(editing.id, formVal).subscribe({
        next: updated => {
          this.submitting.set(false);
          this.toast.success('Ticket updated successfully');
          this.loadTickets();
          this.closeModal();
        },
        error: (err) => {
          this.submitting.set(false);
          this.toast.error(err, 'Failed to update ticket');
        }
      });
    } else {
      this.ticketService.createTicket(formVal).subscribe({
        next: created => {
          this.submitting.set(false);
          this.toast.success('Ticket created successfully');
          this.loadTickets();
          this.closeModal();
        },
        error: (err) => {
          this.submitting.set(false);
          this.toast.error(err, 'Failed to create ticket');
        }
      });
    }
  }

  confirmDelete(ticket: Ticket): void {
    this.ticketToDelete.set(ticket);
  }

  deleteTicket(): void {
    const item = this.ticketToDelete();
    if (!item) return;
    this.submitting.set(true);
    this.ticketService.deleteTicket(item.id).subscribe(() => {
      this.submitting.set(false);
      this.toast.success('Ticket deleted');
      this.ticketToDelete.set(null);
      this.loadTickets();
    });
  }

  getPriorityBadgeClass(priority: TicketPriority): string {
    switch (priority) {
      case 'Urgent': return 'p-urgent';
      case 'High': return 'p-high';
      case 'Medium': return 'p-medium';
      case 'Low': return 'p-low';
      default: return 'p-low';
    }
  }

  getStatusBadgeClass(status: TicketStatus): string {
    switch (status) {
      case 'Open': return 'badge-open';
      case 'New': return 'badge-new';
      case 'Pending': return 'badge-pending';
      case 'Waiting on Customer': return 'badge-waiting';
      case 'Resolved': return 'badge-resolved';
      case 'Closed': return 'badge-closed';
      default: return 'badge-gray';
    }
  }
}
