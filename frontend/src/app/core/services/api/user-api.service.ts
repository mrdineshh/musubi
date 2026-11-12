import { Injectable, inject } from '@angular/core';
import { Observable } from 'rxjs';
import { ApiClientService, ApiResponse } from './api-client.service';
import { TeamSummaryDto } from './team-api.service';

export interface UserDto {
  id: string;
  name: string;
  email: string;
  roleName?: string | null;
}

export interface UserAdminDto {
  id: string;
  name: string;
  email: string;
  profilePicture: string | null;
  phone?: string | null;
  jobRole?: string | null;
  location?: string | null;
  roleName: string | null;
  roleId: string | null;
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
  primaryTeam?: TeamSummaryDto | null;
}

export interface RoleDto {
  id: string;
  name: string;
  description: string;
  permissions: PermissionDto[];
}

export interface PermissionDto {
  id: string;
  name: string;
  description: string;
  module: string;
}

export interface CreateUserRequest {
  email: string;
  name?: string;
  roleId: string;
}

export interface UpdateUserRoleRequest {
  roleId?: string | null;
  unassignRole?: boolean;
  isActive?: boolean;
  name?: string;
  email?: string;
}

export interface UserTeamMembershipDto {
  teamId: string;
  teamName: string;
  teamDescription: string | null;
  isPrimary: boolean;
  isManager: boolean;
  managerName: string | null;
  isTeamActive: boolean;
  joinedAt: string;
}

export interface UserProfileVisibilityDto {
  userId: string;
  canSeeCreated: boolean;
  canSeeOwned: boolean;
  canSeeShared: boolean;
  canSeeTeam: boolean;
  canSeeAll: boolean;
  isAdminLocked: boolean;
}

export interface UserProfileDto {
  id: string;
  name: string;
  email: string;
  profilePicture: string | null;
  phone?: string | null;
  jobRole?: string | null;
  location?: string | null;
  role: string;
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
  teams: UserTeamMembershipDto[];
  visibility: UserProfileVisibilityDto;
  permissions: string[];
}

export interface UpdateUserProfileRequest {
  name: string;
  profilePicture?: string | null;
  phone?: string | null;
  jobRole?: string | null;
  location?: string | null;
}

@Injectable({ providedIn: 'root' })
export class UserApiService {
  private api = inject(ApiClientService);

  /** List all users (for dropdowns in forms) */
  list(activeOnly?: boolean): Observable<ApiResponse<UserDto[]>> {
    const params = activeOnly ? { activeOnly: 'true' } : undefined;
    return this.api.get<ApiResponse<UserDto[]>>('/users', params);
  }

  /** Active users who may own a campaign or send its emails: admins and Marketing */
  listCampaignSenders(): Observable<ApiResponse<UserDto[]>> {
    return this.api.get<ApiResponse<UserDto[]>>('/users/campaign-senders');
  }

  /** Active users who may own a contract: admins and people who can work on contracts, never Marketing */
  listContractOwners(): Observable<ApiResponse<UserDto[]>> {
    return this.api.get<ApiResponse<UserDto[]>>('/users/contract-owners');
  }

  /** List active users only (for owner assignment and user selection) */
  listActive(): Observable<ApiResponse<UserDto[]>> {
    return this.list(true);
  }

  /**
   * List users eligible for ownership assignment, scoped by the current user's role.
   * Backend returns: ADMIN=all users, SALES_MANAGER=their team members, REP/VIEWER=self only.
   */
  listAssignable(): Observable<ApiResponse<UserDto[]>> {
    return this.api.get<ApiResponse<UserDto[]>>('/users/assignable');
  }

  // ─── Profile endpoints ───────────────────────────────────────────────────

  /** Get full profile of current authenticated user */
  getMyProfile(): Observable<ApiResponse<UserProfileDto>> {
    return this.api.get<ApiResponse<UserProfileDto>>('/users/me/profile');
  }

  /** Update current user's profile info (name, profile picture) */
  updateMyProfile(req: UpdateUserProfileRequest): Observable<ApiResponse<UserProfileDto>> {
    return this.api.patch<ApiResponse<UserProfileDto>>('/users/me/profile', req);
  }

  /** Set or clear user's primary team */
  setPrimaryTeam(userId: string, teamId: string | null): Observable<ApiResponse<void>> {
    return this.api.patch<ApiResponse<void>>(`/users/${userId}/primary-team`, { teamId });
  }

  // ─── Admin endpoints ─────────────────────────────────────────────────────

  /** Admin: list all users with role info */
  adminListUsers(): Observable<ApiResponse<UserAdminDto[]>> {
    return this.api.get<ApiResponse<UserAdminDto[]>>('/admin/users');
  }

  /** Admin: create/pre-register a new CRM user */
  adminCreateUser(req: CreateUserRequest): Observable<ApiResponse<UserAdminDto>> {
    return this.api.post<ApiResponse<UserAdminDto>>('/admin/users', req);
  }

  /** Admin: update a user's role, name, email or active status */
  adminUpdateUser(id: string, req: UpdateUserRoleRequest): Observable<ApiResponse<UserAdminDto>> {
    return this.api.patch<ApiResponse<UserAdminDto>>(`/admin/users/${id}`, req);
  }

  /** Admin: list all roles */
  adminListRoles(): Observable<ApiResponse<RoleDto[]>> {
    return this.api.get<ApiResponse<RoleDto[]>>('/admin/roles');
  }

  /** Admin: list all permissions */
  adminListPermissions(): Observable<ApiResponse<PermissionDto[]>> {
    return this.api.get<ApiResponse<PermissionDto[]>>('/admin/permissions');
  }

  /** Admin: update role permissions */
  adminUpdateRolePermissions(roleId: string, permissionIds: string[]): Observable<ApiResponse<RoleDto>> {
    return this.api.put<ApiResponse<RoleDto>>(`/admin/roles/${roleId}/permissions`, { permissionIds });
  }

  /** Admin: permanently delete a user */
  adminDeleteUser(id: string): Observable<ApiResponse<void>> {
    return this.api.delete<ApiResponse<void>>(`/admin/users/${id}`);
  }
}