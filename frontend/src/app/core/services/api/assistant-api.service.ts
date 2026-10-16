import { Injectable, inject } from '@angular/core';
import { Observable } from 'rxjs';
import { map } from 'rxjs/operators';
import { ApiClientService, ApiResponse } from './api-client.service';
import { AuthService } from '../../auth/auth.service';
import { environment } from '../../../../environments/environment';
import { AiChatResponseDto, AiConversation, AiMessageDto } from '../../../features/ai-assistant/models/ai-assistant.model';

export interface AssistantPageContext {
  currentUrl?: string;
  moduleName?: string;
  recordId?: string;
}

/** One event of a streamed chat turn. */
export type AssistantStreamEvent =
  | { type: 'status'; text: string }
  | { type: 'result'; response: AiChatResponseDto };

/** Error shape shared with HttpErrorResponse so callers can treat both the same way. */
export interface AssistantStreamError {
  status: number;
  error: { error?: { code?: string; message?: string } } | null;
}

@Injectable({ providedIn: 'root' })
export class AssistantApiService {
  private api = inject(ApiClientService);
  private auth = inject(AuthService);

  chat(message: string, conversationId: string | null, context: AssistantPageContext): Observable<AiChatResponseDto> {
    return this.api
      .post<ApiResponse<AiChatResponseDto>>('/assistant/chat', { conversationId, message, context })
      .pipe(map(r => r.data));
  }

  /**
   * Streams a chat turn as Server-Sent Events: progress `status` lines, then one `result`.
   * Uses fetch (not EventSource) because the request is a POST that must carry the Firebase bearer token.
   * Errors arrive as {status, error} like HttpErrorResponse; unsubscribing aborts the request.
   */
  chatStream(message: string, conversationId: string | null, context: AssistantPageContext): Observable<AssistantStreamEvent> {
    return new Observable<AssistantStreamEvent>(subscriber => {
      const abort = new AbortController();

      (async () => {
        try {
          const token = await this.auth.getIdToken();
          const res = await fetch(`${environment.apiBaseUrl}/assistant/chat/stream`, {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              ...(token ? { Authorization: `Bearer ${token}` } : {})
            },
            body: JSON.stringify({ conversationId, message, context }),
            signal: abort.signal
          });

          if (!res.ok || !res.body) {
            let body: AssistantStreamError['error'] = null;
            try { body = await res.json(); } catch { /* not JSON */ }
            subscriber.error({ status: res.status, error: body } as AssistantStreamError);
            return;
          }

          const reader = res.body.getReader();
          const decoder = new TextDecoder();
          let buffer = '';
          let gotResult = false;

          while (true) {
            const { done, value } = await reader.read();
            if (done) break;
            buffer += decoder.decode(value, { stream: true });

            // SSE events are separated by a blank line
            let sep: number;
            while ((sep = buffer.search(/\r?\n\r?\n/)) >= 0) {
              const raw = buffer.slice(0, sep);
              buffer = buffer.slice(sep).replace(/^\r?\n\r?\n/, '');
              const evt = this.parseEvent(raw);
              if (!evt) continue;

              if (evt.name === 'status') {
                subscriber.next({ type: 'status', text: evt.data?.text ?? '' });
              } else if (evt.name === 'result') {
                gotResult = true;
                subscriber.next({ type: 'result', response: (evt.data as ApiResponse<AiChatResponseDto>).data });
              } else if (evt.name === 'error') {
                subscriber.error({
                  status: 502,
                  error: { error: { code: evt.data?.code, message: evt.data?.message } }
                } as AssistantStreamError);
                return;
              }
            }
          }

          if (!gotResult) {
            // The connection closed without an answer (proxy timeout, server restart, ...).
            subscriber.error({ status: 0, error: null } as AssistantStreamError);
            return;
          }
          subscriber.complete();
        } catch (e) {
          if (!abort.signal.aborted) subscriber.error({ status: 0, error: null } as AssistantStreamError);
        }
      })();

      return () => abort.abort();
    });
  }

  private parseEvent(raw: string): { name: string; data: any } | null {
    let name = 'message';
    const dataLines: string[] = [];
    for (const line of raw.split(/\r?\n/)) {
      if (line.startsWith('event:')) name = line.slice(6).trim();
      else if (line.startsWith('data:')) dataLines.push(line.slice(5).replace(/^ /, ''));
    }
    if (dataLines.length === 0) return null;
    try {
      return { name, data: JSON.parse(dataLines.join('\n')) };
    } catch {
      return null;
    }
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
