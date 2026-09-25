import { Injectable, inject } from '@angular/core';
import { Observable } from 'rxjs';
import { ApiClientService, ApiResponse } from './api-client.service';

export type ObjectType = 'COMPANY' | 'CONTACT' | 'DEAL' | 'ACTIVITY';

export interface AssociationRef {
  objectType: ObjectType;
  recordId: string;
  associationType?: string;
}

export interface CreateAssociationRequest {
  fromObjectType: ObjectType;
  fromRecordId: string;
  toObjectType: ObjectType;
  toRecordId: string;
  associationType: string;
}

export interface AssociationResponse {
  id: string;
  fromObjectType: ObjectType;
  fromRecordId: string;
  toObjectType: ObjectType;
  toRecordId: string;
  associationType: string;
  createdAt: string;
  targetObjectType?: ObjectType;
  targetRecordId?: string;
  targetDisplayName?: string;
  canView?: boolean;
}

@Injectable({ providedIn: 'root' })
export class AssociationApiService {
  private api = inject(ApiClientService);

  getTypes(): Observable<ApiResponse<string[]>> {
    return this.api.get<ApiResponse<string[]>>('/associations/types');
  }

  getAssociations(objectType: ObjectType, recordId: string): Observable<ApiResponse<AssociationResponse[]>> {
    return this.api.get<ApiResponse<AssociationResponse[]>>(`/associations/${objectType}/${recordId}`);
  }

  create(req: CreateAssociationRequest): Observable<ApiResponse<AssociationResponse>> {
    return this.api.post<ApiResponse<AssociationResponse>>('/associations', req);
  }

  delete(id: string): Observable<ApiResponse<void>> {
    return this.api.delete<ApiResponse<void>>(`/associations/${id}`);
  }
}
