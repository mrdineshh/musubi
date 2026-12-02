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
  /** The pill: Added, Changed, Removed, Opened, Action, Refused, Failed, System or Assistant. */
  kind: string;
  /** Its colour: added, changed, removed, opened or system. */
  tone: string;
  /** Which "what" chip it belongs to: CHANGES, OPENED, ACCESS, REQUESTS or SYSTEM. */
  group: string;
  /** One sentence about what happened, without the person's name. */
  summary: string;
  /** What it was done to, when the record exists. */
  targetType?: string;
  targetName?: string;
  targetRoute?: string;
}

export interface AuditLogSearchParams {
  from?: string;
  to?: string;
  actorId?: string;
  action?: string;
  objectType?: string;
  recordId?: string;
  search?: string;
  /** Comma-separated chips: CHANGES, OPENED, ACCESS, REQUESTS, SYSTEM. Empty means all. */
  kinds?: string;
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
