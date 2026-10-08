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
        <div style="margin-bottom: 4px;">Page {{ page + 1 }} of {{ totalPages }}</div>
        <div>Showing {{ startItem }}–{{ endItem }} of {{ totalElements }}</div>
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
      flex-direction: column;
      align-items: center;
      gap: 4px;
      padding: 5px 0;
      border-top: 1px solid var(--border);
      margin-top: 6px;
    }
    .pagination-info {
      text-align: center;
      color: var(--text-secondary);
      font-size: 9.5px;
    }
    .pagination-controls {
      display: flex;
      gap: 4px;
    }
    .btn {
      min-width: 22px;
      height: 21px;
      padding: 0 5px;
      font-size: 9px;
    }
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
