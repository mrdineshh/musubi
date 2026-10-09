import { Injectable, signal, computed, inject } from '@angular/core';
import { Router, NavigationEnd } from '@angular/router';
import { filter } from 'rxjs/operators';
import { AiMessage, AiContext, AiSuggestedPrompt } from '../models/ai-assistant.model';
import { AiAssistantMockService } from './ai-assistant-mock.service';

@Injectable({
  providedIn: 'root'
})
export class AiAssistantService {
  private mockEngine = inject(AiAssistantMockService);
  private router = inject(Router);

  // Panel state
  readonly isOpen = signal<boolean>(false);
  readonly isThinking = signal<boolean>(false);

  // Chat message history
  readonly messages = signal<AiMessage[]>([]);

  // Current page context
  readonly context = signal<AiContext>({
    currentUrl: '/'
  });

  // Suggested prompts reactive based on context
  readonly suggestedPrompts = computed<AiSuggestedPrompt[]>(() => {
    return this.mockEngine.getSuggestedPrompts(this.context());
  });

  constructor() {
    this.router.events.pipe(
      filter(event => event instanceof NavigationEnd)
    ).subscribe((event: any) => {
      this.updateContextFromUrl(event.urlAfterRedirects || event.url);
    });

    this.updateContextFromUrl(this.router.url);
  }

  private updateContextFromUrl(url: string): void {
    const parts = url.split('/').filter(p => !!p);
    let moduleName: AiContext['moduleName'] = undefined;
    let recordId: string | undefined = undefined;

    if (parts.includes('campaigns')) {
      moduleName = 'campaigns';
      const idx = parts.indexOf('campaigns');
      if (parts[idx + 1]) recordId = parts[idx + 1];
    } else if (parts.includes('contracts')) {
      moduleName = 'contracts';
      const idx = parts.indexOf('contracts');
      if (parts[idx + 1]) recordId = parts[idx + 1];
    } else if (parts.includes('tickets')) {
      moduleName = 'tickets';
      const idx = parts.indexOf('tickets');
      if (parts[idx + 1]) recordId = parts[idx + 1];
    } else if (parts.includes('deals')) {
      moduleName = 'deals';
      const idx = parts.indexOf('deals');
      if (parts[idx + 1]) recordId = parts[idx + 1];
    } else if (parts.includes('companies')) {
      moduleName = 'companies';
      const idx = parts.indexOf('companies');
      if (parts[idx + 1]) recordId = parts[idx + 1];
    } else if (parts.includes('contacts')) {
      moduleName = 'contacts';
      const idx = parts.indexOf('contacts');
      if (parts[idx + 1]) recordId = parts[idx + 1];
    } else if (parts.includes('dashboard')) {
      moduleName = 'dashboard';
    } else if (parts.includes('reports')) {
      moduleName = 'reports';
    } else if (parts.includes('admin')) {
      moduleName = 'admin';
    }

    this.context.set({
      currentUrl: url,
      moduleName,
      recordId
    });
  }

  togglePanel(): void {
    this.isOpen.update(v => !v);
  }

  openPanel(): void {
    this.isOpen.set(true);
  }

  closePanel(): void {
    this.isOpen.set(false);
  }

  clearConversation(): void {
    this.messages.set([]);
    this.isThinking.set(false);
  }

  sendMessage(text: string): void {
    const trimmed = text.trim();
    if (!trimmed || this.isThinking()) return;

    const userMsg: AiMessage = {
      id: 'user-' + Date.now(),
      sender: 'user',
      text: trimmed,
      timestamp: new Date()
    };

    this.messages.update(list => [...list, userMsg]);
    this.isThinking.set(true);

    this.mockEngine.processQuestion(trimmed, this.context()).subscribe({
      next: res => {
        const assistantMsg: AiMessage = {
          id: 'ai-' + Date.now(),
          sender: 'assistant',
          text: res.text,
          timestamp: new Date(),
          cards: res.cards,
          metrics: res.metrics
        };
        this.messages.update(list => [...list, assistantMsg]);
        this.isThinking.set(false);
      },
      error: () => {
        this.isThinking.set(false);
      }
    });
  }
}
