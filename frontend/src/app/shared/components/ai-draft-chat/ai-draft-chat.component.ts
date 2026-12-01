import {
  ChangeDetectionStrategy, Component, ElementRef, EventEmitter, HostListener, Input, Output, ViewChild, computed, inject, signal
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

/** The campaign an email belongs to, so Gemini can be given its context. */
export interface CampaignSource {
  campaignId: string;
  emailId: string | null;
  /** The campaign's other emails. */
  emails: { id: string; name: string; designed: boolean }[];
  /** Where this email sits in the journey being designed, in words. */
  placement: string | null;
}

/** Where the box has been dragged to, in screen pixels. */
interface BoxPos { left: number; top: number; width: number; height: number; }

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
    <section #bubbleEl class="bubble" *ngIf="open" role="dialog" [attr.aria-label]="title" (mousedown)="$event.stopPropagation()" (click)="$event.stopPropagation()"
             [class.bubble--moved]="!!pos()" [class.bubble--dragging]="dragging()"
             [style.position]="pos() ? 'fixed' : null" [style.left.px]="css(pos()?.left)" [style.top.px]="css(pos()?.top)"
             [style.width.px]="css(pos()?.width)" [style.height.px]="css(pos()?.height)" [style.z-index]="pos() ? 1200 : null">
      <header class="head" tabindex="0" title="Drag to move, double-click to put it back. With the keyboard, use the arrow keys."
              (pointerdown)="startDrag($event)" (pointermove)="moveDrag($event)" (pointerup)="endDrag($event)" (pointercancel)="endDrag($event)"
              (dblclick)="resetPos()" (keydown)="onHeadKey($event)">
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

      <div class="ctx" *ngIf="campaign as c">
        <span class="ctx-h">Gemini can read</span>
        <label class="ctx-chip" [class.on]="shareDetails" title="The campaign's name, goal, description and dates">
          <input type="checkbox" [(ngModel)]="shareDetails" /> Campaign details
        </label>
        <label class="ctx-chip" *ngIf="c.emails.length" [class.on]="shareEmails" title="Subject, text and links of the other emails">
          <input type="checkbox" [(ngModel)]="shareEmails" /> {{ c.emails.length }} other {{ c.emails.length === 1 ? 'email' : 'emails' }}
        </label>
        <label class="ctx-style" *ngIf="purpose === 'CAMPAIGN_HTML' && designs().length">
          Same design as
          <select [(ngModel)]="styleId" aria-label="Follow the design of">
            <option value="">no other email</option>
            <option *ngFor="let d of designs()" [value]="d.id">{{ d.name }}</option>
          </select>
        </label>
        <small class="ctx-place" *ngIf="c.placement">This step: {{ c.placement }}</small>
        <small class="ctx-note">Nothing about your contacts is shared.</small>
      </div>

      <div class="scroll" #scroll>
        <div class="intro" *ngIf="!messages().length && !loading()">
          <p>{{ intro }}</p>
          <div class="ideas">
            <button type="button" *ngFor="let i of starters()" class="idea" (click)="useIdea(i)">{{ i }}</button>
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
      display: flex; flex-direction: column; overflow: hidden; background: var(--bg-surface); color: var(--text-primary);
      border: 1px solid var(--primary-200); border-radius: 16px; box-shadow: 0 24px 60px -16px rgba(10, 14, 35, .38), 0 4px 14px rgba(10, 14, 35, .08);
      transform-origin: bottom left; animation: aiPop .28s cubic-bezier(.2, .9, .3, 1.2) both;
      font: 13px/1.45 Inter, system-ui, -apple-system, 'Segoe UI', sans-serif; text-align: left;
    }
    .head { display: flex; align-items: center; gap: 10px; padding: 12px 12px 10px 14px; border-bottom: 1px solid var(--border); background: var(--bg-surface);
            cursor: grab; touch-action: none; user-select: none; }
    .head:focus-visible { outline: 2px solid var(--primary); outline-offset: -2px; }
    .bubble--dragging { user-select: none; }
    .bubble--dragging .head { cursor: grabbing; }
    .bubble--moved { max-height: none; box-shadow: 0 28px 70px -14px rgba(10, 14, 35, .5), 0 6px 18px rgba(10, 14, 35, .14); }
    .spark { width: 30px; height: 30px; border-radius: 10px; display: inline-flex; align-items: center; justify-content: center; color: var(--text-on-primary);
             background: linear-gradient(135deg, var(--viz-blue), var(--viz-violet) 55%, var(--viz-blue)); flex-shrink: 0; }
    .spark--busy svg { animation: aiTwinkle 1s ease-in-out infinite; }
    .head-t { display: flex; flex-direction: column; min-width: 0; flex: 1; }
    .head-t b { font-size: 13.5px; }
    .head-t small { font-size: 11px; color: var(--text-muted); }
    .ico { width: 28px; height: 28px; border: 0; border-radius: 10px; background: transparent; color: var(--text-muted); cursor: pointer; display: inline-flex; align-items: center; justify-content: center; }
    .ico:hover { background: var(--bg-surface-subtle); color: var(--text-primary); }

    .scroll { flex: 1; min-height: 0; overflow-y: auto; padding: 14px; display: flex; flex-direction: column; gap: 10px; scroll-behavior: smooth; }
    .intro p { margin: 0 0 10px; color: var(--text-secondary); font-size: 12.5px; }
    .ideas { display: flex; flex-direction: column; gap: 6px; }
    .idea { text-align: left; padding: 9px 12px; border: 1px solid var(--border); border-radius: 12px; background: var(--bg-surface); color: var(--text-label); font: inherit; font-size: 12.5px; cursor: pointer; transition: border-color .15s, background .15s, transform .15s; }
    .idea:hover { border-color: var(--primary); background: var(--bg-surface); transform: translateY(-1px); }

    .msg { display: flex; animation: aiFadeUp .25s both; }
    .msg--user { justify-content: flex-end; }
    .b { max-width: 88%; padding: 9px 12px; border-radius: 14px 14px 14px 6px; background: var(--bg-surface-subtle); color: var(--text-label); white-space: pre-wrap; word-break: break-word; font-size: 12.5px; }
    .msg--user .b { border-radius: 14px 14px 6px 14px; background: var(--viz-blue); color: var(--text-on-primary); }
    .msg--error .b { background: var(--danger-light); color: var(--danger); border: 1px solid var(--danger-border); }
    .b--typing { display: inline-flex; gap: 4px; align-items: center; padding: 12px 14px; }
    .b--typing i { width: 7px; height: 7px; border-radius: 50%; background: var(--viz-slate); animation: aiDot 1.1s ease-in-out infinite; }
    .b--typing i:nth-child(2) { animation-delay: .15s; } .b--typing i:nth-child(3) { animation-delay: .3s; }
    .acts { display: flex; flex-wrap: wrap; align-items: center; gap: 6px; margin-top: 8px; white-space: normal; }
    .tag { font-size: 11px; font-weight: 600; color: var(--success); }
    .tag--off { color: var(--text-muted); }
    .act { border: 1px solid var(--border-dark); background: var(--bg-surface); color: var(--brand-text); border-radius: 999px; padding: 2px 10px; font: inherit; font-size: 11px; font-weight: 600; cursor: pointer; max-width: 100%; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
    .act:hover { background: var(--info-bg); border-color: var(--primary); }

    .chips { display: flex; gap: 6px; padding: 0 12px 8px; overflow-x: auto; scrollbar-width: none; }
    .chips::-webkit-scrollbar { display: none; }
    .chip { flex-shrink: 0; padding: 4px 11px; border: 1px solid var(--primary-200); border-radius: 999px; background: var(--bg-surface); color: var(--text-secondary); font: inherit; font-size: 11.5px; cursor: pointer; transition: background .15s, border-color .15s; }
    .chip:hover { background: var(--bg-surface); border-color: var(--primary); }

    .ctx { display: flex; flex-wrap: wrap; align-items: center; gap: 6px; padding: 8px 12px; border-bottom: 1px solid var(--border); background: var(--bg-surface-subtle); font-size: 11.5px; color: var(--text-secondary); }
    .ctx-h { font-weight: 700; }
    .ctx-chip { display: inline-flex; align-items: center; gap: 5px; padding: 3px 9px; border: 1px solid var(--border); border-radius: 999px; background: var(--bg-surface); cursor: pointer; }
    .ctx-chip.on { border-color: var(--primary); color: var(--text-primary); }
    .ctx-chip input { margin: 0; accent-color: var(--primary); }
    .ctx-style { display: inline-flex; align-items: center; gap: 6px; }
    .ctx-style select { max-width: 170px; padding: 3px 6px; border: 1px solid var(--border-dark); border-radius: 8px; background: var(--bg-surface); color: var(--text-primary); font: inherit; }
    .ctx-place { flex-basis: 100%; color: var(--text-primary); }
    .ctx-note { flex-basis: 100%; color: var(--text-muted); font-size: 10.5px; }
    .composer { display: flex; align-items: flex-end; gap: 8px; padding: 10px 12px 12px; border-top: 1px solid var(--border); background: var(--bg-surface); }
    .composer textarea { flex: 1; resize: none; max-height: 120px; min-height: 38px; padding: 9px 12px; border: 1px solid var(--border-dark); border-radius: 12px; font: inherit; font-size: 12.5px; line-height: 1.4; color: var(--text-primary); background: var(--bg-surface); }
    .composer textarea:focus { outline: none; border-color: var(--primary); box-shadow: 0 0 0 3px rgba(47, 111, 237, .16); background: var(--bg-surface); }
    .send { width: 38px; height: 38px; border: 0; border-radius: 12px; background: linear-gradient(135deg, var(--viz-blue), var(--viz-violet)); color: var(--text-on-primary); cursor: pointer; display: inline-flex; align-items: center; justify-content: center; flex-shrink: 0; transition: transform .15s, opacity .15s; }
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
  @Input() campaign: CampaignSource | null = null;

  /** What the user lets Gemini read; remembered while the editor is open. */
  shareDetails = true;
  shareEmails = true;
  styleId = '';

  /** Put this into the email: the whole body, and the subject when it was empty. */
  @Output() apply = new EventEmitter<{ body?: string; subject?: string }>();
  @Output() close = new EventEmitter<void>();

  @ViewChild('scroll') scrollBox?: ElementRef<HTMLElement>;
  @ViewChild('bubbleEl') bubbleEl?: ElementRef<HTMLElement>;

  // ─── Moving the box ───────────────────────────────────────────────────────
  // The box sits where its host puts it (inside the email window). Dragging its header takes it out to a fixed spot, so it
  // can be moved anywhere on the screen to uncover the email or the page behind it. Double-click puts it back.

  /** Where the box was dragged to (null = in its normal place). Remembered per kind of box while the page stays open. */
  private static readonly remembered = new Map<string, BoxPos>();
  pos = signal<BoxPos | null>(null);
  dragging = signal(false);
  private grab = { x: 0, y: 0 };

  constructor() {
    // Set after the inputs exist (purpose is required), so the remembered spot is looked up by kind.
    queueMicrotask(() => {
      const saved = AiDraftChatComponent.remembered.get(this.purpose);
      if (saved) this.pos.set(this.clamp(saved));
    });
  }

  @HostListener('window:resize')
  onResize(): void {
    const p = this.pos();
    if (p) this.pos.set(this.clamp(p));
  }

  /** Screen pixels per CSS pixel here: below 1 when an ancestor (the email editor) is zoomed out. Positions are kept in screen pixels. */
  private zoomFactor = 1;
  css(v: number | undefined): number | null {
    if (v == null) return null;
    const el = this.bubbleEl?.nativeElement;
    if (el && el.offsetWidth) this.zoomFactor = el.getBoundingClientRect().width / el.offsetWidth || 1;
    return v / this.zoomFactor;
  }

  startDrag(e: PointerEvent): void {
    if (e.button !== 0 || (e.target as HTMLElement).closest('button')) return;   // the header's own buttons still click
    const el = this.bubbleEl?.nativeElement;
    if (!el) return;
    const r = el.getBoundingClientRect();
    if (el.offsetWidth) this.zoomFactor = r.width / el.offsetWidth || 1;
    if (!this.pos()) this.pos.set({ left: r.left, top: r.top, width: r.width, height: r.height });
    this.grab = { x: e.clientX - r.left, y: e.clientY - r.top };
    this.dragging.set(true);
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    // No preventDefault here: cancelling pointerdown also cancels the mouse events a double-click is built from. The header
    // is user-select: none and touch-action: none, which is all the drag needs.
  }

  moveDrag(e: PointerEvent): void {
    const p = this.pos();
    if (!this.dragging() || !p) return;
    this.pos.set(this.clamp({ ...p, left: e.clientX - this.grab.x, top: e.clientY - this.grab.y }));
  }

  endDrag(e: PointerEvent): void {
    if (!this.dragging()) return;
    this.dragging.set(false);
    try { (e.currentTarget as HTMLElement).releasePointerCapture(e.pointerId); } catch { /* already released */ }
    this.remember();
  }

  /** Arrow keys move the box when its header has focus (Shift = bigger steps). */
  onHeadKey(e: KeyboardEvent): void {
    const step = e.shiftKey ? 80 : 24;
    const d: Record<string, [number, number]> = { ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, -step], ArrowDown: [0, step] };
    const move = d[e.key];
    if (!move) return;
    e.preventDefault();
    const el = this.bubbleEl?.nativeElement;
    if (!el) return;
    const r = el.getBoundingClientRect();
    const p = this.pos() ?? { left: r.left, top: r.top, width: r.width, height: r.height };
    this.pos.set(this.clamp({ ...p, left: p.left + move[0], top: p.top + move[1] }));
    this.remember();
  }

  resetPos(): void {
    this.pos.set(null);
    AiDraftChatComponent.remembered.delete(this.purpose);
  }

  private remember(): void {
    const p = this.pos();
    if (p) AiDraftChatComponent.remembered.set(this.purpose, p);
  }

  /**
   * Keeps the box on screen: fully inside the window sideways (so its header buttons are always reachable) and with its
   * header always visible vertically (the lower part may go below the screen edge to uncover what is behind).
   */
  private clamp(p: BoxPos): BoxPos {
    const vw = window.innerWidth, vh = window.innerHeight;
    const width = Math.min(p.width, vw - 16);
    return {
      ...p,
      width,
      left: Math.min(Math.max(p.left, 8), Math.max(8, vw - width - 8)),
      top: Math.min(Math.max(p.top, 0), vh - 56)
    };
  }

  messages = signal<ChatMessage[]>([]);
  loading = signal(false);
  draft = '';
  private nextId = 1;

  /** Suggestions to begin with; for a campaign email they follow from what the campaign already has. */
  starters(): string[] {
    const c = this.campaign;
    if (!c) return START_IDEAS[this.purpose] ?? [];
    const placed = c.placement ? ['Write this email for its place in the journey'] : [];
    const first = c.emails[0]?.name;
    if (!first) {
      return [...placed, 'Write the first email of this campaign from its details', 'Write a short invitation to book a call'];
    }
    return [...placed, 'Write the next email of this campaign',
      `Follow up with people who clicked a link in “${first}”`, `Remind people who did not open “${first}”`].slice(0, 3);
  }

  /** The other emails that have a design to follow. */
  designs(): { id: string; name: string }[] {
    return this.campaign?.emails.filter(e => e.designed) ?? [];
  }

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
      signatureAdded: this.signatureAdded,
      campaign: this.campaign ? {
        campaignId: this.campaign.campaignId,
        emailId: this.campaign.emailId,
        details: this.shareDetails,
        otherEmails: this.shareEmails,
        styleEmailId: this.purpose === 'CAMPAIGN_HTML' && this.styleId ? this.styleId : null,
        placement: this.campaign.placement
      } : undefined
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
