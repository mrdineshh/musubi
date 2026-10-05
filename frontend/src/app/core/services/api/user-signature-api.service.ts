import { Injectable, inject } from '@angular/core';
import { Observable } from 'rxjs';
import { ApiClientService, ApiResponse } from './api-client.service';

export interface UserSignatureDto {
  id: string;
  userId: string;
  name: string;
  htmlContent: string;
  isDefault: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface UserSignatureCreateRequest {
  name: string;
  htmlContent: string;
  isDefault?: boolean;
}

export interface UserSignatureUpdateRequest {
  name?: string;
  htmlContent?: string;
  isDefault?: boolean;
}

@Injectable({ providedIn: 'root' })
export class UserSignatureApiService {
  private api = inject(ApiClientService);

  list(): Observable<ApiResponse<UserSignatureDto[]>> {
    return this.api.get<ApiResponse<UserSignatureDto[]>>('/users/me/signatures');
  }

  getDefault(): Observable<ApiResponse<UserSignatureDto | null>> {
    return this.api.get<ApiResponse<UserSignatureDto | null>>('/users/me/signatures/default');
  }

  get(id: string): Observable<ApiResponse<UserSignatureDto>> {
    return this.api.get<ApiResponse<UserSignatureDto>>(`/users/me/signatures/${id}`);
  }

  create(req: UserSignatureCreateRequest): Observable<ApiResponse<UserSignatureDto>> {
    return this.api.post<ApiResponse<UserSignatureDto>>('/users/me/signatures', req);
  }

  update(id: string, req: UserSignatureUpdateRequest): Observable<ApiResponse<UserSignatureDto>> {
    return this.api.put<ApiResponse<UserSignatureDto>>(`/users/me/signatures/${id}`, req);
  }

  setDefault(id: string): Observable<ApiResponse<UserSignatureDto>> {
    return this.api.put<ApiResponse<UserSignatureDto>>(`/users/me/signatures/${id}/default`, {});
  }

  delete(id: string): Observable<ApiResponse<void>> {
    return this.api.delete<ApiResponse<void>>(`/users/me/signatures/${id}`);
  }
}
