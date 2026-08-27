import { Component, OnInit, inject, signal } from '@angular/core';
import { CommonModule, DatePipe, CurrencyPipe } from '@angular/common';
import { ActivatedRoute, Router, RouterModule } from '@angular/router';
import { HttpErrorResponse } from '@angular/common/http';
import { ContactApiService, Contact, ContactCreateRequest } from '../../core/services/api/contact-api.service';
import { Company } from '../../core/services/api/company-api.service';
import { Deal } from '../../core/services/api/deal-api.service';
import { ToastService } from '../../core/services/toast.service';
import { ContactFormComponent } from './components/contact-form/contact-form.component';
import { ConfirmationDialogComponent } from '../../shared/components/confirmation-dialog/confirmation-dialog.component';
import { LoadingStateComponent, ErrorStateComponent } from '../../shared/components/states/states.component';

@Component({
  selector: 'crm-contact-detail-page',
  standalone: true,
  imports: [
    CommonModule, RouterModule, DatePipe, CurrencyPipe,
    ContactFormComponent, ConfirmationDialogComponent,
    LoadingStateComponent, ErrorStateComponent
  ],
  template: `
    <div class="page-header" style="margin-bottom: 24px;">
      <a routerLink="/contacts" class="btn btn-ghost" style="margin-bottom: 16px; display: inline-flex; align-items: center;">
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" style="margin-right: 8px;"><line x1="19" y1="12" x2="5" y2="12"></line><polyline points="12 19 5 12 12 5"></polyline></svg>
        Back to Contacts
      </a>
      
      <div style="display: flex; justify-content: space-between; align-items: flex-start;">
        <div>
          <h1 class="page-title">{{ contact()?.firstName }} {{ contact()?.lastName }}</h1>
          <p class="page-subtitle" *ngIf="contact()?.jobTitle">{{ contact()?.jobTitle }}</p>
        </div>
        <div class="page-actions" *ngIf="contact()">
          <button class="btn btn-ghost" (click)="openEdit()">Edit</button>
          <button class="btn btn-danger" (click)="confirmDelete()">Delete</button>
        </div>
      </div>
    </div>

    <crm-loading-state *ngIf="loading()"></crm-loading-state>
    <crm-error-state *ngIf="error()" [message]="error()!" (retry)="loadData()"></crm-error-state>

    <div class="page-content" *ngIf="contact() && !loading()">
      
      <!-- Contact Information Card -->
      <div class="card" style="margin-bottom: 24px; padding: 24px; background: var(--bg-surface); border: 1px solid var(--border); border-radius: var(--radius-md);">
        <h3 style="margin-bottom: 16px; font-size: 16px; border-bottom: 1px solid var(--border); padding-bottom: 8px;">Contact Information</h3>
        <div style="display: grid; grid-template-columns: repeat(auto-fill, minmax(250px, 1fr)); gap: 16px;">
          <div class="detail-item">
            <span class="detail-label" style="display: block; font-size: 12px; color: var(--text-secondary); margin-bottom: 4px;">First Name</span>
            <span class="detail-value" style="display: block; font-size: 14px;">{{ contact()?.firstName || '—' }}</span>
          </div>
          <div class="detail-item">
            <span class="detail-label" style="display: block; font-size: 12px; color: var(--text-secondary); margin-bottom: 4px;">Last Name</span>
            <span class="detail-value" style="display: block; font-size: 14px;">{{ contact()?.lastName || '—' }}</span>
          </div>
          <div class="detail-item">
            <span class="detail-label" style="display: block; font-size: 12px; color: var(--text-secondary); margin-bottom: 4px;">Email</span>
            <span class="detail-value" style="display: block; font-size: 14px;">
              <a *ngIf="contact()?.email" [href]="'mailto:' + contact()?.email">{{ contact()?.email }}</a>
              <span *ngIf="!contact()?.email">—</span>
            </span>
          </div>
          <div class="detail-item">
            <span class="detail-label" style="display: block; font-size: 12px; color: var(--text-secondary); margin-bottom: 4px;">Phone</span>
            <span class="detail-value" style="display: block; font-size: 14px;">{{ contact()?.phone || '—' }}</span>
          </div>
          <div class="detail-item">
            <span class="detail-label" style="display: block; font-size: 12px; color: var(--text-secondary); margin-bottom: 4px;">Mobile Phone</span>
            <span class="detail-value" style="display: block; font-size: 14px;">{{ contact()?.mobilePhone || '—' }}</span>
          </div>
          <div class="detail-item">
            <span class="detail-label" style="display: block; font-size: 12px; color: var(--text-secondary); margin-bottom: 4px;">Job Title</span>
            <span class="detail-value" style="display: block; font-size: 14px;">{{ contact()?.jobTitle || '—' }}</span>
          </div>
          <div class="detail-item">
            <span class="detail-label" style="display: block; font-size: 12px; color: var(--text-secondary); margin-bottom: 4px;">Lifecycle Stage</span>
            <span class="detail-value" style="display: block; font-size: 14px;">{{ contact()?.lifecycleStage || '—' }}</span>
          </div>
          <div class="detail-item">
            <span class="detail-label" style="display: block; font-size: 12px; color: var(--text-secondary); margin-bottom: 4px;">Address</span>
            <span class="detail-value" style="display: block; font-size: 14px;">
              <ng-container *ngIf="contact()?.address || contact()?.city || contact()?.stateRegion || contact()?.postalCode || contact()?.countryRegion || contact()?.country">
                {{ contact()?.address }}<br *ngIf="contact()?.address" />
                {{ contact()?.city }} {{ contact()?.stateRegion }} {{ contact()?.postalCode }}<br *ngIf="contact()?.city || contact()?.stateRegion" />
                {{ contact()?.countryRegion || contact()?.country }}
              </ng-container>
              <span *ngIf="!contact()?.address && !contact()?.city && !contact()?.stateRegion && !contact()?.postalCode && !contact()?.countryRegion && !contact()?.country">—</span>
            </span>
          </div>
          <div class="detail-item">
            <span class="detail-label" style="display: block; font-size: 12px; color: var(--text-secondary); margin-bottom: 4px;">Time Zone</span>
            <span class="detail-value" style="display: block; font-size: 14px;">{{ contact()?.timeZone || '—' }}</span>
          </div>
          <div class="detail-item">
            <span class="detail-label" style="display: block; font-size: 12px; color: var(--text-secondary); margin-bottom: 4px;">Created By</span>
            <span class="detail-value" style="display: block; font-size: 14px;">{{ contact()?.createdByName || '—' }}</span>
          </div>
          <div class="detail-item">
            <span class="detail-label" style="display: block; font-size: 12px; color: var(--text-secondary); margin-bottom: 4px;">Created Date</span>
            <span class="detail-value" style="display: block; font-size: 14px;">{{ contact()?.createdAt | date:'medium' }}</span>
          </div>
          <div class="detail-item">
            <span class="detail-label" style="display: block; font-size: 12px; color: var(--text-secondary); margin-bottom: 4px;">Modified By</span>
            <span class="detail-value" style="display: block; font-size: 14px;">{{ contact()?.updatedByName || '—' }}</span>
          </div>
          <div class="detail-item">
            <span class="detail-label" style="display: block; font-size: 12px; color: var(--text-secondary); margin-bottom: 4px;">Last Modified Date</span>
            <span class="detail-value" style="display: block; font-size: 14px;">{{ contact()?.updatedAt | date:'medium' }}</span>
          </div>
        </div>
      </div>

      <!-- Related Company -->
      <div class="card" style="margin-bottom: 24px; padding: 24px; background: var(--bg-surface); border: 1px solid var(--border); border-radius: var(--radius-md);">
        <h3 style="margin-bottom: 16px; font-size: 16px; border-bottom: 1px solid var(--border); padding-bottom: 8px;">Related Company</h3>
        
        <div *ngIf="!company()" style="padding: 16px; color: var(--text-secondary); text-align: center; border: 1px dashed var(--border); border-radius: var(--radius-sm);">
          No company associated with this contact.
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

      <!-- Related Deals -->
      <div class="card" style="margin-bottom: 24px; padding: 24px; background: var(--bg-surface); border: 1px solid var(--border); border-radius: var(--radius-md);">
        <h3 style="margin-bottom: 16px; font-size: 16px; border-bottom: 1px solid var(--border); padding-bottom: 8px;">Related Deals</h3>
        
        <div *ngIf="deals().length === 0" style="padding: 16px; color: var(--text-secondary); text-align: center; border: 1px dashed var(--border); border-radius: var(--radius-sm);">
          No deals associated with this contact.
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
          <h2 class="details-title">Edit Contact</h2>
          <button class="btn btn-icon" (click)="closeEdit()">×</button>
        </div>
        <div style="padding: 24px;">
          <crm-contact-form 
            [initialData]="contact()!"
            [submitting]="submitting()"
            (save)="updateContact($event)" 
            (cancel)="closeEdit()">
          </crm-contact-form>
        </div>
      </div>
    </div>

    <!-- Delete Confirmation -->
    <crm-confirmation-dialog
      *ngIf="showDeleteConfirm()"
      title="Delete Contact"
      message="Are you sure you want to delete {{ contact()?.firstName }} {{ contact()?.lastName }}? This action cannot be undone."
      confirmText="Delete"
      confirmTheme="danger"
      [loading]="submitting()"
      (confirm)="deleteContact()"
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
export class ContactDetailPageComponent implements OnInit {
  private route = inject(ActivatedRoute);
  private router = inject(Router);
  private api = inject(ContactApiService);
  private toast = inject(ToastService);

  contactId = '';
  contact = signal<Contact | undefined>(undefined);
  company = signal<Company | undefined>(undefined);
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
        this.contactId = id;
        this.loadData();
      }
    });
  }

  loadData() {
    this.loading.set(true);
    this.error.set(null);

    this.api.get(this.contactId).subscribe({
      next: (res) => {
        this.contact.set(res.data);
        this.loadRelations();
      },
      error: (err: HttpErrorResponse) => {
        this.error.set('Failed to load contact details.');
        this.loading.set(false);
      }
    });
  }

  loadRelations() {
    this.api.getCompany(this.contactId).subscribe({
      next: (res) => this.company.set(res.data as Company),
      error: () => this.company.set(undefined)
    });
    this.api.getDeals(this.contactId).subscribe({
      next: (res) => {
        this.deals.set(res.data as Deal[]);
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

  updateContact(data: Partial<ContactCreateRequest>) {
    this.submitting.set(true);
    this.api.update(this.contactId, data).subscribe({
      next: () => {
        this.toast.success('Contact updated successfully');
        this.submitting.set(false);
        this.closeEdit();
        this.loadData();
      },
      error: (err: HttpErrorResponse) => {
        const errMsg = err.error?.error?.message || err.error?.message || 'Failed to update contact';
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

  deleteContact() {
    this.submitting.set(true);
    this.api.delete(this.contactId).subscribe({
      next: () => {
        this.toast.success('Contact deleted successfully');
        this.submitting.set(false);
        this.showDeleteConfirm.set(false);
        this.router.navigate(['/contacts']);
      },
      error: (err: HttpErrorResponse) => {
        this.submitting.set(false);
        this.showDeleteConfirm.set(false);
        if (err.status === 409) {
          this.toast.error('Cannot delete contact. It has associated deals.');
        } else {
          const errMsg = err.error?.error?.message || err.error?.message || 'Failed to delete contact';
          this.toast.error(errMsg);
        }
      }
    });
  }
}
