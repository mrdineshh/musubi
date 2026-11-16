import { Injectable, inject } from '@angular/core';
import { Observable } from 'rxjs';
import { ApiClientService, ApiResponse } from './api-client.service';

export interface TeamSummaryDto {
  id: string;
  name: string;
  isActive: boolean;
}

export interface TeamManagerDto {
  id: string;
  name: string;
  email: string;
  profilePicture?: string | null;
}

export interface TeamMemberDto {
  userId: string;
  name: string;
  email: string;
  profilePicture?: string | null;
  role: string | null;
  isPrimary: boolean;
  joinedAt: string;
  isManager: boolean;
}

export interface TeamDetailDto {
  id: string;
  name: string;
  description: string | null;
  manager: TeamManagerDto;
  isActive: boolean;
  memberCount: number;
  members: TeamMemberDto[];
  createdAt: string;
  updatedAt: string;
}

export interface TeamCreateRequest {
  name: string;
  description?: string;
  managerUserId: string;
}

export interface TeamUpdateRequest {
  name?: string;
  description?: string;
}

export interface TeamManagerChangeRequest {
  managerUserId: string;
}

export interface TeamStatusRequest {
  isActive: boolean;
}

export interface AddTeamMemberRequest {
  userId: string;
}

export interface SetPrimaryTeamRequest {
  teamId: string | null;
}

@Injectable({ providedIn: 'root' })
export class TeamApiService {
  private api = inject(ApiClientService);

  /** List teams visible to the current user */
  getTeams(search?: string, includeInactive: boolean = false): Observable<ApiResponse<TeamDetailDto[]>> {
    const params: Record<string, string> = {};
    if (search && search.trim()) params['search'] = search.trim();
    if (includeInactive) params['includeInactive'] = 'true';
    return this.api.get<ApiResponse<TeamDetailDto[]>>('/teams', Object.keys(params).length > 0 ? params : undefined);
  }

  /** Create a new team */
  createTeam(req: TeamCreateRequest): Observable<ApiResponse<TeamDetailDto>> {
    return this.api.post<ApiResponse<TeamDetailDto>>('/teams', req);
  }

  /** Get full team detail by ID */
  getTeamById(id: string): Observable<ApiResponse<TeamDetailDto>> {
    return this.api.get<ApiResponse<TeamDetailDto>>(`/teams/${id}`);
  }

  /** Update team name and/or description */
  updateTeam(id: string, req: TeamUpdateRequest): Observable<ApiResponse<TeamDetailDto>> {
    return this.api.patch<ApiResponse<TeamDetailDto>>(`/teams/${id}`, req);
  }

  /** Reassign team manager */
  changeManager(id: string, req: TeamManagerChangeRequest): Observable<ApiResponse<TeamDetailDto>> {
    return this.api.patch<ApiResponse<TeamDetailDto>>(`/teams/${id}/manager`, req);
  }

  /** Activate or deactivate team */
  setTeamStatus(id: string, req: TeamStatusRequest): Observable<ApiResponse<TeamDetailDto>> {
    return this.api.patch<ApiResponse<TeamDetailDto>>(`/teams/${id}/status`, req);
  }

  /** Delete a team permanently */
  deleteTeam(id: string): Observable<ApiResponse<void>> {
    return this.api.delete<ApiResponse<void>>(`/teams/${id}`);
  }

  /** Get team member list */
  getTeamMembers(id: string): Observable<ApiResponse<TeamMemberDto[]>> {
    return this.api.get<ApiResponse<TeamMemberDto[]>>(`/teams/${id}/members`);
  }

  /** Add member to team */
  addMember(id: string, req: AddTeamMemberRequest): Observable<ApiResponse<TeamMemberDto>> {
    return this.api.post<ApiResponse<TeamMemberDto>>(`/teams/${id}/members`, req);
  }

  /** Remove member from team */
  removeMember(id: string, userId: string): Observable<ApiResponse<void>> {
    return this.api.delete<ApiResponse<void>>(`/teams/${id}/members/${userId}`);
  }

  /** Get lightweight summaries of active teams (for dropdown pickers) */
  getActiveTeamSummaries(): Observable<ApiResponse<TeamSummaryDto[]>> {
    return this.api.get<ApiResponse<TeamSummaryDto[]>>('/teams/summaries');
  }

  /** Get active users who have the SALES_MANAGER role */
  getEligibleManagers(): Observable<ApiResponse<{ id: string; name: string; email: string }[]>> {
    return this.api.get<ApiResponse<{ id: string; name: string; email: string }[]>>('/teams/eligible-managers');
  }

  /** Get records assigned to a team */
  getTeamRecords(id: string, type: 'COMPANY' | 'CONTACT' | 'DEAL'): Observable<ApiResponse<any[]>> {
    return this.api.get<ApiResponse<any[]>>(`/teams/${id}/records`, { type });
  }

  /** Set or clear a user's primary team */
  setPrimaryTeam(userId: string, req: SetPrimaryTeamRequest): Observable<ApiResponse<void>> {
    return this.api.patch<ApiResponse<void>>(`/users/${userId}/primary-team`, req);
  }
}
