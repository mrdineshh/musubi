import { Component, Input, Output, EventEmitter, OnInit, OnChanges, SimpleChanges, inject, ChangeDetectorRef, ChangeDetectionStrategy } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { TeamApiService, TeamDetailDto } from '../../core/services/api/team-api.service';
import { UserApiService, UserAdminDto, UserDto } from '../../core/services/api/user-api.service';
import { ToastService } from '../../core/services/toast.service';
import { RbacService } from '../../core/auth/rbac.service';

@Component({
  selector: 'app-team-form-modal',
  standalone: true,
  imports: [CommonModule, FormsModule],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="modal-backdrop" *ngIf="isOpen" (click)="onBackdropClick($event)">
      <div class="modal-dialog" (click)="$event.stopPropagation()">
        <div class="modal-header">
          <div class="header-left">
            <div class="type-badge-icon">
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"></path><circle cx="9" cy="7" r="4"></circle><path d="M23 21v-2a4 4 0 0 0-3-3.87"></path><path d="M16 3.13a4 4 0 0 1 0 7.75"></path></svg>
            </div>
            <div class="header-text-block">
              <h2 class="modal-title">{{ isEditMode ? 'Edit Team' : 'Create Team' }}</h2>
              <div class="modal-subtitle">{{ isEditMode ? 'Update team information, scope, and management' : 'Configure team name, scope, and leadership' }}</div>
            </div>
          </div>
          <button type="button" class="btn-close" (click)="closeModal()" title="Close">×</button>
        </div>

        <form (ngSubmit)="submitForm()" #form="ngForm">
          <div class="modal-body">
            <!-- Team Name -->
            <div class="form-group">
              <label class="form-label" for="team-name">Team Name <span class="required">*</span></label>
              <input
                id="team-name"
                name="name"
                type="text"
                class="form-control"
                placeholder="e.g. Enterprise Sales Team"
                [(ngModel)]="name"
                required
                maxlength="150"
                #nameModel="ngModel"
              />
              <div class="field-error" *ngIf="nameModel.invalid && (nameModel.dirty || nameModel.touched)">
                Team name is required.
              </div>
            </div>

            <!-- Team Description -->
            <div class="form-group">
              <label class="form-label" for="team-desc">Description</label>
              <textarea
                id="team-desc"
                name="description"
                class="form-control"
                rows="3"
                placeholder="Describe the team's scope, region, or purpose..."
                [(ngModel)]="description"
              ></textarea>
            </div>

            <!-- Team Manager Selection (Create Mode OR Edit Mode if authorized) -->
            <div class="form-group" *ngIf="!isEditMode">
              <label class="form-label" for="team-manager">Team Manager <span class="required">*</span></label>
              <select
                id="team-manager"
                name="managerUserId"
                class="form-control"
                [(ngModel)]="managerUserId"
                required
                #managerModel="ngModel"
                [disabled]="eligibleManagers.length === 0"
              >
                <option value="" disabled selected>
                  {{ eligibleManagers.length > 0 ? 'Select a Sales Manager...' : (isLoadingUsers ? 'Loading Sales Managers...' : 'No Sales Managers available') }}
                </option>
                <option *ngFor="let u of eligibleManagers" [value]="u.id">
                  {{ u.name }} ({{ u.email }})
                </option>
              </select>
              <div class="field-error" *ngIf="managerModel.invalid && (managerModel.dirty || managerModel.touched)">
                A Sales Manager must be assigned to the team.
              </div>
              <small class="form-hint" *ngIf="eligibleManagers.length === 0 && !isLoadingUsers" style="color: var(--danger);">
                No active users with the Sales Manager role found. Please assign the Sales Manager role to a user in Admin &gt; Users first.
              </small>
            </div>

            <!-- Change Manager (Edit Mode) -->
            <div class="form-group" *ngIf="isEditMode && rbac.can('team.assign_manager')">
              <label class="form-label" for="edit-team-manager">Reassign Manager</label>
              <select
                id="edit-team-manager"
                name="editManagerUserId"
                class="form-control"
                [(ngModel)]="managerUserId"
                [disabled]="eligibleManagers.length === 0"
              >
                <option value="" disabled>Select a Sales Manager...</option>
                <option *ngFor="let u of eligibleManagers" [value]="u.id">
                  {{ u.name }} ({{ u.email }})
                </option>
              </select>
              <small class="form-hint">
                Current manager: {{ team?.manager?.name }} ({{ team?.manager?.email }}). The previous manager will retain ordinary membership.
              </small>
            </div>

            <!-- General Error Message -->
            <div class="alert alert-danger" *ngIf="errorMessage">
              {{ errorMessage }}
            </div>
          </div>

          <div class="modal-footer">
            <button type="button" class="btn btn-secondary" (click)="closeModal()" [disabled]="isSubmitting">Cancel</button>
            <button
              type="submit"
              class="btn btn-primary"
              [disabled]="form.invalid || isSubmitting || (!isEditMode && !managerUserId)"
            >
              <span class="spinner-sm" *ngIf="isSubmitting"></span>
              {{ isSubmitting ? 'Saving...' : (isEditMode ? 'Update Team' : 'Create Team') }}
            </button>
          </div>
        </form>
      </div>
    </div>
  `,
  styles: [`
    .modal-backdrop {
      position: fixed;
      top: 0;
      left: 0;
      width: 100vw;
      height: 100vh;
      background: var(--bg-overlay);
      backdrop-filter: blur(4px);
      display: flex;
      align-items: center;
      justify-content: center;
      z-index: 1000;
      animation: fadeIn 0.15s ease-out;
    }

    @keyframes fadeIn {
      from { opacity: 0; }
      to { opacity: 1; }
    }

    .modal-dialog {
      background: var(--bg-surface);
      border-radius: var(--radius-md, 6px);
      box-shadow: 0 20px 48px -12px rgba(10, 14, 35, 0.16), 0 0 1px 1px rgba(10, 14, 35, 0.05);
      border: 1px solid var(--border);
      width: 100%;
      max-width: 440px;
      overflow: hidden;
      display: flex;
      flex-direction: column;
    }

    .modal-header {
      padding: 10px 14px;
      border-bottom: 1px solid var(--border-light);
      display: flex;
      align-items: center;
      justify-content: space-between;
      background: var(--bg-surface-subtle);
    }

    .header-left {
      display: flex;
      align-items: center;
      gap: 10px;
      min-width: 0;
    }

    .type-badge-icon {
      width: 30px;
      height: 30px;
      border-radius: var(--radius-sm, 4px);
      background: var(--border);
      color: var(--text-heading);
      border: 1px solid var(--border-dark);
      display: flex;
      align-items: center;
      justify-content: center;
      flex-shrink: 0;
    }

    .header-text-block {
      display: flex;
      flex-direction: column;
      gap: 1px;
    }

    .modal-title {
      font-size: 13px;
      font-weight: 700;
      margin: 0;
      color: var(--text-primary);
      letter-spacing: -0.01em;
    }

    .modal-subtitle {
      font-size: 9.5px;
      color: var(--text-muted);
    }

    .btn-close {
      width: 24px;
      height: 24px;
      border-radius: var(--radius-sm, 4px);
      border: none;
      background: transparent;
      color: var(--text-muted);
      display: flex;
      align-items: center;
      justify-content: center;
      cursor: pointer;
      font-size: 15px;
      transition: all 0.15s ease;
      line-height: 1;
    }

    .btn-close:hover {
      background: var(--primary-50);
      color: var(--text-primary);
    }

    .modal-body {
      padding: 14px 16px;
      display: flex;
      flex-direction: column;
      gap: 10px;
      max-height: 70vh;
      overflow-y: auto;
    }

    .form-group {
      display: flex;
      flex-direction: column;
      gap: 3px;
    }

    .form-label {
      font-size: 10px;
      font-weight: 600;
      color: var(--text-primary);
    }

    .required {
      color: var(--danger);
    }

    .form-control {
      width: 100%;
      height: 28px;
      padding: 0 9px;
      border: 1px solid var(--border-dark);
      border-radius: 8px;
      font-size: 10.5px;
      background: var(--bg-surface);
      color: var(--text-primary);
      box-sizing: border-box;
      outline: none;
      transition: border-color var(--transition, 0.15s ease), box-shadow var(--transition, 0.15s ease);
    }

    .form-control:hover:not(:disabled) {
      border-color: var(--border-dark);
    }

    select.form-control {
      appearance: none;
      -webkit-appearance: none;
      background-image: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='12' height='12' viewBox='0 0 24 24' fill='none' stroke='%23334155' stroke-width='2.2' stroke-linecap='round' stroke-linejoin='round'%3E%3Cpolyline points='6 9 12 15 18 9'%3E%3C/polyline%3E%3C/svg%3E");
      background-repeat: no-repeat;
      background-position: right 8px center;
      padding-right: 24px;
      cursor: pointer;
    }

    select.form-control:hover:not(:disabled) {
      background-image: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='12' height='12' viewBox='0 0 24 24' fill='none' stroke='%230f172a' stroke-width='2.4' stroke-linecap='round' stroke-linejoin='round'%3E%3Cpolyline points='6 9 12 15 18 9'%3E%3C/polyline%3E%3C/svg%3E");
    }

    textarea.form-control {
      height: auto;
      min-height: 56px;
      padding: 6px 9px;
      resize: vertical;
      line-height: 1.45;
    }

    .form-control:focus {
      border-color: var(--primary);
      box-shadow: 0 0 0 2px rgba(10, 14, 35, 0.14);
    }

    .field-error {
      font-size: 9.5px;
      color: var(--danger);
      margin-top: 2px;
    }

    .form-hint {
      font-size: 9px;
      color: var(--text-muted);
      line-height: 1.3;
    }

    .alert {
      padding: 6px 10px;
      border-radius: var(--radius-sm, 4px);
      font-size: 10px;
    }

    .alert-danger {
      background: var(--danger-light);
      border: 1px solid var(--danger-border);
      color: var(--danger-hover);
    }

    .modal-footer {
      padding: 10px 16px;
      border-top: 1px solid var(--border-light);
      background: var(--bg-surface-subtle);
      display: flex;
      align-items: center;
      justify-content: flex-end;
      gap: 8px;
    }

    .spinner-sm {
      width: 12px;
      height: 12px;
      border: 2px solid rgba(255, 255, 255, 0.3);
      border-top-color: var(--bg-surface);
      border-radius: 50%;
      animation: spin 0.6s linear infinite;
    }

    @keyframes spin {
      to { transform: rotate(360deg); }
    }
  `]
})
export class TeamFormModalComponent implements OnInit, OnChanges {
  private teamApi = inject(TeamApiService);
  private userApi = inject(UserApiService);
  private toast = inject(ToastService);
  public rbac = inject(RbacService);
  private cdr = inject(ChangeDetectorRef);

  @Input() isOpen: boolean = false;
  @Input() team: TeamDetailDto | null = null;
  @Input() mode: 'create' | 'edit' = 'create';

  @Output() close = new EventEmitter<void>();
  @Output() saved = new EventEmitter<TeamDetailDto>();

  name: string = '';
  description: string = '';
  managerUserId: string = '';
  errorMessage: string = '';
  isSubmitting: boolean = false;
  isLoadingUsers: boolean = false;

  eligibleManagers: { id: string; name: string; email: string }[] = [];

  get isEditMode(): boolean {
    return this.mode === 'edit' && !!this.team;
  }

  ngOnInit(): void {
    this.loadEligibleManagers();
  }

  ngOnChanges(changes: SimpleChanges): void {
    if (changes['isOpen'] && this.isOpen) {
      this.resetForm();
      this.loadEligibleManagers();
    }
  }

  resetForm(): void {
    this.errorMessage = '';
    if (this.isEditMode && this.team) {
      this.name = this.team.name;
      this.description = this.team.description || '';
      this.managerUserId = this.team.manager ? this.team.manager.id : '';
    } else {
      this.name = '';
      this.description = '';
      this.managerUserId = '';
    }
    this.cdr.markForCheck();
  }

  loadEligibleManagers(): void {
    this.isLoadingUsers = true;
    this.teamApi.getEligibleManagers().subscribe({
      next: (res) => {
        const list = res.data || [];
        if (list.length > 0) {
          this.isLoadingUsers = false;
          this.eligibleManagers = list;
          this.cdr.markForCheck();
        } else {
          this.fallbackLoadManagers();
        }
      },
      error: () => {
        this.fallbackLoadManagers();
      }
    });
  }

  private fallbackLoadManagers(): void {
    this.userApi.adminListUsers().subscribe({
      next: (res) => {
        this.isLoadingUsers = false;
        const allUsers = res.data || [];
        this.eligibleManagers = allUsers
          .filter(u => (
            (u.roleName && u.roleName.toUpperCase() === 'SALES_MANAGER') || 
            (u.roleName && u.roleName.toLowerCase() === 'sales manager')
          ))
          .map(u => ({ id: u.id, name: u.name, email: u.email }));
        this.cdr.markForCheck();
      },
      error: () => {
        this.isLoadingUsers = false;
        this.eligibleManagers = [];
        this.cdr.markForCheck();
      }
    });
  }

  submitForm(): void {
    if (!this.name || !this.name.trim()) return;

    this.isSubmitting = true;
    this.errorMessage = '';

    if (this.isEditMode && this.team) {
      const currentTeam = this.team;
      // 1. Update basic details
      this.teamApi.updateTeam(currentTeam.id, {
        name: this.name.trim(),
        description: this.description.trim() || undefined
      }).subscribe({
        next: (res) => {
          let updatedTeam = res.data;
          // 2. If manager changed and authorized
          if (this.managerUserId && this.managerUserId !== currentTeam.manager?.id && this.rbac.can('team.assign_manager')) {
            this.teamApi.changeManager(currentTeam.id, { managerUserId: this.managerUserId }).subscribe({
              next: (mgrRes) => {
                this.isSubmitting = false;
                this.toast.success('Team and manager updated successfully');
                this.saved.emit(mgrRes.data);
                this.closeModal();
              },
              error: (err) => {
                this.isSubmitting = false;
                this.toast.warning('Team updated, but manager reassignment failed: ' + (err.error?.message || err.message));
                this.saved.emit(updatedTeam);
                this.closeModal();
              }
            });
          } else {
            this.isSubmitting = false;
            this.toast.success('Team updated successfully');
            this.saved.emit(updatedTeam);
            this.closeModal();
          }
        },
        error: (err) => {
          this.isSubmitting = false;
          this.errorMessage = err.error?.error?.message || err.error?.message || 'Failed to update team';
          this.cdr.markForCheck();
        }
      });
    } else {
      // Create team
      if (!this.managerUserId) {
        this.errorMessage = 'Please select a Sales Manager for the team.';
        this.isSubmitting = false;
        return;
      }

      this.teamApi.createTeam({
        name: this.name.trim(),
        description: this.description.trim() || undefined,
        managerUserId: this.managerUserId
      }).subscribe({
        next: (res) => {
          this.isSubmitting = false;
          this.toast.success('Team created successfully');
          this.saved.emit(res.data);
          this.closeModal();
        },
        error: (err) => {
          this.isSubmitting = false;
          this.errorMessage = err.error?.error?.message || err.error?.message || 'Failed to create team';
          this.cdr.markForCheck();
        }
      });
    }
  }

  closeModal(): void {
    this.close.emit();
  }

  onBackdropClick(event: MouseEvent): void {
    if ((event.target as HTMLElement).classList.contains('modal-backdrop')) {
      this.closeModal();
    }
  }
}
