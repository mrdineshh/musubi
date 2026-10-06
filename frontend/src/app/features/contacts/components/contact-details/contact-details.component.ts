import { Component, Input, Output, EventEmitter, ChangeDetectionStrategy } from '@angular/core';
import { CommonModule, DatePipe } from '@angular/common';
import { Contact } from '../../../../core/services/api/contact-api.service';

@Component({
  selector: 'crm-contact-details',
  standalone: true,
  imports: [CommonModule, DatePipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="details-view" *ngIf="contact">
      <div class="details-header">
        <div>
          <h2 class="details-title">{{ contact.firstName }} {{ contact.lastName }}</h2>
          <p class="details-subtitle">
            <span *ngIf="contact.jobTitle">{{ contact.jobTitle }} at </span>
            <span *ngIf="contact.company" style="font-weight: 500;">{{ contact.company.companyName }}</span>
          </p>
        </div>
        <div class="details-actions">
          <button class="btn btn-ghost" (click)="edit.emit(contact)">Edit</button>
          <button class="btn btn-danger" (click)="delete.emit(contact)">Delete</button>
          <button class="btn btn-icon" (click)="close.emit()" aria-label="Close">×</button>
        </div>
      </div>

      <div class="details-body">
        <div class="details-section">
          <h3>Contact Info</h3>
          <div class="details-grid">
            <div class="detail-item">
              <span class="detail-label">Email</span>
              <span class="detail-value">
                <a *ngIf="contact.email" [href]="'mailto:' + contact.email">{{ contact.email }}</a>
                <span *ngIf="!contact.email">—</span>
              </span>
            </div>
            <div class="detail-item">
              <span class="detail-label">Phone</span>
              <span class="detail-value">{{ contact.phone || '—' }}</span>
            </div>
            <div class="detail-item">
              <span class="detail-label">Mobile</span>
              <span class="detail-value">{{ contact.mobilePhone || '—' }}</span>
            </div>
          </div>
        </div>

        <div class="details-section">
          <h3>Location & Status</h3>
          <div class="details-grid">
            <div class="detail-item">
              <span class="detail-label">Lifecycle Stage</span>
              <span class="detail-value">{{ contact.lifecycleStage || '—' }}</span>
            </div>
            <div class="detail-item">
              <span class="detail-label">Lead Status</span>
              <span class="detail-value">{{ contact.leadStatus || '—' }}</span>
            </div>
            <div class="detail-item">
              <span class="detail-label">Time Zone</span>
              <span class="detail-value">{{ contact.timeZone || '—' }}</span>
            </div>
            <div class="detail-item detail-item--full">
              <span class="detail-label">Address</span>
              <span class="detail-value">
                {{ contact.address }}<br *ngIf="contact.address" />
                {{ contact.city }} {{ contact.stateRegion }} {{ contact.postalCode }}<br *ngIf="contact.city || contact.stateRegion" />
                {{ contact.countryRegion }}
                <span *ngIf="!contact.address && !contact.city && !contact.stateRegion && !contact.countryRegion">—</span>
              </span>
            </div>
          </div>
        </div>
        
        <div class="details-section">
          <h3>System Info</h3>
          <div class="details-grid">
            <div class="detail-item">
              <span class="detail-label">Created At</span>
              <span class="detail-value">{{ contact.createdAt | date:'medium' }}</span>
            </div>
            <div class="detail-item">
              <span class="detail-label">Last Updated</span>
              <span class="detail-value">{{ contact.updatedAt | date:'medium' }}</span>
            </div>
            <div class="detail-item">
              <span class="detail-label">Contact ID</span>
              <span class="detail-value" style="font-family: monospace; font-size: 9.5px;">{{ contact.id }}</span>
            </div>
          </div>
        </div>
      </div>
    </div>
  `,
})
export class ContactDetailsComponent {
  @Input() contact?: Contact;
  @Output() edit = new EventEmitter<Contact>();
  @Output() delete = new EventEmitter<Contact>();
  @Output() close = new EventEmitter<void>();
}
