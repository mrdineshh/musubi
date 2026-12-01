import { Component, ElementRef, EventEmitter, HostListener, Input, OnDestroy, OnInit, Output, ViewChild, computed, inject, signal, OnChanges } from '@angular/core';
import { ConfirmDialogService } from '../../../../core/services/confirm-dialog.service';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { HttpErrorResponse } from '@angular/common/http';
import { CampaignApiService } from '../../../../core/services/api/campaign-api.service';
import { GoogleConnectionService } from '../../../../core/services/google-connection.service';
import { RbacService } from '../../../../core/auth/rbac.service';
import { ToastService } from '../../../../core/services/toast.service';
import { CampaignEmail, CampaignEmailRequest, EmailAttachment, EmailContentType } from '../../models/campaign.model';
import { RichTextEditorComponent } from '../../../../shared/components/rich-text-editor/rich-text-editor.component';
import { AiDraftChatComponent, CampaignSource } from '../../../../shared/components/ai-draft-chat/ai-draft-chat.component';
import { ATTACH_MAX_FILES, ATTACH_MAX_FILE_BYTES, ATTACH_MAX_TOTAL_BYTES, checkNewFiles } from '../../ui/attachment-rules';
import { EmailFrameComponent } from '../../ui/email-frame.component';
import { buildPreviewDoc, MERGE_FIELDS, stripCodeFence } from '../../ui/email-preview';
import { HtmlReport, checkHtml, formatSize } from '../../ui/html-check';

const MAX_FILE_BYTES = 1024 * 1024;

/** What the studio hands back on Save: the email, the files to upload, and the saved files to remove. */
export interface EmailStudioSave {
  request: CampaignEmailRequest;
  files: File[];
  removedAttachmentIds: string[];
}

/** One line of the attachments row: a file the email already carries, or one chosen and waiting for Save. */
interface AttachedRow {
  key: string;
  name: string;
  bytes: number;
  pending: boolean;
  id: string | null;
  file: File | null;
}

/**
 * Full-screen place to make a campaign email. Two ways in:
 *  - Write it: the familiar editor, for a simple message.
 *  - Paste HTML: a finished design from a tool such as Mailchimp, Stripo, Beefree or Canva. It is shown and sent
 *    as designed (styles, images, layout), with merge fields filled in per recipient.
 *
 * Always visible: a live preview (desktop or phone width), checks on the HTML, and "Send me a test", which sends the
 * email as it is in the editor to the user's own inbox so they can see the real thing before the audience does.
 */
@Component({
  selector: 'crm-campaign-email-studio',
  standalone: true,
  imports: [CommonModule, FormsModule, RichTextEditorComponent, EmailFrameComponent, AiDraftChatComponent],
  styleUrls: ['../../ui/campaign-theme.css'],
  template: `
    <div class="overlay" (mousedown)="onBackdrop($event)">
      <div class="panel" role="dialog" aria-modal="true" aria-label="Email designer">
        <header class="head">
          <div>
            <h2 class="title">{{ initialData ? 'Edit email' : 'New email' }}</h2>
            <p class="sub">Write it here, or paste a finished HTML design. Check it, send yourself a test, then save.</p>
          </div>
          <button type="button" class="x" (click)="requestClose()" aria-label="Close">
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"><path d="M18 6 6 18M6 6l12 12"/></svg>
          </button>
        </header>

        <section class="meta">
          <label class="f f--name">
            <span>Email name <i>*</i></span>
            <input class="cmp-input" type="text" maxlength="200" placeholder="e.g. Spring sale" [(ngModel)]="name" (ngModelChange)="touch()" />
          </label>
          <label class="f f--subject">
            <span>Subject <i>*</i></span>
            <input class="cmp-input" type="text" maxlength="500" [placeholder]="subjectHint" [(ngModel)]="subject" (ngModelChange)="touch()" />
          </label>
          <div class="f f--sender">
            <span>Sent from</span>
            <div class="cmp-input" style="display:flex;align-items:center;min-height:38px;color:var(--c-muted)" title="Every email of a campaign is sent from the campaign owner's own Gmail, and replies come back to it.">
              {{ ownerName || 'The campaign owner' }}'s Gmail
            </div>
          </div>
        </section>

        <section class="modes">
          <div class="seg" role="tablist" aria-label="How to make this email">
            <button type="button" role="tab" class="seg-btn" [class.on]="mode() === 'RICH_TEXT'" [attr.aria-selected]="mode() === 'RICH_TEXT'" (click)="setMode('RICH_TEXT')">
              <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4z"/></svg>
              Write it
            </button>
            <button type="button" role="tab" class="seg-btn" [class.on]="mode() === 'HTML'" [attr.aria-selected]="mode() === 'HTML'" (click)="setMode('HTML')">
              <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="m16 18 6-6-6-6M8 6l-6 6 6 6"/></svg>
              Paste HTML
            </button>
            <span class="seg-ink" [style.transform]="mode() === 'HTML' ? 'translateX(100%)' : 'translateX(0)'"></span>
          </div>
          <p class="mode-hint" *ngIf="mode() === 'RICH_TEXT'">A simple message with text, links and a few images.</p>
          <p class="mode-hint" *ngIf="mode() === 'HTML'">For designed emails: paste the HTML from your design tool, or upload the .html file. It is sent exactly as designed.</p>
        </section>

        <section class="work">
          <div class="pane pane--edit">
            <ng-container *ngIf="mode() === 'RICH_TEXT'">
              <div class="ai-row">
                <button type="button" class="ai-btn" [class.ai-btn--on]="aiText()" (click)="aiText.set(!aiText())" title="Describe the email and Gemini writes it">
                  <svg width="14" height="14" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M12 2c.4 4.9 2.6 7.6 8 8-5.4.4-7.6 3.1-8 8-.4-4.9-2.6-7.6-8-8 5.4-.4 7.6-3.1 8-8z"/></svg>
                  Write with Gemini
                </button>
                <span class="ai-hint">Describe the email and Gemini fills it in. Ask again to change it.</span>
              </div>
              <crm-rich-text-editor [ngModel]="richBody()" (ngModelChange)="richBody.set($event); touch()" placeholder="Write the email…" [minHeight]="340"></crm-rich-text-editor>
            </ng-container>

            <ng-container *ngIf="mode() === 'HTML'">
              <div class="code-tools">
                <button type="button" class="ai-btn ai-btn--sm" [class.ai-btn--on]="aiHtml()" (click)="aiHtml.set(!aiHtml())" title="Tell Gemini the content, colours and style and it designs the email">
                  <svg width="13" height="13" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M12 2c.4 4.9 2.6 7.6 8 8-5.4.4-7.6 3.1-8 8-.4-4.9-2.6-7.6-8-8 5.4-.4 7.6-3.1 8-8z"/></svg>
                  Design with Gemini
                </button>
                <button type="button" class="cmp-btn cmp-btn--sm" (click)="pasteFromClipboard()">
                  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="8" y="2" width="8" height="4" rx="1"/><path d="M16 4h2a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h2"/></svg>
                  Paste from clipboard
                </button>
                <button type="button" class="cmp-btn cmp-btn--sm" (click)="fileInput.click()">
                  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4M17 8l-5-5-5 5M12 3v12"/></svg>
                  Upload .html file
                </button>
                <input #fileInput type="file" accept=".html,.htm,text/html" hidden (change)="onFile($event)" />
                <button type="button" class="cmp-btn cmp-btn--sm cmp-btn--ghost" *ngIf="htmlBody()" (click)="clearHtml()">Clear</button>
              </div>

              <div class="code-wrap" [class.code-wrap--hot]="dropHot()" (dragover)="onDragOver($event)" (dragleave)="dropHot.set(false)" (drop)="onDrop($event)">
                <textarea #codeBox class="code" spellcheck="false" autocomplete="off" autocapitalize="off"
                          placeholder="Paste the HTML of your email here&#10;(from Mailchimp, Stripo, Beefree, Canva, Brevo, an agency…)&#10;&#10;You can also drop an .html file onto this box."
                          [value]="htmlBody()" (input)="onCode($any($event.target).value)"></textarea>
                <div class="drop-note" *ngIf="dropHot()">Drop the .html file here</div>
              </div>
            </ng-container>
          </div>

          <div class="ai-dock">
            <crm-ai-draft-chat purpose="CAMPAIGN_TEXT" title="Write with Gemini" [open]="aiText() && mode() === 'RICH_TEXT'"
              [getDraft]="textDraft" [senderName]="ownerName" [campaign]="aiSource" (apply)="applyText($event)" (close)="aiText.set(false)"
              [intro]="textIntro" placeholder="e.g. Invite our customers to the 12 Nov webinar on onboarding"></crm-ai-draft-chat>
            <crm-ai-draft-chat purpose="CAMPAIGN_HTML" title="Design with Gemini" [open]="aiHtml() && mode() === 'HTML'"
              [getDraft]="htmlDraft" [senderName]="ownerName" [campaign]="aiSource" (apply)="applyHtml($event)" (close)="aiHtml.set(false)"
              [intro]="htmlIntro" placeholder="e.g. Spring sale, navy and gold, a big Shop now button linking to https://…"></crm-ai-draft-chat>
          </div>

          <div class="pane pane--preview">
            <div class="pv-bar">
              <span class="pv-title">Preview</span>
              <span class="pv-as">as <b>Asha Rao</b>, with your unsubscribe line</span>
              <span class="spacer"></span>
              <div class="seg seg--sm" role="group" aria-label="Preview size">
                <button type="button" class="seg-btn" [class.on]="device() === 'desktop'" (click)="device.set('desktop')" title="Desktop">
                  <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="2" y="4" width="20" height="13" rx="2"/><path d="M8 21h8M12 17v4"/></svg>
                  Desktop
                </button>
                <button type="button" class="seg-btn" [class.on]="device() === 'mobile'" (click)="device.set('mobile')" title="Phone">
                  <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="6" y="2" width="12" height="20" rx="3"/><path d="M11 18h2"/></svg>
                  Phone
                </button>
                <span class="seg-ink" [style.transform]="device() === 'mobile' ? 'translateX(100%)' : 'translateX(0)'"></span>
              </div>
            </div>
            <div class="pv-body">
              <cmp-email-frame [doc]="previewDoc()" [device]="device()"></cmp-email-frame>
              <div class="pv-empty" *ngIf="!hasContent()">
                <svg width="56" height="56" viewBox="0 0 84 84" fill="none" aria-hidden="true"><circle cx="42" cy="42" r="40" fill="var(--primary-50)"/><rect x="20" y="27" width="44" height="30" rx="6" fill="var(--bg-surface)" stroke="var(--primary-200)" stroke-width="2"/><path d="m22 31 20 14 20-14" stroke="var(--brand-text)" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/></svg>
                <b>Your email appears here</b>
                <span>{{ mode() === 'HTML' ? 'Paste or upload the HTML to see it.' : 'Start writing to see it.' }}</span>
              </div>
            </div>
          </div>
        </section>

        <section class="attach" aria-label="Attachments">
          <button type="button" class="cmp-btn cmp-btn--sm" (click)="fileBox.click()" title="Attach files that every recipient receives">
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21.44 11.05l-9.19 9.19a6 6 0 0 1-8.49-8.49l9.19-9.19a4 4 0 0 1 5.66 5.66l-9.2 9.19a2 2 0 0 1-2.83-2.83l8.49-8.48"/></svg>
            Attach files
          </button>
          <input #fileBox type="file" multiple hidden (change)="onAttach($event)" />
          <span class="achip" *ngFor="let f of files()" [class.achip--new]="f.pending" [title]="f.name">
            <span class="achip-n">{{ f.name }}</span>
            <small>{{ size(f.bytes) }}<ng-container *ngIf="f.pending"> · added on save</ng-container></small>
            <button type="button" (click)="removeFile(f)" [attr.aria-label]="'Remove ' + f.name">
              <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round"><path d="M18 6 6 18M6 6l12 12"/></svg>
            </button>
          </span>
          <span class="attach-note" *ngIf="!files().length">Every recipient gets these files. Up to {{ maxFiles }} files, {{ size(maxTotal) }} in total.</span>
          <span class="attach-note" *ngIf="files().length">{{ files().length }} of {{ maxFiles }} files · {{ size(filesBytes()) }} of {{ size(maxTotal) }} total</span>
        </section>

        <section class="checks" *ngIf="mode() === 'HTML' && report() as r" aria-live="polite">
          <span class="chk chk--ok" *ngIf="r.images && !r.embeddedImages && !r.relativeImages">{{ r.images }} {{ r.images === 1 ? 'image' : 'images' }}, all hosted online</span>
          <span class="chk chk--warn" *ngIf="r.embeddedImages">{{ r.embeddedImages }} embedded {{ r.embeddedImages === 1 ? 'image' : 'images' }}: many mail apps will not show them. Host them online instead.</span>
          <span class="chk chk--bad" *ngIf="r.relativeImages">{{ r.relativeImages }} {{ r.relativeImages === 1 ? 'image has' : 'images have' }} a local address (like images/logo.png) and will not load. Use full https:// addresses.</span>
          <span class="chk chk--ok" *ngIf="r.links">{{ r.links }} {{ r.links === 1 ? 'link' : 'links' }}, click-tracked</span>
          <span class="chk chk--ok" *ngIf="r.responsive">Responsive (adapts to phones)</span>
          <span class="chk chk--warn" *ngIf="r.removable">Contains scripts or forms: they are removed when you save.</span>
          <span class="chk chk--warn" *ngIf="r.foreignTags.length">Tags from another tool ({{ r.foreignTags.slice(0, 3).join(', ') }}) will not be filled in. Use {{ tagFirstName }} and the other fields above.</span>
          <span class="chk chk--warn" *ngIf="r.unknownFields.length">Unknown fields {{ r.unknownFields.join(', ') }} will be left empty.</span>
          <span class="chk chk--bad" *ngIf="htmlBody().trim() && !r.visible">There is nothing to show: add some text or an image.</span>
        </section>

        <footer class="foot">
          <div class="test">
            <button type="button" class="cmp-btn" (click)="sendTest()" [disabled]="!canTest()" [title]="testTitle()">
              <svg *ngIf="!testing()" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="m22 2-7 20-4-9-9-4z"/><path d="M22 2 11 13"/></svg>
              <svg *ngIf="testing()" class="spin" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round"><path d="M21 12a9 9 0 1 1-6.2-8.55"/></svg>
              {{ testing() ? 'Sending…' : 'Send me a test' }}
            </button>
            <span class="test-note" *ngIf="!testedTo()">Goes only to {{ myEmail() || 'you' }}, from your Gmail.</span>
            <span class="test-note test-note--ok" *ngIf="testedTo() as to">
              <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"><path d="m5 12 5 5 9-10"/></svg>
              Sent to {{ to }}. Check your inbox (and Promotions).
            </span>
          </div>
          <span class="spacer"></span>
          <span class="problem" *ngIf="problem() as p">{{ p }}</span>
          <button type="button" class="cmp-btn" (click)="requestClose()">Cancel</button>
          <button type="button" class="cmp-btn cmp-btn--primary" (click)="submit()" [disabled]="!canSave() || submitting">
            {{ submitting ? 'Saving…' : (initialData ? 'Save changes' : 'Add email') }}
          </button>
        </footer>
      </div>
    </div>
  `,
  styles: [`
    :host { display: contents; }
    .overlay { position: fixed; inset: 0; z-index: 1200; display: flex; align-items: center; justify-content: center; padding: 20px; background: var(--bg-overlay); backdrop-filter: blur(5px); animation: cmpFade 0.25s both; }
    /* 20% smaller than before: zoom shrinks the text and spacing too. Percentages are measured in the zoomed element's
       own units, so 100% still means "the whole window": the editor is at most 1056 x 720 on screen and never taller
       or wider than the window. */
    .panel { zoom: 0.8; width: min(1320px, 100%); height: min(900px, 100%); background: var(--bg-surface); border-radius: 20px; box-shadow: 0 30px 80px -20px rgba(10, 14, 35, 0.6); display: flex; flex-direction: column; overflow: hidden; animation: cmpPop 0.4s var(--c-ease) both; }

    .head { display: flex; align-items: flex-start; justify-content: space-between; gap: 12px; padding: 18px 24px 10px; }
    .title { margin: 0; font-size: 20px; font-weight: 800; letter-spacing: -0.02em; }
    .sub { margin: 3px 0 0; font-size: 12.5px; color: var(--c-muted); }
    .x { width: 34px; height: 34px; border: 0; border-radius: 10px; background: transparent; color: var(--c-muted); cursor: pointer; display: inline-flex; align-items: center; justify-content: center; transition: background 0.15s, color 0.15s, transform 0.2s var(--c-ease); }
    .x:hover { background: var(--c-danger-soft); color: var(--c-danger); transform: rotate(90deg); }

    .meta { display: grid; grid-template-columns: minmax(180px, 1fr) minmax(260px, 2fr) minmax(160px, 0.8fr); gap: 12px; padding: 4px 24px 12px; }
    .f { display: flex; flex-direction: column; gap: 5px; min-width: 0; }
    .f > span { font-size: 11.5px; font-weight: 700; color: var(--c-ink-2); letter-spacing: 0.02em; }
    .f i { color: var(--c-danger); font-style: normal; }
    .f .cmp-input, .f .cmp-select { width: 100%; height: 38px; }

    .modes { display: flex; align-items: center; gap: 16px; padding: 0 24px 12px; flex-wrap: wrap; }
    .seg { position: relative; display: inline-flex; padding: 4px; border-radius: 12px; background: var(--bg-surface-subtle); }
    .seg-ink { position: absolute; top: 4px; bottom: 4px; left: 4px; width: calc(50% - 4px); border-radius: 9px; background: var(--bg-surface); box-shadow: 0 2px 8px -2px rgba(10, 14, 35, 0.2); transition: transform 0.3s var(--c-ease); }
    .seg-btn { position: relative; z-index: 1; display: inline-flex; align-items: center; justify-content: center; gap: 7px; min-width: 112px; height: 34px; padding: 0 14px; border: 0; border-radius: 9px; background: transparent; color: var(--c-muted); font: inherit; font-size: 13px; font-weight: 700; cursor: pointer; transition: color 0.2s; }
    .seg-btn.on { color: var(--c-brand); }
    .seg--sm .seg-btn { min-width: 92px; height: 28px; font-size: 12px; padding: 0 10px; }
    .mode-hint { margin: 0; font-size: 12.5px; color: var(--c-muted); }

    .work { position: relative; flex: 1; min-height: 0; display: grid; grid-template-columns: minmax(0, 1fr) minmax(0, 1fr); gap: 0; border-top: 1px solid var(--c-line-2); }
    .pane { min-width: 0; min-height: 0; display: flex; flex-direction: column; }
    .pane--edit { padding: 14px 16px 14px 24px; gap: 10px; overflow: auto; border-right: 1px solid var(--c-line-2); }
    .pane--preview { background: var(--bg-surface-subtle); }

    /* The bubble takes the room there is: at most 680px, and never taller than the editing area, so a short window
       does not cut its top off. */
    .ai-dock { position: absolute; left: 24px; bottom: 14px; z-index: 6; width: min(600px, calc(100% - 48px)); height: min(680px, calc(100% - 28px)); display: flex; align-items: flex-end; --ai-bubble-h: 100%; --ai-bubble-w: 100%; pointer-events: none; }
    .ai-dock > * { pointer-events: auto; }
    .ai-row { display: flex; align-items: center; gap: 10px; flex-wrap: wrap; }
    .ai-hint { font-size: 12px; color: var(--c-muted); }
    .ai-btn { display: inline-flex; align-items: center; gap: 7px; height: 32px; padding: 0 14px; border: 0; border-radius: 999px; color: #fff; font: inherit; font-size: 12.5px; font-weight: 700; cursor: pointer;
              background: linear-gradient(135deg, var(--viz-blue), var(--viz-violet) 60%, var(--viz-blue)); box-shadow: 0 6px 16px -8px rgba(76, 90, 240, .8); transition: transform .15s, box-shadow .15s, filter .15s; }
    .ai-btn:hover { transform: translateY(-1px); filter: brightness(1.06); }
    .ai-btn--on { box-shadow: 0 0 0 3px rgba(124, 77, 255, .28); }
    .ai-btn--sm { height: 30px; padding: 0 14px; font-size: 12.5px; }
    .code-tools { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }
    .spacer { flex: 1; }
    .size { font-size: 12px; font-weight: 700; color: var(--c-muted); font-variant-numeric: tabular-nums; }
    .size--warn { color: var(--c-warn); }
    .fields { display: flex; align-items: center; gap: 6px; flex-wrap: wrap; }
    .fields-l { font-size: 12px; color: var(--c-muted); font-weight: 600; margin-right: 2px; }
    .field { height: 24px; padding: 0 10px; border-radius: 999px; border: 1px dashed var(--border-dark); background: var(--bg-surface-subtle); color: var(--c-brand-2); font: inherit; font-size: 11.5px; font-weight: 700; cursor: pointer; transition: all 0.15s; }
    .field:hover { background: var(--c-brand-soft); border-style: solid; transform: translateY(-1px); }
    .code-wrap { position: relative; flex: 1; min-height: 260px; display: flex; }
    .code { flex: 1; width: 100%; resize: none; border: 1px solid var(--c-line); border-radius: 12px; padding: 12px 14px; font: 12.5px/1.55 ui-monospace, 'Cascadia Code', Consolas, Menlo, monospace; color: var(--text-primary); background: var(--bg-surface); white-space: pre; overflow: auto; tab-size: 2; transition: border-color 0.18s, box-shadow 0.18s, background 0.18s; }
    .code:focus { outline: none; border-color: var(--c-brand-3); box-shadow: 0 0 0 3px var(--c-brand-ring); background: var(--bg-surface); }
    .code::placeholder { color: var(--c-faint); font-family: Inter, system-ui, sans-serif; line-height: 1.6; }
    .code-wrap--hot .code { border-color: var(--c-brand-3); background: var(--primary-50); border-style: dashed; }
    .drop-note { position: absolute; inset: 0; display: flex; align-items: center; justify-content: center; font-weight: 800; color: var(--c-brand-2); pointer-events: none; font-size: 15px; }

    .pv-bar { display: flex; align-items: center; gap: 10px; padding: 10px 16px; border-bottom: 1px solid var(--c-line-2); background: var(--bg-surface); }
    .pv-title { font-size: 12px; font-weight: 800; text-transform: uppercase; letter-spacing: 0.07em; color: var(--c-muted); }
    .pv-as { font-size: 12px; color: var(--c-faint); }
    .pv-as b { color: var(--c-ink-2); }
    .pv-body { position: relative; flex: 1; min-height: 0; }
    .pv-empty { position: absolute; inset: 0; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 4px; background: var(--bg-surface-subtle); text-align: center; font-size: 12.5px; color: var(--c-muted); animation: cmpFade 0.3s both; }
    .pv-empty b { color: var(--c-ink); font-size: 14px; margin-top: 6px; }

    .attach { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; padding: 10px 24px; border-top: 1px solid var(--c-line-2); background: var(--bg-surface); }
    .attach-note { font-size: 12px; color: var(--c-muted); }
    .achip { display: inline-flex; align-items: center; gap: 8px; max-width: 320px; height: 30px; padding: 0 6px 0 12px; border-radius: 999px; background: var(--bg-surface-subtle); border: 1px solid var(--border); font-size: 12.5px; animation: cmpFade 0.25s both; }
    .achip--new { background: var(--primary-50); border-color: var(--primary-200); }
    .achip-n { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-weight: 600; color: var(--c-ink-2); }
    .achip small { color: var(--c-muted); white-space: nowrap; font-size: 11.5px; }
    .achip button { width: 20px; height: 20px; border: 0; border-radius: 50%; background: transparent; color: var(--c-muted); cursor: pointer; display: inline-flex; align-items: center; justify-content: center; flex-shrink: 0; }
    .achip button:hover { background: var(--c-danger-soft); color: var(--c-danger); }
    .checks { display: flex; gap: 6px; flex-wrap: wrap; padding: 10px 24px; border-top: 1px solid var(--c-line-2); background: var(--bg-surface); max-height: 96px; overflow: auto; }
    .chk { font-size: 11.5px; font-weight: 600; padding: 4px 10px; border-radius: 999px; background: var(--bg-surface-subtle); color: var(--c-ink-2); animation: cmpFade 0.3s both; }
    .chk--ok { background: var(--c-send-soft); color: var(--c-send); }
    .chk--warn { background: var(--c-warn-soft); color: var(--c-warn); }
    .chk--bad { background: var(--c-danger-soft); color: var(--c-danger); }

    .foot { display: flex; align-items: center; gap: 10px; padding: 12px 24px; border-top: 1px solid var(--c-line-2); background: var(--bg-surface); flex-wrap: wrap; }
    .test { display: flex; align-items: center; gap: 10px; flex-wrap: wrap; }
    .test-note { font-size: 12px; color: var(--c-muted); }
    .test-note--ok { display: inline-flex; align-items: center; gap: 5px; color: var(--c-send); font-weight: 600; animation: cmpFadeUp 0.3s both; }
    .problem { font-size: 12px; color: var(--c-danger); font-weight: 600; }
    .spin { animation: cmpSpin 0.8s linear infinite; }

    @media (max-width: 1000px) {
      .work { grid-template-columns: 1fr; grid-auto-rows: minmax(360px, auto); overflow: auto; }
      .pane--edit { border-right: 0; border-bottom: 1px solid var(--c-line-2); }
      .meta { grid-template-columns: 1fr; }
      .panel { border-radius: 0; zoom: 1; width: 100%; height: 100%; }
      .overlay { padding: 0; }
    }
  `]
})
export class CampaignEmailStudioComponent implements OnChanges, OnInit, OnDestroy {
  private readonly confirmDialog = inject(ConfirmDialogService);
  private api = inject(CampaignApiService);
  private toast = inject(ToastService);
  private rbac = inject(RbacService);
  readonly google = inject(GoogleConnectionService);

  @Input() initialData?: CampaignEmail;
  @Input({ required: true }) campaignId!: string;
  @Input() ownerName = '';
  @Input() submitting = false;
  /** Which way in to start with for a new email. */
  @Input() startMode: EmailContentType = 'RICH_TEXT';
  /** The campaign's emails, so Gemini can be told about the others. */
  @Input() siblings: CampaignEmail[] = [];
  /** Where the email sits in the journey being designed, when the editor was opened from a journey step. */
  @Input() placement: string | null = null;
  /** Open with the Gemini box showing. */
  @Input() startAi = false;

  aiSource: CampaignSource | null = null;

  ngOnChanges(): void {
    this.aiSource = {
      campaignId: this.campaignId,
      emailId: this.initialData?.id ?? null,
      emails: this.siblings.filter(e => e.id !== this.initialData?.id)
        .map(e => ({ id: e.id, name: e.name, designed: e.contentType === 'HTML' && !!e.bodyHtml?.trim() })),
      placement: this.placement
    };
  }

  /** The email, plus what changed about its files: new ones to upload and existing ones to remove. */
  @Output() save = new EventEmitter<EmailStudioSave>();
  @Output() cancel = new EventEmitter<void>();

  @ViewChild('codeBox') codeBox?: ElementRef<HTMLTextAreaElement>;

  readonly fields = MERGE_FIELDS;
  readonly tagFirstName = '{{firstName}}';
  readonly tagUnsubscribe = '{{unsubscribeUrl}}';
  readonly subjectHint = 'Subject line. Merge fields like {{firstName}} work here too';

  name = '';
  subject = '';

  readonly mode = signal<EmailContentType>('RICH_TEXT');
  readonly device = signal<'desktop' | 'mobile'>('desktop');
  readonly richBody = signal('');
  readonly htmlBody = signal('');
  readonly previewDoc = signal('');
  readonly report = signal<HtmlReport | null>(null);
  readonly dropHot = signal(false);
  readonly testing = signal(false);
  readonly testedTo = signal<string | null>(null);

  private initialJson = '';
  private timer: ReturnType<typeof setTimeout> | null = null;

  readonly myEmail = computed(() => this.rbac.profile()?.email ?? '');

  // ─── Attachments ───────────────────────────────────────────────────────

  readonly maxFiles = ATTACH_MAX_FILES;
  readonly maxFile = ATTACH_MAX_FILE_BYTES;
  readonly maxTotal = ATTACH_MAX_TOTAL_BYTES;

  /** Files the email already carries, as saved. Removing one only marks it; nothing changes until Save. */
  private readonly savedFiles = signal<EmailAttachment[]>([]);
  private readonly removedIds = signal<Set<string>>(new Set());
  /** Files chosen now, uploaded after the email is saved. */
  private readonly chosenFiles = signal<File[]>([]);

  /** What the email will carry: saved files not marked for removal, then the newly chosen ones. */
  readonly files = computed<AttachedRow[]>(() => [
    ...this.savedFiles().filter(f => !this.removedIds().has(f.id))
      .map(f => ({ key: f.id, name: f.fileName, bytes: f.sizeBytes, pending: false, id: f.id, file: null })),
    ...this.chosenFiles().map((f, i) => ({ key: 'new-' + i, name: f.name, bytes: f.size, pending: true, id: null, file: f }))
  ]);
  readonly filesBytes = computed(() => this.files().reduce((sum, f) => sum + f.bytes, 0));

  onAttach(event: Event): void {
    const input = event.target as HTMLInputElement;
    const chosen = Array.from(input.files ?? []);
    input.value = '';
    if (!chosen.length) return;
    const check = checkNewFiles(this.files().length, this.filesBytes(), chosen);
    if (check.accepted.length) {
      this.chosenFiles.update(list => [...list, ...check.accepted]);
      this.touch();
    }
    check.problems.forEach(p => this.toast.error(p));
  }

  removeFile(row: AttachedRow): void {
    if (row.file) this.chosenFiles.update(list => list.filter(f => f !== row.file));
    else if (row.id) this.removedIds.update(s => new Set(s).add(row.id!));
    this.touch();
  }

  ngOnInit(): void {
    const e = this.initialData;
    this.savedFiles.set(e?.attachments ?? []);
    if (e) {
      this.name = e.name;
      this.subject = e.subject;
      this.mode.set(e.contentType ?? 'RICH_TEXT');
      (e.contentType === 'HTML' ? this.htmlBody : this.richBody).set(e.bodyHtml);
    } else {
      this.mode.set(this.startMode);
    }
    if (this.startAi) (this.mode() === 'HTML' ? this.aiHtml : this.aiText).set(true);
    this.refreshPreview();
    this.initialJson = this.snapshot();
    this.google.load();
  }

  ngOnDestroy(): void {
    if (this.timer) clearTimeout(this.timer);
  }

  // ─── Content ───────────────────────────────────────────────────────────

  setMode(mode: EmailContentType): void {
    this.mode.set(mode);
    this.testedTo.set(null);
    this.refreshPreview();
  }

  currentBody(): string {
    return this.mode() === 'HTML' ? this.htmlBody() : this.richBody();
  }

  hasContent(): boolean {
    const body = this.currentBody();
    if (this.mode() === 'HTML') return this.report()?.visible ?? false;
    return body.replace(/<[^>]*>/g, '').trim().length > 0 || /<img\b/i.test(body);
  }

  onCode(value: string): void {
    const cleaned = stripCodeFence(value);
    if (cleaned !== value) {
      this.toast.info('Removed the ``` code fence from the pasted HTML. It is not part of the email.');
      value = cleaned;
    }
    this.htmlBody.set(value);
    this.touch();
  }

  touch(): void {
    this.testedTo.set(null);
    this.schedulePreview();
  }

  insertField(tag: string): void {
    const ta = this.codeBox?.nativeElement;
    if (!ta) return;
    ta.focus();
    ta.setRangeText(tag, ta.selectionStart, ta.selectionEnd, 'end');
    this.onCode(ta.value);
  }

  async pasteFromClipboard(): Promise<void> {
    try {
      const text = await navigator.clipboard.readText();
      if (!text.trim()) {
        this.toast.info('The clipboard is empty. Copy the HTML first.');
        return;
      }
      this.onCode(text);
    } catch {
      this.toast.info('Your browser blocked clipboard access. Click in the box and press Ctrl+V instead.');
      this.codeBox?.nativeElement.focus();
    }
  }

  // ─── Gemini ────────────────────────────────────────────────────────────

  /** The bubbles are open or closed independently; each keeps its own conversation while this editor is open. */
  readonly textIntro = 'I can read what is ticked above, so just say what this email should do and who it is for. I will write it with merge fields like {{firstName}}, and you can ask me to change anything.';
  readonly htmlIntro = 'I can read what is ticked above, so say what this email should do and how it should look. I will design it and it appears in the preview. Then ask for fixes, like a darker header or a link in the button.';
  readonly aiText = signal(false);
  readonly aiHtml = signal(false);

  /** What Gemini is given when asked for a change: the draft and subject exactly as they are now. */
  readonly textDraft = () => ({ body: this.richBody(), subject: this.subject });
  readonly htmlDraft = () => ({ body: this.htmlBody(), subject: this.subject });

  applyText(r: { body?: string; subject?: string }): void {
    if (r.body !== undefined) this.richBody.set(r.body);
    if (r.subject !== undefined) this.subject = r.subject;
    this.touch();
  }

  applyHtml(r: { body?: string; subject?: string }): void {
    if (r.subject !== undefined) this.subject = r.subject;
    if (r.body !== undefined) this.onCode(r.body);
    else this.touch();
  }

  clearHtml(): void {
    this.onCode('');
    this.codeBox?.nativeElement.focus();
  }

  onFile(event: Event): void {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0];
    input.value = '';
    if (file) this.readFile(file);
  }

  onDragOver(event: DragEvent): void {
    if (event.dataTransfer?.types.includes('Files')) {
      event.preventDefault();
      this.dropHot.set(true);
    }
  }

  onDrop(event: DragEvent): void {
    this.dropHot.set(false);
    const file = event.dataTransfer?.files?.[0];
    if (!file) return;
    event.preventDefault();
    this.readFile(file);
  }

  private readFile(file: File): void {
    if (file.size > MAX_FILE_BYTES) {
      this.toast.error('That file is larger than 1 MB. Emails this large get clipped by Gmail.');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      this.mode.set('HTML');
      this.onCode(String(reader.result ?? ''));
      if (!this.name.trim()) this.name = file.name.replace(/\.(html?|htm)$/i, '').replace(/[-_]+/g, ' ');
    };
    reader.onerror = () => this.toast.error('Could not read that file.');
    reader.readAsText(file);
  }

  // ─── Preview ───────────────────────────────────────────────────────────

  private schedulePreview(): void {
    if (this.timer) clearTimeout(this.timer);
    this.timer = setTimeout(() => this.refreshPreview(), 250);
  }

  private refreshPreview(): void {
    const html = this.mode() === 'HTML';
    this.report.set(html ? checkHtml(this.htmlBody()) : null);
    const body = this.currentBody();
    this.previewDoc.set(body.trim() ? buildPreviewDoc(body, this.mode(), this.ownerName || 'Your name') : '');
  }

  size(bytes: number): string {
    return formatSize(bytes);
  }

  sizeLabel(): string {
    const r = this.report();
    return r ? (r.clipped ? '⚠ ' : '') + formatSize(r.bytes) : '';
  }

  // ─── Test send ─────────────────────────────────────────────────────────

  private googleBroken(): boolean {
    return this.google.needsAttention();
  }

  canTest(): boolean {
    return !this.testing() && !this.googleBroken() && !!this.subject.trim() && this.hasContent();
  }

  testTitle(): string {
    if (this.googleBroken()) return 'Reconnect Google first';
    if (!this.subject.trim()) return 'Add a subject first';
    if (!this.hasContent()) return 'Add the email content first';
    return 'Send this email to yourself';
  }

  sendTest(): void {
    if (!this.canTest()) return;
    this.testing.set(true);
    this.api.testEmail(this.campaignId, this.request(), this.initialData?.id).subscribe({
      next: res => {
        this.testing.set(false);
        this.testedTo.set(res.data.sentTo);
      },
      error: (err: HttpErrorResponse) => {
        this.testing.set(false);
        this.toast.error(err.error?.error?.message ?? 'Could not send the test');
      }
    });
  }

  // ─── Save ──────────────────────────────────────────────────────────────

  problem(): string {
    if (!this.name.trim()) return 'Give the email a name.';
    if (!this.subject.trim()) return 'Add a subject.';
    if (this.mode() === 'HTML' && this.htmlBody().trim() && !this.report()?.visible) return 'The HTML has nothing to show.';
    if (this.mode() === 'HTML' && !this.htmlBody().trim()) return 'Paste or upload the HTML.';
    return '';
  }

  canSave(): boolean {
    return this.problem() === '';
  }

  private request(): CampaignEmailRequest {
    return {
      name: this.name.trim(),
      subject: this.subject.trim(),
      bodyHtml: this.currentBody(),
      contentType: this.mode()
    };
  }

  submit(): void {
    if (this.canSave() && !this.submitting) {
      this.save.emit({ request: this.request(), files: [...this.chosenFiles()], removedAttachmentIds: [...this.removedIds()] });
    }
  }

  private snapshot(): string {
    return JSON.stringify([this.name, this.subject, this.mode(), this.richBody(), this.htmlBody(),
      this.chosenFiles().length, [...this.removedIds()]]);
  }

  async requestClose(): Promise<void> {
    if (this.snapshot() !== this.initialJson && !(await this.confirmDialog.confirm({ title: 'Unsaved changes', message: 'Close without saving your changes?', confirmText: 'Close without saving', confirmTheme: 'warning', icon: 'warning' }))) return;
    this.cancel.emit();
  }

  onBackdrop(event: MouseEvent): void {
    if (event.target === event.currentTarget) this.requestClose();
  }

  @HostListener('document:keydown', ['$event'])
  onKey(event: KeyboardEvent): void {
    if (event.key === 'Escape') this.requestClose();
    if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 's') {
      event.preventDefault();
      this.submit();
    }
  }
}
