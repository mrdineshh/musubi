import { Injectable, inject } from '@angular/core';
import { Observable } from 'rxjs';
import { ApiClientService, ApiResponse } from './api-client.service';

export interface UserDto {
  id: string;
  name: string;
}

@Injectable({ providedIn: 'root' })
export class UserApiService {
  private api = inject(ApiClientService);

  list(): Observable<ApiResponse<UserDto[]>> {
    return this.api.get<ApiResponse<UserDto[]>>('/users');
  }
}
