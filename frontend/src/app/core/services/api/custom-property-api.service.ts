import { Injectable, inject } from '@angular/core';
import { Observable } from 'rxjs';
import { ApiClientService, ApiResponse } from './api-client.service';

export type EntityType = 'COMPANY' | 'CONTACT' | 'DEAL';
export type DataType = 'TEXT' | 'NUMBER' | 'BOOLEAN' | 'DATE' | 'DATETIME' | 'URL' | 'PHONE' | 'ENUM';

export interface CustomPropertyDef {
  id: string;
  entityType: EntityType;
  label: string;
  internalName: string;       // read-only — never editable after creation
  dataType: DataType;
  enumOptions: string[];
  isActive: boolean;
  displayOrder: number;
  description: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface CustomPropertyValue {
  propertyId: string;
  internalName: string;
  label: string;
  dataType: DataType;
  enumOptions: string[];
  displayOrder: number;
  description: string | null;
  value: string | number | boolean | null;
}

export interface CreatePropertyRequest {
  entityType: EntityType;
  label: string;
  dataType: DataType;
  enumOptions?: string[];
  description?: string;
  displayOrder: number;
}

export interface UpdatePropertyRequest {
  label?: string;
  enumOptions?: string[];
  isActive?: boolean;
  description?: string;
  displayOrder?: number;
}

@Injectable({ providedIn: 'root' })
export class CustomPropertyApiService {
  private api = inject(ApiClientService);

  // ─── Admin — Property Definitions ─────────────────────────────────────────

  getDefinitions(entityType?: EntityType): Observable<ApiResponse<CustomPropertyDef[]>> {
    const query = entityType ? { entityType } : {};
    return this.api.get<ApiResponse<CustomPropertyDef[]>>('/admin/properties', query as any);
  }

  createDefinition(req: CreatePropertyRequest): Observable<ApiResponse<CustomPropertyDef>> {
    return this.api.post<ApiResponse<CustomPropertyDef>>('/admin/properties', req);
  }

  updateDefinition(id: string, req: UpdatePropertyRequest): Observable<ApiResponse<CustomPropertyDef>> {
    return this.api.patch<ApiResponse<CustomPropertyDef>>(`/admin/properties/${id}`, req);
  }

  deleteDefinition(id: string): Observable<ApiResponse<void>> {
    return this.api.delete<ApiResponse<void>>(`/admin/properties/${id}`);
  }

  // ─── Entity Values ─────────────────────────────────────────────────────────

  private getEntityPath(entityType: EntityType, entityId: string): string {
    const segment = entityType === 'COMPANY' ? 'companies' : `${entityType.toLowerCase()}s`;
    return `/${segment}/${entityId}/properties`;
  }

  getValues(entityType: EntityType, entityId: string): Observable<ApiResponse<CustomPropertyValue[]>> {
    return this.api.get<ApiResponse<CustomPropertyValue[]>>(this.getEntityPath(entityType, entityId));
  }

  setValues(
    entityType: EntityType,
    entityId: string,
    values: Record<string, unknown>
  ): Observable<ApiResponse<CustomPropertyValue[]>> {
    return this.api.patch<ApiResponse<CustomPropertyValue[]>>(this.getEntityPath(entityType, entityId), { values });
  }
}
