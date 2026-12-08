import { Injectable, signal, computed, inject } from '@angular/core';
import { HttpErrorResponse } from '@angular/common/http';
import { Router, NavigationEnd } from '@angular/router';
import { filter } from 'rxjs/operators';
import {
  AiMessage,
  AiMessageDto,
  AiChatResponseDto,
  AiContext,
  AiConversation,
  AiSuggestedPrompt
} from '../models/ai-assistant.model';
import { AssistantApiService, AssistantStreamError } from '../../../core/services/api/assistant-api.service';

const DEFAULT_PROMPTS: AiSuggestedPrompt[] = [
  { label: 'Summarise my open pipeline by stage', query: 'Summarise my open pipeline by stage with deal count and total value, and show it as a chart.' },
  { label: 'Deals closing in the next 30 days', query: 'Which deals are expected to close in the next 30 days?' },
  { label: 'Contacts created per month', query: 'How many contacts were created each month this year? Show a chart.' },
  { label: 'Upcoming meetings', query: 'Which meetings do I have coming up in the next 7 days?' },
  { label: 'Deals with the most activity', query: 'Which deals have the most logged activity? Show a chart.' },
  { label: 'How do I create a new deal?', query: 'How do I create a new deal?' }
];

const MODULE_PROMPTS: Partial<Record<NonNullable<AiContext['moduleName']>, AiSuggestedPrompt[]>> = {
  deals: [
    { label: 'Chart deal value by stage', query: 'Show total deal value by stage as a chart. Group by currency if more than one is in use.' },
    { label: 'Top 5 deals by amount', query: 'What are my 5 largest open deals by amount?' },
    { label: 'Deals closing this month', query: 'Which deals have a close date this month?' },
    { label: 'Deals by owner', query: 'How many deals does each owner have, and what is the total value?' },
    { label: 'Recent activity on this deal', query: 'Summarise the activities, meetings and email conversations linked to this deal.' },
    { label: 'How do I share a deal?', query: 'How do I share a deal with a teammate?' }
  ],
  companies: [
    { label: 'Companies by industry', query: 'Show the number of companies per industry as a chart.' },
    { label: 'Companies with the most deals', query: 'Which companies have the most deals?' },
    { label: 'New companies per month', query: 'How many companies were created each month this year?' },
    { label: 'How do I create a company?', query: 'How do I create a company?' }
  ],
  contacts: [
    { label: 'Contacts by lifecycle stage', query: 'Show contacts by lifecycle stage as a chart.' },
    { label: 'Leads by status', query: 'How many contacts are in each lead status?' },
    { label: 'Contacts created per month', query: 'How many contacts were created each month this year?' },
    { label: 'How do I create a contact?', query: 'How do I create a contact?' }
  ],
  campaigns: [
    { label: 'How did this campaign perform?', query: 'How did this campaign perform? Give sent, opened, clicked, replied and unsubscribed, and chart the emails.' },
    { label: 'Who clicked a link?', query: 'Who clicked a link in this campaign? These are the people to follow up with first.' },
    { label: 'Who has not opened yet?', query: 'Who received this campaign but has not opened it?' },
    { label: 'Which email did best?', query: 'Which email of this campaign had the best open and click rate?' },
    { label: 'My running campaigns', query: 'Which of my campaigns are running now?' },
    { label: 'How do I design a journey?', query: 'How do I design a campaign journey with branches?' }
  ],
  contracts: [
    { label: 'How is our ARR?', query: 'What is our ARR now, how has it grown over the last 12 months, and what is the trend? Show it as a chart.' },
    { label: 'ARR by product', query: 'Show ARR by product category as a chart and say which products drive it.' },
    { label: 'Renewals coming up', query: 'Which contracts end in the next 60 days, and which customers have said they will not renew?' },
    { label: 'Waiting for approval', query: 'Which orders and NDAs are waiting for approval or signature right now?' },
    { label: 'Biggest customers', query: 'Who are our biggest customers by ARR?' },
    { label: 'About this contract', query: 'Summarise this contract: value, products, who has signed and what happened so far.' }
  ],
  dashboard: DEFAULT_PROMPTS,
  reports: [
    { label: 'Which report shows deals by owner?', query: 'Which report shows deals by owner, and can you run it?' },
    { label: 'Activities by type (chart)', query: 'Show activities by type as a chart.' },
    { label: 'Emails sent vs received', query: 'Compare sent and received emails.' }
  ],
  admin: [
    { label: 'What does Visibility control?', query: 'What does the Visibility admin page control?' },
    { label: 'How do I add a user?', query: 'How do I add a new user and give them a role?' },
    { label: 'How do I reassign records?', query: 'How do I reassign records from one user to another?' }
  ]
};

@Injectable({
  providedIn: 'root'
})
export class AiAssistantService {
  private api = inject(AssistantApiService);
  private router = inject(Router);

  // Panel state
  readonly isOpen = signal<boolean>(false);
  readonly isThinking = signal<boolean>(false);
  /** Live progress line shown while an answer is being prepared, e.g. "Querying deals…". */
  readonly statusText = signal<string>('');
  readonly showHistory = signal<boolean>(false);

  // Active chat
  readonly messages = signal<AiMessage[]>([]);
  readonly activeConversationId = signal<string | null>(null);
  readonly loadingMessages = signal<boolean>(false);

  // History list
  readonly conversations = signal<AiConversation[]>([]);
  readonly loadingConversations = signal<boolean>(false);

  readonly activeConversation = computed(() =>
    this.conversations().find(c => c.id === this.activeConversationId()) ?? null
  );

  // Current page context
  readonly context = signal<AiContext>({
    currentUrl: '/'
  });

  // Suggested prompts reactive based on context
  readonly suggestedPrompts = computed<AiSuggestedPrompt[]>(() => {
    const module = this.context().moduleName;
    return (module && MODULE_PROMPTS[module]) || DEFAULT_PROMPTS;
  });

  /** Bumped whenever the visible chat changes, so late responses for an abandoned chat are not shown. */
  private epoch = 0;

  constructor() {
    this.router.events.pipe(
      filter(event => event instanceof NavigationEnd)
    ).subscribe((event: any) => {
      this.updateContextFromUrl(event.urlAfterRedirects || event.url);
    });

    this.updateContextFromUrl(this.router.url);
  }

  private updateContextFromUrl(url: string): void {
    const parts = url.split('?')[0].split('/').filter(p => !!p);
    let moduleName: AiContext['moduleName'] = undefined;
    let recordId: string | undefined = undefined;

    const modules: NonNullable<AiContext['moduleName']>[] = ['campaigns', 'contracts', 'deals', 'companies', 'contacts', 'teams'];
    for (const m of modules) {
      if (parts.includes(m)) {
        moduleName = m;
        const next = parts[parts.indexOf(m) + 1];
        // /contracts/orders, /contracts/board ... are sections, not records
        if (next && (m !== 'contracts' || /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(next))) recordId = next;
        break;
      }
    }
    if (!moduleName) {
      if (parts.includes('dashboard') || parts.includes('home')) moduleName = 'dashboard';
      else if (parts.includes('reports')) moduleName = 'reports';
      else if (parts.includes('admin')) moduleName = 'admin';
    }

    this.context.set({
      currentUrl: url,
      moduleName,
      recordId
    });
  }

  // ─── Panel ─────────────────────────────────────────────────────────────────

  togglePanel(): void {
    this.isOpen() ? this.closePanel() : this.openPanel();
  }

  openPanel(): void {
    this.isOpen.set(true);
    this.loadConversations();
  }

  closePanel(): void {
    this.isOpen.set(false);
  }

  // ─── History ───────────────────────────────────────────────────────────────

  loadConversations(): void {
    this.loadingConversations.set(true);
    this.api.listConversations().subscribe({
      next: list => {
        this.conversations.set(list);
        this.loadingConversations.set(false);
      },
      error: () => this.loadingConversations.set(false)
    });
  }

  toggleHistory(): void {
    this.showHistory.update(v => !v);
    if (this.showHistory()) this.loadConversations();
  }

  /** Starts a fresh chat; the previous one stays in history. */
  newConversation(): void {
    this.epoch++;
    this.messages.set([]);
    this.activeConversationId.set(null);
    this.isThinking.set(false);
    this.statusText.set('');
    this.showHistory.set(false);
  }

  openConversation(id: string): void {
    const myEpoch = ++this.epoch;
    this.activeConversationId.set(id);
    this.messages.set([]);
    this.isThinking.set(false);
    this.showHistory.set(false);
    this.loadingMessages.set(true);
    this.api.getMessages(id).subscribe({
      next: dtos => {
        if (myEpoch !== this.epoch) return;
        this.messages.set(dtos.map(d => this.toMessage(d)));
        this.loadingMessages.set(false);
      },
      error: () => {
        if (myEpoch !== this.epoch) return;
        this.loadingMessages.set(false);
        this.messages.set([this.errorMessage('I could not load this conversation. Please try again.')]);
      }
    });
  }

  renameConversation(id: string, title: string): void {
    const trimmed = title.trim();
    if (!trimmed) return;
    this.api.renameConversation(id, trimmed).subscribe({
      next: updated => this.conversations.update(list => list.map(c => (c.id === id ? updated : c)))
    });
  }

  deleteConversation(id: string): void {
    this.api.deleteConversation(id).subscribe({
      next: () => {
        this.conversations.update(list => list.filter(c => c.id !== id));
        if (this.activeConversationId() === id) this.newConversation();
        this.showHistory.set(true);
      }
    });
  }

  // ─── Chat ──────────────────────────────────────────────────────────────────

  sendMessage(text: string): void {
    const trimmed = text.trim();
    if (!trimmed || this.isThinking()) return;

    const myEpoch = this.epoch;
    const userMsg: AiMessage = {
      id: 'user-' + Date.now(),
      sender: 'user',
      text: trimmed,
      timestamp: new Date()
    };

    this.messages.update(list => [...list, userMsg]);
    this.isThinking.set(true);

    const ctx = this.context();
    const pageContext = { currentUrl: ctx.currentUrl, moduleName: ctx.moduleName, recordId: ctx.recordId };
    const conversationId = this.activeConversationId();
    this.statusText.set('Understanding your question…');

    const finish = (res: AiChatResponseDto) => {
      this.upsertConversation(res.conversationId, res.conversationTitle);
      if (myEpoch !== this.epoch) return; // the user moved to another chat meanwhile
      this.activeConversationId.set(res.conversationId);
      this.messages.update(list => [...list, this.toMessage(res.message)]);
      this.isThinking.set(false);
      this.statusText.set('');
    };
    const fail = (err: HttpErrorResponse | AssistantStreamError) => {
      if (myEpoch !== this.epoch) return;
      this.messages.update(list => [...list, this.errorMessage(this.describeError(err))]);
      this.isThinking.set(false);
      this.statusText.set('');
    };

    let sawEvent = false;
    this.api.chatStream(trimmed, conversationId, pageContext).subscribe({
      next: evt => {
        sawEvent = true;
        if (evt.type === 'status') {
          if (myEpoch === this.epoch) this.statusText.set(evt.text);
        } else {
          finish(evt.response);
        }
      },
      error: (err: AssistantStreamError) => {
        // The stream could not even start (blocked by a proxy, offline blip): retry once the classic way.
        if (err.status === 0 && !sawEvent) {
          this.api.chat(trimmed, conversationId, pageContext).subscribe({ next: finish, error: fail });
          return;
        }
        fail(err);
      }
    });
  }

  // ─── Helpers ───────────────────────────────────────────────────────────────

  private upsertConversation(id: string, title: string): void {
    const now = new Date().toISOString();
    this.conversations.update(list => {
      const existing = list.find(c => c.id === id);
      const updated: AiConversation = existing
        ? { ...existing, updatedAt: now }
        : { id, title, createdAt: now, updatedAt: now };
      return [updated, ...list.filter(c => c.id !== id)];
    });
  }

  private toMessage(d: AiMessageDto): AiMessage {
    return {
      id: d.id,
      sender: d.role,
      text: d.content,
      timestamp: d.createdAt,
      cards: d.blocks?.cards,
      metrics: d.blocks?.metrics,
      charts: d.blocks?.charts,
      actions: d.blocks?.actions,
      sources: d.blocks?.sources
    };
  }

  private errorMessage(text: string): AiMessage {
    return { id: 'err-' + Date.now(), sender: 'assistant', text, timestamp: new Date(), isError: true };
  }

  private describeError(err: HttpErrorResponse | AssistantStreamError): string {
    if (err.status === 0) return 'I could not reach the server. Check your connection and try again.';
    const backendMessage = err.error?.error?.message;
    if (err.status === 401) return 'Your session has expired. Please sign in again.';
    if (err.status === 429) return backendMessage || "You're sending messages too quickly. Please wait a moment and try again.";
    if (err.status === 502 || err.status === 503) {
      return backendMessage || 'The AI service is unavailable right now. Please try again in a moment.';
    }
    return backendMessage || 'Something went wrong while answering. Please try again.';
  }
}
