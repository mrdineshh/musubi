import { Injectable, inject } from '@angular/core';
import { Observable } from 'rxjs';
import { ApiClientService, ApiResponse } from './api-client.service';

export interface UserVisibilityConfig {
  userId: string;
  canSeeCreated: boolean;
  canSeeOwned: boolean;
  canSeeShared: boolean;
  canSeeTeam: boolean;
  canSeeAll: boolean;
  /** true when the target user is ADMIN or SUPER_ADMIN — UI renders in read-only mode */
  isAdminLocked: boolean;
  updatedAt: string | null;
}

export interface UpdateVisibilityRequest {
  canSeeCreated: boolean;
  canSeeOwned: boolean;
  canSeeShared: boolean;
  canSeeTeam: boolean;
  canSeeAll: boolean;
}

@Injectable({ providedIn: 'root' })
export class VisibilityApiService {
  private api = inject(ApiClientService);

  getVisibilityConfig(userId: string): Observable<ApiResponse<UserVisibilityConfig>> {
    return this.api.get<ApiResponse<UserVisibilityConfig>>(
      `/users/${userId}/visibility`
    );
  }

  updateVisibilityConfig(
    userId: string, body: UpdateVisibilityRequest
  ): Observable<ApiResponse<UserVisibilityConfig>> {
    return this.api.put<ApiResponse<UserVisibilityConfig>>(
      `/users/${userId}/visibility`, body
    );
  }
}
