import { Injectable, inject } from '@angular/core';
import { Observable } from 'rxjs';
import { ApiClientService, ApiResponse } from './api-client.service';
import { RoleDto, PermissionDto } from './user-api.service';

export interface UserPermissionResponse {
  id: string;
  userId: string;
  permissionId: string;
  permissionName: string;
  module: string;
  description: string;
  granted: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface EffectivePermissionsResponse {
  userId: string;
  roleName: string;
  effectivePermissions: string[];
  rolePermissions: string[];
  userOverrides: UserPermissionResponse[];
}

export interface UserPermissionOverrideRequest {
  permissionId: string;
  granted: boolean;
}

export interface UpdateRolePermissionsRequest {
  permissionIds: string[];
}

@Injectable({ providedIn: 'root' })
export class AdminPermissionsApiService {
  private api = inject(ApiClientService);

  /** List all catalog permissions */
  getAllPermissions(): Observable<ApiResponse<PermissionDto[]>> {
    return this.api.get<ApiResponse<PermissionDto[]>>('/admin/permissions');
  }

  /** List all roles with their assigned permissions */
  getAllRoles(): Observable<ApiResponse<RoleDto[]>> {
    return this.api.get<ApiResponse<RoleDto[]>>('/admin/roles');
  }

  /** Get single role by ID */
  getRoleById(roleId: string): Observable<ApiResponse<RoleDto>> {
    return this.api.get<ApiResponse<RoleDto>>(`/admin/roles/${roleId}/permissions`);
  }

  /** Update role permissions */
  updateRolePermissions(roleId: string, permissionIds: string[]): Observable<ApiResponse<RoleDto>> {
    return this.api.put<ApiResponse<RoleDto>>(`/admin/roles/${roleId}/permissions`, { permissionIds });
  }

  /** Get user's effective permissions and explicit overrides */
  getUserEffectivePermissions(userId: string): Observable<ApiResponse<EffectivePermissionsResponse>> {
    return this.api.get<ApiResponse<EffectivePermissionsResponse>>(`/admin/users/${userId}/permissions`);
  }

  /** Set user explicit permission override (Grant or Deny) */
  setUserPermissionOverride(userId: string, req: UserPermissionOverrideRequest): Observable<ApiResponse<UserPermissionResponse>> {
    return this.api.post<ApiResponse<UserPermissionResponse>>(`/admin/users/${userId}/permissions`, req);
  }

  /** Remove user explicit permission override (revert to role inheritance) */
  removeUserPermissionOverride(userId: string, permissionId: string): Observable<ApiResponse<void>> {
    return this.api.delete<ApiResponse<void>>(`/admin/users/${userId}/permissions/${permissionId}`);
  }
}
