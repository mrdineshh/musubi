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
  ChangeDetectionStrategy,
  ViewChild
} from '@angular/core';
import { CommonModule } from '@angular/common';
import { UserAvatarComponent } from '../user-avatar/user-avatar.component';
import { FormsModule, ControlValueAccessor, NG_VALUE_ACCESSOR } from '@angular/forms';
import { UserApiService, UserDto } from '../../../core/services/api/user-api.service';

@Component({
  selector: 'app-owner-picker',
  standalone: true,
  imports: [CommonModule, FormsModule, UserAvatarComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  providers: [
    {
      provide: NG_VALUE_ACCESSOR,
      useExisting: forwardRef(() => OwnerPickerComponent),
      multi: true
    }
  ],
  template: `
    <div class="owner-picker-container" [class.is-open]="isOpen" [class.is-disabled]="disabled">
      <!-- Selected Display / Trigger Button -->
      <button
        #trigger
        type="button"
        class="picker-trigger"
        (click)="toggleDropdown()"
        [disabled]="disabled"
        [attr.aria-expanded]="isOpen"
      >
        <div class="selected-content" *ngIf="selectedUser; else unassignedTpl">
          <crm-user-avatar [name]="selectedUser.name" [email]="selectedUser.email" [userId]="selectedUser.id" [picture]="selectedUser.profilePicture" [size]="17"></crm-user-avatar>
          <div class="user-info">
            <span class="user-name">{{ selectedUser.name }}</span>
            <span class="user-email">{{ selectedUser.email }}</span>
          </div>
        </div>
        <ng-template #unassignedTpl>
          <div class="selected-content unassigned-placeholder">
            <span class="user-avatar unassigned-avatar">
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                <path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2"></path>
                <circle cx="12" cy="7" r="4"></circle>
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
      <div class="picker-dropdown" *ngIf="isOpen"
           [style.top.px]="dropTop" [style.bottom.px]="dropBottom" [style.left.px]="dropLeft" [style.width.px]="dropWidth"
           [style.max-height.px]="dropMax">
        <div class="dropdown-search">
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
            <circle cx="11" cy="11" r="8"></circle><line x1="21" y1="21" x2="16.65" y2="16.65"></line>
          </svg>
          <input
            type="text"
            class="search-input"
            [placeholder]="'Search active users...'"
            [(ngModel)]="searchTerm"
            (ngModelChange)="filterUsers()"
            (click)="$event.stopPropagation()"
            autofocus
          />
          <button *ngIf="searchTerm" type="button" class="clear-search-btn" (click)="searchTerm = ''; filterUsers()">✕</button>
        </div>

        <div class="dropdown-list">
          <!-- Unassigned Option -->
          <button
            *ngIf="allowUnassigned"
            type="button"
            class="dropdown-item"
            [class.is-selected]="!selectedUserId"
            (click)="selectUser(null)"
          >
            <span class="user-avatar unassigned-avatar">
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                <path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2"></path>
                <circle cx="12" cy="7" r="4"></circle>
              </svg>
            </span>
            <div class="user-info">
              <span class="user-name">{{ unassignedLabel }}</span>
            </div>
            <span class="check-icon" *ngIf="!selectedUserId">✓</span>
          </button>

          <!-- User Items -->
          <button
            *ngFor="let u of filteredUsers"
            type="button"
            class="dropdown-item"
            [class.is-selected]="selectedUserId === u.id"
            (click)="selectUser(u)"
          >
            <crm-user-avatar [name]="u.name" [email]="u.email" [userId]="u.id" [picture]="u.profilePicture" [size]="17"></crm-user-avatar>
            <div class="user-info">
              <span class="user-name">{{ u.name }}</span>
              <span class="user-email">{{ u.email }}</span>
            </div>
            <span class="check-icon" *ngIf="selectedUserId === u.id">✓</span>
          </button>

          <!-- Empty state in dropdown -->
          <div *ngIf="filteredUsers.length === 0" class="dropdown-empty">
            No active users match "{{ searchTerm }}"
          </div>
        </div>
      </div>
    </div>
  `,
  styles: [`
    .owner-picker-container {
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
      transition: border-color var(--transition, 0.15s ease), box-shadow var(--transition, 0.15s ease);
      box-sizing: border-box;
    }

    .picker-trigger:hover:not(:disabled) {
      border-color: var(--border-dark);
    }

    .picker-trigger:focus-visible,
    .is-open .picker-trigger {
      outline: none;
      border-color: var(--primary);
      box-shadow: 0 0 0 2px rgba(10, 14, 35, 0.14);
      background: var(--bg-surface);
    }

    .picker-trigger:disabled {
      opacity: 0.75;
      background: var(--bg-surface-subtle);
      cursor: not-allowed;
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
      color: var(--text-muted);
    }

    .placeholder-text {
      font-size: 9.5px;
      color: var(--text-muted);
    }

    .user-avatar {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      width: 17px;
      height: 17px;
      border-radius: 50%;
      font-size: 7.5px;
      font-weight: 600;
      color: var(--text-on-primary);
      flex-shrink: 0;
      text-transform: uppercase;
    }

    .unassigned-avatar {
      background: var(--border);
      color: var(--text-muted);
    }

    .user-info {
      display: flex;
      flex-direction: column;
      overflow: hidden;
      line-height: 1.2;
    }

    .user-name {
      font-size: 9.5px;
      font-weight: 600;
      color: var(--text-primary);
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
    }

    .user-email {
      font-size: 8.5px;
      color: var(--text-muted);
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
    }

    .chevron-icon {
      color: var(--text-muted);
      transition: transform 0.2s ease;
      flex-shrink: 0;
      margin-left: 5px;
    }

    .chevron-icon.rotated {
      transform: rotate(180deg);
    }

    /* Fixed + measured from the trigger, so a scrolling dialog body can never clip the list. */
    .picker-dropdown {
      position: fixed;
      z-index: 10000;
      box-sizing: border-box;
      animation: pickerIn 0.14s cubic-bezier(0.16, 1, 0.3, 1);
      background: var(--bg-surface);
      border: 1px solid var(--border-dark);
      border-radius: 8px;
      box-shadow: 0 10px 25px -4px rgba(10, 14, 35, 0.14), 0 4px 10px -2px rgba(10, 14, 35, 0.06);
      padding: 5px;
      display: flex;
      flex-direction: column;
      overflow: hidden;
    }
    @keyframes pickerIn { from { opacity: 0; transform: translateY(-4px); } to { opacity: 1; transform: none; } }

    .dropdown-search {
      display: flex;
      align-items: center;
      gap: 5px;
      padding: 5px 9px;
      background: var(--bg-surface-subtle);
      border: 1px solid var(--border);
      border-radius: 6px;
      margin-bottom: 4px;
      color: var(--text-muted);
      transition: border-color var(--transition, 0.15s ease);
    }

    .dropdown-search:focus-within {
      border-color: var(--primary);
      background: var(--bg-surface);
    }

    .dropdown-search .search-input {
      flex: 1;
      background: transparent;
      border: none;
      outline: none;
      color: var(--text-primary);
      font-size: 10.5px;
      font-family: inherit;
    }

    .clear-search-btn {
      background: none;
      border: none;
      color: var(--text-muted);
      cursor: pointer;
      font-size: 9px;
      padding: 0 2px;
    }

    .clear-search-btn:hover {
      color: var(--text-primary);
    }

    .dropdown-list {
      overflow-y: auto;
      flex: 1 1 auto;
      min-height: 0;
      max-height: 200px;
      overscroll-behavior: contain;
      scrollbar-width: thin;
      scrollbar-color: var(--border-dark) transparent;
      display: flex;
      flex-direction: column;
      gap: 2px;
    }

    .dropdown-item {
      display: flex;
      align-items: center;
      gap: 7px;
      width: 100%;
      padding: 5px 7px;
      background: transparent;
      border: none;
      border-radius: 6px;
      cursor: pointer;
      text-align: left;
      transition: background var(--transition, 0.15s ease);
    }

    .dropdown-item:hover {
      background: var(--primary-50);
    }

    .dropdown-item.is-selected {
      background: var(--primary-100);
    }

    .dropdown-item.is-selected .user-name {
      color: var(--brand-text);
    }

    .check-icon {
      margin-left: auto;
      color: var(--brand-text);
      font-size: 10px;
      font-weight: 700;
    }

    .dropdown-empty {
      padding: 16px 8px;
      text-align: center;
      font-size: 11px;
      color: var(--text-muted);
    }
  `]
})
export class OwnerPickerComponent implements OnInit, ControlValueAccessor {
  /** Closes on a click anywhere else: capture phase, so a dialog that stops click propagation cannot swallow it. */
  private readonly _outsideClick = (() => { const fn = (e: MouseEvent) => (this as any).onClickOutside(e); document.addEventListener('click', fn, true); __inject(__DestroyRef).onDestroy(() => document.removeEventListener('click', fn, true)); return fn; })();

  private userApi = inject(UserApiService);
  private elementRef = inject(ElementRef);
  private cdr = inject(ChangeDetectorRef);

  @Input() selectedUserId: string | null = null;
  @Input() allowUnassigned: boolean = true;
  @Input() unassignedLabel: string = 'Unassigned';
  @Input() placeholder: string = 'Select owner...';
  @Input() disabled: boolean = false;

  @ViewChild('trigger') private triggerRef?: ElementRef<HTMLElement>;

  dropTop: number | null = null;
  dropBottom: number | null = null;
  dropLeft = 0;
  dropWidth = 0;
  dropMax = 260;

  @Output() userSelected = new EventEmitter<UserDto | null>();
  @Output() selectedUserIdChange = new EventEmitter<string | null>();

  users: UserDto[] = [];
  filteredUsers: UserDto[] = [];
  selectedUser: UserDto | null = null;
  isOpen = false;
  searchTerm = '';

  private onChange: (val: string | null) => void = () => {};
  private onTouched: () => void = () => {};

  private avatarColors = [
    'var(--avatar-solid-1)', 'var(--avatar-solid-2)', 'var(--avatar-solid-3)', 'var(--avatar-solid-4)', 'var(--avatar-solid-5)', 'var(--avatar-solid-6)', 'var(--avatar-solid-7)', 'var(--avatar-solid-8)'
  ];

  ngOnInit(): void {
    this.loadUsers();
  }

  loadUsers(): void {
    this.userApi.listActive().subscribe({
      next: (res) => {
        this.users = res.data || [];
        this.filteredUsers = this.pickable();
        this.updateSelectedUser();
        this.cdr.markForCheck();
      },
      error: () => {
        this.users = [];
        this.filteredUsers = [];
        this.cdr.markForCheck();
      }
    });
  }

  toggleDropdown(): void {
    if (this.disabled) return;
    this.isOpen = !this.isOpen;
    if (this.isOpen) {
      this.searchTerm = '';
      this.filteredUsers = this.pickable();
      this.place();
    } else {
      this.onTouched();
    }
    this.cdr.markForCheck();
  }

  /** Anchors the list under the trigger (or above it when the space below is short). */
  private place(): void {
    const el = this.triggerRef?.nativeElement;
    if (!el) return;
    const r = el.getBoundingClientRect();
    const gap = 4, margin = 12, want = 260;
    const below = window.innerHeight - r.bottom - margin;
    const above = r.top - margin;
    const flip = below < 200 && above > below;
    this.dropLeft = r.left;
    this.dropWidth = r.width;
    this.dropMax = Math.max(160, Math.min(want, flip ? above : below) - gap);
    this.dropTop = flip ? null : r.bottom + gap;
    this.dropBottom = flip ? window.innerHeight - r.top + gap : null;
  }

  @HostListener('window:resize')
  onResize(): void {
    if (this.isOpen) { this.place(); this.cdr.markForCheck(); }
  }

  filterUsers(): void {
    const term = (this.searchTerm || '').toLowerCase().trim();
    if (!term) {
      this.filteredUsers = this.pickable();
    } else {
      this.filteredUsers = this.pickable().filter(
        (u) =>
          u.name.toLowerCase().includes(term) ||
          u.email.toLowerCase().includes(term)
      );
    }
    this.cdr.markForCheck();
  }

  selectUser(user: UserDto | null): void {
    this.selectedUser = user;
    this.selectedUserId = user ? user.id : null;
    this.isOpen = false;
    this.onChange(this.selectedUserId);
    this.onTouched();
    this.userSelected.emit(user);
    this.selectedUserIdChange.emit(this.selectedUserId);
    this.cdr.markForCheck();
  }

  getInitials(name: string): string {
    if (!name) return '?';
    const parts = name.trim().split(/\s+/);
    if (parts.length >= 2) {
      return (parts[0][0] + parts[1][0]).toUpperCase();
    }
    return name.slice(0, 2).toUpperCase();
  }

  getAvatarBg(name: string): string {
    if (!name) return 'var(--viz-slate)';
    let hash = 0;
    for (let i = 0; i < name.length; i++) {
      hash = name.charCodeAt(i) + ((hash << 5) - hash);
    }
    const idx = Math.abs(hash) % this.avatarColors.length;
    return this.avatarColors[idx];
  }

  /** Who can be chosen. The full list is kept so a current owner who is deactivated still shows by name. */
  private pickable(): UserDto[] {
    return this.users.filter(u => u.active !== false);
  }

  private updateSelectedUser(): void {
    if (this.selectedUserId && this.users.length > 0) {
      this.selectedUser = this.users.find((u) => u.id === this.selectedUserId) || null;
    } else {
      this.selectedUser = null;
    }
    this.cdr.markForCheck();
  }

  onClickOutside(event: MouseEvent): void {
    if (!this.elementRef.nativeElement.contains(event.target)) {
      if (this.isOpen) {
        this.isOpen = false;
        this.onTouched();
        this.cdr.markForCheck();
      }
    }
  }

  // ControlValueAccessor implementation
  writeValue(val: string | null): void {
    this.selectedUserId = val;
    this.updateSelectedUser();
  }

  registerOnChange(fn: (val: string | null) => void): void {
    this.onChange = fn;
  }

  registerOnTouched(fn: () => void): void {
    this.onTouched = fn;
  }

  setDisabledState(isDisabled: boolean): void {
    this.disabled = isDisabled;
    this.cdr.markForCheck();
  }
}
