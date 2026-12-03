import { Injectable, inject } from '@angular/core';
import { Observable } from 'rxjs';
import { ApiClientService, ApiResponse, PagedApiResponse } from './api-client.service';

export type IssueStatus = 'OPEN' | 'RESOLVED' | 'IGNORED';
export type IssueSource = 'SERVER' | 'JOB' | 'GOOGLE' | 'AI' | 'WEB';

export interface SystemIssue {
  id: string;
  source: IssueSource;
  kind: string;
  title: string;
  location: string | null;
  detail: string | null;
  hits: number;
  affectedUsers: number;
  /** 0 low, 1 medium, 2 high, 3 critical */
  severity: number;
  status: IssueStatus;
  reopenedCount: number;
  firstSeen: string;
  lastSeen: string;
  lastRevision: string | null;
  resolvedAt: string | null;
  resolvedByName: string | null;
  /** A few plain sentences written by the assistant on request, or null. */
  explanation: string | null;
  explainedAt: string | null;
}

export interface IssueSummary {
  open: number;
  highOpen: number;
  resolved: number;
  ignored: number;
}

/** Problems the system noticed by itself. Super Admins only. */
@Injectable({ providedIn: 'root' })
export class SystemIssueApiService {
  private api = inject(ApiClientService);
  private readonly base = '/system-issues';

  list(filter: { page: number; size: number; status?: IssueStatus | ''; source?: IssueSource | ''; search?: string }): Observable<PagedApiResponse<SystemIssue>> {
    return this.api.get<PagedApiResponse<SystemIssue>>(this.base, {
      page: filter.page,
      size: filter.size,
      status: filter.status || undefined,
      source: filter.source || undefined,
      search: filter.search?.trim() || undefined
    });
  }

  summary(): Observable<ApiResponse<IssueSummary>> {
    return this.api.get<ApiResponse<IssueSummary>>(`${this.base}/summary`);
  }

  setStatus(id: string, status: IssueStatus): Observable<ApiResponse<SystemIssue>> {
    return this.api.put<ApiResponse<SystemIssue>>(`${this.base}/${id}/status`, { status });
  }

  explain(id: string): Observable<ApiResponse<SystemIssue>> {
    return this.api.post<ApiResponse<SystemIssue>>(`${this.base}/${id}/explain`, {});
  }

  delete(id: string): Observable<void> {
    return this.api.delete<void>(`${this.base}/${id}`);
  }
}
