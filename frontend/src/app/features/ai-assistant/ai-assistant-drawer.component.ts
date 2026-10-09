import { Component, inject, signal, ElementRef, ViewChild, AfterViewChecked, HostListener } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { Router, RouterModule } from '@angular/router';
import { AiAssistantService } from './services/ai-assistant.service';
import { AiRecordCard } from './models/ai-assistant.model';

@Component({
  selector: 'crm-ai-assistant-drawer',
  standalone: true,
  imports: [CommonModule, FormsModule, RouterModule],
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
      title="Open AI Assistant (Econz Copilot) · Drag up/down to reposition"
      aria-label="Open AI Assistant"
      id="ai-assistant-global-trigger-btn">
      <div class="ai-trigger-icon-wrap">
        <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round">
          <path d="M12 2v4M12 18v4M4.93 4.93l2.83 2.83M16.24 16.24l2.83 2.83M2 12h4M18 12h4M4.93 19.07l2.83-2.83M16.24 7.76l2.83-2.83"/>
        </svg>
      </div>
      <span class="ai-trigger-text">AI Copilot</span>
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
      aria-label="AI Assistant"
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
              <h3 class="ai-main-title">AI Assistant</h3>
              <span class="ai-beta-pill">Copilot</span>
            </div>
            <p class="ai-subtitle">
              <span *ngIf="aiService.context().moduleName" class="ai-context-indicator">
                Context: {{ aiService.context().moduleName | titlecase }}
              </span>
              <span *ngIf="!aiService.context().moduleName">Econz CRM Copilot</span>
            </p>
          </div>
        </div>

        <div class="ai-header-actions">
          <button
            type="button"
            class="ai-header-btn"
            (click)="aiService.clearConversation()"
            title="Clear Conversation"
            *ngIf="aiService.messages().length > 0">
            <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="3 6 5 6 21 6"></polyline><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"></path></svg>
          </button>
          <button
            type="button"
            class="ai-header-btn btn-close"
            (click)="aiService.closePanel()"
            title="Close (Esc)"
            aria-label="Close AI Assistant">
            ✕
          </button>
        </div>
      </div>

      <!-- Messages Stream Area -->
      <div class="ai-panel-body" #scrollContainer>
        
        <!-- Welcome / Suggested Prompts State (When no messages) -->
        <div *ngIf="aiService.messages().length === 0" class="ai-welcome-state">
          <div class="ai-welcome-hero">
            <div class="ai-hero-icon">
              <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" style="color: #15803d;"><polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2"></polygon></svg>
            </div>
            <h4 class="ai-welcome-title">Hi! How can I help you?</h4>
            <p class="ai-welcome-desc">
              Ask questions about your CRM deals, campaigns, contracts, support tickets, and activities.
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
        <div *ngIf="aiService.messages().length > 0" class="ai-messages-list">
          <div
            *ngFor="let msg of aiService.messages()"
            class="ai-message-item"
            [class.user-message]="msg.sender === 'user'"
            [class.assistant-message]="msg.sender === 'assistant'">
            
            <div class="ai-msg-avatar" *ngIf="msg.sender === 'assistant'">
              <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"><polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2"></polygon></svg>
            </div>

            <div class="ai-msg-bubble">
              <div class="ai-msg-text" [innerHTML]="formatMessage(msg.text)"></div>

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

              <div class="ai-msg-time">{{ msg.timestamp | date:'shortTime' }}</div>
            </div>
          </div>

          <!-- Thinking / Typing Indicator -->
          <div *ngIf="aiService.isThinking()" class="ai-message-item assistant-message thinking-item">
            <div class="ai-msg-avatar">
              <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"><polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2"></polygon></svg>
            </div>
            <div class="ai-msg-bubble thinking-bubble">
              <div class="typing-dots">
                <span class="dot"></span>
                <span class="dot"></span>
                <span class="dot"></span>
              </div>
              <span class="thinking-text">AI Copilot is analyzing CRM data...</span>
            </div>
          </div>
        </div>

      </div>

      <!-- Bottom Fixed Composer -->
      <div class="ai-panel-composer">
        <div class="composer-container">
          <textarea
            [(ngModel)]="userInput"
            (keydown)="handleKeyDown($event)"
            placeholder="Ask the AI Assistant..."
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
      background: #ffffff;
      border: 1px solid #cbd5e1;
      border-right: none;
      border-radius: 6px 0 0 6px;
      box-shadow: -2px 2px 8px rgba(0, 0, 0, 0.08);
      cursor: grab;
      touch-action: none;
      color: #0f172a;
      transition: background 0.2s cubic-bezier(0.16, 1, 0.3, 1),
                  color 0.2s cubic-bezier(0.16, 1, 0.3, 1),
                  border-color 0.2s cubic-bezier(0.16, 1, 0.3, 1),
                  padding-left 0.2s cubic-bezier(0.16, 1, 0.3, 1),
                  box-shadow 0.2s cubic-bezier(0.16, 1, 0.3, 1);
      user-select: none;
      -webkit-user-select: none;
    }
    .ai-trigger-btn:hover:not(.dragging) {
      background: #f0fdf4;
      border-color: #1e593a;
      color: #15803d;
      padding-left: 8px;
    }
    .ai-trigger-btn.dragging {
      cursor: grabbing;
      box-shadow: -4px 4px 16px rgba(0, 0, 0, 0.18);
      transition: none;
      background: #f0fdf4;
      border-color: #1e593a;
      color: #15803d;
    }
    .ai-trigger-btn.active {
      background: #1e593a;
      color: #ffffff;
      border-color: #153c27;
    }
    .ai-trigger-icon-wrap {
      width: 22px;
      height: 22px;
      border-radius: 4px;
      background: #f0fdf4;
      color: #15803d;
      display: flex;
      align-items: center;
      justify-content: center;
      transition: all 0.15s;
    }
    .ai-trigger-btn.active .ai-trigger-icon-wrap {
      background: #ffffff;
      color: #1e593a;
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
      background: rgba(15, 23, 42, 0.15);
      backdrop-filter: blur(1px);
      z-index: 1050;
    }

    /* ─── SLIDING DRAWER PANEL ────────────────────────────────────────────── */
    .ai-drawer-panel {
      position: fixed;
      top: 0;
      right: 0;
      width: min(390px, 92vw);
      height: 100vh;
      background: #ffffff;
      border-left: 1px solid #cbd5e1;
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
      background: #ffffff;
      border-bottom: 1px solid #e2e8f0;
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
      border-radius: 6px;
      background: #f0fdf4;
      color: #15803d;
      border: 1px solid #bbf7d0;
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
      color: #0f172a;
      margin: 0;
      line-height: 1.2;
    }
    .ai-beta-pill {
      font-size: 8px;
      font-weight: 700;
      color: #15803d;
      background: #dcfce7;
      padding: 1px 4px;
      border-radius: 3px;
      text-transform: uppercase;
      letter-spacing: 0.04em;
    }
    .ai-subtitle {
      font-size: 9.5px;
      color: #64748b;
      margin: 1px 0 0 0;
    }
    .ai-context-indicator {
      font-weight: 600;
      color: #1e593a;
    }
    .ai-header-actions {
      display: flex;
      align-items: center;
      gap: 4px;
    }
    .ai-header-btn {
      width: 24px;
      height: 24px;
      border-radius: 4px;
      background: transparent;
      border: 1px solid transparent;
      color: #64748b;
      cursor: pointer;
      display: flex;
      align-items: center;
      justify-content: center;
      transition: all 0.15s;
    }
    .ai-header-btn:hover {
      background: #f1f5f9;
      color: #0f172a;
    }
    .ai-header-btn.btn-close:hover {
      background: #fef2f2;
      color: #dc2626;
    }

    /* ─── BODY / MESSAGES STREAM ──────────────────────────────────────────── */
    .ai-panel-body {
      flex: 1;
      overflow-y: auto;
      padding: 12px 14px;
      background: #f8fafc;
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
      background: #ffffff;
      border: 1px solid #e2e8f0;
      box-shadow: 0 2px 6px rgba(0, 0, 0, 0.04);
      display: flex;
      align-items: center;
      justify-content: center;
      margin-bottom: 4px;
    }
    .ai-welcome-title {
      font-size: 13.5px;
      font-weight: 700;
      color: #0f172a;
      margin: 0;
    }
    .ai-welcome-desc {
      font-size: 10.5px;
      color: #64748b;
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
      color: #64748b;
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
      background: #ffffff;
      border: 1px solid #e2e8f0;
      border-radius: 6px;
      font-size: 10.5px;
      color: #0f172a;
      text-align: left;
      cursor: pointer;
      transition: all 0.15s;
    }
    .ai-prompt-pill-btn:hover {
      background: #f0fdf4;
      border-color: #bbf7d0;
      color: #15803d;
      transform: translateX(2px);
    }
    .prompt-sparkle {
      color: #15803d;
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
      background: #f0fdf4;
      color: #15803d;
      border: 1px solid #bbf7d0;
      display: flex;
      align-items: center;
      justify-content: center;
      flex-shrink: 0;
      margin-top: 2px;
    }
    .ai-msg-bubble {
      padding: 7px 10px;
      border-radius: 6px;
      font-size: 11px;
      line-height: 1.45;
      display: flex;
      flex-direction: column;
      gap: 6px;
    }
    .user-message .ai-msg-bubble {
      background: #1e593a;
      color: #ffffff;
      border-radius: 8px 2px 8px 8px;
    }
    .assistant-message .ai-msg-bubble {
      background: #ffffff;
      color: #0f172a;
      border: 1px solid #e2e8f0;
      border-radius: 2px 8px 8px 8px;
      box-shadow: 0 1px 3px rgba(0, 0, 0, 0.02);
    }
    .ai-msg-text {
      white-space: pre-line;
      word-break: break-word;
    }
    .user-message .ai-msg-text {
      color: #ffffff;
    }
    .ai-msg-time {
      font-size: 8px;
      align-self: flex-end;
      opacity: 0.6;
    }

    /* ─── METRIC BOXES ────────────────────────────────────────────────────── */
    .ai-msg-metrics-row {
      display: grid;
      grid-template-columns: 1fr 1fr;
      gap: 6px;
      margin-top: 2px;
    }
    .ai-metric-box {
      background: #f8fafc;
      border: 1px solid #e2e8f0;
      border-radius: 4px;
      padding: 6px 8px;
      display: flex;
      flex-direction: column;
      gap: 1px;
    }
    .ai-metric-label {
      font-size: 8.5px;
      font-weight: 600;
      color: #64748b;
      text-transform: uppercase;
    }
    .ai-metric-value {
      font-size: 13px;
      font-weight: 700;
      color: #15803d;
    }
    .ai-metric-sub {
      font-size: 8px;
      color: #94a3b8;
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
      background: #f8fafc;
      border: 1px solid #e2e8f0;
      border-radius: 4px;
      cursor: pointer;
      transition: all 0.15s;
    }
    .ai-result-card:hover {
      background: #f0fdf4;
      border-color: #bbf7d0;
      transform: translateX(1px);
    }
    .ai-card-type-icon {
      width: 18px;
      height: 18px;
      border-radius: 4px;
      display: flex;
      align-items: center;
      justify-content: center;
      flex-shrink: 0;
    }
    .type-campaign { background: #f0fdf4; color: #15803d; }
    .type-contract { background: #fefce8; color: #a16207; }
    .type-ticket { background: #eff6ff; color: #2563eb; }
    .type-deal { background: #faf5ff; color: #7e22ce; }
    .type-company { background: #f0fdf4; color: #16a34a; }
    .type-contact { background: #eff6ff; color: #1d4ed8; }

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
      color: #0f172a;
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
    }
    .ai-result-card:hover .ai-card-title {
      color: #15803d;
    }
    .ai-card-badge {
      font-size: 8px;
      font-weight: 600;
      padding: 0 4px;
      border-radius: 3px;
      flex-shrink: 0;
    }
    .badge-green { background: #dcfce7; color: #166534; }
    .badge-amber { background: #fef3c7; color: #92400e; }
    .badge-rose { background: #ffe4e6; color: #9f1239; }
    .badge-blue { background: #dbeafe; color: #1e40af; }
    .badge-gray { background: #f1f5f9; color: #475569; }

    .ai-card-subtitle {
      font-size: 8.5px;
      color: #64748b;
      margin-top: 1px;
    }
    .ai-card-arrow {
      color: #94a3b8;
      flex-shrink: 0;
    }
    .ai-result-card:hover .ai-card-arrow {
      color: #15803d;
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
      background: #15803d;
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
      color: #64748b;
      font-style: italic;
    }

    /* ─── COMPOSER ────────────────────────────────────────────────────────── */
    .ai-panel-composer {
      padding: 10px 14px;
      background: #ffffff;
      border-top: 1px solid #e2e8f0;
      flex-shrink: 0;
      display: flex;
      flex-direction: column;
      gap: 4px;
    }
    .composer-container {
      display: flex;
      align-items: center;
      gap: 6px;
      background: #ffffff;
      border: 1px solid #cbd5e1;
      border-radius: 6px;
      padding: 3px 6px 3px 10px;
      transition: border-color 0.15s;
    }
    .composer-container:focus-within {
      border-color: #1e593a;
      box-shadow: 0 0 0 2px rgba(30, 89, 58, 0.1);
    }
    .ai-composer-input {
      flex: 1;
      border: none;
      outline: none;
      font-size: 11px;
      font-family: inherit;
      color: #0f172a;
      resize: none;
      background: transparent;
      padding: 3px 0;
      max-height: 80px;
    }
    .ai-send-btn {
      width: 24px;
      height: 24px;
      border-radius: 4px;
      background: #1e593a;
      color: #ffffff;
      border: none;
      display: flex;
      align-items: center;
      justify-content: center;
      cursor: pointer;
      flex-shrink: 0;
      transition: all 0.15s;
    }
    .ai-send-btn:hover:not(:disabled) {
      background: #153c27;
    }
    .ai-send-btn:disabled {
      background: #e2e8f0;
      color: #94a3b8;
      cursor: not-allowed;
    }
    .composer-hint-row {
      font-size: 8.5px;
      color: #94a3b8;
      text-align: right;
    }
  `]
})
export class AiAssistantDrawerComponent implements AfterViewChecked {
  aiService = inject(AiAssistantService);
  private router = inject(Router);

  @ViewChild('scrollContainer') private scrollContainer?: ElementRef;
  @ViewChild('composerTextarea') private composerTextarea?: ElementRef;

  userInput = '';

  // ─── DRAGGABLE AI COPILOT TRIGGER STATE ────────────────────────────────────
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

  formatMessage(raw: string): string {
    if (!raw) return '';
    // Basic markdown conversion for bold and bullets
    return raw
      .replace(/\*\*(.*?)\*\*/g, '<strong>$1</strong>')
      .replace(/\n/g, '<br/>');
  }
}
