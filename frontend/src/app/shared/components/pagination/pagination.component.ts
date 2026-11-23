import { Component, Input, Output, EventEmitter, ChangeDetectionStrategy } from '@angular/core';
import { CommonModule } from '@angular/common';

@Component({
  selector: 'crm-pagination',
  standalone: true,
  imports: [CommonModule],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="pagination-container" *ngIf="totalPages > 0">
      <div class="pagination-info">
        <span class="pagination-range">Showing <strong>{{ startItem }}–{{ endItem }}</strong> of <strong>{{ totalElements }}</strong></span>
        <span class="pagination-page">Page {{ page + 1 }} of {{ totalPages }}</span>
      </div>
      
      <div class="pagination-controls">
        <button class="btn btn-ghost" [disabled]="page === 0" (click)="go(page - 1)">Previous</button>
        
        <button *ngFor="let p of visiblePages" 
                class="btn" 
                [class.btn-primary]="p === page"
                [class.btn-ghost]="p !== page"
                (click)="go(p)">
          {{ p + 1 }}
        </button>
        
        <button class="btn btn-ghost" [disabled]="page >= totalPages - 1" (click)="go(page + 1)">Next</button>
      </div>
    </div>
  `,
  styles: [`
    .pagination-container {
      display: flex;
      flex-direction: row;
      align-items: center;
      justify-content: space-between;
      flex-wrap: wrap;
      gap: 8px;
      padding: 7px 2px 2px;
      margin-top: 6px;
    }
    .pagination-info {
      display: flex;
      align-items: center;
      gap: 10px;
      color: var(--text-secondary);
      font-size: 9.5px;
    }
    .pagination-info strong { color: var(--text-primary); font-weight: 650; }
    .pagination-page {
      padding: 1px 7px;
      border-radius: 999px;
      background: var(--primary-50);
      color: var(--primary-700);
      font-weight: 600;
    }
    .pagination-controls {
      display: flex;
      gap: 3px;
      align-items: center;
    }
    .btn {
      min-width: 22px;
      height: 21px;
      padding: 0 6px;
      font-size: 9px;
      border-radius: 999px;
    }
    .btn.btn-primary { box-shadow: 0 3px 8px -3px rgba(9, 53, 99, 0.5); }
  `]
})
export class PaginationComponent {
  @Input() page = 0;
  @Input() size = 25;
  @Input() totalElements = 0;
  @Input() totalPages = 0;

  @Output() pageChange = new EventEmitter<number>();

  get startItem(): number { 
    if (this.totalElements === 0) return 0;
    return this.page * this.size + 1; 
  }
  
  get endItem(): number { 
    return Math.min((this.page + 1) * this.size, this.totalElements); 
  }

  get visiblePages(): number[] {
    let start = Math.max(0, this.page - 2);
    let end = Math.min(this.totalPages - 1, this.page + 2);
    
    if (this.page <= 1) {
      end = Math.min(this.totalPages - 1, 4);
    }
    if (this.page >= this.totalPages - 2) {
      start = Math.max(0, this.totalPages - 5);
    }

    const pages = [];
    for (let i = start; i <= end; i++) {
      pages.push(i);
    }
    return pages;
  }

  go(page: number): void { 
    if (page >= 0 && page < this.totalPages && page !== this.page) {
      this.pageChange.emit(page); 
    }
  }
}
