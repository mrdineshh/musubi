import { Injectable, inject } from '@angular/core';
import { Observable } from 'rxjs';
import { ApiClientService, PagedApiResponse } from './api-client.service';

export interface AuditLogDto {
  id: string;
  actorId?: string;
  actorName?: string;
  actorEmail?: string;
  action: string;
  objectType?: string;
  recordId?: string;
  description: string;
  beforeData?: string;
  afterData?: string;
  metadata?: string;
  ipAddress?: string;
  userAgent?: string;
  createdAt: string;
}

export interface AuditLogSearchParams {
  from?: string;
  to?: string;
  actorId?: string;
  action?: string;
  objectType?: string;
  recordId?: string;
  search?: string;
  page?: number;
  size?: number;
  sort?: string;
  direction?: 'asc' | 'desc';
}

@Injectable({ providedIn: 'root' })
export class AuditLogsApiService {
  private api = inject(ApiClientService);

  /** Search and list audit logs with pagination and filters */
  getAuditLogs(params?: AuditLogSearchParams): Observable<PagedApiResponse<AuditLogDto>> {
    const queryParams: Record<string, string | number | undefined> = { ...params };
    return this.api.get<PagedApiResponse<AuditLogDto>>('/admin/audit-logs', queryParams);
  }
}
