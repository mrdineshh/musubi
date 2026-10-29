import { Component, Input, Output, EventEmitter, ChangeDetectionStrategy } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { CommonModule } from '@angular/common';

@Component({
  selector: 'crm-search-bar',
  standalone: true,
  imports: [FormsModule, CommonModule],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="search-bar">
      <svg class="search-icon" width="13" height="13" viewBox="0 0 24 24" fill="none"
           stroke="currentColor" stroke-width="2" aria-hidden="true">
        <circle cx="11" cy="11" r="8"/><line x1="21" y1="21" x2="16.65" y2="16.65"/>
      </svg>
      <input
        type="search"
        class="search-input"
        [placeholder]="placeholder"
        [(ngModel)]="value"
        (ngModelChange)="onValueChange($event)"
        [attr.aria-label]="placeholder"
        (keydown.enter)="flush()"
        (search)="$event.stopPropagation(); flush()"
        id="search-input"
      />
      <button *ngIf="value" class="search-clear" (click)="clear()" aria-label="Clear search">
        <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5">
          <line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/>
        </svg>
      </button>
    </div>
  `,
  styles: [`
    .search-input::-webkit-search-decoration,
    .search-input::-webkit-search-cancel-button,
    .search-input::-webkit-search-results-button,
    .search-input::-webkit-search-results-decoration {
      display: none;
    }
  `]
})
export class SearchBarComponent {
  @Input() placeholder = 'Search...';
  @Input() value = '';
  @Output() valueChange = new EventEmitter<string>();
  /** Debounced search event — use (search)="handler($event)" */
  @Output() search = new EventEmitter<string>();

  private debounceTimer: any;

  onValueChange(val: string): void {
    this.valueChange.emit(val);
    clearTimeout(this.debounceTimer);
    this.debounceTimer = setTimeout(() => this.search.emit((val || '').trim()), 400);
  }

  /** Search now instead of waiting for the debounce (Enter). */
  flush(): void {
    clearTimeout(this.debounceTimer);
    this.search.emit((this.value || '').trim());
  }

  clear(): void {
    this.value = '';
    this.valueChange.emit('');
    this.search.emit('');
  }
}
