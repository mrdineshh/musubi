import { Component, Input, Output, EventEmitter, ChangeDetectionStrategy } from '@angular/core';
import { CommonModule } from '@angular/common';
import { formatCrmDate } from '../../utils/date.utils';

export interface TableColumn<T = unknown> {
  key: string;
  label: string;
  sortable?: boolean;
  type?: 'string' | 'number' | 'date';
  render?: (row: T) => string;
}

@Component({
  selector: 'crm-data-table',
  standalone: true,
  imports: [CommonModule],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="table-wrapper">
      <table class="crm-table" role="grid" [attr.aria-label]="ariaLabel">
        <thead>
          <tr>
            <th *ngFor="let col of columns"
                [class.sortable]="col.sortable"
                [class.sort-active]="sortKey === col.key"
                (click)="col.sortable && onSort(col.key)"
                [attr.aria-sort]="sortKey === col.key ? sortDir : undefined">
              {{ col.label }}
              <span *ngIf="col.sortable" class="sort-icon" aria-hidden="true">
                {{ sortKey === col.key ? (sortDir === 'asc' ? '↑' : '↓') : '↕' }}
              </span>
            </th>
            <th class="col-actions" *ngIf="hasActions">Actions</th>
          </tr>
        </thead>
        <tbody>
          <tr *ngFor="let row of rows; trackBy: trackById"
              class="table-row"
              [class.clickable]="rowClickable"
              (click)="rowClickable && rowClick.emit(row)">
            <td *ngFor="let col of columns">
              <span *ngIf="col.render" [innerHTML]="col.render(row)"></span>
              <span *ngIf="!col.render">{{ getCellValue(row, col) }}</span>
            </td>
            <td class="col-actions" *ngIf="hasActions">

              <button class="btn-icon btn-edit" *ngIf="allows(row, 'canEdit')" (click)="$event.stopPropagation(); editClick.emit(row)" title="Edit">
                <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                  <path d="M11 4H4a2 2 0 00-2 2v14a2 2 0 002 2h14a2 2 0 002-2v-7"/>
                  <path d="M18.5 2.5a2.121 2.121 0 013 3L12 15l-4 1 1-4 9.5-9.5z"/>
                </svg>
              </button>
              <button class="btn-icon btn-delete" *ngIf="allows(row, 'canDelete')" (click)="$event.stopPropagation(); deleteClick.emit(row)" title="Delete">
                <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                  <polyline points="3 6 5 6 21 6"/><path d="M19 6l-1 14a2 2 0 01-2 2H8a2 2 0 01-2-2L5 6"/>
                  <path d="M10 11v6M14 11v6"/><path d="M9 6V4a1 1 0 011-1h4a1 1 0 011 1v2"/>
                </svg>
              </button>
            </td>
          </tr>
        </tbody>
      </table>
    </div>
  `,
})
export class DataTableComponent {
  @Input() columns: TableColumn[] = [];
  @Input() rows: unknown[] = [];
  @Input() showActions = true;
  @Input() rowClickable = true;
  @Input() ariaLabel = 'Data table';
  @Input() sortKey = '';
  @Input() sortDir: 'asc' | 'desc' = 'desc';

  @Output() rowClick = new EventEmitter<unknown>();
  @Output() editClick = new EventEmitter<unknown>();
  @Output() deleteClick = new EventEmitter<unknown>();
  @Output() sortChange = new EventEmitter<{ key: string; dir: 'asc' | 'desc' }>();

  /** The server says per record what this person may do; a row it says nothing about keeps its buttons. */
  allows(row: unknown, flag: 'canEdit' | 'canDelete'): boolean {
    return (row as Record<string, unknown>)[flag] !== false;
  }

  /** No Actions column at all for someone who may change none of the rows (view only). */
  get hasActions(): boolean {
    return this.showActions && this.rows.some(row => this.allows(row, 'canEdit') || this.allows(row, 'canDelete'));
  }

  trackById(_: number, row: unknown): string {
    return (row as { id: string }).id;
  }

  getCellValue(row: unknown, col: TableColumn): string {
    const val = (row as Record<string, unknown>)[col.key];
    if (val === null || val === undefined || val === '') return '—';
    if (col.type === 'date') {
      return formatCrmDate(val as string | Date | number);
    }
    return String(val);
  }

  onSort(key: string): void {
    const dir = this.sortKey === key && this.sortDir === 'asc' ? 'desc' : 'asc';
    this.sortChange.emit({ key, dir });
  }
}
