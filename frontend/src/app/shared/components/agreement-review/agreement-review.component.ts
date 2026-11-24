import { ChangeDetectionStrategy, ChangeDetectorRef, Component, ElementRef, EventEmitter, HostListener, Input, OnChanges, Output, computed, inject, signal } from '@angular/core';
import { ConfirmDialogService } from '../../../core/services/confirm-dialog.service';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { AgreementPart, CommentAnchor, CommentSide, EditComment, NewComment, NewReply, ReviewComment, SignatureMark } from './agreement-review.model';

/** A callback the page calls when the server answered: true clears the box, false keeps what was typed. */
export type Done = (ok: boolean) => void;

interface Floating extends CommentAnchor { x: number; y: number; }

/**
 * The agreement as a page with comments beside it, like comments in a Word document. Used on the customer's signing page
 * and on the contract's review page in the CRM.
 *
 * Point at a part (a clause, a heading, a product in a schedule) and press Comment, or select some words and comment on
 * them. Threads are listed in the order of the document; each shows what it is about, the words quoted and the replies.
 * The page that uses it does the saving: every output carries a done callback.
 */
@Component({
  selector: 'crm-agreement-review',
  standalone: true,
  imports: [CommonModule, FormsModule],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="ar" [class.ar--stack]="stacked" [style.--ar-h]="boxHeight()">
      <!-- ═══ the document: a box of fixed size that scrolls inside ═══ -->
      <div class="doc-wrap" id="ar-doc-scroll" (scroll)="hideFloating()" tabindex="0" aria-label="The agreement, scrollable">
        <article class="paper" (mouseup)="onSelect()" (keyup)="onSelect()" (touchend)="onSelectSoon()" aria-label="The agreement">
          <ng-container *ngFor="let p of parts; trackBy: byKey">
            <div class="part" [attr.data-key]="p.key" [attr.data-label]="p.label" [ngClass]="'k-' + p.kind"
                 [class.commentable]="p.commentable && canComment" [class.has]="countFor(p) > 0" [class.lit]="lit() === p.key"
                 (click)="touchPart(p)">

              <ng-container [ngSwitch]="p.kind">
                <h1 *ngSwitchCase="'TITLE'" class="t-title"><ng-container *ngTemplateOutlet="runsT; context: { $implicit: p }"></ng-container></h1>
                <p *ngSwitchCase="'SUBTITLE'" class="t-sub"><ng-container *ngTemplateOutlet="runsT; context: { $implicit: p }"></ng-container></p>
                <h2 *ngSwitchCase="'HEADING'" class="t-h"><ng-container *ngTemplateOutlet="runsT; context: { $implicit: p }"></ng-container></h2>
                <h3 *ngSwitchCase="'SUBHEADING'" class="t-sh"><ng-container *ngTemplateOutlet="runsT; context: { $implicit: p }"></ng-container></h3>
                <p *ngSwitchCase="'CLAUSE'" class="t-clause"><span class="num">{{ p.number }}</span><span><ng-container *ngTemplateOutlet="runsT; context: { $implicit: p }"></ng-container></span></p>
                <p *ngSwitchCase="'SUBCLAUSE'" class="t-subclause"><span class="num">{{ p.number }}</span><span><ng-container *ngTemplateOutlet="runsT; context: { $implicit: p }"></ng-container></span></p>
                <p *ngSwitchCase="'PARAGRAPH'" class="t-p"><ng-container *ngTemplateOutlet="runsT; context: { $implicit: p }"></ng-container></p>

                <div *ngSwitchCase="'BOX'" class="t-box">
                  <div *ngFor="let r of p.rows" class="box-cell"><span>{{ r.cells[0] }}:</span> <strong>{{ r.cells[1] }}</strong></div>
                </div>

                <div *ngSwitchCase="'SIGNATURES'" class="t-sign">
                  <div class="sign-col" *ngFor="let col of [0, 1]">
                    <div class="sign-head">{{ p.rows?.[0]?.cells?.[col] }}</div>
                    <div class="sign-box" [class.signed]="signatures[col]?.signed">
                      <span class="sign-label">Signature</span>
                      @if (signatures[col]?.signed) {
                        @if (signatures[col]!.type !== 'TYPED' && signatures[col]!.image) {
                          <img class="sign-img" [src]="signatures[col]!.image" alt="Signature" />
                        } @else {
                          <span class="sign-typed">{{ signatures[col]!.text }}</span>
                        }
                        <span class="sign-when" *ngIf="signatures[col]!.signedAt">Signed {{ signatures[col]!.signedAt | date:'d MMM y, h:mm a' }}</span>
                      }
                    </div>
                    <div class="sign-line" *ngFor="let r of (p.rows ?? []).slice(1)">{{ r.cells[col] }}</div>
                  </div>
                </div>

                <div *ngSwitchCase="'SCHEDULE'" class="t-sched">
                  <h3 class="t-sh">{{ p.label }}</h3>
                  <div class="tbl-wrap">
                    <table class="tbl">
                      <ng-container *ngFor="let r of p.rows">
                        <tr *ngIf="r.header"><th *ngFor="let h of r.cells">{{ h }}</th></tr>
                        <tr *ngIf="!r.header && !r.total" class="row" [attr.data-row-key]="r.key" [attr.data-label]="r.label"
                            [class.has]="r.key && rowCount(r.key) > 0" [class.lit]="lit() === r.key">
                          <td *ngFor="let cell of r.cells; let i = index" [class.prod]="i === 0">
                            {{ cell }}
                            <button *ngIf="i === 0 && r.key && canComment" type="button" class="row-btn" (click)="startOn(r.key!, r.label || p.label, null); $event.stopPropagation()"
                                    [attr.aria-label]="'Comment on ' + r.label">Comment</button>
                            <button *ngIf="i === 0 && r.key && rowCount(r.key) > 0" type="button" class="count" (click)="showThreadsOf(r.key!); $event.stopPropagation()">{{ rowCount(r.key) }}</button>
                          </td>
                        </tr>
                      </ng-container>
                      <tr *ngIf="productRows(p) === 0"><td [attr.colspan]="7" class="empty-row">No items</td></tr>
                    </table>
                  </div>
                  <div class="totals">
                    <ng-container *ngFor="let r of p.rows"><div *ngIf="r.total" class="tot" [class.grand]="r.cells[0] === 'Grand Total'"><span>{{ r.cells[0] }}</span><strong>{{ r.cells[1] }}</strong></div></ng-container>
                  </div>
                </div>

                <div *ngSwitchCase="'TABLE'" class="tbl-wrap">
                  <table class="tbl">
                    <ng-container *ngFor="let r of p.rows">
                      <tr *ngIf="r.header"><th *ngFor="let h of r.cells">{{ h }}</th></tr>
                      <tr *ngIf="!r.header" class="row" [attr.data-row-key]="r.key" [attr.data-label]="r.label" [class.lit]="lit() === r.key"><td *ngFor="let cell of r.cells">{{ cell }}</td></tr>
                    </ng-container>
                  </table>
                </div>
              </ng-container>

              <div class="gutter" *ngIf="p.commentable">
                <button *ngIf="canComment" type="button" class="add" (click)="startOn(p.key, p.label, null); $event.stopPropagation()" [attr.aria-label]="'Comment on ' + p.label" title="Comment on {{ p.label }}">
                  <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/><line x1="12" y1="8" x2="12" y2="13"/><line x1="9.5" y1="10.5" x2="14.5" y2="10.5"/></svg>
                </button>
                <button *ngIf="countFor(p) > 0" type="button" class="count" (click)="showThreadsOf(p.key); $event.stopPropagation()" [attr.aria-label]="countFor(p) + ' comments on ' + p.label">{{ countFor(p) }}</button>
              </div>
            </div>
          </ng-container>
        </article>

        <button *ngIf="floating() as f" type="button" class="sel-btn" [style.left.px]="f.x" [style.top.px]="f.y"
                (mousedown)="$event.preventDefault()" (click)="startOn(f.key, f.label, f.quote)" id="ar-comment-selection">Comment on this</button>
      </div>

      <!-- ═══ the comments ═══ -->
      <aside class="panel" aria-label="Comments">
        <div class="panel-head">
          <div class="ph-title">Comments <span class="ph-count">{{ openCount() }} open<ng-container *ngIf="resolvedCount()"> · {{ resolvedCount() }} resolved</ng-container></span></div>
          <div class="seg" role="radiogroup" aria-label="Show">
            <button type="button" *ngFor="let f of filters" [class.on]="filter() === f.value" (click)="filter.set(f.value)" role="radio" [attr.aria-checked]="filter() === f.value">{{ f.label }}</button>
          </div>
        </div>

        <div class="composer" *ngIf="anchor() as a" id="ar-composer">
          <div class="cp-on">Comment on <strong>{{ a.label }}</strong></div>
          <blockquote class="quote" *ngIf="a.quote">{{ a.quote }}</blockquote>
          <textarea class="ta" rows="4" [(ngModel)]="text" maxlength="4000" [placeholder]="side === 'CUSTOMER' ? 'What would you like changed, and why?' : 'Your comment'" id="ar-new-text" #newText></textarea>
          <label class="internal" *ngIf="allowInternal"><input type="checkbox" [(ngModel)]="internal" /> Internal note (only Econz sees it)</label>
          <div class="cp-actions">
            <button type="button" class="b" (click)="cancelNew()">Cancel</button>
            <button type="button" class="b b--primary" [disabled]="busy || !text.trim()" (click)="submitNew()" id="ar-add">Add comment</button>
          </div>
        </div>

        <button *ngIf="canComment && !anchor()" type="button" class="whole" (click)="startOn(null, 'The whole agreement', null)" id="ar-comment-whole">+ Comment on the whole agreement</button>
        <p class="hint" *ngIf="canComment && !anchor()">Point at a clause or a product and press the comment button beside it, or select some words to comment on them.</p>

        <div class="threads">
          <article class="th" *ngFor="let t of visibleThreads(); trackBy: byId" [id]="'th-' + t.id" [class.resolved]="t.status === 'RESOLVED'"
                   [class.lit]="lit() === t.anchorKey" [class.draft]="t.draft" [class.internal]="t.internal">
            <header class="th-head">
              <button type="button" class="th-on" (click)="goTo(t)" [disabled]="!t.anchorKey || isOutdated(t)">{{ t.anchorLabel || 'The whole agreement' }}</button>
              <span class="tag tag--old" *ngIf="isOutdated(t)" title="The wording this was about has changed">Earlier wording</span>
              <span class="tag tag--draft" *ngIf="t.draft">Not sent yet</span>
              <span class="tag tag--int" *ngIf="t.internal">Internal</span>
              <span class="tag tag--ok" *ngIf="t.status === 'RESOLVED'">Resolved</span>
              <span class="tag">Round {{ t.round }}</span>
            </header>
            <blockquote class="quote" *ngIf="t.quote">{{ t.quote }}</blockquote>

            <ng-container *ngTemplateOutlet="msgT; context: { $implicit: t, root: true }"></ng-container>
            <ng-container *ngFor="let r of t.replies"><ng-container *ngTemplateOutlet="msgT; context: { $implicit: r, root: false }"></ng-container></ng-container>

            <div class="th-foot" *ngIf="t.status === 'RESOLVED' && t.resolvedBy">Resolved by {{ t.resolvedBy }}<ng-container *ngIf="t.resolvedAt"> · {{ when(t.resolvedAt) }}</ng-container></div>

            <div class="reply" *ngIf="replyTo() === t.id; else replyBtns">
              <textarea class="ta" rows="3" [(ngModel)]="replyText" maxlength="4000" placeholder="Your reply" [id]="'ar-reply-' + t.id"></textarea>
              <label class="internal" *ngIf="allowInternal && !t.internal"><input type="checkbox" [(ngModel)]="replyInternal" /> Internal (only Econz sees it)</label>
              <div class="cp-actions">
                <button type="button" class="b" (click)="replyTo.set(null)">Cancel</button>
                <button type="button" class="b b--primary" [disabled]="busy || !replyText.trim()" (click)="submitReply(t)">Reply</button>
              </div>
            </div>
            <ng-template #replyBtns>
              <div class="th-actions" *ngIf="canComment">
                <button type="button" class="lnk" (click)="openReply(t)" *ngIf="!(t.draft && side === 'CUSTOMER') || t.replies.length" [id]="'ar-reply-btn-' + t.id">Reply</button>
                <button type="button" class="lnk" *ngIf="canResolve" (click)="resolve.emit({ id: t.id, resolved: t.status !== 'RESOLVED', done: noop })">{{ t.status === 'RESOLVED' ? 'Reopen' : 'Resolve' }}</button>
              </div>
            </ng-template>
          </article>

          <p class="empty" *ngIf="!visibleThreads().length">{{ threads.length ? 'Nothing here with this filter.' : 'No comments yet.' }}</p>
        </div>
      </aside>
    </div>

    <ng-template #runsT let-p>
      <ng-container *ngFor="let r of p.runs"><a *ngIf="r.link" [href]="r.text" target="_blank" rel="noopener">{{ r.text }}</a><strong *ngIf="!r.link && r.bold">{{ r.text }}</strong><em *ngIf="!r.link && !r.bold && r.italic">{{ r.text }}</em><ng-container *ngIf="!r.link && !r.bold && !r.italic">{{ r.text }}</ng-container></ng-container>
    </ng-template>

    <ng-template #msgT let-m let-root="root">
      <div class="msg" [class.msg--econz]="m.side === 'ECONZ'" [class.msg--reply]="!root">
        <div class="msg-head">
          <span class="who">{{ m.authorName }}</span>
          <span class="side" [class.side--econz]="m.side === 'ECONZ'">{{ m.side === 'ECONZ' ? 'Econz' : 'Customer' }}</span>
          <span class="tag tag--draft" *ngIf="!root && m.draft">Not sent yet</span>
          <span class="tag tag--int" *ngIf="!root && m.internal">Internal</span>
          <span class="when">{{ when(m.createdAt) }}</span>
        </div>
        <ng-container *ngIf="editing() !== m.id; else editT"><div class="body">{{ m.body }}</div></ng-container>
        <ng-template #editT>
          <textarea class="ta" rows="3" [(ngModel)]="editText" maxlength="4000"></textarea>
          <div class="cp-actions">
            <button type="button" class="b" (click)="editing.set(null)">Cancel</button>
            <button type="button" class="b b--primary" [disabled]="busy || !editText.trim()" (click)="submitEdit(m)">Save</button>
          </div>
        </ng-template>
        <div class="msg-actions" *ngIf="m.mine && editing() !== m.id && ((side === 'CUSTOMER' && m.draft) || side === 'ECONZ')">
          <button type="button" class="lnk" *ngIf="side === 'CUSTOMER'" (click)="startEdit(m)">Edit</button>
          <button type="button" class="lnk lnk--bad" (click)="removeComment(m)">Delete</button>
        </div>
      </div>
    </ng-template>
  `,
  styles: [`
    :host { display: block; --ar-ink: var(--text-secondary); --ar-muted: var(--text-muted); --ar-line: var(--border); --ar-brand: var(--brand-text); --ar-accent: var(--brand-text);
      --ar-hl: var(--text-on-primary); --ar-hl-line: var(--warning); --ar-panel: var(--c-surface, var(--text-on-primary)); --ar-panel-2: var(--c-surface-2, var(--text-on-primary));
      --ar-text: var(--c-ink, var(--text-primary)); --ar-text-2: var(--c-muted, var(--text-muted)); --ar-border: var(--c-line, var(--border)); }
    .ar { display: grid; grid-template-columns: minmax(0, 1fr) 360px; gap: 16px; align-items: start; }
    /* the document and the comments are two boxes of the same fixed height; each scrolls inside itself, so the page does not grow */
    .doc-wrap { min-width: 0; position: relative; height: var(--ar-h, 600px); overflow-y: auto; overscroll-behavior: contain; padding: 14px;
      background: var(--ar-desk, var(--bg-surface-subtle)); border: 1px solid var(--ar-desk-line, var(--ar-line)); border-radius: 12px; box-sizing: border-box; color-scheme: light; }
    .doc-wrap:focus-visible { outline: 2px solid var(--ar-accent); outline-offset: 2px; }
    .paper { background: var(--bg-surface); color: var(--ar-ink); border: 1px solid var(--ar-line); border-radius: 10px; padding: 36px 44px 44px 40px;
      box-shadow: 0 1px 2px rgba(10, 14, 35, .05), 0 14px 32px -20px rgba(10, 14, 35, .3); font-family: 'Georgia', 'Times New Roman', serif;
      font-size: 14px; line-height: 1.6; color-scheme: light; }
    .part { position: relative; padding: 2px 34px 2px 8px; margin: 0 -8px; border-radius: 6px; transition: background .12s; }
    .part.commentable:hover, .part.commentable:focus-within { background: var(--bg-surface); }
    .part.has { background: var(--ar-hl); box-shadow: inset 3px 0 0 var(--ar-hl-line); }
    .part.lit, .row.lit td { background: var(--warning-bg) !important; }
    .gutter { position: absolute; right: 2px; top: 4px; display: flex; flex-direction: column; gap: 4px; align-items: center; }
    .add { width: 26px; height: 26px; border-radius: 8px; border: 1px solid var(--primary-200); background: var(--bg-surface); color: var(--ar-accent); display: grid; place-items: center;
      cursor: pointer; opacity: 0; transition: opacity .12s; padding: 0; }
    .part:hover .add, .part:focus-within .add, .part.touched .add { opacity: 1; }
    .add:focus-visible { opacity: 1; outline: 2px solid var(--ar-accent); }
    .count { min-width: 22px; height: 20px; padding: 0 6px; border-radius: 99px; border: 0; background: var(--viz-amber); color: var(--warning); font: 700 11px/20px system-ui, sans-serif; cursor: pointer; }
    .t-title { text-align: center; color: var(--ar-brand); font-size: 21px; letter-spacing: .02em; margin: 6px 0 2px; }
    .t-sub { text-align: center; color: var(--ar-muted); font-style: italic; margin: 0 0 12px; }
    .t-h { color: var(--ar-brand); font-size: 15px; text-decoration: underline; margin: 18px 0 6px; padding-top: 10px; border-top: 1px solid var(--ar-line); }
    .t-sh { color: var(--ar-brand); font-size: 14px; text-decoration: underline; margin: 14px 0 6px; }
    .t-clause, .t-subclause { display: grid; grid-template-columns: 38px 1fr; margin: 4px 0; text-align: justify; }
    .t-subclause { margin-left: 38px; grid-template-columns: 30px 1fr; }
    .num { font-weight: 700; }
    .t-p { margin: 6px 0; text-align: justify; }
    .paper a { color: var(--ar-accent); word-break: break-all; }
    .t-box { display: grid; grid-template-columns: 1fr 1fr; border: 1px solid var(--primary-200); background: var(--primary-100); margin: 6px auto 14px; max-width: 88%;
      font-family: system-ui, sans-serif; font-size: 13px; }
    .box-cell { padding: 8px 10px; } .box-cell + .box-cell { border-left: 1px solid var(--primary-200); }
    .t-sign { display: grid; grid-template-columns: 1fr 1fr; gap: 0; border: 1px solid var(--primary-200); margin: 10px 0; font-family: system-ui, sans-serif; font-size: 12.5px; }
    .sign-col + .sign-col { border-left: 1px solid var(--primary-200); }
    .sign-head { background: var(--ar-brand); color: var(--text-on-primary); font-weight: 700; padding: 7px 9px; }
    .sign-box { min-height: 48px; padding: 6px 9px; color: var(--ar-muted); border-bottom: 1px solid var(--primary-200); display: flex; flex-direction: column; gap: 2px; }
    .sign-label { font-size: 11.5px; }
    .sign-img { max-width: 170px; max-height: 46px; object-fit: contain; align-self: flex-start; }
    .sign-typed { font-family: 'Times New Roman', Georgia, serif; font-style: italic; font-size: 20px; color: var(--ar-ink); line-height: 1.2; }
    .sign-when { font-size: 10.5px; color: var(--ar-muted); }
    .sign-line { padding: 6px 9px; border-bottom: 1px solid var(--border); } .sign-line:last-child { border-bottom: 0; }
    .tbl-wrap { overflow-x: auto; margin: 6px 0 10px; }
    .tbl { width: 100%; border-collapse: collapse; font-family: system-ui, sans-serif; font-size: 12.5px; }
    .tbl th { background: var(--ar-brand); color: var(--text-on-primary); text-align: left; padding: 6px 8px; font-weight: 700; white-space: nowrap; }
    .tbl td { border: 1px solid var(--primary-200); padding: 6px 8px; vertical-align: top; white-space: pre-line; }
    .tbl .row.has td { background: var(--ar-hl); }
    .prod { position: relative; min-width: 180px; padding-right: 64px !important; }
    .row-btn { position: absolute; right: 4px; top: 4px; border: 1px solid var(--primary-200); background: var(--bg-surface); color: var(--ar-accent); border-radius: 7px; font: 600 11px system-ui, sans-serif;
      padding: 2px 7px; cursor: pointer; opacity: 0; transition: opacity .12s; }
    .row:hover .row-btn, .row-btn:focus-visible { opacity: 1; }
    .prod .count { position: absolute; right: 4px; bottom: 4px; }
    .empty-row { color: var(--ar-muted); text-align: center; }
    .totals { display: flex; flex-direction: column; align-items: flex-end; gap: 2px; font-family: system-ui, sans-serif; font-size: 12.5px; margin-bottom: 8px; }
    .tot { display: flex; gap: 18px; } .tot span { color: var(--ar-muted); } .tot.grand { color: var(--ar-accent); font-weight: 700; } .tot.grand span { color: inherit; }
    .sel-btn { position: fixed; z-index: 50; transform: translate(-50%, -110%); background: var(--primary); color: var(--text-on-primary); border: 0; border-radius: 9px; padding: 7px 12px;
      font: 700 12.5px system-ui, sans-serif; box-shadow: 0 8px 20px -8px rgba(10, 14, 35, .8); cursor: pointer; white-space: nowrap; }

    .panel { height: var(--ar-h, 600px); overflow-y: auto; overscroll-behavior: contain; box-sizing: border-box; background: var(--ar-panel); border: 1px solid var(--ar-border);
      border-radius: 12px; padding: 12px; display: flex; flex-direction: column; gap: 10px; color: var(--ar-text); font-family: inherit; }
    .panel-head { display: flex; flex-direction: column; gap: 8px; }
    .ph-title { font-weight: 800; font-size: 15px; } .ph-count { font-weight: 600; font-size: 12px; color: var(--ar-text-2); margin-left: 6px; }
    .seg { display: inline-flex; gap: 3px; padding: 3px; border-radius: 9px; background: var(--ar-panel-2); border: 1px solid var(--ar-border); align-self: flex-start; }
    .seg button { border: 0; background: none; font: inherit; font-size: 12px; font-weight: 700; padding: 4px 10px; border-radius: 7px; color: var(--ar-text-2); cursor: pointer; }
    .seg button.on { background: var(--ar-panel); color: var(--ar-text); box-shadow: 0 1px 2px rgba(0,0,0,.08); }
    .composer { border: 1px solid var(--primary); background: color-mix(in srgb, var(--primary-50) 70%, var(--ar-panel)); border-radius: 10px; padding: 10px; display: flex; flex-direction: column; gap: 8px; }
    .cp-on { font-size: 12.5px; color: var(--ar-text-2); } .cp-on strong { color: var(--ar-text); }
    .quote { margin: 0; padding: 6px 9px; border-left: 3px solid var(--ar-hl-line); background: color-mix(in srgb, var(--ar-hl) 80%, var(--ar-panel)); color: var(--warning);
      font-size: 12.5px; border-radius: 0 6px 6px 0; white-space: pre-line; max-height: 110px; overflow: auto; font-style: italic; }
    .ta { width: 100%; box-sizing: border-box; border: 1px solid var(--ar-border); border-radius: 8px; padding: 8px 10px; font: inherit; font-size: 13px; resize: vertical;
      background: var(--ar-panel); color: var(--ar-text); }
    .ta:focus { outline: none; border-color: var(--ar-accent); box-shadow: 0 0 0 3px rgba(11, 111, 168, .18); }
    .internal { display: flex; gap: 6px; align-items: center; font-size: 12px; color: var(--ar-text-2); }
    .cp-actions { display: flex; justify-content: flex-end; gap: 6px; }
    .b { border: 1px solid var(--ar-border); background: var(--ar-panel); color: var(--ar-text); border-radius: 8px; padding: 5px 12px; font: inherit; font-size: 12.5px; font-weight: 700; cursor: pointer; }
    .b--primary { background: var(--primary); border-color: var(--primary); color: var(--text-on-primary); }
    .b:disabled { opacity: .5; cursor: not-allowed; }
    .whole { border: 1px dashed var(--primary); background: none; color: var(--ar-accent); border-radius: 9px; padding: 8px; font: inherit; font-size: 12.5px; font-weight: 700; cursor: pointer; }
    .hint { margin: -4px 0 0; font-size: 12px; color: var(--ar-text-2); line-height: 1.45; }
    .threads { display: flex; flex-direction: column; gap: 8px; }
    .th { border: 1px solid var(--ar-border); border-radius: 10px; padding: 9px 10px; background: var(--ar-panel); display: flex; flex-direction: column; gap: 6px; }
    .th.lit { border-color: var(--ar-hl-line); box-shadow: 0 0 0 2px color-mix(in srgb, var(--ar-hl-line) 45%, transparent); }
    .th.resolved { opacity: .72; }
    .th.draft { border-style: dashed; }
    .th.internal { background: var(--ar-panel-2); }
    .th-head { display: flex; flex-wrap: wrap; gap: 5px; align-items: center; }
    .th-on { border: 0; background: none; padding: 0; font: inherit; font-size: 12.5px; font-weight: 800; color: var(--ar-accent); cursor: pointer; text-align: left; }
    .th-on:disabled { color: var(--ar-text); cursor: default; }
    .tag { font-size: 10.5px; font-weight: 700; padding: 1px 7px; border-radius: 99px; background: var(--ar-panel-2); color: var(--ar-text-2); border: 1px solid var(--ar-border); }
    .tag--draft { background: var(--warning-bg); color: var(--warning); border-color: var(--warning-border); }
    .tag--int { background: var(--primary-50); color: var(--brand-text); border-color: var(--primary-200); }
    .tag--ok { background: var(--success-bg); color: var(--success); border-color: var(--success-border); }
    .tag--old { background: var(--bg-surface-subtle); color: var(--text-secondary); }
    .msg { display: flex; flex-direction: column; gap: 3px; }
    .msg--reply { margin-left: 10px; padding-left: 9px; border-left: 2px solid var(--ar-border); }
    .msg-head { display: flex; flex-wrap: wrap; gap: 6px; align-items: baseline; font-size: 12px; }
    .who { font-weight: 800; color: var(--ar-text); }
    .side { font-size: 10.5px; font-weight: 700; padding: 0 6px; border-radius: 99px; background: var(--warning-bg); color: var(--warning); }
    .side--econz { background: var(--primary-50); color: var(--brand-text); }
    .when { color: var(--ar-text-2); font-size: 11.5px; }
    .body { font-size: 13px; white-space: pre-wrap; word-break: break-word; line-height: 1.45; }
    .msg-actions, .th-actions { display: flex; gap: 10px; }
    .lnk { border: 0; background: none; padding: 0; font: inherit; font-size: 12px; font-weight: 700; color: var(--ar-accent); cursor: pointer; }
    .lnk--bad { color: var(--danger); }
    .th-foot { font-size: 11.5px; color: var(--ar-text-2); }
    .reply { display: flex; flex-direction: column; gap: 6px; }
    .empty { color: var(--ar-text-2); font-size: 12.5px; text-align: center; margin: 10px 0; }
    .ar--stack { grid-template-columns: 1fr; }
    .ar--stack .doc-wrap { height: 70vh !important; }
    .ar--stack .panel { height: auto !important; max-height: 70vh; }
    @media (max-width: 980px) {
      .ar { grid-template-columns: 1fr; }
      .doc-wrap { height: 70vh !important; padding: 8px; }
      .panel { height: auto !important; max-height: 70vh; }
      .paper { padding: 22px 18px 26px 18px; font-size: 13.5px; }
      .add { opacity: .55; }
      .row-btn { opacity: 1; }
    }
  `]
})
export class AgreementReviewComponent implements OnChanges {
  private readonly confirmDialog = inject(ConfirmDialogService);
  private host = inject(ElementRef<HTMLElement>);
  private cdr = inject(ChangeDetectorRef);

  @Input({ required: true }) parts: AgreementPart[] = [];
  @Input({ required: true }) threads: ReviewComment[] = [];
  /** Whose screen this is. The customer edits and deletes their unsent comments; Econz deletes its own. */
  /** The customer's and Econz's signatures (column order of the signature block). */
  @Input() signatures: SignatureMark[] = [];
  @Input() side: CommentSide = 'CUSTOMER';
  @Input() canComment = true;
  @Input() canResolve = false;
  @Input() allowInternal = false;
  @Input() busy = false;
  /** One column (document, then comments) whatever the width. */
  @Input() stacked = false;
  /** How much of the window height the page above and below uses, in px; the boxes take the rest. */
  @Input() offset = 330;
  /** The page's CSS zoom, when it has one (Contracts pages are drawn at 0.8): heights are divided by it so the boxes still fit the window. */
  @Input() zoom = 1;

  /** The fixed height of the document box and the comments box: the window less the page around them, never smaller than 420px. */
  boxHeight(): string {
    return `max(420px, calc((100vh - ${this.offset}px) / ${this.zoom}))`;
  }

  @Output() add = new EventEmitter<NewComment & { done: Done }>();
  @Output() reply = new EventEmitter<NewReply & { done: Done }>();
  @Output() resolve = new EventEmitter<{ id: string; resolved: boolean; done: Done }>();
  @Output() remove = new EventEmitter<{ id: string; done: Done }>();
  @Output() edit = new EventEmitter<EditComment & { done: Done }>();

  readonly filters: { value: 'ALL' | 'OPEN' | 'RESOLVED'; label: string }[] = [
    { value: 'ALL', label: 'All' }, { value: 'OPEN', label: 'Open' }, { value: 'RESOLVED', label: 'Resolved' }
  ];
  readonly filter = signal<'ALL' | 'OPEN' | 'RESOLVED'>('ALL');
  readonly anchor = signal<CommentAnchor | null>(null);
  readonly floating = signal<Floating | null>(null);
  readonly lit = signal<string | null>(null);
  readonly replyTo = signal<string | null>(null);
  readonly editing = signal<string | null>(null);
  private readonly threadsSig = signal<ReviewComment[]>([]);
  private readonly partsSig = signal<AgreementPart[]>([]);

  text = '';
  internal = false;
  replyText = '';
  replyInternal = false;
  editText = '';
  readonly noop: Done = () => {};

  /** Part order, and which part each schedule row belongs to, to sort threads as the document reads. */
  private readonly order = computed(() => {
    const at = new Map<string, number>();
    const rowPart = new Map<string, string>();
    this.partsSig().forEach((p, i) => {
      at.set(p.key, i);
      (p.rows ?? []).forEach((r, j) => { if (r.key) { at.set(r.key, i + (j + 1) / 1000); rowPart.set(r.key, p.key); } });
    });
    return { at, rowPart };
  });

  private readonly counts = computed(() => {
    const m = new Map<string, number>();
    const rowPart = this.order().rowPart;
    for (const t of this.threadsSig()) {
      if (!t.anchorKey || t.status === 'RESOLVED') continue;
      m.set(t.anchorKey, (m.get(t.anchorKey) ?? 0) + 1);
      const parent = rowPart.get(t.anchorKey);
      if (parent) m.set('part:' + parent, (m.get('part:' + parent) ?? 0) + 1);
    }
    return m;
  });

  readonly sortedThreads = computed(() => {
    const at = this.order().at;
    const rank = (t: ReviewComment) => !t.anchorKey ? -1 : at.has(t.anchorKey) ? at.get(t.anchorKey)! : 1e9;
    return [...this.threadsSig()].sort((a, b) => rank(a) - rank(b) || a.createdAt.localeCompare(b.createdAt));
  });

  readonly visibleThreads = computed(() => {
    const f = this.filter();
    return this.sortedThreads().filter(t => f === 'ALL' || t.status === f);
  });

  readonly openCount = computed(() => this.threadsSig().filter(t => t.status === 'OPEN').length);
  readonly resolvedCount = computed(() => this.threadsSig().filter(t => t.status === 'RESOLVED').length);

  ngOnChanges(): void {
    this.threadsSig.set(this.threads ?? []);
    this.partsSig.set(this.parts ?? []);
  }

  byKey = (_: number, p: AgreementPart) => p.key;
  byId = (_: number, t: ReviewComment) => t.id;

  countFor(p: AgreementPart): number {
    return (this.counts().get(p.key) ?? 0) + (this.counts().get('part:' + p.key) ?? 0);
  }

  rowCount(key: string | null): number {
    return key ? this.counts().get(key) ?? 0 : 0;
  }

  productRows(p: AgreementPart): number {
    return (p.rows ?? []).filter(r => !r.header && !r.total).length;
  }

  isOutdated(t: ReviewComment): boolean {
    return !!t.anchorKey && !this.order().at.has(t.anchorKey);
  }

  /** On a touch screen there is no hover: a tap on a part shows its comment button. */
  touchPart(p: AgreementPart): void {
    if (!p.commentable) return;
    const el = this.host.nativeElement.querySelector(`[data-key="${CSS.escape(p.key)}"]`);
    this.host.nativeElement.querySelectorAll('.part.touched').forEach((x: Element) => x.classList.remove('touched'));
    el?.classList.add('touched');
  }

  startOn(key: string | null, label: string, quote: string | null): void {
    if (!this.canComment) return;
    this.floating.set(null);
    window.getSelection()?.removeAllRanges();
    this.anchor.set({ key, label, quote: quote ? quote.slice(0, 1000) : null });
    this.lit.set(key);
    this.text = '';
    this.internal = false;
    setTimeout(() => {
      const box = this.host.nativeElement.querySelector('#ar-composer') as HTMLElement | null;
      box?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
      (this.host.nativeElement.querySelector('#ar-new-text') as HTMLTextAreaElement | null)?.focus();
    });
  }

  cancelNew(): void {
    this.anchor.set(null);
    this.lit.set(null);
  }

  submitNew(): void {
    const a = this.anchor();
    const body = this.text.trim();
    if (!a || !body) return;
    this.add.emit({ ...a, body, internal: this.internal, done: ok => {
      if (ok) { this.anchor.set(null); this.text = ''; this.internal = false; }
      this.cdr.markForCheck();
    } });
  }

  openReply(t: ReviewComment): void {
    this.replyTo.set(t.id);
    this.replyText = '';
    this.replyInternal = false;
  }

  submitReply(t: ReviewComment): void {
    const body = this.replyText.trim();
    if (!body) return;
    this.reply.emit({ threadId: t.id, body, internal: this.replyInternal, done: ok => {
      if (ok) { this.replyTo.set(null); this.replyText = ''; }
      this.cdr.markForCheck();
    } });
  }

  startEdit(m: ReviewComment): void {
    this.editing.set(m.id);
    this.editText = m.body;
  }

  submitEdit(m: ReviewComment): void {
    const body = this.editText.trim();
    if (!body) return;
    this.edit.emit({ id: m.id, body, done: ok => { if (ok) this.editing.set(null); this.cdr.markForCheck(); } });
  }

  async removeComment(m: ReviewComment): Promise<void> {
    if (!(await this.confirmDialog.confirm({ title: 'Delete comment', message: 'Delete this comment?', confirmText: 'Delete', confirmTheme: 'danger' }))) return;
    this.remove.emit({ id: m.id, done: () => this.cdr.markForCheck() });
  }

  /** Scrolls the document to the part a thread is about and lights it up. */
  goTo(t: ReviewComment): void {
    if (!t.anchorKey) return;
    const sel = `[data-key="${CSS.escape(t.anchorKey)}"], [data-row-key="${CSS.escape(t.anchorKey)}"]`;
    const el = this.host.nativeElement.querySelector(sel) as HTMLElement | null;
    if (!el) return;
    el.scrollIntoView({ block: 'center', behavior: 'smooth' });
    this.flash(t.anchorKey);
  }

  /** Scrolls the comments to the first thread about this part and lights them up. */
  showThreadsOf(key: string): void {
    this.filter.set('ALL');
    const rowPart = this.order().rowPart;
    const first = this.sortedThreads().find(t => t.anchorKey === key || (t.anchorKey && rowPart.get(t.anchorKey) === key));
    if (!first) return;
    setTimeout(() => (this.host.nativeElement.querySelector('#th-' + CSS.escape(first.id)) as HTMLElement | null)
      ?.scrollIntoView({ block: 'nearest', behavior: 'smooth' }));
    this.flash(first.anchorKey!);
  }

  private flash(key: string): void {
    this.lit.set(key);
    setTimeout(() => { if (this.lit() === key && !this.anchor()) { this.lit.set(null); this.cdr.markForCheck(); } }, 2200);
  }

  // ─── Commenting on selected words ──────────────────────────────────────────

  onSelectSoon(): void {
    setTimeout(() => this.onSelect(), 30);
  }

  onSelect(): void {
    if (!this.canComment) return;
    const sel = window.getSelection();
    const text = sel?.toString().replace(/\s+/g, ' ').trim() ?? '';
    if (!sel || sel.rangeCount === 0 || text.length < 2) { this.floating.set(null); return; }
    const node = sel.anchorNode instanceof Element ? sel.anchorNode : sel.anchorNode?.parentElement;
    if (!node || !this.host.nativeElement.contains(node)) { this.floating.set(null); return; }
    const row = node.closest('[data-row-key]') as HTMLElement | null;
    const part = node.closest('[data-key]') as HTMLElement | null;
    const target = row?.dataset['rowKey'] ? row : part;
    if (!target || !part?.classList.contains('commentable')) { this.floating.set(null); return; }
    const key = target === row ? row!.dataset['rowKey']! : part.dataset['key']!;
    const label = target.dataset['label'] || part.dataset['label'] || 'the agreement';
    const rect = sel.getRangeAt(0).getBoundingClientRect();
    this.floating.set({ key, label, quote: text, x: rect.left + rect.width / 2, y: Math.max(rect.top, 40) });
    this.cdr.markForCheck();
  }

  @HostListener('window:scroll')
  @HostListener('window:resize')
  hideFloating(): void {
    if (this.floating()) { this.floating.set(null); this.cdr.markForCheck(); }
  }

  /** dd/mm/yyyy hh:mm in the reader's time zone. Server times are UTC without a zone. */
  when(iso: string | null): string {
    if (!iso) return '';
    const d = new Date(/[zZ]|[+-]\d\d:?\d\d$/.test(iso) ? iso : iso + 'Z');
    if (isNaN(d.getTime())) return '';
    const p = (n: number) => String(n).padStart(2, '0');
    return `${p(d.getDate())}/${p(d.getMonth() + 1)}/${d.getFullYear()} ${p(d.getHours())}:${p(d.getMinutes())}`;
  }
}
