import { Component, Input, OnInit, OnChanges, SimpleChanges, inject, signal, ChangeDetectionStrategy, ChangeDetectorRef } from '@angular/core';
import { CommonModule } from '@angular/common';
import { CustomPropertyApiService, CustomPropertyValue, EntityType } from '../../../core/services/api/custom-property-api.service';
import { LiveUpdatesService, onLiveChanges } from '../../../core/services/live-updates.service';
import { formatCrmDate, formatCrmDateTime } from '../../utils/date.utils';

/**
 * "Additional information" on a record page: the extra fields an admin defined, as name and value, read only.
 * A field with no value shows a dash. Values are changed in the record's Edit form (its "Additional information"
 * section), never here. When no extra fields exist the section does not appear at all.
 */
@Component({
  selector: 'crm-custom-properties-panel',
  standalone: true,
  imports: [CommonModule],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="ai-card" *ngIf="props().length > 0">
      <div class="info-card-header ai-head">
        <h3 class="ai-title">Additional information</h3>
      </div>
      <div class="ai-rows">
        <div class="ai-row" *ngFor="let p of props()">
          <span class="ai-label">{{ p.label }}</span>
          <span class="ai-value" [class.ai-empty]="isEmpty(p)">
            <ng-container *ngIf="!isEmpty(p); else dash">
              <a *ngIf="p.dataType === 'URL'; else plain" [href]="str(p)" target="_blank" rel="noopener noreferrer">{{ str(p) }}</a>
              <ng-template #plain>{{ display(p) }}</ng-template>
            </ng-container>
            <ng-template #dash>—</ng-template>
          </span>
        </div>
      </div>
    </div>
  `,
  styles: [`
    :host { display: block; }
    .ai-card { background: var(--bg-surface); border: 1px solid var(--border); border-radius: var(--radius-md, 8px); box-shadow: var(--shadow-sm); padding: 9px 11px 10px; }
    .ai-head { display: flex; align-items: center; justify-content: space-between; padding-bottom: 6px; margin-bottom: 4px; border-bottom: 1px solid var(--border-light); }
    .ai-title { margin: 0; font-size: 11px; font-weight: 700; color: var(--text-heading); }
    .ai-rows { display: flex; flex-direction: column; }
    .ai-row { display: flex; align-items: baseline; justify-content: space-between; gap: 12px; padding: 5px 0; border-bottom: 1px dashed var(--border-light); font-size: 10.5px; }
    .ai-row:last-child { border-bottom: 0; }
    .ai-label { color: var(--text-secondary); flex: none; max-width: 48%; }
    .ai-value { color: var(--text-primary); font-weight: 600; text-align: right; min-width: 0; overflow-wrap: anywhere; }
    .ai-value a { color: var(--brand-text); text-decoration: none; } .ai-value a:hover { text-decoration: underline; }
    .ai-empty { color: var(--text-muted); font-weight: 500; }
  `]
})
export class CustomPropertiesPanelComponent implements OnInit, OnChanges {
  @Input({ required: true }) entityType!: EntityType;
  @Input({ required: true }) entityId!: string;

  private propertyApi = inject(CustomPropertyApiService);
  private cdr = inject(ChangeDetectorRef);
  private live = inject(LiveUpdatesService);

  readonly props = signal<CustomPropertyValue[]>([]);

  constructor() {
    // Values another user saved in the Edit form appear here.
    onLiveChanges(this.live.watch(c => c.kind === 'RECORD' && c.type === this.entityType && c.recordId === this.entityId), () => this.load());
  }

  ngOnInit() { this.load(); }

  ngOnChanges(changes: SimpleChanges) {
    if (changes['entityId'] && !changes['entityId'].firstChange) this.load();
  }

  private load() {
    if (!this.entityId) return;
    this.propertyApi.getValues(this.entityType, this.entityId).subscribe({
      next: res => { this.props.set(res.data || []); this.cdr.markForCheck(); },
      error: () => { this.props.set([]); this.cdr.markForCheck(); }
    });
  }

  isEmpty(p: CustomPropertyValue): boolean {
    return p.value === null || p.value === undefined || p.value === '';
  }

  str(p: CustomPropertyValue): string { return String(p.value ?? ''); }

  display(p: CustomPropertyValue): string {
    const v = p.value;
    if (p.dataType === 'BOOLEAN') return v === true || v === 'true' ? 'Yes' : 'No';
    if (p.dataType === 'DATE') return formatCrmDate(String(v));
    if (p.dataType === 'DATETIME') return formatCrmDateTime(String(v));
    return String(v ?? '');
  }
}
