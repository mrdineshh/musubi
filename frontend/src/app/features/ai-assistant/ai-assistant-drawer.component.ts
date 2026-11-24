import { Component, inject, signal, computed, ElementRef, ViewChild, AfterViewChecked, HostListener } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { Router, RouterModule } from '@angular/router';
import { AiAssistantService } from './services/ai-assistant.service';
import { AiAction, AiRecordCard } from './models/ai-assistant.model';
import { AiChartComponent } from './ai-chart.component';
import { ConfirmDialogService } from '../../core/services/confirm-dialog.service';
import { renderMarkdown } from './utils/markdown.util';

function escapeForHtml(s: string): string {
  return (s || '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

@Component({
  selector: 'crm-ai-assistant-drawer',
  standalone: true,
  imports: [CommonModule, FormsModule, RouterModule, AiChartComponent],
  template: `
    <!-- ─── FLOATING RIGHT-SIDE ACCESS BUTTON ──────────────────────────────── -->
    <button
      type="button"
      class="ai-trigger-btn"
      [class.active]="aiService.isOpen()"
      [class.dragging]="isDragging()"
      [style.top.px]="topPx()"
      (pointerdown)="onPointerDown($event)"
      (pointermove)="onPointerMove($event)"
      (pointerup)="onPointerUp($event)"
      (pointercancel)="onPointerUp($event)"
      (click)="onTriggerClick()"
      title="Open Musubi Assist · Drag up/down to reposition"
      aria-label="Open Musubi Assist"
      id="ai-assistant-global-trigger-btn">
      <div class="ai-trigger-icon-wrap">
        <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round">
          <path d="M12 2v4M12 18v4M4.93 4.93l2.83 2.83M16.24 16.24l2.83 2.83M2 12h4M18 12h4M4.93 19.07l2.83-2.83M16.24 7.76l2.83-2.83"/>
        </svg>
      </div>
      <span class="ai-trigger-text">Musubi Assist</span>
    </button>

    <!-- ─── BACKDROP (Mobile / Tablet) ────────────────────────────────────── -->
    <div
      *ngIf="aiService.isOpen()"
      class="ai-drawer-backdrop"
      (click)="aiService.closePanel()">
    </div>

    <!-- ─── RIGHT SLIDING AI ASSISTANT PANEL ──────────────────────────────── -->
    <aside
      class="ai-drawer-panel"
      [class.open]="aiService.isOpen()"
      role="dialog"
      aria-label="Musubi Assist"
      id="ai-assistant-sliding-panel">
      
      <!-- Panel Header -->
      <div class="ai-panel-header">
        <div class="ai-header-left">
          <div class="ai-avatar-badge">
            <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round">
              <polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2"></polygon>
            </svg>
          </div>
          <div class="ai-header-titles">
            <div class="ai-title-row">
              <h3 class="ai-main-title">Musubi Assist</h3>
              <span class="ai-beta-pill">AI</span>
            </div>
            <p class="ai-subtitle">
              <span *ngIf="aiService.context().moduleName" class="ai-context-indicator">
                Context: {{ aiService.context().moduleName | titlecase }}
              </span>
              <span *ngIf="!aiService.context().moduleName">Ask anything about your workspace</span>
            </p>
          </div>
        </div>

        <div class="ai-header-actions">
          <button
            type="button"
            class="ai-header-btn"
            [class.btn-on]="aiService.showHistory()"
            (click)="aiService.toggleHistory()"
            title="Chat history"
            aria-label="Chat history">
            <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="9"></circle><polyline points="12 7 12 12 15 14"></polyline></svg>
          </button>
          <button
            type="button"
            class="ai-header-btn"
            (click)="aiService.newConversation()"
            title="New chat"
            aria-label="New chat">
            <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><line x1="12" y1="5" x2="12" y2="19"></line><line x1="5" y1="12" x2="19" y2="12"></line></svg>
          </button>
          <button
            type="button"
            class="ai-header-btn btn-close"
            (click)="aiService.closePanel()"
            title="Close (Esc)"
            aria-label="Close Musubi Assist">
            ✕
          </button>
        </div>
      </div>

      <!-- Messages Stream Area -->
      <div class="ai-panel-body" #scrollContainer>

        <!-- Conversation history list -->
        <div *ngIf="aiService.showHistory()" class="ai-history">
          <div class="ai-history-head">
            <span class="ai-suggestions-label">Chat history</span>
            <button type="button" class="ai-link-btn" (click)="aiService.newConversation()">+ New chat</button>
          </div>
          <div *ngIf="aiService.loadingConversations() && aiService.conversations().length === 0" class="ai-history-empty">Loading…</div>
          <div *ngIf="!aiService.loadingConversations() && aiService.conversations().length === 0" class="ai-history-empty">
            No saved chats yet. Ask something to get started.
          </div>
          <div *ngIf="aiService.conversations().length > 0 && filteredConversations().length === 0" class="ai-history-empty">
            No chats match "{{ historyQuery() }}".
          </div>
          <div
            *ngFor="let c of filteredConversations()"
            class="ai-history-item"
            [class.current]="c.id === aiService.activeConversationId()">
            <ng-container *ngIf="renamingId() !== c.id; else renameForm">
              <button type="button" class="ai-history-open" (click)="aiService.openConversation(c.id)">
                <span class="ai-history-title">{{ c.title }}</span>
                <span class="ai-history-time">{{ c.updatedAt | date:'dd/MM/yyyy HH:mm' }}</span>
              </button>
              <button type="button" class="ai-history-act" title="Rename" (click)="startRename(c.id, c.title)">✎</button>
              <button type="button" class="ai-history-act danger" title="Delete" (click)="confirmDelete(c.id, c.title)">🗑</button>
            </ng-container>
            <ng-template #renameForm>
              <input
                class="ai-rename-input"
                [(ngModel)]="renameDraft"
                (keydown.enter)="commitRename(c.id)"
                (keydown.escape)="renamingId.set(null)"
                maxlength="200" />
              <button type="button" class="ai-history-act" title="Save" (click)="commitRename(c.id)">✓</button>
              <button type="button" class="ai-history-act" title="Cancel" (click)="renamingId.set(null)">✕</button>
            </ng-template>
          </div>
        </div>

        <div *ngIf="!aiService.showHistory() && aiService.loadingMessages()" class="ai-history-empty">Loading conversation…</div>

        <!-- Welcome / Suggested Prompts State (When no messages) -->
        <div *ngIf="!aiService.showHistory() && !aiService.loadingMessages() && aiService.messages().length === 0" class="ai-welcome-state">
          <div class="ai-welcome-hero">
            <div class="ai-hero-icon">
              <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" style="color: var(--brand-text);"><polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2"></polygon></svg>
            </div>
            <h4 class="ai-welcome-title">Hi! How can I help you?</h4>
            <p class="ai-welcome-desc">
              Ask about your deals, companies, contacts and activities. I can analyse data, draw charts, and show you around the CRM.
            </p>
          </div>

          <div class="ai-suggestions-section">
            <span class="ai-suggestions-label">Suggested Questions</span>
            <div class="ai-prompts-grid">
              <button
                *ngFor="let prompt of aiService.suggestedPrompts()"
                type="button"
                class="ai-prompt-pill-btn"
                (click)="sendSuggested(prompt.query)">
                <span class="prompt-sparkle">✦</span>
                <span class="prompt-label-text">{{ prompt.label }}</span>
              </button>
            </div>
          </div>
        </div>

        <!-- Chat Conversation Messages -->
        <div *ngIf="!aiService.showHistory() && aiService.messages().length > 0" class="ai-messages-list">
          <div
            *ngFor="let msg of aiService.messages()"
            class="ai-message-item"
            [class.user-message]="msg.sender === 'user'"
            [class.assistant-message]="msg.sender === 'assistant'"
            [class.error-message]="msg.isError">
            
            <div class="ai-msg-avatar" *ngIf="msg.sender === 'assistant'">
              <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"><polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2"></polygon></svg>
            </div>

            <div class="ai-msg-col">
            <div class="ai-msg-bubble">
              <div class="ai-msg-text" [class.plain]="msg.sender === 'user'" [innerHTML]="formatMessage(msg)"></div>

              <!-- Summary Metrics Cards (if returned) -->
              <div *ngIf="msg.metrics && msg.metrics.length > 0" class="ai-msg-metrics-row">
                <div *ngFor="let m of msg.metrics" class="ai-metric-box">
                  <span class="ai-metric-label">{{ m.label }}</span>
                  <span class="ai-metric-value">{{ m.value }}</span>
                  <span class="ai-metric-sub" *ngIf="m.sub">{{ m.sub }}</span>
                </div>
              </div>

              <!-- Interactive Result Record Cards (if returned) -->
              <div *ngIf="msg.cards && msg.cards.length > 0" class="ai-record-cards-list">
                <div
                  *ngFor="let card of msg.cards"
                  class="ai-result-card"
                  (click)="navigateToCard(card)">
                  <div class="ai-card-type-icon" [ngClass]="getCardTypeClass(card.type)">
                    <svg *ngIf="card.type === 'CAMPAIGN'" width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M22 12h-4l-3 9L9 3l-3 9H2"></path></svg>
                    <svg *ngIf="card.type === 'CONTRACT'" width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="4" y="2" width="16" height="20" rx="2" ry="2"></rect><line x1="9" y1="6" x2="15" y2="6"></line></svg>
                    <svg *ngIf="card.type === 'TICKET'" width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"></path></svg>
                    <svg *ngIf="card.type === 'DEAL'" width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><line x1="12" y1="1" x2="12" y2="23"></line><path d="M17 5H9.5a3.5 3.5 0 0 0 0 7h5a3.5 3.5 0 0 1 0 7H6"></path></svg>
                    <svg *ngIf="card.type === 'COMPANY'" width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M3 21h18"></path><path d="M5 21V5a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2v16"></path></svg>
                    <svg *ngIf="card.type === 'CONTACT'" width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2"></path><circle cx="12" cy="7" r="4"></circle></svg>
                  </div>
                  <div class="ai-card-details">
                    <div class="ai-card-title-row">
                      <span class="ai-card-title">{{ card.title }}</span>
                      <span class="ai-card-badge" [ngClass]="'badge-' + (card.badgeTheme || 'green')" *ngIf="card.badge">
                        {{ card.badge }}
                      </span>
                    </div>
                    <div class="ai-card-subtitle" *ngIf="card.subtitle">{{ card.subtitle }}</div>
                  </div>
                  <svg class="ai-card-arrow" width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="9 18 15 12 9 6"></polyline></svg>
                </div>
              </div>

              <!-- Charts -->
              <div *ngIf="msg.charts && msg.charts.length > 0" class="ai-charts-list">
                <crm-ai-chart *ngFor="let ch of msg.charts" [chart]="ch"></crm-ai-chart>
              </div>

              <!-- Action buttons (navigate) -->
              <div *ngIf="msg.actions && msg.actions.length > 0" class="ai-actions-row">
                <button type="button" class="ai-action-btn" *ngFor="let a of msg.actions" (click)="runAction(a)">
                  {{ a.label }} <span aria-hidden="true">→</span>
                </button>
              </div>

              <!-- Data sources -->
              <div *ngIf="msg.sources && msg.sources.length > 0" class="ai-sources-row">
                <span class="ai-sources-label">Based on</span>
                <span class="ai-source-chip" *ngFor="let s of msg.sources">{{ s.label }}</span>
              </div>

            </div>
            <div class="ai-msg-time">{{ msg.timestamp | date:'shortTime' }}</div>
            </div>
          </div>

          <!-- Thinking / Typing Indicator -->
          <div *ngIf="!aiService.showHistory() && aiService.isThinking()" class="ai-message-item assistant-message thinking-item">
            <div class="ai-msg-avatar">
              <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"><polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2"></polygon></svg>
            </div>
            <div class="ai-msg-bubble thinking-bubble">
              <div class="typing-dots">
                <span class="dot"></span>
                <span class="dot"></span>
                <span class="dot"></span>
              </div>
              <span class="thinking-text">{{ aiService.statusText() || 'Analysing your CRM data…' }}</span>
            </div>
          </div>
        </div>

      </div>

      <!-- Bottom search bar (history view) -->
      <div class="ai-panel-composer" *ngIf="aiService.showHistory()">
        <div class="composer-container">
          <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="var(--text-disabled)" stroke-width="2"><circle cx="11" cy="11" r="8"></circle><line x1="21" y1="21" x2="16.65" y2="16.65"></line></svg>
          <input
            type="text"
            class="ai-composer-input ai-search-input"
            placeholder="Search chats..."
            [ngModel]="historyQuery()"
            (ngModelChange)="historyQuery.set($event)"
            id="ai-assistant-history-search"
            aria-label="Search chats" />
          <button type="button" class="ai-header-btn" *ngIf="historyQuery()" (click)="historyQuery.set('')" title="Clear search">✕</button>
        </div>
      </div>

      <!-- Bottom Fixed Composer -->
      <div class="ai-panel-composer" *ngIf="!aiService.showHistory()">
        <div class="composer-container">
          <textarea
            [(ngModel)]="userInput"
            (keydown)="handleKeyDown($event)"
            placeholder="Ask Musubi Assist..."
            rows="1"
            class="ai-composer-input"
            id="ai-assistant-composer-textarea"
            #composerTextarea
          ></textarea>
          <button
            type="button"
            class="ai-send-btn"
            [disabled]="!userInput.trim() || aiService.isThinking()"
            (click)="submitMessage()"
            title="Send (Enter)"
            aria-label="Send message">
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><line x1="12" y1="19" x2="12" y2="5"></line><polyline points="5 12 12 5 19 12"></polyline></svg>
          </button>
        </div>
        <div class="composer-hint-row">
          <span>Press <strong>Enter</strong> to send · <strong>Shift + Enter</strong> for newline</span>
        </div>
      </div>

    </aside>
  `,
  styles: [`
    /* ─── FLOATING RIGHT-SIDE ACCESS BUTTON ───────────────────────────────── */
    .ai-trigger-btn {
      position: fixed;
      right: 0;
      z-index: 998;
      display: flex;
      flex-direction: column;
      align-items: center;
      gap: 4px;
      padding: 8px 5px 8px 6px;
      background: var(--bg-surface);
      border: 1px solid var(--border-dark);
      border-right: none;
      border-radius: 8px 0 0 8px;
      box-shadow: -2px 2px 8px rgba(0, 0, 0, 0.08);
      cursor: grab;
      touch-action: none;
      color: var(--text-primary);
      transition: background 0.2s cubic-bezier(0.16, 1, 0.3, 1),
                  color 0.2s cubic-bezier(0.16, 1, 0.3, 1),
                  border-color 0.2s cubic-bezier(0.16, 1, 0.3, 1),
                  padding-left 0.2s cubic-bezier(0.16, 1, 0.3, 1),
                  box-shadow 0.2s cubic-bezier(0.16, 1, 0.3, 1);
      user-select: none;
      -webkit-user-select: none;
    }
    .ai-trigger-btn:hover:not(.dragging) {
      background: var(--bg-surface-subtle);
      border-color: var(--primary);
      color: var(--brand-text);
      padding-left: 8px;
    }
    .ai-trigger-btn.dragging {
      cursor: grabbing;
      box-shadow: -4px 4px 16px rgba(0, 0, 0, 0.18);
      transition: none;
      background: var(--bg-surface-subtle);
      border-color: var(--primary);
      color: var(--brand-text);
    }
    .ai-trigger-btn.active {
      background: var(--primary);
      color: var(--text-on-primary);
      border-color: var(--primary);
    }
    .ai-trigger-icon-wrap {
      width: 22px;
      height: 22px;
      border-radius: 6px;
      background: var(--bg-surface-subtle);
      color: var(--brand-text);
      display: flex;
      align-items: center;
      justify-content: center;
      transition: all 0.15s;
    }
    .ai-trigger-btn.active .ai-trigger-icon-wrap {
      background: var(--bg-surface);
      color: var(--brand-text);
    }
    .ai-trigger-text {
      writing-mode: vertical-rl;
      text-orientation: mixed;
      font-size: 9px;
      font-weight: 700;
      letter-spacing: 0.05em;
      text-transform: uppercase;
    }

    /* ─── BACKDROP ────────────────────────────────────────────────────────── */
    .ai-drawer-backdrop {
      position: fixed;
      top: 0;
      left: 0;
      width: 100vw;
      height: 100vh;
      background: var(--bg-overlay);
      backdrop-filter: blur(1px);
      z-index: 1050;
    }

    /* ─── SLIDING DRAWER PANEL ────────────────────────────────────────────── */
    .ai-drawer-panel {
      position: fixed;
      top: 0;
      right: 0;
      width: min(460px, 94vw);
      height: 100vh;
      background: var(--bg-surface);
      border-left: 1px solid var(--border-dark);
      box-shadow: -4px 0 20px rgba(0, 0, 0, 0.1);
      z-index: 1060;
      display: flex;
      flex-direction: column;
      transform: translateX(100%);
      transition: transform 0.28s cubic-bezier(0.16, 1, 0.3, 1);
    }
    .ai-drawer-panel.open {
      transform: translateX(0);
    }

    /* ─── HEADER ──────────────────────────────────────────────────────────── */
    .ai-panel-header {
      padding: 10px 14px;
      background: var(--bg-surface);
      border-bottom: 1px solid var(--border);
      display: flex;
      align-items: center;
      justify-content: space-between;
      flex-shrink: 0;
    }
    .ai-header-left {
      display: flex;
      align-items: center;
      gap: 8px;
    }
    .ai-avatar-badge {
      width: 28px;
      height: 28px;
      border-radius: 8px;
      background: var(--bg-surface-subtle);
      color: var(--brand-text);
      border: 1px solid var(--primary-200);
      display: flex;
      align-items: center;
      justify-content: center;
    }
    .ai-header-titles {
      display: flex;
      flex-direction: column;
    }
    .ai-title-row {
      display: flex;
      align-items: center;
      gap: 6px;
    }
    .ai-main-title {
      font-size: 12.5px;
      font-weight: 700;
      color: var(--text-primary);
      margin: 0;
      line-height: 1.2;
    }
    .ai-beta-pill {
      font-size: 8px;
      font-weight: 700;
      color: var(--brand-text);
      background: var(--primary-50);
      padding: 1px 4px;
      border-radius: 5px;
      text-transform: uppercase;
      letter-spacing: 0.04em;
    }
    .ai-subtitle {
      font-size: 9.5px;
      color: var(--text-muted);
      margin: 1px 0 0 0;
    }
    .ai-context-indicator {
      font-weight: 600;
      color: var(--brand-text);
    }
    .ai-header-actions {
      display: flex;
      align-items: center;
      gap: 4px;
    }
    .ai-header-btn {
      width: 24px;
      height: 24px;
      border-radius: 6px;
      background: transparent;
      border: 1px solid transparent;
      color: var(--text-muted);
      cursor: pointer;
      display: flex;
      align-items: center;
      justify-content: center;
      transition: all 0.15s;
    }
    .ai-header-btn:hover {
      background: var(--bg-surface-subtle);
      color: var(--text-primary);
    }
    .ai-header-btn.btn-close:hover {
      background: var(--danger-light);
      color: var(--danger);
    }

    /* ─── BODY / MESSAGES STREAM ──────────────────────────────────────────── */
    .ai-panel-body {
      flex: 1;
      overflow-y: auto;
      padding: 12px 14px;
      background: var(--bg-surface-subtle);
      display: flex;
      flex-direction: column;
      gap: 10px;
    }

    /* ─── WELCOME STATE ───────────────────────────────────────────────────── */
    .ai-welcome-state {
      display: flex;
      flex-direction: column;
      gap: 16px;
      padding: 12px 4px;
    }
    .ai-welcome-hero {
      text-align: center;
      display: flex;
      flex-direction: column;
      align-items: center;
      gap: 4px;
    }
    .ai-hero-icon {
      width: 44px;
      height: 44px;
      border-radius: 12px;
      background: var(--bg-surface);
      border: 1px solid var(--border);
      box-shadow: 0 2px 6px rgba(0, 0, 0, 0.04);
      display: flex;
      align-items: center;
      justify-content: center;
      margin-bottom: 4px;
    }
    .ai-welcome-title {
      font-size: 13.5px;
      font-weight: 700;
      color: var(--text-primary);
      margin: 0;
    }
    .ai-welcome-desc {
      font-size: 10.5px;
      color: var(--text-muted);
      margin: 0;
      line-height: 1.4;
      max-width: 280px;
    }
    .ai-suggestions-section {
      display: flex;
      flex-direction: column;
      gap: 6px;
    }
    .ai-suggestions-label {
      font-size: 9.5px;
      font-weight: 700;
      text-transform: uppercase;
      letter-spacing: 0.04em;
      color: var(--text-muted);
    }
    .ai-prompts-grid {
      display: flex;
      flex-direction: column;
      gap: 5px;
    }
    .ai-prompt-pill-btn {
      display: flex;
      align-items: center;
      gap: 6px;
      padding: 6px 10px;
      background: var(--bg-surface);
      border: 1px solid var(--border);
      border-radius: 8px;
      font-size: 10.5px;
      color: var(--text-primary);
      text-align: left;
      cursor: pointer;
      transition: all 0.15s;
    }
    .ai-prompt-pill-btn:hover {
      background: var(--bg-surface-subtle);
      border-color: var(--primary-200);
      color: var(--brand-text);
      transform: translateX(2px);
    }
    .prompt-sparkle {
      color: var(--brand-text);
      font-size: 11px;
    }

    /* ─── MESSAGES LIST ───────────────────────────────────────────────────── */
    .ai-messages-list {
      display: flex;
      flex-direction: column;
      gap: 10px;
    }
    .ai-message-item {
      display: flex;
      gap: 6px;
      align-items: flex-start;
      max-width: 90%;
    }
    .ai-message-item.user-message {
      align-self: flex-end;
      flex-direction: row-reverse;
    }
    .ai-message-item.assistant-message {
      align-self: flex-start;
    }
    .ai-msg-avatar {
      width: 20px;
      height: 20px;
      border-radius: 50%;
      background: var(--bg-surface-subtle);
      color: var(--brand-text);
      border: 1px solid var(--primary-200);
      display: flex;
      align-items: center;
      justify-content: center;
      flex-shrink: 0;
      margin-top: 2px;
    }
    .ai-msg-bubble {
      padding: 7px 10px;
      border-radius: 8px;
      font-size: 11px;
      line-height: 1.45;
      display: flex;
      flex-direction: column;
      gap: 6px;
    }
    .user-message .ai-msg-bubble {
      background: var(--primary);
      color: var(--text-on-primary);
      border-radius: 10px 2px 10px 10px;
    }
    .assistant-message .ai-msg-bubble {
      background: var(--bg-surface);
      color: var(--text-primary);
      border: 1px solid var(--border);
      border-radius: 2px 10px 10px 10px;
      box-shadow: 0 1px 3px rgba(0, 0, 0, 0.02);
    }
    .ai-msg-text {
      white-space: pre-line;
      word-break: break-word;
    }
    .user-message .ai-msg-text {
      color: var(--text-on-primary);
    }
    .ai-msg-col { display: flex; flex-direction: column; gap: 3px; min-width: 0; flex: 1 1 auto; }
    .user-message .ai-msg-col { align-items: flex-end; }
    /* The time sits under the bubble, outside it */
    .ai-msg-time {
      font-size: 9.5px;
      color: var(--text-muted);
      padding: 0 6px;
    }
    .user-message .ai-msg-time { text-align: right; }

    /* ─── METRIC BOXES ────────────────────────────────────────────────────── */
    .ai-msg-metrics-row {
      display: grid;
      grid-template-columns: 1fr 1fr;
      gap: 6px;
      margin-top: 2px;
    }
    .ai-metric-box {
      background: var(--bg-surface-subtle);
      border: 1px solid var(--border);
      border-radius: var(--radius-lg, 11px);
      padding: 6px 8px;
      display: flex;
      flex-direction: column;
      gap: 1px;
    }
    .ai-metric-label {
      font-size: 8.5px;
      font-weight: 600;
      color: var(--text-muted);
      text-transform: uppercase;
    }
    .ai-metric-value {
      font-size: 13px;
      font-weight: 700;
      color: var(--brand-text);
    }
    .ai-metric-sub {
      font-size: 8px;
      color: var(--text-muted);
    }

    /* ─── RECORD CARDS ────────────────────────────────────────────────────── */
    .ai-record-cards-list {
      display: flex;
      flex-direction: column;
      gap: 4px;
      margin-top: 2px;
    }
    .ai-result-card {
      display: flex;
      align-items: center;
      gap: 6px;
      padding: 5px 8px;
      background: var(--bg-surface-subtle);
      border: 1px solid var(--border);
      border-radius: var(--radius-lg, 11px);
      cursor: pointer;
      transition: all 0.15s;
    }
    .ai-result-card:hover {
      background: var(--bg-surface-subtle);
      border-color: var(--primary-200);
      transform: translateX(1px);
    }
    .ai-card-type-icon {
      width: 18px;
      height: 18px;
      border-radius: 6px;
      display: flex;
      align-items: center;
      justify-content: center;
      flex-shrink: 0;
    }
    .type-campaign { background: var(--bg-surface-subtle); color: var(--brand-text); }
    .type-contract { background: var(--warning-bg); color: var(--warning); }
    .type-ticket { background: var(--info-bg); color: var(--brand-text); }
    .type-deal { background: var(--bg-surface); color: var(--viz-violet); }
    .type-company { background: var(--bg-surface-subtle); color: var(--brand-text); }
    .type-contact { background: var(--info-bg); color: var(--brand-text); }

    .ai-card-details {
      flex: 1;
      min-width: 0;
    }
    .ai-card-title-row {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 4px;
    }
    .ai-card-title {
      font-size: 10px;
      font-weight: 600;
      color: var(--text-primary);
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
    }
    .ai-result-card:hover .ai-card-title {
      color: var(--brand-text);
    }
    .ai-card-badge {
      font-size: 8px;
      font-weight: 600;
      padding: 0 4px;
      border-radius: 5px;
      flex-shrink: 0;
    }
    .badge-green { background: var(--primary-50); color: var(--brand-text); }
    .badge-amber { background: var(--warning-bg); color: var(--warning); }
    .badge-rose { background: var(--danger-light); color: var(--danger); }
    .badge-blue { background: var(--info-bg); color: var(--brand-text); }
    .badge-gray { background: var(--bg-surface-subtle); color: var(--text-secondary); }

    .ai-card-subtitle {
      font-size: 8.5px;
      color: var(--text-muted);
      margin-top: 1px;
    }
    .ai-card-arrow {
      color: var(--text-muted);
      flex-shrink: 0;
    }
    .ai-result-card:hover .ai-card-arrow {
      color: var(--brand-text);
    }

    /* ─── THINKING / TYPING STATE ─────────────────────────────────────────── */
    .thinking-bubble {
      display: flex;
      align-items: center;
      gap: 8px;
      padding: 8px 12px;
    }
    .typing-dots {
      display: flex;
      align-items: center;
      gap: 3px;
    }
    .dot {
      width: 4px;
      height: 4px;
      border-radius: 50%;
      background: var(--primary);
      animation: pulseDot 1.2s infinite ease-in-out;
    }
    .dot:nth-child(2) { animation-delay: 0.2s; }
    .dot:nth-child(3) { animation-delay: 0.4s; }
    @keyframes pulseDot {
      0%, 100% { opacity: 0.3; transform: scale(0.8); }
      50% { opacity: 1; transform: scale(1.2); }
    }
    .thinking-text {
      font-size: 10px;
      color: var(--text-muted);
      font-style: italic;
    }

    /* ─── COMPOSER ────────────────────────────────────────────────────────── */
    .ai-panel-composer {
      padding: 10px 14px;
      background: var(--bg-surface);
      border-top: 1px solid var(--border);
      flex-shrink: 0;
      display: flex;
      flex-direction: column;
      gap: 4px;
    }
    .composer-container {
      display: flex;
      align-items: center;
      gap: 6px;
      background: var(--bg-surface);
      border: 1px solid var(--border-dark);
      border-radius: var(--radius-lg, 11px);
      padding: 3px 6px 3px 10px;
      transition: border-color 0.15s;
    }
    .composer-container:focus-within {
      border-color: var(--primary);
      box-shadow: 0 0 0 2px rgba(10, 14, 35, 0.1);
    }
    .ai-composer-input {
      flex: 1;
      border: none;
      outline: none;
      font-size: 11px;
      font-family: inherit;
      color: var(--text-primary);
      resize: none;
      background: transparent;
      padding: 3px 0;
      max-height: 80px;
    }
    .ai-send-btn {
      width: 24px;
      height: 24px;
      border-radius: 6px;
      background: var(--primary);
      color: var(--text-on-primary);
      border: none;
      display: flex;
      align-items: center;
      justify-content: center;
      cursor: pointer;
      flex-shrink: 0;
      transition: all 0.15s;
    }
    .ai-send-btn:hover:not(:disabled) {
      background: var(--primary);
    }
    .ai-send-btn:disabled {
      background: var(--border);
      color: var(--text-disabled);
      cursor: not-allowed;
    }
    .composer-hint-row {
      font-size: 8.5px;
      color: var(--text-muted);
      text-align: right;
    }

    /* ─── HEADER TOGGLE STATE ─────────────────────────────────────────────── */
    .ai-header-btn.btn-on { background: var(--bg-surface-subtle); color: var(--brand-text); border-color: var(--primary-200); }

    /* ─── HISTORY LIST ────────────────────────────────────────────────────── */
    .ai-history { display: flex; flex-direction: column; gap: 4px; }
    .ai-history-head { display: flex; align-items: center; justify-content: space-between; margin-bottom: 2px; }
    .ai-link-btn { background: none; border: none; color: var(--brand-text); font-size: 10.5px; font-weight: 600; cursor: pointer; padding: 0; }
    .ai-link-btn:hover { text-decoration: underline; }
    .ai-history-empty { font-size: 10.5px; color: var(--text-muted); padding: 14px 4px; text-align: center; }
    .ai-history-item {
      display: flex; align-items: center; gap: 2px;
      background: var(--bg-surface); border: 1px solid var(--border); border-radius: 8px; padding: 2px;
    }
    .ai-history-item.current { border-color: var(--primary-200); background: var(--bg-surface-subtle); }
    .ai-history-open {
      flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 1px; text-align: left;
      background: none; border: none; cursor: pointer; padding: 6px 8px; border-radius: 6px;
    }
    .ai-history-open:hover { background: var(--bg-surface-subtle); }
    .ai-history-title { font-size: 11px; font-weight: 600; color: var(--text-primary); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
    .ai-history-time { font-size: 9px; color: var(--text-muted); }
    .ai-history-act {
      width: 24px; height: 24px; flex-shrink: 0; background: none; border: none; border-radius: 6px;
      color: var(--text-muted); font-size: 11px; cursor: pointer;
    }
    .ai-history-act:hover { background: var(--bg-surface-subtle); color: var(--text-primary); }
    .ai-history-act.danger:hover { background: var(--danger-light); color: var(--danger); }
    .ai-rename-input {
      flex: 1; min-width: 0; font-size: 11px; font-family: inherit; padding: 5px 8px;
      border: 1px solid var(--border-dark); border-radius: 6px; outline: none;
    }
    .ai-rename-input:focus { border-color: var(--primary); }

    /* ─── ERROR BUBBLE ────────────────────────────────────────────────────── */
    .error-message .ai-msg-bubble { background: var(--danger-light); border-color: var(--danger-border); color: var(--danger-hover); }
    .error-message .ai-msg-avatar { background: var(--danger-light); border-color: var(--danger-border); color: var(--danger); }

    /* ─── CHARTS, ACTIONS, SOURCES ────────────────────────────────────────── */
    .ai-charts-list { display: flex; flex-direction: column; gap: 6px; }
    .ai-actions-row { display: flex; flex-wrap: wrap; gap: 5px; }
    .ai-action-btn {
      font-size: 10.5px; font-weight: 600; font-family: inherit; color: var(--brand-text); background: var(--bg-surface-subtle);
      border: 1px solid var(--primary-200); border-radius: 7px; padding: 4px 9px; cursor: pointer; transition: all 0.15s;
    }
    .ai-action-btn:hover { background: var(--primary); color: var(--text-on-primary); border-color: var(--primary); }
    .ai-sources-row { display: flex; flex-wrap: wrap; align-items: center; gap: 4px; }
    .ai-sources-label { font-size: 8.5px; color: var(--text-muted); text-transform: uppercase; font-weight: 600; letter-spacing: 0.03em; }
    .ai-source-chip { font-size: 8.5px; color: var(--text-secondary); background: var(--bg-surface-subtle); border-radius: 5px; padding: 1px 5px; }

    /* ─── MARKDOWN CONTENT (rendered through innerHTML, hence ::ng-deep) ──── */
    .ai-msg-text { white-space: normal; }
    .ai-msg-text.plain { white-space: pre-wrap; }
    :host ::ng-deep .ai-msg-text p { margin: 0 0 6px; }
    :host ::ng-deep .ai-msg-text p:last-child { margin-bottom: 0; }
    :host ::ng-deep .ai-msg-text ul, :host ::ng-deep .ai-msg-text ol { margin: 0 0 6px; padding-left: 16px; }
    :host ::ng-deep .ai-msg-text li { margin: 1px 0; }
    :host ::ng-deep .ai-msg-text .md-h { font-weight: 700; margin: 4px 0 3px; }
    :host ::ng-deep .ai-msg-text .md-h1, :host ::ng-deep .ai-msg-text .md-h2 { font-size: 12.5px; }
    :host ::ng-deep .ai-msg-text .md-h3, :host ::ng-deep .ai-msg-text .md-h4 { font-size: 11.5px; }
    :host ::ng-deep .ai-msg-text code { background: var(--bg-surface-subtle); border-radius: 5px; padding: 0 3px; font-size: 10px; }
    :host ::ng-deep .ai-msg-text pre { background: var(--text-primary); color: var(--text-on-primary); border-radius: 7px; padding: 6px 8px; overflow-x: auto; margin: 0 0 6px; }
    :host ::ng-deep .ai-msg-text pre code { background: none; color: inherit; padding: 0; }
    :host ::ng-deep .ai-msg-text .md-table-wrap { overflow-x: auto; margin: 2px 0 6px; }
    :host ::ng-deep .ai-msg-text table { border-collapse: collapse; width: 100%; font-size: 10px; }
    :host ::ng-deep .ai-msg-text th { background: var(--bg-surface-subtle); text-align: left; font-weight: 700; color: var(--text-secondary); }
    :host ::ng-deep .ai-msg-text th, :host ::ng-deep .ai-msg-text td { border: 1px solid var(--border); padding: 3px 6px; white-space: nowrap; }
    :host ::ng-deep .ai-msg-text hr { border: none; border-top: 1px solid var(--border); margin: 6px 0; }
    .ai-message-item { max-width: 96%; }
    .ai-message-item.assistant-message .ai-msg-bubble { min-width: 0; }
  `]
})
export class AiAssistantDrawerComponent implements AfterViewChecked {
  aiService = inject(AiAssistantService);
  private router = inject(Router);
  private confirmDialog = inject(ConfirmDialogService);

  @ViewChild('scrollContainer') private scrollContainer?: ElementRef;
  @ViewChild('composerTextarea') private composerTextarea?: ElementRef;

  userInput = '';

  // ─── DRAGGABLE ECONZ ASSIST TRIGGER STATE ────────────────────────────────────
  topPx = signal<number>(this.getInitialTopPosition());
  isDragging = signal<boolean>(false);

  private dragStartY = 0;
  private elementStartY = 0;
  private hasDragged = false;
  private readonly dragThreshold = 4; // px threshold to distinguish click vs drag

  private getInitialTopPosition(): number {
    if (typeof window !== 'undefined') {
      const saved = localStorage.getItem('econz_copilot_top_px');
      if (saved) {
        const parsed = parseFloat(saved);
        if (!isNaN(parsed)) {
          return this.clampTop(parsed);
        }
      }
      return Math.max(50, Math.min(window.innerHeight - 100, Math.round(window.innerHeight * 0.5 - 40)));
    }
    return 300;
  }

  private clampTop(top: number): number {
    const minTop = 45; // Below header bar
    const buttonHeight = 85;
    const maxTop = typeof window !== 'undefined' ? Math.max(minTop, window.innerHeight - buttonHeight - 10) : 600;
    return Math.max(minTop, Math.min(maxTop, top));
  }

  @HostListener('window:resize')
  onResize(): void {
    const current = this.topPx();
    const clamped = this.clampTop(current);
    if (current !== clamped) {
      this.topPx.set(clamped);
      localStorage.setItem('econz_copilot_top_px', String(clamped));
    }
  }

  onPointerDown(event: PointerEvent): void {
    if (event.button !== 0) return;
    this.isDragging.set(false);
    this.hasDragged = false;
    this.dragStartY = event.clientY;
    this.elementStartY = this.topPx();

    const target = event.currentTarget as HTMLElement;
    if (target && target.setPointerCapture) {
      try {
        target.setPointerCapture(event.pointerId);
      } catch (_) {}
    }
  }

  onPointerMove(event: PointerEvent): void {
    if (event.buttons !== 1 && event.pointerType === 'mouse') return;
    const deltaY = event.clientY - this.dragStartY;
    if (!this.hasDragged && Math.abs(deltaY) > this.dragThreshold) {
      this.hasDragged = true;
      this.isDragging.set(true);
    }
    if (this.hasDragged) {
      const newTop = this.clampTop(this.elementStartY + deltaY);
      this.topPx.set(newTop);
    }
  }

  onPointerUp(event: PointerEvent): void {
    const target = event.currentTarget as HTMLElement;
    if (target && target.releasePointerCapture) {
      try {
        target.releasePointerCapture(event.pointerId);
      } catch (_) {}
    }

    if (this.hasDragged) {
      this.isDragging.set(false);
      localStorage.setItem('econz_copilot_top_px', String(this.topPx()));
      setTimeout(() => {
        this.hasDragged = false;
      }, 80);
    } else {
      this.isDragging.set(false);
    }
  }

  onTriggerClick(): void {
    if (this.hasDragged) return;
    this.aiService.togglePanel();
  }

  @HostListener('window:keydown.escape')
  onEscape(): void {
    if (this.aiService.isOpen()) {
      this.aiService.closePanel();
    }
  }

  ngAfterViewChecked(): void {
    this.scrollToBottom();
  }

  scrollToBottom(): void {
    if (this.scrollContainer) {
      try {
        this.scrollContainer.nativeElement.scrollTop = this.scrollContainer.nativeElement.scrollHeight;
      } catch (err) {}
    }
  }

  handleKeyDown(event: KeyboardEvent): void {
    if (event.key === 'Enter' && !event.shiftKey) {
      event.preventDefault();
      this.submitMessage();
    }
  }

  submitMessage(): void {
    const text = this.userInput.trim();
    if (!text) return;
    this.aiService.sendMessage(text);
    this.userInput = '';
  }

  sendSuggested(query: string): void {
    this.aiService.sendMessage(query);
  }

  navigateToCard(card: AiRecordCard): void {
    if (card.route && card.route.length > 0) {
      this.router.navigate(card.route);
    }
  }

  getCardTypeClass(type: string): string {
    switch (type) {
      case 'CAMPAIGN': return 'type-campaign';
      case 'CONTRACT': return 'type-contract';
      case 'TICKET': return 'type-ticket';
      case 'DEAL': return 'type-deal';
      case 'COMPANY': return 'type-company';
      case 'CONTACT': return 'type-contact';
      default: return 'type-campaign';
    }
  }

  /** Assistant replies are markdown; the user's own text is shown as typed (escaped by Angular). */
  formatMessage(msg: { sender: string; text: string }): string {
    return msg.sender === 'assistant' ? renderMarkdown(msg.text) : escapeForHtml(msg.text);
  }

  runAction(action: AiAction): void {
    if (action.type === 'NAVIGATE' && action.route) {
      this.router.navigateByUrl(action.route);
    }
  }

  // ─── Chat history: rename / delete ─────────────────────────────────────────
  historyQuery = signal<string>('');
  filteredConversations = computed(() => {
    const q = this.historyQuery().trim().toLowerCase();
    const all = this.aiService.conversations();
    return q ? all.filter(c => c.title.toLowerCase().includes(q)) : all;
  });

  renamingId = signal<string | null>(null);
  renameDraft = '';

  startRename(id: string, title: string): void {
    this.renameDraft = title;
    this.renamingId.set(id);
  }

  commitRename(id: string): void {
    this.aiService.renameConversation(id, this.renameDraft);
    this.renamingId.set(null);
  }

  async confirmDelete(id: string, title: string): Promise<void> {
    const ok = await this.confirmDialog.confirm({
      title: 'Delete chat',
      message: `Delete the chat "${title}"? This cannot be undone.`,
      confirmText: 'Delete',
      confirmTheme: 'danger'
    });
    if (ok) {
      this.aiService.deleteConversation(id);
    }
  }
}
