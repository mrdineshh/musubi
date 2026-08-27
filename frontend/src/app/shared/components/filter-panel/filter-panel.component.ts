import { Component, Input, Output, EventEmitter, ChangeDetectionStrategy, OnChanges, SimpleChanges } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';

export interface FilterOption {
  label: string;
  value: string;
}

export interface FilterConfig {
  key: string;
  label: string;
  type?: 'text' | 'select';
  options?: FilterOption[];
}

@Component({
  selector: 'crm-filter-panel',
  standalone: true,
  imports: [CommonModule, FormsModule],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="filter-panel" style="background-color: var(--bg-surface-hover); border: 1px solid var(--primary-light); padding: 20px;">
      <ng-container *ngFor="let filter of filters">
        <div class="filter-group">
          <label class="filter-label" [for]="'filter-' + filter.key">{{ filter.label }}</label>
          <ng-container *ngIf="filter.type === 'text'; else selectTpl">
            <input
              type="text"
              class="input"
              style="min-width: 180px; padding: 6px 12px;"
              [id]="'filter-' + filter.key"
              [(ngModel)]="pendingValues[filter.key]"
              [placeholder]="'Enter ' + filter.label + '...'" />
          </ng-container>
          <ng-template #selectTpl>
            <select
              class="filter-select"
              style="min-width: 180px;"
              [id]="'filter-' + filter.key"
              [(ngModel)]="pendingValues[filter.key]">
              <option value="">All {{ filter.label }}s</option>
              <option *ngFor="let opt of filter.options" [value]="opt.value">{{ opt.label }}</option>
            </select>
          </ng-template>
        </div>
      </ng-container>
      
      <div style="display: flex; gap: 12px; margin-left: auto;">
        <button class="btn btn-ghost" (click)="clearAll()">
          Clear
        </button>
        <button class="btn btn-primary" (click)="applyFilters()">
          Apply
        </button>
      </div>
    </div>
  `,
})
export class FilterPanelComponent implements OnChanges {
  @Input() filters: FilterConfig[] = [];
  @Input() values: Record<string, string> = {};
  @Output() apply = new EventEmitter<Record<string, string>>();

  pendingValues: Record<string, string> = {};

  ngOnChanges(changes: SimpleChanges): void {
    if (changes['values']) {
      this.pendingValues = { ...this.values };
    }
  }

  applyFilters(): void {
    const cleaned: Record<string, string> = {};
    for (const key of Object.keys(this.pendingValues)) {
      if (this.pendingValues[key]) {
        cleaned[key] = this.pendingValues[key];
      }
    }
    this.apply.emit(cleaned);
  }

  clearAll(): void {
    this.pendingValues = {};
    this.applyFilters();
  }
}
