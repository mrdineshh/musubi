import { Injectable, inject } from '@angular/core';
import { Observable } from 'rxjs';
import { map } from 'rxjs/operators';
import { ApiClientService, ApiResponse } from './api-client.service';
import { AiChatResponseDto, AiConversation, AiMessageDto } from '../../../features/ai-assistant/models/ai-assistant.model';

export interface AssistantPageContext {
  currentUrl?: string;
  moduleName?: string;
  recordId?: string;
}

@Injectable({ providedIn: 'root' })
export class AssistantApiService {
  private api = inject(ApiClientService);

  chat(message: string, conversationId: string | null, context: AssistantPageContext): Observable<AiChatResponseDto> {
    return this.api
      .post<ApiResponse<AiChatResponseDto>>('/assistant/chat', { conversationId, message, context })
      .pipe(map(r => r.data));
  }

  listConversations(): Observable<AiConversation[]> {
    return this.api.get<ApiResponse<AiConversation[]>>('/assistant/conversations').pipe(map(r => r.data));
  }

  getMessages(conversationId: string): Observable<AiMessageDto[]> {
    return this.api
      .get<ApiResponse<AiMessageDto[]>>(`/assistant/conversations/${conversationId}/messages`)
      .pipe(map(r => r.data));
  }

  renameConversation(conversationId: string, title: string): Observable<AiConversation> {
    return this.api
      .patch<ApiResponse<AiConversation>>(`/assistant/conversations/${conversationId}`, { title })
      .pipe(map(r => r.data));
  }

  deleteConversation(conversationId: string): Observable<void> {
    return this.api.delete<void>(`/assistant/conversations/${conversationId}`);
  }
}
