import { Injectable, inject } from '@angular/core';
import { Observable } from 'rxjs';
import { ApiClientService, ApiResponse, PagedApiResponse } from './api-client.service';

export type BugStatus = 'OPEN' | 'COMPLETED';

export interface Bug {
  id: string;
  description: string;
  pageUrl: string | null;
  status: BugStatus;
  reporterId: string | null;
  reporterName: string | null;
  reporterEmail: string | null;
  hasScreenshot: boolean;
  userAgent: string | null;
  createdAt: string;
  resolvedByName: string | null;
  resolvedAt: string | null;
  resolutionNote: string | null;
}

export interface BugSummary {
  open: number;
  completed: number;
  total: number;
}

export interface BugReportRequest {
  description: string;
  pageUrl?: string | null;
  /** Optional image as a data URL (data:image/png;base64,...). */
  screenshot?: string | null;
}

export interface BugFilter {
  page?: number;
  size?: number;
  status?: BugStatus | '';
  search?: string;
}

@Injectable({ providedIn: 'root' })
export class BugApiService {
  private api = inject(ApiClientService);
  private readonly base = '/bugs';

  /** Open to every signed-in user. */
  report(req: BugReportRequest): Observable<ApiResponse<Bug>> {
    return this.api.post<ApiResponse<Bug>>(this.base, req);
  }

  list(filter: BugFilter = {}): Observable<PagedApiResponse<Bug>> {
    return this.api.get<PagedApiResponse<Bug>>(this.base, {
      page: filter.page ?? 0,
      size: filter.size ?? 20,
      status: filter.status || undefined,
      search: filter.search?.trim() || undefined
    });
  }

  summary(): Observable<ApiResponse<BugSummary>> {
    return this.api.get<ApiResponse<BugSummary>>(`${this.base}/summary`);
  }

  screenshot(id: string): Observable<Blob> {
    return this.api.getBlob(`${this.base}/${id}/screenshot`);
  }

  setStatus(id: string, status: BugStatus, note?: string): Observable<ApiResponse<Bug>> {
    return this.api.put<ApiResponse<Bug>>(`${this.base}/${id}/status`, { status, note: note?.trim() || null });
  }

  delete(id: string): Observable<void> {
    return this.api.delete<void>(`${this.base}/${id}`);
  }
}
