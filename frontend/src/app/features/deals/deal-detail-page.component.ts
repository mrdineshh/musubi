import { Component, OnInit, inject, signal } from '@angular/core';
import { CommonModule, DatePipe, CurrencyPipe } from '@angular/common';
import { ActivatedRoute, Router, RouterModule } from '@angular/router';
import { HttpErrorResponse } from '@angular/common/http';
import { DealApiService, Deal, DealCreateRequest } from '../../core/services/api/deal-api.service';
import { Company } from '../../core/services/api/company-api.service';
import { Contact } from '../../core/services/api/contact-api.service';
import { ToastService } from '../../core/services/toast.service';
import { DealFormComponent } from './components/deal-form/deal-form.component';
import { ConfirmationDialogComponent } from '../../shared/components/confirmation-dialog/confirmation-dialog.component';
import { LoadingStateComponent, ErrorStateComponent } from '../../shared/components/states/states.component';

@Component({
  selector: 'crm-deal-detail-page',
  standalone: true,
  imports: [
    CommonModule, RouterModule, DatePipe, CurrencyPipe,
    DealFormComponent, ConfirmationDialogComponent,
    LoadingStateComponent, ErrorStateComponent
  ],
  template: `
    <div class="page-header" style="margin-bottom: 24px;">
      <a routerLink="/deals" class="btn btn-ghost" style="margin-bottom: 16px; display: inline-flex; align-items: center;">
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" style="margin-right: 8px;"><line x1="19" y1="12" x2="5" y2="12"></line><polyline points="12 19 5 12 12 5"></polyline></svg>
        Back to Deals
      </a>
      
      <div style="display: flex; justify-content: space-between; align-items: flex-start;">
        <div>
          <h1 class="page-title">{{ deal()?.dealName || 'Loading...' }}</h1>
          <p class="page-subtitle" *ngIf="deal()?.amount">
            {{ deal()?.amount | currency:deal()?.currency }} <span *ngIf="deal()?.dealStage">•</span> {{ deal()?.dealStage }}
          </p>
        </div>
        <div class="page-actions" *ngIf="deal()">
          <button class="btn btn-ghost" (click)="openEdit()">Edit</button>
          <button class="btn btn-danger" (click)="confirmDelete()">Delete</button>
        </div>
      </div>
    </div>

    <crm-loading-state *ngIf="loading()"></crm-loading-state>
    <crm-error-state *ngIf="error()" [message]="error()!" (retry)="loadData()"></crm-error-state>

    <div class="page-content" *ngIf="deal() && !loading()">
      
      <!-- Deal Information Card -->
      <div class="card" style="margin-bottom: 24px; padding: 24px; background: var(--bg-surface); border: 1px solid var(--border); border-radius: var(--radius-md);">
        <h3 style="margin-bottom: 16px; font-size: 16px; border-bottom: 1px solid var(--border); padding-bottom: 8px;">Deal Information</h3>
        <div style="display: grid; grid-template-columns: repeat(auto-fill, minmax(250px, 1fr)); gap: 16px;">
          <div class="detail-item">
            <span class="detail-label" style="display: block; font-size: 12px; color: var(--text-secondary); margin-bottom: 4px;">Deal Name</span>
            <span class="detail-value" style="display: block; font-size: 14px;">{{ deal()?.dealName || '—' }}</span>
          </div>
          <div class="detail-item">
            <span class="detail-label" style="display: block; font-size: 12px; color: var(--text-secondary); margin-bottom: 4px;">Amount</span>
            <span class="detail-value" style="display: block; font-size: 14px;">{{ deal()?.amount ? (deal()?.amount | currency:deal()?.currency) : '—' }}</span>
          </div>
          <div class="detail-item">
            <span class="detail-label" style="display: block; font-size: 12px; color: var(--text-secondary); margin-bottom: 4px;">Pipeline</span>
            <span class="detail-value" style="display: block; font-size: 14px;">{{ deal()?.pipeline || '—' }}</span>
          </div>
          <div class="detail-item">
            <span class="detail-label" style="display: block; font-size: 12px; color: var(--text-secondary); margin-bottom: 4px;">Deal Stage</span>
            <span class="detail-value" style="display: block; font-size: 14px;">{{ deal()?.dealStage || '—' }}</span>
          </div>
          <div class="detail-item">
            <span class="detail-label" style="display: block; font-size: 12px; color: var(--text-secondary); margin-bottom: 4px;">Close Date</span>
            <span class="detail-value" style="display: block; font-size: 14px;">{{ deal()?.closeDate ? (deal()?.closeDate | date) : '—' }}</span>
          </div>
          <div class="detail-item">
            <span class="detail-label" style="display: block; font-size: 12px; color: var(--text-secondary); margin-bottom: 4px;">Deal Type</span>
            <span class="detail-value" style="display: block; font-size: 14px;">{{ deal()?.dealType || '—' }}</span>
          </div>
          <div class="detail-item" style="grid-column: 1 / -1;">
            <span class="detail-label" style="display: block; font-size: 12px; color: var(--text-secondary); margin-bottom: 4px;">Description</span>
            <span class="detail-value" style="display: block; font-size: 14px; white-space: pre-wrap;">{{ deal()?.description || '—' }}</span>
          </div>
          <div class="detail-item">
            <span class="detail-label" style="display: block; font-size: 12px; color: var(--text-secondary); margin-bottom: 4px;">Created By</span>
            <span class="detail-value" style="display: block; font-size: 14px;">{{ deal()?.createdByName || '—' }}</span>
          </div>
          <div class="detail-item">
            <span class="detail-label" style="display: block; font-size: 12px; color: var(--text-secondary); margin-bottom: 4px;">Created Date</span>
            <span class="detail-value" style="display: block; font-size: 14px;">{{ deal()?.createdAt | date:'medium' }}</span>
          </div>
          <div class="detail-item">
            <span class="detail-label" style="display: block; font-size: 12px; color: var(--text-secondary); margin-bottom: 4px;">Modified By</span>
            <span class="detail-value" style="display: block; font-size: 14px;">{{ deal()?.updatedByName || '—' }}</span>
          </div>
          <div class="detail-item">
            <span class="detail-label" style="display: block; font-size: 12px; color: var(--text-secondary); margin-bottom: 4px;">Last Modified Date</span>
            <span class="detail-value" style="display: block; font-size: 14px;">{{ deal()?.updatedAt | date:'medium' }}</span>
          </div>
        </div>
      </div>

      <!-- Related Company -->
      <div class="card" style="margin-bottom: 24px; padding: 24px; background: var(--bg-surface); border: 1px solid var(--border); border-radius: var(--radius-md);">
        <h3 style="margin-bottom: 16px; font-size: 16px; border-bottom: 1px solid var(--border); padding-bottom: 8px;">Related Company</h3>
        
        <div *ngIf="!company()" style="padding: 16px; color: var(--text-secondary); text-align: center; border: 1px dashed var(--border); border-radius: var(--radius-sm);">
          No company associated with this deal.
        </div>
        
        <table class="data-table" *ngIf="company()">
          <thead>
            <tr>
              <th>Company Name</th>
              <th>Domain</th>
              <th>Industry</th>
            </tr>
          </thead>
          <tbody>
            <tr [routerLink]="['/companies', company()?.id]" style="cursor: pointer;" class="clickable-row">
              <td>{{ company()?.companyName }}</td>
              <td>{{ company()?.domain || '—' }}</td>
              <td>{{ company()?.industry || '—' }}</td>
            </tr>
          </tbody>
        </table>
      </div>

      <!-- Related Contacts -->
      <div class="card" style="margin-bottom: 24px; padding: 24px; background: var(--bg-surface); border: 1px solid var(--border); border-radius: var(--radius-md);">
        <h3 style="margin-bottom: 16px; font-size: 16px; border-bottom: 1px solid var(--border); padding-bottom: 8px;">Related Contacts</h3>
        
        <div *ngIf="contacts().length === 0" style="padding: 16px; color: var(--text-secondary); text-align: center; border: 1px dashed var(--border); border-radius: var(--radius-sm);">
          No contacts associated with this deal.
        </div>
        
        <table class="data-table" *ngIf="contacts().length > 0">
          <thead>
            <tr>
              <th>Name</th>
              <th>Email</th>
              <th>Phone</th>
              <th>Job Title</th>
            </tr>
          </thead>
          <tbody>
            <tr *ngFor="let contact of contacts()" [routerLink]="['/contacts', contact.id]" style="cursor: pointer;" class="clickable-row">
              <td>{{ contact.firstName }} {{ contact.lastName }}</td>
              <td>{{ contact.email || '—' }}</td>
              <td>{{ contact.phone || contact.mobilePhone || '—' }}</td>
              <td>{{ contact.jobTitle || '—' }}</td>
            </tr>
          </tbody>
        </table>
      </div>

    </div>

    <!-- Edit Modal -->
    <div *ngIf="showEditModal()" class="modal-backdrop">
      <div class="modal-box">
        <div class="details-header">
          <h2 class="details-title">Edit Deal</h2>
          <button class="btn btn-icon" (click)="closeEdit()">×</button>
        </div>
        <div style="padding: 24px;">
          <crm-deal-form 
            [initialData]="deal()!"
            [submitting]="submitting()"
            (save)="updateDeal($event)" 
            (cancel)="closeEdit()">
          </crm-deal-form>
        </div>
      </div>
    </div>

    <!-- Delete Confirmation -->
    <crm-confirmation-dialog
      *ngIf="showDeleteConfirm()"
      title="Delete Deal"
      message="Are you sure you want to delete {{ deal()?.dealName }}? This action cannot be undone."
      confirmText="Delete"
      confirmTheme="danger"
      [loading]="submitting()"
      (confirm)="deleteDeal()"
      (cancel)="cancelDelete()">
    </crm-confirmation-dialog>
  `,
  styles: [`
    .clickable-row:hover { background: var(--bg-surface-hover); }
    .data-table { width: 100%; border-collapse: collapse; }
    .data-table th, .data-table td { padding: 12px; text-align: left; border-bottom: 1px solid var(--border); font-size: 13px; }
    .data-table th { color: var(--text-secondary); font-weight: 500; }
  `]
})
export class DealDetailPageComponent implements OnInit {
  private route = inject(ActivatedRoute);
  private router = inject(Router);
  private api = inject(DealApiService);
  private toast = inject(ToastService);

  dealId = '';
  deal = signal<Deal | undefined>(undefined);
  company = signal<Company | undefined>(undefined);
  contacts = signal<Contact[]>([]);

  loading = signal(false);
  error = signal<string | null>(null);
  
  showEditModal = signal(false);
  showDeleteConfirm = signal(false);
  submitting = signal(false);

  ngOnInit() {
    this.route.paramMap.subscribe(params => {
      const id = params.get('id');
      if (id) {
        this.dealId = id;
        this.loadData();
      }
    });
  }

  loadData() {
    this.loading.set(true);
    this.error.set(null);

    this.api.get(this.dealId).subscribe({
      next: (res) => {
        this.deal.set(res.data);
        this.loadRelations();
      },
      error: (err: HttpErrorResponse) => {
        this.error.set('Failed to load deal details.');
        this.loading.set(false);
      }
    });
  }

  loadRelations() {
    this.api.getCompany(this.dealId).subscribe({
      next: (res) => this.company.set(res.data as Company),
      error: () => this.company.set(undefined)
    });
    this.api.getContacts(this.dealId).subscribe({
      next: (res) => {
        this.contacts.set(res.data as Contact[]);
        this.loading.set(false);
      },
      error: () => this.loading.set(false)
    });
  }

  openEdit() {
    this.showEditModal.set(true);
  }

  closeEdit() {
    this.showEditModal.set(false);
  }

  updateDeal(data: Partial<DealCreateRequest>) {
    this.submitting.set(true);
    this.api.update(this.dealId, data).subscribe({
      next: () => {
        this.toast.success('Deal updated successfully');
        this.submitting.set(false);
        this.closeEdit();
        this.loadData();
      },
      error: (err: HttpErrorResponse) => {
        const errMsg = err.error?.error?.message || err.error?.message || 'Failed to update deal';
        this.toast.error(errMsg);
        this.submitting.set(false);
      }
    });
  }

  confirmDelete() {
    this.showDeleteConfirm.set(true);
  }

  cancelDelete() {
    this.showDeleteConfirm.set(false);
  }

  deleteDeal() {
    this.submitting.set(true);
    this.api.delete(this.dealId).subscribe({
      next: () => {
        this.toast.success('Deal deleted successfully');
        this.submitting.set(false);
        this.showDeleteConfirm.set(false);
        this.router.navigate(['/deals']);
      },
      error: (err: HttpErrorResponse) => {
        this.submitting.set(false);
        this.showDeleteConfirm.set(false);
        const errMsg = err.error?.error?.message || err.error?.message || 'Failed to delete deal';
        this.toast.error(errMsg);
      }
    });
  }
}
