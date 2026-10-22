import { Injectable, inject } from '@angular/core';
import { Observable } from 'rxjs';
import { ApiClientService, ApiResponse } from './api-client.service';
import {
  BuilderMetadata,
  BuilderResult,
  ReportDefinition,
  SavedReport,
  SavedReportRequest
} from '../../../features/reports/builder/report-builder.models';

@Injectable({ providedIn: 'root' })
export class ReportBuilderApiService {
  private api = inject(ApiClientService);
  private readonly base = '/report-builder';

  getMetadata(): Observable<ApiResponse<BuilderMetadata>> {
    return this.api.get<ApiResponse<BuilderMetadata>>(`${this.base}/metadata`);
  }

  getOptions(object: string, field: string): Observable<ApiResponse<string[]>> {
    return this.api.get<ApiResponse<string[]>>(`${this.base}/options`, { object, field });
  }

  run(definition: ReportDefinition): Observable<ApiResponse<BuilderResult>> {
    return this.api.post<ApiResponse<BuilderResult>>(`${this.base}/run`, definition);
  }

  exportToSheets(googleToken: string, definition: ReportDefinition): Observable<ApiResponse<string>> {
    return this.api.postWithHeaders<ApiResponse<string>>(
      `${this.base}/export/google-sheets`,
      definition,
      { 'Google-Access-Token': googleToken }
    );
  }

  listSaved(): Observable<ApiResponse<SavedReport[]>> {
    return this.api.get<ApiResponse<SavedReport[]>>(`${this.base}/saved`);
  }

  createSaved(request: SavedReportRequest): Observable<ApiResponse<SavedReport>> {
    return this.api.post<ApiResponse<SavedReport>>(`${this.base}/saved`, request);
  }

  updateSaved(id: string, request: SavedReportRequest): Observable<ApiResponse<SavedReport>> {
    return this.api.put<ApiResponse<SavedReport>>(`${this.base}/saved/${id}`, request);
  }

  deleteSaved(id: string): Observable<void> {
    return this.api.delete<void>(`${this.base}/saved/${id}`);
  }
}
