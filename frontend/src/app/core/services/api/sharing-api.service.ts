import { Injectable, inject } from '@angular/core';
import { Observable } from 'rxjs';
import { ApiClientService, ApiResponse } from './api-client.service';

// ─── Response types ───────────────────────────────────────────────────────────

export interface TeamAccessSummary {
  teamId: string;
  teamName: string;
  isActive: boolean;
  canView: boolean;    // always true
  canEdit: boolean;
  canActivity: boolean;
  grantedByName: string | null;
  createdAt: string;
}

export interface UserShareSummary {
  userId: string;
  userName: string;
  userEmail: string;
  shareTitle: string | null;
  canView: boolean;    // always true
  canEdit: boolean;
  canActivity: boolean;
  grantedByName: string | null;
  createdAt: string;
}

export interface SharingInfo {
  teams: TeamAccessSummary[];
  users: UserShareSummary[];
}

// ─── Request types ────────────────────────────────────────────────────────────

/** canView is omitted — always forced to TRUE by the backend. */
export interface AddTeamAccessRequest {
  teamId: string;
  canEdit: boolean;
  canActivity: boolean;
}

export interface UpdateTeamAccessRequest {
  canEdit: boolean;
  canActivity: boolean;
}

export interface AddUserShareRequest {
  userId: string;
  shareTitle?: string | null;
  canEdit: boolean;
  canActivity: boolean;
}

export interface UpdateUserShareRequest {
  shareTitle?: string | null;
  canEdit: boolean;
  canActivity: boolean;
}

// ─── Service ──────────────────────────────────────────────────────────────────

@Injectable({ providedIn: 'root' })
export class SharingApiService {
  private api = inject(ApiClientService);

  /** Fetch all teams and users with access on a given record. */
  getSharing(type: string, recordId: string): Observable<ApiResponse<SharingInfo>> {
    return this.api.get<ApiResponse<SharingInfo>>(
      `/${type}/${recordId}/sharing`
    );
  }

  // ─── Team access ───────────────────────────────────────────────────────────

  addOrUpdateTeamAccess(
    type: string, recordId: string, body: AddTeamAccessRequest
  ): Observable<ApiResponse<TeamAccessSummary>> {
    return this.api.post<ApiResponse<TeamAccessSummary>>(
      `/${type}/${recordId}/sharing/teams`, body
    );
  }

  updateTeamAccess(
    type: string, recordId: string, teamId: string, body: UpdateTeamAccessRequest
  ): Observable<ApiResponse<TeamAccessSummary>> {
    return this.api.patch<ApiResponse<TeamAccessSummary>>(
      `/${type}/${recordId}/sharing/teams/${teamId}`, body
    );
  }

  removeTeamAccess(
    type: string, recordId: string, teamId: string
  ): Observable<void> {
    return this.api.delete<void>(
      `/${type}/${recordId}/sharing/teams/${teamId}`
    );
  }

  // ─── User shares ───────────────────────────────────────────────────────────

  addOrUpdateUserShare(
    type: string, recordId: string, body: AddUserShareRequest
  ): Observable<ApiResponse<UserShareSummary>> {
    return this.api.post<ApiResponse<UserShareSummary>>(
      `/${type}/${recordId}/sharing/users`, body
    );
  }

  updateUserShare(
    type: string, recordId: string, userId: string, body: UpdateUserShareRequest
  ): Observable<ApiResponse<UserShareSummary>> {
    return this.api.patch<ApiResponse<UserShareSummary>>(
      `/${type}/${recordId}/sharing/users/${userId}`, body
    );
  }

  removeUserShare(
    type: string, recordId: string, userId: string
  ): Observable<void> {
    return this.api.delete<void>(
      `/${type}/${recordId}/sharing/users/${userId}`
    );
  }
}
