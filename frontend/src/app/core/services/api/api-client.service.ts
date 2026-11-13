import { Injectable, inject } from '@angular/core';
import { HttpClient, HttpParams } from '@angular/common/http';
import { Observable } from 'rxjs';
import { environment } from '../../../../environments/environment';

export interface ApiResponse<T> {
  data: T;
}

export interface PagedApiResponse<T> {
  data: {
    content: T[];
    totalElements: number;
    totalPages: number;
    size: number;
    number: number;
  };
}

export interface ApiError {
  error: {
    code: string;
    message: string;
    details: { field?: string; message: string }[];
  };
}

export interface QueryParams {
  page?: number;
  size?: number;
  search?: string;
  sort?: string;
  direction?: 'asc' | 'desc';
  [key: string]: string | number | undefined;
}

@Injectable({ providedIn: 'root' })
export class ApiClientService {
  private http = inject(HttpClient);
  private base = environment.apiBaseUrl;

  private buildParams(query?: QueryParams): HttpParams {
    let params = new HttpParams();
    if (!query) return params;
    for (const [key, value] of Object.entries(query)) {
      if (value !== undefined && value !== null && value !== '') {
        params = params.set(key, String(value));
      }
    }
    return params;
  }

  get<T>(path: string, query?: QueryParams): Observable<T> {
    return this.http.get<T>(`${this.base}${path}`, { params: this.buildParams(query) });
  }

  post<T>(path: string, body: unknown): Observable<T> {
    return this.http.post<T>(`${this.base}${path}`, body);
  }

  postWithQuery<T>(path: string, body: unknown, query?: QueryParams): Observable<T> {
    return this.http.post<T>(`${this.base}${path}`, body, { params: this.buildParams(query) });
  }

  postWithHeaders<T>(path: string, body: unknown, headers: Record<string, string>, query?: QueryParams): Observable<T> {
    return this.http.post<T>(`${this.base}${path}`, body, {
      headers,
      params: this.buildParams(query)
    });
  }

  patch<T>(path: string, body: unknown): Observable<T> {
    return this.http.patch<T>(`${this.base}${path}`, body);
  }

  put<T>(path: string, body: unknown): Observable<T> {
    return this.http.put<T>(`${this.base}${path}`, body);
  }

  putWithQuery<T>(path: string, body: unknown, query?: QueryParams): Observable<T> {
    return this.http.put<T>(`${this.base}${path}`, body, { params: this.buildParams(query) });
  }

  delete<T>(path: string): Observable<T> {
    return this.http.delete<T>(`${this.base}${path}`);
  }

  deleteWithHeaders<T>(path: string, headers: Record<string, string>): Observable<T> {
    return this.http.delete<T>(`${this.base}${path}`, { headers });
  }

  postBlob(path: string, body: unknown, query?: QueryParams): Observable<Blob> {
    return this.http.post(`${this.base}${path}`, body, { params: this.buildParams(query), responseType: 'blob' });
  }

  getBlob(path: string, query?: QueryParams): Observable<Blob> {
    return this.http.get(`${this.base}${path}`, {
      params: this.buildParams(query),
      responseType: 'blob',
    });
  }
}
