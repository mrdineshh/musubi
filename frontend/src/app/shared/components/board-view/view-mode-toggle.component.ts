import { ChangeDetectionStrategy, Component, EventEmitter, Input, Output } from '@angular/core';

export type ViewMode = 'table' | 'board';

@Component({
  selector: 'crm-view-mode-toggle',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="vm-toggle" role="group" aria-label="View mode">
      <button type="button" [class.active]="mode === 'table'" (click)="modeChange.emit('table')" title="Table view">
        <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="3" y="3" width="18" height="18" rx="2"></rect><line x1="3" y1="9" x2="21" y2="9"></line><line x1="3" y1="15" x2="21" y2="15"></line><line x1="9" y1="3" x2="9" y2="21"></line></svg>
        Table
      </button>
      <button type="button" [class.active]="mode === 'board'" (click)="modeChange.emit('board')" title="Board view">
        <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="3" y="3" width="5" height="18" rx="1"></rect><rect x="10" y="3" width="5" height="12" rx="1"></rect><rect x="17" y="3" width="4" height="15" rx="1"></rect></svg>
        Board
      </button>
    </div>
  `,
  styles: [`
    .vm-toggle { display: inline-flex; border: 1px solid var(--border); border-radius: var(--radius-md); overflow: hidden; background: var(--bg-surface); }
    button { display: inline-flex; align-items: center; gap: 4px; border: 0; background: transparent; font-size: 11.5px; font-weight: 500; color: var(--text-secondary); padding: 5px 10px; cursor: pointer; transition: background var(--transition), color var(--transition); }
    button + button { border-left: 1px solid var(--border); }
    button:hover:not(.active) { background: var(--bg-surface-hover); }
    button.active { background: var(--primary); color: var(--text-on-primary); }
  `]
})
export class ViewModeToggleComponent {
  @Input() mode: ViewMode = 'table';
  @Output() modeChange = new EventEmitter<ViewMode>();
}
