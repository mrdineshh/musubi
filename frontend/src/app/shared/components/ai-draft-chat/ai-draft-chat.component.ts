import {
  ChangeDetectionStrategy, Component, ElementRef, EventEmitter, Input, Output, ViewChild, computed, inject, signal
} from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { HttpErrorResponse } from '@angular/common/http';
import { AiDraftApiService, DraftPurpose, DraftTurn } from '../../../core/services/api/ai-draft-api.service';

interface ChatMessage {
  id: number;
  role: 'user' | 'assistant' | 'error';
  text: string;
  /** The assistant put its answer into the email. */
  applied?: boolean;
  /** The email as it was before this answer, so the answer can be undone. */
  before?: string;
  undone?: boolean;
  /** A subject Gemini suggests; offered (not forced) when the email already has one. */
  subject?: string;
  subjectUsed?: boolean;
}

const START_IDEAS: Record<DraftPurpose, string[]> = {
  CRM_EMAIL: ['Follow up after a meeting', 'Introduce our product to a new contact', 'Ask for a call next week'],
  CAMPAIGN_TEXT: ['Invite people to a webinar', 'Announce a new feature', 'Offer a discount this month'],
  CAMPAIGN_HTML: [
    'A product launch email with a hero banner and a green button',
    'A webinar invitation in navy and gold with a date block',
    'A monthly newsletter with three short sections'
  ]
};

const FOLLOW_UPS: Record<DraftPurpose, string[]> = {
  CRM_EMAIL: ['Make it shorter', 'Make it friendlier', 'More formal', 'Add a clear call to action'],
  CAMPAIGN_TEXT: ['Make it shorter', 'Make it friendlier', 'Add a call to action', 'Write a better subject line'],
  CAMPAIGN_HTML: ['Make the header darker', 'Make it work better on phones', 'Use a bigger button', 'Add a footer with a postal address']
};

/**
 * A small chat bubble that writes and revises an email with Gemini.
 *
 * The user describes the email; the answer is put straight into the email. Follow-ups ("shorter", "add a link to ...",
 * "make the header darker") are applied to the draft as it is at that moment, including anything the user changed by
 * hand, and an answer can be undone. The conversation lives in this component, so it is kept while the editor stays
 * open (closing the bubble only hides it) and is gone when the editor closes.
 */
@Component({
  selector: 'crm-ai-draft-chat',
  standalone: true,
  imports: [CommonModule, FormsModule],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <section class="bubble" *ngIf="open" role="dialog" [attr.aria-label]="title" (mousedown)="$event.stopPropagation()" (click)="$event.stopPropagation()">
      <header class="head">
        <span class="spark" [class.spark--busy]="loading()" aria-hidden="true">
          <svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor"><path d="M12 2c.4 4.9 2.6 7.6 8 8-5.4.4-7.6 3.1-8 8-.4-4.9-2.6-7.6-8-8 5.4-.4 7.6-3.1 8-8z"/><path d="M19 15c.2 2 1 3 3 3.2-2 .2-2.8 1.2-3 3.2-.2-2-1-3-3-3.2 2-.2 2.8-1.2 3-3.2z" opacity=".7"/></svg>
        </span>
        <div class="head-t">
          <b>{{ title }}</b>
          <small>{{ loading() ? 'Writing…' : 'Gemini · remembers this conversation' }}</small>
        </div>
        <button type="button" class="ico" *ngIf="messages().length" (click)="reset()" title="Start a new chat" aria-label="Start a new chat">
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 12a9 9 0 1 0 3-6.7L3 8"/><path d="M3 3v5h5"/></svg>
        </button>
        <button type="button" class="ico" (click)="close.emit()" title="Close" aria-label="Close">
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"><path d="M18 6 6 18M6 6l12 12"/></svg>
        </button>
      </header>

      <div class="scroll" #scroll>
        <div class="intro" *ngIf="!messages().length && !loading()">
          <p>{{ intro }}</p>
          <div class="ideas">
            <button type="button" *ngFor="let i of ideas()" class="idea" (click)="useIdea(i)">{{ i }}</button>
          </div>
        </div>

        <div *ngFor="let m of messages()" class="msg" [class.msg--user]="m.role === 'user'" [class.msg--error]="m.role === 'error'">
          <div class="b">
            <span>{{ m.text }}</span>
            <div class="acts" *ngIf="m.role === 'assistant' && (m.applied || m.subject)">
              <span class="tag" *ngIf="m.applied && !m.undone">✓ Put in the email</span>
              <span class="tag tag--off" *ngIf="m.undone">Undone</span>
              <button type="button" class="act" *ngIf="m.applied && !m.undone" (click)="undo(m)">Undo</button>
              <button type="button" class="act" *ngIf="m.subject && !m.subjectUsed" (click)="useSubject(m)" [title]="m.subject">Use subject: {{ short(m.subject) }}</button>
              <span class="tag" *ngIf="m.subject && m.subjectUsed">✓ Subject set</span>
            </div>
          </div>
        </div>

        <div class="msg" *ngIf="loading()" aria-live="polite">
          <div class="b b--typing" aria-label="Gemini is writing"><i></i><i></i><i></i></div>
        </div>
      </div>

      <div class="chips" *ngIf="messages().length && !loading()">
        <button type="button" *ngFor="let f of followUps()" class="chip" (click)="useIdea(f)">{{ f }}</button>
      </div>

      <form class="composer" (submit)="$event.preventDefault(); send()">
        <textarea #box rows="1" maxlength="4000" [(ngModel)]="draft" name="aiPrompt" [disabled]="loading()"
                  [placeholder]="messages().length ? 'Ask for a change…' : placeholder"
                  (keydown)="onKey($event)" (input)="grow(box)" aria-label="Tell Gemini what you want"></textarea>
        <button type="submit" class="send" [disabled]="loading() || !draft.trim()" aria-label="Send">
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="m5 12 7-7 7 7"/><path d="M12 19V5"/></svg>
        </button>
      </form>
    </section>
  `,
  styles: [`
    :host { display: contents; }
    .bubble {
      width: var(--ai-bubble-w, min(400px, calc(100vw - 32px))); height: var(--ai-bubble-h, min(500px, calc(100vh - 140px))); min-height: 240px; max-height: 100%;
      display: flex; flex-direction: column; overflow: hidden; background: #fff; color: #0f172a;
      border: 1px solid #dbe3ec; border-radius: 16px; box-shadow: 0 24px 60px -16px rgba(15, 23, 42, .38), 0 4px 14px rgba(15, 23, 42, .08);
      transform-origin: bottom left; animation: aiPop .28s cubic-bezier(.2, .9, .3, 1.2) both;
      font: 13px/1.45 Inter, system-ui, -apple-system, 'Segoe UI', sans-serif; text-align: left;
    }
    .head { display: flex; align-items: center; gap: 10px; padding: 12px 12px 10px 14px; border-bottom: 1px solid #eef2f6; background: linear-gradient(180deg, #fbfdff, #f5f8fc); }
    .spark { width: 30px; height: 30px; border-radius: 10px; display: inline-flex; align-items: center; justify-content: center; color: #fff;
             background: linear-gradient(135deg, #2f6fed, #7c4dff 55%, #19b6a6); flex-shrink: 0; }
    .spark--busy svg { animation: aiTwinkle 1s ease-in-out infinite; }
    .head-t { display: flex; flex-direction: column; min-width: 0; flex: 1; }
    .head-t b { font-size: 13.5px; }
    .head-t small { font-size: 11px; color: #64748b; }
    .ico { width: 28px; height: 28px; border: 0; border-radius: 10px; background: transparent; color: #64748b; cursor: pointer; display: inline-flex; align-items: center; justify-content: center; }
    .ico:hover { background: #eef2f6; color: #0f172a; }

    .scroll { flex: 1; min-height: 0; overflow-y: auto; padding: 14px; display: flex; flex-direction: column; gap: 10px; scroll-behavior: smooth; }
    .intro p { margin: 0 0 10px; color: #475569; font-size: 12.5px; }
    .ideas { display: flex; flex-direction: column; gap: 6px; }
    .idea { text-align: left; padding: 9px 12px; border: 1px solid #e2e8f0; border-radius: 12px; background: #fff; color: #1e293b; font: inherit; font-size: 12.5px; cursor: pointer; transition: border-color .15s, background .15s, transform .15s; }
    .idea:hover { border-color: #7c9cf0; background: #f5f8ff; transform: translateY(-1px); }

    .msg { display: flex; animation: aiFadeUp .25s both; }
    .msg--user { justify-content: flex-end; }
    .b { max-width: 88%; padding: 9px 12px; border-radius: 14px 14px 14px 6px; background: #f1f5f9; color: #1e293b; white-space: pre-wrap; word-break: break-word; font-size: 12.5px; }
    .msg--user .b { border-radius: 14px 14px 6px 14px; background: linear-gradient(135deg, #2f6fed, #5b5cf0); color: #fff; }
    .msg--error .b { background: #fef2f2; color: #b91c1c; border: 1px solid #fecaca; }
    .b--typing { display: inline-flex; gap: 4px; align-items: center; padding: 12px 14px; }
    .b--typing i { width: 7px; height: 7px; border-radius: 50%; background: #94a3b8; animation: aiDot 1.1s ease-in-out infinite; }
    .b--typing i:nth-child(2) { animation-delay: .15s; } .b--typing i:nth-child(3) { animation-delay: .3s; }
    .acts { display: flex; flex-wrap: wrap; align-items: center; gap: 6px; margin-top: 8px; white-space: normal; }
    .tag { font-size: 11px; font-weight: 600; color: #15803d; }
    .tag--off { color: #64748b; }
    .act { border: 1px solid #cbd5e1; background: #fff; color: #1e3a8a; border-radius: 999px; padding: 2px 10px; font: inherit; font-size: 11px; font-weight: 600; cursor: pointer; max-width: 100%; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
    .act:hover { background: #eff6ff; border-color: #93b4f5; }

    .chips { display: flex; gap: 6px; padding: 0 12px 8px; overflow-x: auto; scrollbar-width: none; }
    .chips::-webkit-scrollbar { display: none; }
    .chip { flex-shrink: 0; padding: 4px 11px; border: 1px solid #dbe3ec; border-radius: 999px; background: #fff; color: #334155; font: inherit; font-size: 11.5px; cursor: pointer; transition: background .15s, border-color .15s; }
    .chip:hover { background: #f5f8ff; border-color: #93b4f5; }

    .composer { display: flex; align-items: flex-end; gap: 8px; padding: 10px 12px 12px; border-top: 1px solid #eef2f6; background: #fff; }
    .composer textarea { flex: 1; resize: none; max-height: 120px; min-height: 38px; padding: 9px 12px; border: 1px solid #cbd5e1; border-radius: 12px; font: inherit; font-size: 12.5px; line-height: 1.4; color: #0f172a; background: #fbfdff; }
    .composer textarea:focus { outline: none; border-color: #5b8def; box-shadow: 0 0 0 3px rgba(47, 111, 237, .16); background: #fff; }
    .send { width: 38px; height: 38px; border: 0; border-radius: 12px; background: linear-gradient(135deg, #2f6fed, #7c4dff); color: #fff; cursor: pointer; display: inline-flex; align-items: center; justify-content: center; flex-shrink: 0; transition: transform .15s, opacity .15s; }
    .send:hover:not(:disabled) { transform: translateY(-1px); }
    .send:disabled { opacity: .4; cursor: not-allowed; }

    @keyframes aiPop { from { opacity: 0; transform: translateY(10px) scale(.94); } to { opacity: 1; transform: none; } }
    @keyframes aiFadeUp { from { opacity: 0; transform: translateY(6px); } to { opacity: 1; transform: none; } }
    @keyframes aiDot { 0%, 80%, 100% { transform: translateY(0); opacity: .45; } 40% { transform: translateY(-4px); opacity: 1; } }
    @keyframes aiTwinkle { 0%, 100% { transform: scale(1) rotate(0); } 50% { transform: scale(1.25) rotate(18deg); } }
    @media (prefers-reduced-motion: reduce) { .bubble, .msg, .b--typing i, .spark--busy svg { animation: none; } .scroll { scroll-behavior: auto; } }
  `]
})
export class AiDraftChatComponent {
  private api = inject(AiDraftApiService);

  @Input({ required: true }) purpose!: DraftPurpose;
  /** Whether the bubble is showing. Hiding it keeps the conversation; only the editor closing ends it. */
  @Input() open = false;
  /** The email as it is right now. Read when a message is sent and when an answer is put in, so manual edits are seen. */
  @Input({ required: true }) getDraft!: () => { body: string; subject: string };
  @Input() title = 'Write with Gemini';
  @Input() intro = 'Tell me what the email is about and who it is for. I will write it, and you can ask me to change anything.';
  @Input() placeholder = 'Describe the email…';
  @Input() recipients = '';
  @Input() senderName = '';
  @Input() signatureAdded = false;

  /** Put this into the email: the whole body, and the subject when it was empty. */
  @Output() apply = new EventEmitter<{ body?: string; subject?: string }>();
  @Output() close = new EventEmitter<void>();

  @ViewChild('scroll') scrollBox?: ElementRef<HTMLElement>;

  messages = signal<ChatMessage[]>([]);
  loading = signal(false);
  draft = '';
  private nextId = 1;

  ideas = computed(() => START_IDEAS[this.purpose] ?? []);
  followUps = computed(() => FOLLOW_UPS[this.purpose] ?? []);

  useIdea(text: string): void {
    this.draft = text;
    this.send();
  }

  onKey(event: KeyboardEvent): void {
    if (event.key === 'Escape') {
      // Closes the bubble only, not the editor the bubble belongs to.
      event.stopPropagation();
      this.close.emit();
      return;
    }
    if (event.key === 'Enter' && !event.shiftKey && !event.isComposing) {
      event.preventDefault();
      this.send();
    }
  }

  grow(box: HTMLTextAreaElement): void {
    box.style.height = 'auto';
    box.style.height = Math.min(box.scrollHeight, 120) + 'px';
  }

  send(): void {
    const text = this.draft.trim();
    if (!text || this.loading()) return;

    const before = this.getDraft();
    const asked: ChatMessage = { id: this.nextId++, role: 'user', text };
    this.messages.update(list => [...list, asked]);
    this.draft = '';
    this.loading.set(true);
    this.toBottom();

    this.api.draft({
      purpose: this.purpose,
      messages: this.turns(),
      currentBody: before.body,
      subject: before.subject,
      recipients: this.recipients || undefined,
      senderName: this.senderName || undefined,
      signatureAdded: this.signatureAdded
    }).subscribe({
      next: res => {
        const r = res.data;
        const reply: ChatMessage = { id: this.nextId++, role: 'assistant', text: r.message };
        if (r.body) {
          reply.applied = true;
          reply.before = before.body;
          const emptySubject = !this.getDraft().subject.trim();
          this.apply.emit({ body: r.body, ...(r.subject && emptySubject ? { subject: r.subject } : {}) });
          if (r.subject && emptySubject) reply.subjectUsed = true;
        }
        if (r.subject && !reply.subjectUsed) reply.subject = r.subject;
        this.messages.update(list => [...list, reply]);
        this.loading.set(false);
        this.toBottom();
      },
      error: (err: HttpErrorResponse) => {
        // The question never got an answer: take it out of the conversation and give it back to be sent again.
        this.messages.update(list => [...list.filter(m => m.id !== asked.id),
          { id: this.nextId++, role: 'error', text: this.errorText(err) }]);
        this.draft = text;
        this.loading.set(false);
        this.toBottom();
      }
    });
  }

  /** Takes an answer back out of the email, restoring what was there before it. */
  undo(m: ChatMessage): void {
    if (m.before === undefined || m.undone) return;
    this.apply.emit({ body: m.before });
    this.messages.update(list => list.map(x => x.id === m.id ? { ...x, undone: true } : x));
  }

  useSubject(m: ChatMessage): void {
    if (!m.subject) return;
    this.apply.emit({ subject: m.subject });
    this.messages.update(list => list.map(x => x.id === m.id ? { ...x, subjectUsed: true } : x));
  }

  reset(): void {
    if (this.loading()) return;
    this.messages.set([]);
    this.draft = '';
  }

  short(subject: string): string {
    return subject.length > 36 ? subject.slice(0, 35) + '…' : subject;
  }

  /**
   * The conversation as the server wants it: oldest first, alternating, at most the last 24 turns. Errors are not part
   * of it, and two user messages in a row (one never answered) are joined so the turns still alternate.
   */
  private turns(): DraftTurn[] {
    const out: DraftTurn[] = [];
    for (const m of this.messages()) {
      if (m.role === 'error') continue;
      const role = m.role === 'user' ? 'USER' : 'ASSISTANT';
      const last = out[out.length - 1];
      if (last && last.role === role) last.text += '\n' + m.text;
      else out.push({ role, text: m.text });
    }
    return out.slice(-24).map(t => ({ ...t, text: t.text.slice(0, 4000) }));
  }

  private errorText(err: HttpErrorResponse): string {
    const server: unknown = err.error?.error?.message ?? err.error?.message;
    if (typeof server === 'string' && server.trim()) return server;
    if (err.status === 0) return 'Could not reach the server. Check your connection and try again.';
    if (err.status === 403) return 'You do not have permission to use this here.';
    return 'Gemini could not write that just now. Please try again.';
  }

  private toBottom(): void {
    setTimeout(() => {
      const el = this.scrollBox?.nativeElement;
      if (el) el.scrollTop = el.scrollHeight;
    }, 30);
  }
}
