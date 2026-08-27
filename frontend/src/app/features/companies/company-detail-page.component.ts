import { Component, OnInit, inject, signal } from '@angular/core';
import { CommonModule, DatePipe, CurrencyPipe } from '@angular/common';
import { ActivatedRoute, Router, RouterModule } from '@angular/router';
import { HttpErrorResponse } from '@angular/common/http';
import { CompanyApiService, Company, CompanyCreateRequest } from '../../core/services/api/company-api.service';
import { ToastService } from '../../core/services/toast.service';
import { CompanyFormComponent } from './components/company-form/company-form.component';
import { ConfirmationDialogComponent } from '../../shared/components/confirmation-dialog/confirmation-dialog.component';
import { LoadingStateComponent, ErrorStateComponent } from '../../shared/components/states/states.component';
import { Contact } from '../../core/services/api/contact-api.service';
import { Deal } from '../../core/services/api/deal-api.service';

@Component({
  selector: 'crm-company-detail-page',
  standalone: true,
  imports: [
    CommonModule, RouterModule, DatePipe, CurrencyPipe,
    CompanyFormComponent, ConfirmationDialogComponent,
    LoadingStateComponent, ErrorStateComponent
  ],
  template: `
    <div class="page-header" style="margin-bottom: 24px;">
      <a routerLink="/companies" class="btn btn-ghost" style="margin-bottom: 16px; display: inline-flex; align-items: center;">
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" style="margin-right: 8px;"><line x1="19" y1="12" x2="5" y2="12"></line><polyline points="12 19 5 12 12 5"></polyline></svg>
        Back to Companies
      </a>
      
      <div style="display: flex; justify-content: space-between; align-items: flex-start;">
        <div>
          <h1 class="page-title">{{ company()?.companyName || 'Loading...' }}</h1>
          <p class="page-subtitle" *ngIf="company()?.domain || company()?.website">
            {{ company()?.domain }} <span *ngIf="company()?.domain && company()?.website">•</span>
            <a *ngIf="company()?.website" [href]="company()?.website" target="_blank">{{ company()?.website }}</a>
          </p>
        </div>
        <div class="page-actions" *ngIf="company()">
          <button class="btn btn-ghost" (click)="openEdit()">Edit</button>
          <button class="btn btn-danger" (click)="confirmDelete()">Delete</button>
        </div>
      </div>
    </div>

    <crm-loading-state *ngIf="loading()"></crm-loading-state>
    <crm-error-state *ngIf="error()" [message]="error()!" (retry)="loadData()"></crm-error-state>

    <div class="page-content" *ngIf="company() && !loading()">
      
      <!-- Company Information Card -->
      <div class="card" style="margin-bottom: 24px; padding: 24px; background: var(--bg-surface); border: 1px solid var(--border); border-radius: var(--radius-md);">
        <h3 style="margin-bottom: 16px; font-size: 16px; border-bottom: 1px solid var(--border); padding-bottom: 8px;">Company Information</h3>
        <div style="display: grid; grid-template-columns: repeat(auto-fill, minmax(250px, 1fr)); gap: 16px;">
          <div class="detail-item">
            <span class="detail-label" style="display: block; font-size: 12px; color: var(--text-secondary); margin-bottom: 4px;">Company Name</span>
            <span class="detail-value" style="display: block; font-size: 14px;">{{ company()?.companyName || '—' }}</span>
          </div>
          <div class="detail-item">
            <span class="detail-label" style="display: block; font-size: 12px; color: var(--text-secondary); margin-bottom: 4px;">Domain</span>
            <span class="detail-value" style="display: block; font-size: 14px;">{{ company()?.domain || '—' }}</span>
          </div>
          <div class="detail-item">
            <span class="detail-label" style="display: block; font-size: 12px; color: var(--text-secondary); margin-bottom: 4px;">Website</span>
            <span class="detail-value" style="display: block; font-size: 14px;">
              <a *ngIf="company()?.website" [href]="company()?.website" target="_blank">{{ company()?.website }}</a>
              <span *ngIf="!company()?.website">—</span>
            </span>
          </div>
          <div class="detail-item">
            <span class="detail-label" style="display: block; font-size: 12px; color: var(--text-secondary); margin-bottom: 4px;">Industry</span>
            <span class="detail-value" style="display: block; font-size: 14px;">{{ company()?.industry || '—' }}</span>
          </div>
          <div class="detail-item">
            <span class="detail-label" style="display: block; font-size: 12px; color: var(--text-secondary); margin-bottom: 4px;">Employees</span>
            <span class="detail-value" style="display: block; font-size: 14px;">{{ company()?.numberOfEmployees || '—' }}</span>
          </div>
          <div class="detail-item">
            <span class="detail-label" style="display: block; font-size: 12px; color: var(--text-secondary); margin-bottom: 4px;">Annual Revenue</span>
            <span class="detail-value" style="display: block; font-size: 14px;">{{ company()?.annualRevenue ? (company()?.annualRevenue | currency) : '—' }}</span>
          </div>
          <div class="detail-item">
            <span class="detail-label" style="display: block; font-size: 12px; color: var(--text-secondary); margin-bottom: 4px;">Phone</span>
            <span class="detail-value" style="display: block; font-size: 14px;">{{ company()?.phone || '—' }}</span>
          </div>
          <div class="detail-item">
            <span class="detail-label" style="display: block; font-size: 12px; color: var(--text-secondary); margin-bottom: 4px;">Address</span>
            <span class="detail-value" style="display: block; font-size: 14px;">
              <ng-container *ngIf="company()?.address || company()?.city || company()?.stateRegion || company()?.postalCode || company()?.countryRegion">
                {{ company()?.address }}<br *ngIf="company()?.address" />
                {{ company()?.city }} {{ company()?.stateRegion }} {{ company()?.postalCode }}<br *ngIf="company()?.city || company()?.stateRegion" />
                {{ company()?.countryRegion }}
              </ng-container>
              <span *ngIf="!company()?.address && !company()?.city && !company()?.stateRegion && !company()?.postalCode && !company()?.countryRegion">—</span>
            </span>
          </div>
          <div class="detail-item">
            <span class="detail-label" style="display: block; font-size: 12px; color: var(--text-secondary); margin-bottom: 4px;">Type</span>
            <span class="detail-value" style="display: block; font-size: 14px;">{{ company()?.companyType || '—' }}</span>
          </div>
          <div class="detail-item">
            <span class="detail-label" style="display: block; font-size: 12px; color: var(--text-secondary); margin-bottom: 4px;">Lifecycle Stage</span>
            <span class="detail-value" style="display: block; font-size: 14px;">{{ company()?.lifecycleStage || '—' }}</span>
          </div>
          <div class="detail-item" style="grid-column: 1 / -1;">
            <span class="detail-label" style="display: block; font-size: 12px; color: var(--text-secondary); margin-bottom: 4px;">Description</span>
            <span class="detail-value" style="display: block; font-size: 14px; white-space: pre-wrap;">{{ company()?.description || '—' }}</span>
          </div>
          <div class="detail-item">
            <span class="detail-label" style="display: block; font-size: 12px; color: var(--text-secondary); margin-bottom: 4px;">LinkedIn Page</span>
            <span class="detail-value" style="display: block; font-size: 14px;">
              <a *ngIf="company()?.linkedinCompanyPage" [href]="company()?.linkedinCompanyPage" target="_blank">View Profile</a>
              <span *ngIf="!company()?.linkedinCompanyPage">—</span>
            </span>
          </div>
          <div class="detail-item">
            <span class="detail-label" style="display: block; font-size: 12px; color: var(--text-secondary); margin-bottom: 4px;">Last Contacted</span>
            <span class="detail-value" style="display: block; font-size: 14px;">{{ company()?.lastContacted ? (company()?.lastContacted | date) : '—' }}</span>
          </div>
          <div class="detail-item">
            <span class="detail-label" style="display: block; font-size: 12px; color: var(--text-secondary); margin-bottom: 4px;">Created By</span>
            <span class="detail-value" style="display: block; font-size: 14px;">{{ company()?.createdByName || '—' }}</span>
          </div>
          <div class="detail-item">
            <span class="detail-label" style="display: block; font-size: 12px; color: var(--text-secondary); margin-bottom: 4px;">Created Date</span>
            <span class="detail-value" style="display: block; font-size: 14px;">{{ company()?.createdAt | date:'medium' }}</span>
          </div>
          <div class="detail-item">
            <span class="detail-label" style="display: block; font-size: 12px; color: var(--text-secondary); margin-bottom: 4px;">Modified By</span>
            <span class="detail-value" style="display: block; font-size: 14px;">{{ company()?.updatedByName || '—' }}</span>
          </div>
          <div class="detail-item">
            <span class="detail-label" style="display: block; font-size: 12px; color: var(--text-secondary); margin-bottom: 4px;">Last Modified Date</span>
            <span class="detail-value" style="display: block; font-size: 14px;">{{ company()?.updatedAt | date:'medium' }}</span>
          </div>
        </div>
      </div>

      <!-- Related Contacts -->
      <div class="card" style="margin-bottom: 24px; padding: 24px; background: var(--bg-surface); border: 1px solid var(--border); border-radius: var(--radius-md);">
        <h3 style="margin-bottom: 16px; font-size: 16px; border-bottom: 1px solid var(--border); padding-bottom: 8px;">Related Contacts</h3>
        
        <div *ngIf="contacts().length === 0" style="padding: 16px; color: var(--text-secondary); text-align: center; border: 1px dashed var(--border); border-radius: var(--radius-sm);">
          No contacts associated with this company.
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

      <!-- Related Deals -->
      <div class="card" style="margin-bottom: 24px; padding: 24px; background: var(--bg-surface); border: 1px solid var(--border); border-radius: var(--radius-md);">
        <h3 style="margin-bottom: 16px; font-size: 16px; border-bottom: 1px solid var(--border); padding-bottom: 8px;">Related Deals</h3>
        
        <div *ngIf="deals().length === 0" style="padding: 16px; color: var(--text-secondary); text-align: center; border: 1px dashed var(--border); border-radius: var(--radius-sm);">
          No deals associated with this company.
        </div>
        
        <table class="data-table" *ngIf="deals().length > 0">
          <thead>
            <tr>
              <th>Deal Name</th>
              <th>Amount</th>
              <th>Stage</th>
              <th>Close Date</th>
            </tr>
          </thead>
          <tbody>
            <tr *ngFor="let deal of deals()" [routerLink]="['/deals', deal.id]" style="cursor: pointer;" class="clickable-row">
              <td>{{ deal.dealName }}</td>
              <td>{{ deal.amount ? (deal.amount | currency:deal.currency) : '—' }}</td>
              <td>{{ deal.dealStage || '—' }}</td>
              <td>{{ deal.closeDate ? (deal.closeDate | date) : '—' }}</td>
            </tr>
          </tbody>
        </table>
      </div>

    </div>

    <!-- Edit Modal -->
    <div *ngIf="showEditModal()" class="modal-backdrop">
      <div class="modal-box">
        <div class="details-header">
          <h2 class="details-title">Edit Company</h2>
          <button class="btn btn-icon" (click)="closeEdit()">×</button>
        </div>
        <div style="padding: 24px;">
          <crm-company-form 
            [initialData]="company()!"
            [submitting]="submitting()"
            (save)="updateCompany($event)" 
            (cancel)="closeEdit()">
          </crm-company-form>
        </div>
      </div>
    </div>

    <!-- Delete Confirmation -->
    <crm-confirmation-dialog
      *ngIf="showDeleteConfirm()"
      title="Delete Company"
      message="Are you sure you want to delete {{ company()?.companyName }}? This action cannot be undone."
      confirmText="Delete"
      confirmTheme="danger"
      [loading]="submitting()"
      (confirm)="deleteCompany()"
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
export class CompanyDetailPageComponent implements OnInit {
  private route = inject(ActivatedRoute);
  private router = inject(Router);
  private api = inject(CompanyApiService);
  private toast = inject(ToastService);

  companyId = '';
  company = signal<Company | undefined>(undefined);
  contacts = signal<Contact[]>([]);
  deals = signal<Deal[]>([]);

  loading = signal(false);
  error = signal<string | null>(null);
  
  showEditModal = signal(false);
  showDeleteConfirm = signal(false);
  submitting = signal(false);

  ngOnInit() {
    this.route.paramMap.subscribe(params => {
      const id = params.get('id');
      if (id) {
        this.companyId = id;
        this.loadData();
      }
    });
  }

  loadData() {
    this.loading.set(true);
    this.error.set(null);

    this.api.get(this.companyId).subscribe({
      next: (res) => {
        this.company.set(res.data);
        this.loadRelations();
      },
      error: (err: HttpErrorResponse) => {
        this.error.set('Failed to load company details.');
        this.loading.set(false);
      }
    });
  }

  loadRelations() {
    this.api.getContacts(this.companyId).subscribe({
      next: (res) => this.contacts.set(res.data as Contact[])
    });
    this.api.getDeals(this.companyId).subscribe({
      next: (res) => {
        this.deals.set(res.data as Deal[]);
        this.loading.set(false);
      }
    });
  }

  openEdit() {
    this.showEditModal.set(true);
  }

  closeEdit() {
    this.showEditModal.set(false);
  }

  updateCompany(data: Partial<CompanyCreateRequest>) {
    this.submitting.set(true);
    this.api.update(this.companyId, data).subscribe({
      next: () => {
        this.toast.success('Company updated successfully');
        this.submitting.set(false);
        this.closeEdit();
        this.loadData();
      },
      error: (err: HttpErrorResponse) => {
        const errMsg = err.error?.error?.message || err.error?.message || 'Failed to update company';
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

  deleteCompany() {
    this.submitting.set(true);
    this.api.delete(this.companyId).subscribe({
      next: () => {
        this.toast.success('Company deleted successfully');
        this.submitting.set(false);
        this.showDeleteConfirm.set(false);
        this.router.navigate(['/companies']);
      },
      error: (err: HttpErrorResponse) => {
        this.submitting.set(false);
        this.showDeleteConfirm.set(false);
        if (err.status === 409) {
          this.toast.error('Cannot delete company. It has associated contacts or deals.');
        } else {
          const errMsg = err.error?.error?.message || err.error?.message || 'Failed to delete company';
          this.toast.error(errMsg);
        }
      }
    });
  }
}
