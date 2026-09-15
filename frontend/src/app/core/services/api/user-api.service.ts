import { Injectable, inject } from '@angular/core';
import { Observable } from 'rxjs';
import { ApiClientService, ApiResponse } from './api-client.service';

export interface UserDto {
  id: string;
  name: string;
  email: string;
}

export interface UserAdminDto {
  id: string;
  name: string;
  email: string;
  profilePicture: string | null;
  roleName: string | null;
  roleId: string | null;
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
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

export interface UpdateUserRoleRequest {
  roleId?: string | null;
  unassignRole?: boolean;
  isActive?: boolean;
}

@Injectable({ providedIn: 'root' })
export class UserApiService {
  private api = inject(ApiClientService);

  /** List all users (for dropdowns in forms) */
  list(): Observable<ApiResponse<UserDto[]>> {
    return this.api.get<ApiResponse<UserDto[]>>('/users');
  }

  // ─── Admin endpoints ─────────────────────────────────────────────────────

  /** Admin: list all users with role info */
  adminListUsers(): Observable<ApiResponse<UserAdminDto[]>> {
    return this.api.get<ApiResponse<UserAdminDto[]>>('/admin/users');
  }

  /** Admin: update a user's role or active status */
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
}
