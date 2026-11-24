import { DestroyRef as __DestroyRef, inject as __inject } from '@angular/core';
import {
  Component,
  Input,
  Output,
  EventEmitter,
  OnInit,
  forwardRef,
  inject,
  ElementRef,
  HostListener,
  ChangeDetectorRef,
  ChangeDetectionStrategy
} from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule, ControlValueAccessor, NG_VALUE_ACCESSOR } from '@angular/forms';
import { TeamApiService, TeamSummaryDto } from '../../../core/services/api/team-api.service';

@Component({
  selector: 'app-team-picker',
  standalone: true,
  imports: [CommonModule, FormsModule],
  changeDetection: ChangeDetectionStrategy.OnPush,
  providers: [
    {
      provide: NG_VALUE_ACCESSOR,
      useExisting: forwardRef(() => TeamPickerComponent),
      multi: true
    }
  ],
  template: `
    <div class="team-picker-container" [class.is-open]="isOpen" [class.is-disabled]="disabled">
      <!-- Selected Display / Trigger Button -->
      <button
        type="button"
        class="picker-trigger"
        (click)="toggleDropdown()"
        [disabled]="disabled"
        [attr.aria-expanded]="isOpen"
      >
        <div class="selected-content" *ngIf="selectedTeam; else unassignedTpl">
          <span class="team-badge-icon">
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
              <path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"></path>
              <circle cx="9" cy="7" r="4"></circle>
              <path d="M23 21v-2a4 4 0 0 0-3-3.87"></path>
              <path d="M16 3.13a4 4 0 0 1 0 7.75"></path>
            </svg>
          </span>
          <div class="team-info">
            <span class="team-name">{{ selectedTeam.name }}</span>
          </div>
        </div>
        <ng-template #unassignedTpl>
          <div class="selected-content unassigned-placeholder">
            <span class="team-badge-icon unassigned-icon">
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                <path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"></path>
                <circle cx="9" cy="7" r="4"></circle>
              </svg>
            </span>
            <span class="placeholder-text">{{ unassignedLabel }}</span>
          </div>
        </ng-template>

        <svg class="chevron-icon" [class.rotated]="isOpen" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
          <polyline points="6 9 12 15 18 9"></polyline>
        </svg>
      </button>

      <!-- Dropdown Overlay -->
      <div class="picker-dropdown" *ngIf="isOpen">
        <div class="dropdown-search">
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
            <circle cx="11" cy="11" r="8"></circle><line x1="21" y1="21" x2="16.65" y2="16.65"></line>
          </svg>
          <input
            type="text"
            class="search-input"
            [placeholder]="'Search active teams...'"
            [(ngModel)]="searchTerm"
            (ngModelChange)="filterTeams()"
            (click)="$event.stopPropagation()"
            autofocus
          />
          <button *ngIf="searchTerm" type="button" class="clear-search-btn" (click)="searchTerm = ''; filterTeams()">✕</button>
        </div>

        <div class="dropdown-list">
          <!-- Unassigned Option -->
          <button
            *ngIf="allowUnassigned"
            type="button"
            class="dropdown-item"
            [class.is-selected]="!selectedTeamId"
            (click)="selectTeam(null)"
          >
            <span class="team-badge-icon unassigned-icon">
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                <path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"></path>
                <circle cx="9" cy="7" r="4"></circle>
              </svg>
            </span>
            <div class="team-info">
              <span class="team-name">{{ unassignedLabel }}</span>
            </div>
            <span class="check-icon" *ngIf="!selectedTeamId">✓</span>
          </button>

          <!-- Team Items -->
          <button
            *ngFor="let t of filteredTeams"
            type="button"
            class="dropdown-item"
            [class.is-selected]="selectedTeamId === t.id"
            (click)="selectTeam(t)"
          >
            <span class="team-badge-icon">
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                <path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"></path>
                <circle cx="9" cy="7" r="4"></circle>
                <path d="M23 21v-2a4 4 0 0 0-3-3.87"></path>
                <path d="M16 3.13a4 4 0 0 1 0 7.75"></path>
              </svg>
            </span>
            <div class="team-info">
              <span class="team-name">{{ t.name }}</span>
            </div>
            <span class="check-icon" *ngIf="selectedTeamId === t.id">✓</span>
          </button>

          <!-- Empty state in dropdown -->
          <div *ngIf="filteredTeams.length === 0" class="dropdown-empty">
            No active teams match "{{ searchTerm }}"
          </div>
        </div>
      </div>
    </div>
  `,
  styles: [`
    .team-picker-container {
      position: relative;
      width: 100%;
      font-family: inherit;
    }

    .picker-trigger {
      display: flex;
      align-items: center;
      justify-content: space-between;
      width: 100%;
      min-height: 28px;
      height: 28px;
      padding: 0 8px;
      background: var(--bg-surface);
      border: 1px solid var(--border-dark);
      border-radius: 8px;
      color: var(--text-primary);
      cursor: pointer;
      text-align: left;
      transition: border-color 0.15s ease, box-shadow 0.15s ease;
      box-sizing: border-box;
    }

    .picker-trigger:hover:not(:disabled) {
      border-color: var(--border-dark);
    }

    .is-open .picker-trigger,
    .picker-trigger:focus-visible {
      outline: none;
      border-color: var(--primary);
      box-shadow: 0 0 0 2px rgba(10, 14, 35, 0.14);
      background: var(--bg-surface);
    }

    .is-disabled .picker-trigger {
      opacity: 0.75;
      cursor: not-allowed;
      background: var(--bg-surface-subtle);
      border-color: var(--border);
    }

    .selected-content {
      display: flex;
      align-items: center;
      gap: 5px;
      overflow: hidden;
      flex: 1;
    }

    .unassigned-placeholder {
      opacity: 0.75;
    }

    .placeholder-text {
      font-size: 9.5px;
      color: var(--text-muted);
    }

    .team-badge-icon {
      width: 16px;
      height: 16px;
      border-radius: 5px;
      display: inline-flex;
      align-items: center;
      justify-content: center;
      background: var(--primary-100);
      color: var(--brand-text);
      flex-shrink: 0;
    }

    .unassigned-icon {
      background: var(--bg-surface-subtle);
      color: var(--text-muted);
    }

    .team-info {
      display: flex;
      flex-direction: column;
      overflow: hidden;
    }

    .team-name {
      font-size: 9.5px;
      font-weight: 600;
      color: var(--text-primary);
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
    }

    .chevron-icon {
      flex-shrink: 0;
      color: var(--text-muted);
      transition: transform 0.2s ease;
      margin-left: 4px;
    }

    .chevron-icon.rotated {
      transform: rotate(180deg);
    }

    .picker-dropdown {
      position: absolute;
      top: calc(100% + 3px);
      left: 0;
      right: 0;
      background: var(--bg-surface);
      border: 1px solid var(--border-dark);
      border-radius: 8px;
      box-shadow: 0 10px 25px -4px rgba(10, 14, 35, 0.14), 0 4px 10px -2px rgba(10, 14, 35, 0.06);
      z-index: 999;
      overflow: hidden;
      padding: 5px;
      animation: fadeIn 0.12s ease-out;
    }

    @keyframes fadeIn {
      from { opacity: 0; transform: translateY(-3px); }
      to { opacity: 1; transform: translateY(0); }
    }

    .dropdown-search {
      display: flex;
      align-items: center;
      gap: 5px;
      padding: 3px 7px;
      border: 1px solid var(--border);
      border-radius: 6px;
      background: var(--bg-surface-subtle);
      color: var(--text-muted);
      margin-bottom: 4px;
      transition: border-color var(--transition, 0.15s ease);
    }

    .dropdown-search:focus-within {
      border-color: var(--primary);
      background: var(--bg-surface);
    }

    .search-input {
      flex: 1;
      border: none;
      background: transparent;
      outline: none;
      font-size: 9.5px;
      color: var(--text-primary);
      font-family: inherit;
    }

    .clear-search-btn {
      border: none;
      background: transparent;
      color: var(--text-muted);
      cursor: pointer;
      font-size: 9px;
      padding: 1px 3px;
      border-radius: 2px;
    }

    .clear-search-btn:hover {
      color: var(--text-primary);
    }

    .dropdown-list {
      max-height: 150px;
      overflow-y: auto;
      padding: 1px 0;
      display: flex;
      flex-direction: column;
      gap: 2px;
    }

    .dropdown-item {
      display: flex;
      align-items: center;
      gap: 6px;
      width: 100%;
      padding: 4px 6px;
      border: none;
      background: transparent;
      border-radius: 6px;
      cursor: pointer;
      text-align: left;
      transition: background 0.12s ease;
      color: var(--text-primary);
      font-size: 9.5px;
    }

    .dropdown-item:hover {
      background: var(--primary-50);
    }

    .dropdown-item.is-selected {
      background: var(--primary-100);
    }

    .dropdown-item.is-selected .team-name {
      color: var(--brand-text);
      font-weight: 600;
    }

    .check-icon {
      margin-left: auto;
      font-weight: 700;
      color: var(--brand-text);
      font-size: 10px;
    }

    .dropdown-empty {
      padding: 16px;
      text-align: center;
      font-size: 0.75rem;
      color: var(--text-muted);
    }
  `]
})
export class TeamPickerComponent implements OnInit, ControlValueAccessor {
  /** Closes on a click anywhere else: capture phase, so a dialog that stops click propagation cannot swallow it. */
  private readonly _outsideClick = (() => { const fn = (e: MouseEvent) => (this as any).onClickOutside(e); document.addEventListener('click', fn, true); __inject(__DestroyRef).onDestroy(() => document.removeEventListener('click', fn, true)); return fn; })();

  private teamApi = inject(TeamApiService);
  private elRef = inject(ElementRef);
  private cdr = inject(ChangeDetectorRef);

  @Input() allowUnassigned: boolean = true;
  @Input() unassignedLabel: string = 'No Team Assigned';
  @Input() disabled: boolean = false;

  @Output() teamChange = new EventEmitter<TeamSummaryDto | null>();

  isOpen: boolean = false;
  searchTerm: string = '';
  teams: TeamSummaryDto[] = [];
  filteredTeams: TeamSummaryDto[] = [];

  selectedTeamId: string | null = null;
  selectedTeam: TeamSummaryDto | null = null;

  private onChange: (val: string | null) => void = () => {};
  private onTouched: () => void = () => {};

  ngOnInit(): void {
    this.loadTeams();
  }

  loadTeams(): void {
    this.teamApi.getActiveTeamSummaries().subscribe({
      next: (res) => {
        this.teams = res.data || [];
        this.filterTeams();
        this.syncSelectedTeam();
        this.cdr.markForCheck();
      },
      error: (err) => {
        console.error('Failed to load teams in team-picker', err);
      }
    });
  }

  filterTeams(): void {
    const term = (this.searchTerm || '').trim().toLowerCase();
    if (!term) {
      this.filteredTeams = [...this.teams];
    } else {
      this.filteredTeams = this.teams.filter((t) =>
        t.name.toLowerCase().includes(term)
      );
    }
    this.cdr.markForCheck();
  }

  toggleDropdown(): void {
    if (this.disabled) return;
    this.isOpen = !this.isOpen;
    if (this.isOpen) {
      this.searchTerm = '';
      this.filterTeams();
    }
    this.cdr.markForCheck();
  }

  selectTeam(team: TeamSummaryDto | null): void {
    this.selectedTeam = team;
    this.selectedTeamId = team ? team.id : null;
    this.isOpen = false;
    this.onChange(this.selectedTeamId);
    this.onTouched();
    this.teamChange.emit(team);
    this.cdr.markForCheck();
  }

  private syncSelectedTeam(): void {
    if (this.selectedTeamId && this.teams.length > 0) {
      const match = this.teams.find((t) => t.id === this.selectedTeamId);
      if (match) {
        this.selectedTeam = match;
      }
    } else if (!this.selectedTeamId) {
      this.selectedTeam = null;
    }
  }

  writeValue(value: any): void {
    this.selectedTeamId = value || null;
    this.syncSelectedTeam();
    this.cdr.markForCheck();
  }

  registerOnChange(fn: any): void {
    this.onChange = fn;
  }

  registerOnTouched(fn: any): void {
    this.onTouched = fn;
  }

  setDisabledState(isDisabled: boolean): void {
    this.disabled = isDisabled;
    this.cdr.markForCheck();
  }

  onClickOutside(event: Event): void {
    if (!this.elRef.nativeElement.contains(event.target)) {
      if (this.isOpen) {
        this.isOpen = false;
        this.cdr.markForCheck();
      }
    }
  }
}
