import { Injectable, inject } from '@angular/core';
import { Observable } from 'rxjs';
import { ApiClientService, ApiResponse } from './api-client.service';

export interface OwnerSummary {
  id: string;
  name: string;
  email: string;
}

export interface RecordOwnerHistoryDto {
  id: string;
  objectType: string;
  recordId: string;
  previousOwnerId?: string;
  previousOwnerName?: string;
  previousOwnerEmail?: string;
  newOwnerId?: string;
  newOwnerName?: string;
  newOwnerEmail?: string;
  changedById: string;
  changedByName?: string;
  changedByEmail?: string;
  changeReason?: string;
  createdAt: string;
}

export interface AssignOwnerRequest {
  ownerId?: string | null;
  changeReason?: string;
}

export interface BulkReassignRequest {
  objectType: string;
  recordIds?: string[];
  currentOwnerId?: string;
  newOwnerId?: string | null;
  changeReason?: string;
  dryRun?: boolean;
}

export interface BulkReassignResponse {
  matchedCount: number;
  updatedCount: number;
  dryRun: boolean;
  affectedRecordSummaries: string[];
  errors: string[];
}

export interface OwnershipTransferRequest {
  targetOwnerId?: string | null;
  changeReason?: string;
  /** Who gets the companies, contacts and deals when they cannot go to the successor (e.g. a Marketing user). */
  recordsOwnerId?: string | null;
}

@Injectable({ providedIn: 'root' })
export class OwnershipApiService {
  private api = inject(ApiClientService);

  // ─── Owner ──────────────────────────────────────────────────────────────────

  getOwner(objectType: string, recordId: string): Observable<ApiResponse<OwnerSummary>> {
    return this.api.get<ApiResponse<OwnerSummary>>(`/${objectType}/${recordId}/owner`);
  }

  assignOwner(objectType: string, recordId: string, req: AssignOwnerRequest): Observable<ApiResponse<OwnerSummary>> {
    return this.api.patch<ApiResponse<OwnerSummary>>(`/${objectType}/${recordId}/owner`, req);
  }

  getHistory(objectType: string, recordId: string): Observable<ApiResponse<RecordOwnerHistoryDto[]>> {
    return this.api.get<ApiResponse<RecordOwnerHistoryDto[]>>(`/${objectType}/${recordId}/ownership-history`);
  }

  // ─── Bulk Reassignment & Offboarding ────────────────────────────────────────

  bulkReassign(req: BulkReassignRequest): Observable<ApiResponse<BulkReassignResponse>> {
    return this.api.post<ApiResponse<BulkReassignResponse>>('/admin/ownership/bulk-reassign', req);
  }

  transferUserOwnership(userId: string, req: OwnershipTransferRequest): Observable<ApiResponse<BulkReassignResponse>> {
    return this.api.post<ApiResponse<BulkReassignResponse>>(`/admin/users/${userId}/ownership-transfer`, req);
  }
}

