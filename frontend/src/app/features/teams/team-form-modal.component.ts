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
          <h2 class="modal-title">{{ isEditMode ? 'Edit Team' : 'Create New Team' }}</h2>
          <button type="button" class="btn-close" (click)="closeModal()">✕</button>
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
              <small class="form-hint" *ngIf="eligibleManagers.length === 0 && !isLoadingUsers" style="color: #dc2626;">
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
      background: rgba(15, 23, 42, 0.6);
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
      background: var(--bg-surface, #ffffff);
      border-radius: var(--radius-md, 6px);
      box-shadow: 0 20px 25px -5px rgba(0, 0, 0, 0.1), 0 10px 10px -5px rgba(0, 0, 0, 0.04);
      border: 1px solid var(--border, #e2e8f0);
      width: 100%;
      max-width: 420px;
      overflow: hidden;
      display: flex;
      flex-direction: column;
    }

    .modal-header {
      padding: 10px 14px;
      border-bottom: 1px solid var(--border, #e2e8f0);
      display: flex;
      align-items: center;
      justify-content: space-between;
      background: var(--bg-surface, #ffffff);
    }

    .modal-title {
      font-size: 13.5px;
      font-weight: 600;
      margin: 0;
      color: var(--text-primary, #0f172a);
    }

    .btn-close {
      border: none;
      background: transparent;
      color: var(--text-muted, #64748b);
      font-size: 13px;
      cursor: pointer;
      padding: 2px 4px;
      border-radius: 3px;
    }

    .btn-close:hover {
      background: rgba(0, 0, 0, 0.05);
      color: var(--text-primary, #0f172a);
    }

    .modal-body {
      padding: 12px 14px;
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
      font-size: 10.5px;
      font-weight: 600;
      color: var(--text-primary, #0f172a);
    }

    .required {
      color: #ef4444;
    }

    .form-control {
      width: 100%;
      height: 26px;
      padding: 3px 8px;
      border: 1px solid var(--border, #cbd5e1);
      border-radius: 4px;
      font-size: 11px;
      background: var(--bg-surface, #ffffff);
      color: var(--text-primary, #0f172a);
      box-sizing: border-box;
      outline: none;
      transition: border-color 0.15s ease, box-shadow 0.15s ease;
    }

    textarea.form-control {
      height: auto;
      min-height: 55px;
    }

    .form-control:focus {
      border-color: #3b82f6;
      box-shadow: 0 0 0 2px rgba(59, 130, 246, 0.15);
    }

    .field-error {
      font-size: 9.5px;
      color: #ef4444;
      margin-top: 1px;
    }

    .form-hint {
      font-size: 9.5px;
      color: var(--text-muted, #64748b);
      line-height: 1.3;
    }

    .alert {
      padding: 6px 10px;
      border-radius: 4px;
      font-size: 10.5px;
    }

    .alert-danger {
      background: #fef2f2;
      border: 1px solid #fecaca;
      color: #991b1b;
    }

    .modal-footer {
      padding: 8px 14px;
      border-top: 1px solid var(--border, #e2e8f0);
      display: flex;
      align-items: center;
      justify-content: flex-end;
      gap: 6px;
      background: var(--bg-muted, #f8fafc);
    }

    .btn {
      padding: 3px 9px;
      height: 26px;
      border-radius: var(--radius-sm, 4px);
      font-size: 11px;
      font-weight: 500;
      cursor: pointer;
      display: inline-flex;
      align-items: center;
      gap: 5px;
      border: 1px solid transparent;
      transition: background-color 0.15s ease, opacity 0.15s ease;
    }

    .btn:disabled {
      opacity: 0.6;
      cursor: not-allowed;
    }

    .btn-secondary {
      background: #ffffff;
      border-color: #cbd5e1;
      color: #334155;
    }

    .btn-secondary:hover:not(:disabled) {
      background: #f1f5f9;
    }

    .btn-primary {
      background: #2563eb;
      color: #ffffff;
    }

    .btn-primary:hover:not(:disabled) {
      background: #1d4ed8;
    }

    .spinner-sm {
      width: 14px;
      height: 14px;
      border: 2px solid rgba(255, 255, 255, 0.3);
      border-top-color: #ffffff;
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
          .filter(u => u.isActive && (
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
          this.errorMessage = err.error?.message || 'Failed to update team';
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
          this.errorMessage = err.error?.message || 'Failed to create team';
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
