import { Component, Input, Output, EventEmitter, ChangeDetectionStrategy } from '@angular/core';
import { CommonModule } from '@angular/common';
import { Company } from '../../../../core/services/api/company-api.service';
import { CrmDatePipe } from '../../../../shared/pipes/crm-date.pipe';
import { CrmCurrencyPipe } from '../../../../shared/pipes/crm-currency.pipe';
import { CrmPhonePipe } from '../../../../shared/pipes/crm-phone.pipe';

@Component({
  selector: 'crm-company-details',
  standalone: true,
  imports: [CommonModule, CrmDatePipe, CrmCurrencyPipe, CrmPhonePipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="details-view" *ngIf="company">
      <div class="details-header">
        <div>
          <h2 class="details-title">{{ company.companyName }}</h2>
          <p class="details-subtitle" *ngIf="company.domain || company.website">
            {{ company.domain }} <span *ngIf="company.domain && company.website">•</span>
            <a *ngIf="company.website" [href]="company.website" target="_blank">{{ company.website }}</a>
          </p>
        </div>
        <div class="details-actions">
          <button class="btn btn-ghost" (click)="edit.emit(company)">Edit</button>
          <button class="btn btn-danger" (click)="delete.emit(company)">Delete</button>
          <button class="btn btn-icon" (click)="close.emit()" aria-label="Close">×</button>
        </div>
      </div>

      <div class="details-body">
        <div class="details-section">
          <h3>About</h3>
          <div class="details-grid">
            <div class="detail-item">
              <span class="detail-label">Industry</span>
              <span class="detail-value">{{ company.industry || '—' }}</span>
            </div>
            <div class="detail-item">
              <span class="detail-label">Type</span>
              <span class="detail-value">{{ company.companyType || '—' }}</span>
            </div>
            <div class="detail-item">
              <span class="detail-label">Lifecycle Stage</span>
              <span class="detail-value">{{ company.lifecycleStage || '—' }}</span>
            </div>
            <div class="detail-item">
              <span class="detail-label">Employees</span>
              <span class="detail-value">{{ company.numberOfEmployees || '—' }}</span>
            </div>
            <div class="detail-item">
              <span class="detail-label">Annual Revenue</span>
              <span class="detail-value">{{ company.annualRevenue ? (company.annualRevenue | crmCurrency:'INR') : '—' }}</span>
            </div>
          </div>
          <div class="detail-item detail-item--full" *ngIf="company.description">
            <span class="detail-label">Description</span>
            <p class="detail-value">{{ company.description }}</p>
          </div>
        </div>

        <div class="details-section">
          <h3>Contact Info</h3>
          <div class="details-grid">
            <div class="detail-item">
              <span class="detail-label">Phone</span>
              <span class="detail-value">{{ company.phone ? (company.phone | crmPhone) : '—' }}</span>
            </div>
            <div class="detail-item">
              <span class="detail-label">Address</span>
              <span class="detail-value">
                {{ company.address }}<br *ngIf="company.address" />
                {{ company.city }} {{ company.stateRegion }} {{ company.postalCode }}<br *ngIf="company.city || company.stateRegion" />
                {{ company.countryRegion }}
              </span>
            </div>
            <div class="detail-item">
              <span class="detail-label">LinkedIn</span>
              <span class="detail-value">
                <a *ngIf="company.linkedinCompanyPage" [href]="company.linkedinCompanyPage" target="_blank">View Profile</a>
                <span *ngIf="!company.linkedinCompanyPage">—</span>
              </span>
            </div>
          </div>
        </div>
        
        <div class="details-section">
          <h3>System Info</h3>
          <div class="details-grid">
            <div class="detail-item">
              <span class="detail-label">Created At</span>
              <span class="detail-value">{{ company.createdAt | crmDate:'datetime' }}</span>
            </div>
            <div class="detail-item">
              <span class="detail-label">Last Updated</span>
              <span class="detail-value">{{ company.updatedAt | crmDate:'datetime' }}</span>
            </div>
          </div>
        </div>
      </div>
    </div>
  `,
})
export class CompanyDetailsComponent {
  @Input() company?: Company;
  @Output() edit = new EventEmitter<Company>();
  @Output() delete = new EventEmitter<Company>();
  @Output() close = new EventEmitter<void>();
}
