import { Injectable, inject } from '@angular/core';
import { Observable } from 'rxjs';
import { ApiClientService, ApiResponse, QueryParams } from './api-client.service';

// ─── DTOs ──────────────────────────────────────────────────────────────────

export interface FilterCondition {
  propertyKey: string;
  operator: string;
  value?: string | null;
}

export interface FilterGroup {
  conditions: FilterCondition[];
}

export interface ViewShareEntry {
  id?: string;
  shareType: 'USER' | 'TEAM';
  userId?: string | null;
  userName?: string | null;
  teamId?: string | null;
  teamName?: string | null;
}

export interface SavedViewColumn {
  id?: string;
  propertyKey: string;
  displayOrder: number;
}

export interface SavedView {
  id: string;
  objectType: 'COMPANY' | 'CONTACT' | 'DEAL';
  name: string;
  isSystem: boolean;
  sharingLevel: 'PRIVATE' | 'EVERYONE' | 'TEAM' | 'CUSTOM';
  sortField?: string | null;
  sortDirection?: 'asc' | 'desc';
  filterGroups: {
    id: string;
    groupOrder: number;
    conditions: {
      id: string;
      propertyKey: string;
      operator: string;
      value?: string | null;
      filterOrder: number;
    }[];
  }[];
  columns: string[];
  shares: ViewShareEntry[];
  createdByName?: string | null;
  createdById?: string | null;
  createdAt: string;
  updatedAt: string;
  // User preference fields (present when fetched with prefs)
  isDefault?: boolean | null;
  isPinned?: boolean | null;
  pinOrder?: number | null;
  invalidFilters?: string[];
}

export interface SavedViewCreateRequest {
  objectType: 'COMPANY' | 'CONTACT' | 'DEAL';
  name: string;
  sharingLevel?: 'PRIVATE' | 'EVERYONE' | 'TEAM' | 'CUSTOM';
  columns?: string[];
  filterGroups?: FilterGroup[];
  sortField?: string | null;
  sortDirection?: 'asc' | 'desc';
  shares?: { shareType: 'USER' | 'TEAM'; userId?: string; teamId?: string }[];
}

export interface SavedViewUpdateRequest {
  name?: string;
  sharingLevel?: 'PRIVATE' | 'EVERYONE' | 'TEAM' | 'CUSTOM';
  columns?: string[];
  filterGroups?: FilterGroup[];
  sortField?: string | null;
  sortDirection?: 'asc' | 'desc';
  shares?: { shareType: 'USER' | 'TEAM'; userId?: string; teamId?: string }[];
}

// ─── Service ───────────────────────────────────────────────────────────────

@Injectable({ providedIn: 'root' })
export class SavedViewApiService {
  private api = inject(ApiClientService);

  /** List all views accessible to the current user for a given object type. */
  list(objectType: 'COMPANY' | 'CONTACT' | 'DEAL'): Observable<ApiResponse<SavedView[]>> {
    return this.api.get<ApiResponse<SavedView[]>>('/views', { objectType });
  }

  /** Get the user's pinned tab preferences for a given object type. */
  getPreferences(objectType: 'COMPANY' | 'CONTACT' | 'DEAL'): Observable<ApiResponse<SavedView[]>> {
    return this.api.get<ApiResponse<SavedView[]>>('/views/preferences', { objectType });
  }

  /** Get a single view by id. */
  getById(id: string): Observable<ApiResponse<SavedView>> {
    return this.api.get<ApiResponse<SavedView>>(`/views/${id}`);
  }

  /** Create a new saved view. */
  create(req: SavedViewCreateRequest): Observable<ApiResponse<SavedView>> {
    return this.api.post<ApiResponse<SavedView>>('/views', req);
  }

  /** Update an existing view. */
  update(id: string, req: SavedViewUpdateRequest): Observable<ApiResponse<SavedView>> {
    return this.api.put<ApiResponse<SavedView>>(`/views/${id}`, req);
  }

  /** Delete a view. */
  delete(id: string): Observable<void> {
    return this.api.delete<void>(`/views/${id}`);
  }

  /** Clone a view (creates a private copy). */
  clone(id: string): Observable<ApiResponse<SavedView>> {
    return this.api.post<ApiResponse<SavedView>>(`/views/${id}/clone`, {});
  }

  /** Set a view as the user's default for its object type. */
  setDefault(id: string, objectType: 'COMPANY' | 'CONTACT' | 'DEAL'): Observable<ApiResponse<null>> {
    return this.api.postWithQuery<ApiResponse<null>>(`/views/${id}/default`, {}, { objectType });
  }

  /** Update sharing configuration for a view. */
  updateSharing(
    id: string,
    sharingLevel: 'PRIVATE' | 'EVERYONE' | 'TEAM' | 'CUSTOM',
    shares?: { shareType: 'USER' | 'TEAM'; userId?: string; teamId?: string }[]
  ): Observable<ApiResponse<SavedView>> {
    return this.api.putWithQuery<ApiResponse<SavedView>>(`/views/${id}/sharing`, shares ?? [], { sharingLevel });
  }

  /** Update pin/order preference for a view. */
  updatePreference(
    id: string,
    objectType: 'COMPANY' | 'CONTACT' | 'DEAL',
    isPinned: boolean,
    pinOrder: number
  ): Observable<ApiResponse<null>> {
    return this.api.putWithQuery<ApiResponse<null>>(
      `/views/${id}/preferences`,
      {},
      { objectType, isPinned: isPinned.toString(), pinOrder: pinOrder.toString() }
    );
  }
}
