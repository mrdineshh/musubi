import { ChangeDetectionStrategy, ChangeDetectorRef, Component, DestroyRef, OnDestroy, OnInit, computed, inject, signal } from '@angular/core';
import { GlobalConfirmDialogComponent } from '../../shared/components/confirmation-dialog/global-confirm-dialog.component';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute } from '@angular/router';
import { DomSanitizer, SafeUrl } from '@angular/platform-browser';
import { SignaturePadComponent } from '../../shared/components/signature-pad/signature-pad.component';
import { AgreementReviewComponent, Done } from '../../shared/components/agreement-review/agreement-review.component';
import { EditComment, NewComment, NewReply } from '../../shared/components/agreement-review/agreement-review.model';
import { CustomerReview, PublicSigningApiService, PublicSigningInfo } from '../../features/contracts/public-signing-api.service';
import { SignatureValue } from '../../features/contracts/models/contract.model';
import { normalizeApiError } from '../../core/utils/error-normalizer';
import { MusubiSymbolComponent, MusubiWordmarkComponent } from '../../shared/components/musubi-logo/musubi-logo.component';

type Stage = 'loading' | 'invalid' | 'unavailable' | 'expired' | 'intro' | 'code' | 'sign' | 'done' | 'declined' | 'sentBack';
type Panel = 'read' | 'sign' | 'send';

/**
 * The page a customer opens from the emailed link. No CRM account: they confirm their email with a code, then read the
 * agreement as a page. They can sign it, or comment on any part of it (like comments in Word) and send it back to Econz,
 * who answer and send it again. Reached at /sign#token.
 */
@Component({
  selector: 'crm-sign-page',
  standalone: true,
  imports: [CommonModule, FormsModule, GlobalConfirmDialogComponent, SignaturePadComponent, AgreementReviewComponent, MusubiSymbolComponent, MusubiWordmarkComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="wrap" [class.wrap--wide]="stage() === 'sign'">
      <header class="brand">
        <span class="brand-mark">
          <crm-musubi-symbol [size]="30" [decorative]="true"></crm-musubi-symbol>
          <crm-musubi-wordmark [height]="20" class="logo"></crm-musubi-wordmark>
        </span>
        <span class="tag"><span class="lock" aria-hidden="true">&#128274;</span> Secure signing</span>
      </header>

      <main class="card" aria-live="polite">
        <div class="steps" *ngIf="stepIndex() > 0" aria-label="Progress">
          <div class="step" *ngFor="let n of stepNames; let i = index" [class.on]="stepIndex() === i + 1" [class.done]="stepIndex() > i + 1">
            <span class="dot">{{ stepIndex() > i + 1 ? '&#10003;' : i + 1 }}</span><span class="step-name">{{ n }}</span>
          </div>
        </div>

        <div class="body">
          <ng-container [ngSwitch]="stage()">

            <div *ngSwitchCase="'loading'" class="center"><div class="spin" aria-label="Loading"></div></div>

            <div *ngSwitchCase="'invalid'" class="msg">
              <div class="badge bad" aria-hidden="true">!</div>
              <h1>This link is not valid</h1>
              <p>It may have been mistyped, replaced by a newer one, or already used. If you have just signed, there is nothing more to do: a signed copy is emailed to you. Otherwise please use the most recent email you received, or ask the sender for a new link.</p>
            </div>

            <div *ngSwitchCase="'expired'" class="msg">
              <div class="badge warn" aria-hidden="true">&#9201;</div>
              <h1>This link has expired</h1>
              <p>Please ask {{ info()?.senderName || 'the sender' }} at Econz to send you a new one.</p>
            </div>

            <div *ngSwitchCase="'unavailable'" class="msg">
              <div class="badge info" aria-hidden="true">i</div>
              <h1>Nothing to sign here</h1>
              <p>This contract is no longer waiting for your signature. It may already be signed, or it was withdrawn. If you think this is a mistake, contact {{ info()?.senderName || 'the sender' }} at Econz.</p>
            </div>

            <ng-container *ngSwitchCase="'intro'">
              <h1>{{ info()?.title }}</h1>
              <p class="sub">You have been asked to review and sign this contract.</p>
              <dl class="facts">
                <div><dt>Contract</dt><dd>{{ info()?.contractNumber }}</dd></div>
                <div><dt>For</dt><dd>{{ info()?.customerName }}</dd></div>
                <div><dt>Signer</dt><dd>{{ info()?.signerName }}</dd></div>
                <div *ngIf="info()?.senderName"><dt>Sent by</dt><dd>{{ info()?.senderName }}, Econz</dd></div>
              </dl>
              <div class="notice">
                <span class="notice-ic" aria-hidden="true">&#9993;</span>
                <span>To keep this contract safe we first confirm it is really you. We will email a six-digit code to <strong>{{ info()?.maskedEmail }}</strong>.</span>
              </div>
              <button class="btn primary big" (click)="sendCode()" [disabled]="busy()" id="sign-send-code">{{ busy() ? 'Sending…' : 'Email me a code' }}</button>
            </ng-container>

            <ng-container *ngSwitchCase="'code'">
              <h1>Enter your code</h1>
              <p class="sub">We emailed a six-digit code to <strong>{{ info()?.maskedEmail }}</strong>. It works for 10 minutes.</p>
              <div class="code-wrap">
                <input class="code" inputmode="numeric" autocomplete="one-time-code" maxlength="6" [(ngModel)]="code" (keyup.enter)="verify()" placeholder="000000" aria-label="Six-digit code" id="sign-code" />
              </div>
              <button class="btn primary big" (click)="verify()" [disabled]="busy() || code.trim().length < 6" id="sign-verify">{{ busy() ? 'Checking…' : 'Continue' }}</button>
              <p class="resend">Did not get it? Check your spam folder, or <button class="btn link" (click)="sendCode()" [disabled]="busy()">send a new code</button>.</p>
            </ng-container>

            <ng-container *ngSwitchCase="'sign'">
              <div class="rv-head">
                <div>
                  <h1>Review and sign</h1>
                  <p class="sub">{{ info()?.title }} &middot; {{ info()?.contractNumber }}</p>
                </div>
                <a class="pdf-link" *ngIf="docHref()" [href]="docHref()!" [attr.download]="docName" id="sign-doc-download">
                  <span class="docfile-ic" aria-hidden="true">PDF</span><span>Download the PDF<small>{{ docSize }}</small></span>
                </a>
              </div>

              <div class="notice" *ngIf="(info()?.round ?? 1) > 1">
                <span class="notice-ic" aria-hidden="true">&#8635;</span>
                <span>This is an updated round of the agreement. Econz's replies to your comments are shown beside the document.</span>
              </div>
              <p class="how" *ngIf="panel() === 'read'">Read the agreement below. If you would like something changed, point at a clause or a product and press
                the comment button beside it, or select some words. When you are done, <strong>sign</strong> it, or <strong>send it back</strong> with your comments.</p>

              <crm-agreement-review *ngIf="review() as rv" [parts]="rv.parts" [threads]="rv.threads" [signatures]="rv.signatures ?? []" side="CUSTOMER" [offset]="430"
                [canComment]="panel() === 'read'" [busy]="busy()"
                (add)="addComment($event)" (reply)="addReply($event)" (edit)="editComment($event)" (remove)="removeComment($event)" />

              <!-- sending it back -->
              <div class="panel-box" *ngIf="panel() === 'send'" id="sign-send-panel">
                <h2>Send it back to Econz</h2>
                <p class="sub">{{ draftCount() ? 'Your ' + draftCount() + ' comment' + (draftCount() === 1 ? '' : 's') + ' will go to ' + (info()?.senderName || 'the sender') + ' at Econz.' : 'Write what you would like changed.' }}
                  They will reply, and either send it back with answers or send a revised version. You will get an email either way.</p>
                <label class="lbl" for="sign-send-message">A message for Econz {{ draftCount() ? '(optional)' : '' }}</label>
                <textarea id="sign-send-message" class="area" rows="3" maxlength="4000" [(ngModel)]="sendMessage" placeholder="For example: we are happy with the rest; please look at the payment terms"></textarea>
                <div class="row-actions">
                  <button class="btn" (click)="panel.set('read')" [disabled]="busy()">Back</button>
                  <button class="btn primary" (click)="sendBack()" [disabled]="busy() || (!draftCount() && !sendMessage.trim())" id="sign-send-confirm">{{ busy() ? 'Sending…' : 'Send it back' }}</button>
                </div>
              </div>

              <!-- signing -->
              <div class="panel-box" *ngIf="panel() === 'sign'" id="sign-sign-panel">
                <h2>Your signature</h2>
                <p class="warn-box" *ngIf="draftCount()">You have {{ draftCount() }} comment{{ draftCount() === 1 ? '' : 's' }} you have not sent. Signing accepts the agreement as it is,
                  and {{ draftCount() === 1 ? 'that comment is' : 'those comments are' }} not sent. To have something changed, send it back instead.</p>
                <crm-signature-pad [defaultName]="info()?.signerName || ''" (changed)="signature.set($event)"></crm-signature-pad>
                <label class="consent">
                  <input type="checkbox" [(ngModel)]="consent" id="sign-consent" />
                  <span>I have read the document and I agree to sign it. I understand my signature, the time and my IP address are recorded.</span>
                </label>
                <div class="row-actions">
                  <button class="btn" (click)="panel.set('read')" [disabled]="busy()">Back to the document</button>
                  <button class="btn primary" (click)="submit()" [disabled]="busy() || !signature() || !consent || declining()" id="sign-submit">{{ busy() ? 'Signing…' : 'Sign the contract' }}</button>
                </div>
                <div class="decline">
                  <button *ngIf="!declining()" class="btn link" (click)="declining.set(true)" [disabled]="busy()" id="sign-decline-open">I do not want to sign this at all</button>
                  <div *ngIf="declining()" class="decline-box">
                    <label for="sign-decline-reason"><strong>Why are you not signing?</strong> This goes to {{ info()?.senderName || 'the sender' }} at Econz.
                      If you only want something changed, send it back with comments instead.</label>
                    <textarea id="sign-decline-reason" rows="3" maxlength="700" [(ngModel)]="declineReason" placeholder="For example: we have decided not to go ahead"></textarea>
                    <div class="decline-actions">
                      <button class="btn" (click)="declining.set(false)" [disabled]="busy()">Back</button>
                      <button class="btn danger" (click)="decline()" [disabled]="busy() || !declineReason.trim()" id="sign-decline-confirm">{{ busy() ? 'Sending…' : 'Decline to sign' }}</button>
                    </div>
                  </div>
                </div>
              </div>

              <!-- what to do next -->
              <div class="bar" *ngIf="panel() === 'read'">
                <span class="bar-info">{{ draftCount() ? draftCount() + ' comment' + (draftCount() === 1 ? '' : 's') + ' not sent yet' : 'No comments from you yet' }}</span>
                <button class="btn" (click)="openPanel('send')" [disabled]="busy()" id="sign-open-send">Send back with comments</button>
                <button class="btn primary" (click)="openPanel('sign')" [disabled]="busy()" id="sign-open-sign">Sign the contract</button>
              </div>
            </ng-container>

            <div *ngSwitchCase="'sentBack'" class="msg">
              <div class="badge info" aria-hidden="true">&#10003;</div>
              <h1>Sent back to Econz</h1>
              <p>Thank you. {{ info()?.senderName || 'The sender' }} at Econz has your comments and will reply. You will get an email with a new link when they do,
                either with their answers or with a revised version. This link no longer works.</p>
            </div>

            <div *ngSwitchCase="'declined'" class="msg">
              <div class="badge info" aria-hidden="true">&#10003;</div>
              <h1>You declined to sign</h1>
              <p>We have told {{ info()?.senderName || 'the sender' }} at Econz why. This link no longer works. If this was a mistake, please contact them.</p>
            </div>

            <div *ngSwitchCase="'done'" class="msg done">
              <div class="badge ok" aria-hidden="true">&#10003;</div>
              <h1>Signed. Thank you.</h1>
              <p>{{ info()?.title }} is now signed by both sides. We have emailed you a copy of the signed document.</p>
            </div>
          </ng-container>

          <p class="error" *ngIf="error()" role="alert">{{ error() }}</p>
        </div>
      </main>

      <footer class="foot">Your signature is recorded with the time and your IP address as evidence of signing.</footer>
    </div>
  `,
  styles: [`
    :host { display: block; min-height: 100vh; color-scheme: light dark; font-size: 15px; line-height: 1.5; color: #0A1A24; font-family: 'Inter', system-ui, -apple-system, 'Segoe UI', sans-serif;
      background: radial-gradient(1100px 520px at 12% -8%, #CDEFF3 0%, rgba(205,239,243,0) 60%),
                  radial-gradient(900px 480px at 100% 0%, #D5F7E4 0%, rgba(214,241,232,0) 55%), #F5F7FB; }
    .wrap { max-width: 820px; margin: 0 auto; padding: 28px 16px 44px; }
    .wrap--wide { max-width: 1320px; }
    .rv-head { display: flex; justify-content: space-between; align-items: flex-start; gap: 14px; flex-wrap: wrap; }
    .pdf-link { display: inline-flex; align-items: center; gap: 10px; padding: 8px 12px; border: 1px solid #D6DDEC; border-radius: 12px; background: #F5F7FB;
      text-decoration: none; color: #0A1A24; font-weight: 700; font-size: 13.5px; }
    .pdf-link small { display: block; font-weight: 500; color: #4F6470; font-size: 12px; }
    .pdf-link .docfile-ic { width: 34px; height: 40px; font-size: 10px; }
    .how { color: #2A4150; margin: 0 0 14px; line-height: 1.55; }
    .panel-box { margin-top: 18px; padding: 16px 18px; border: 1px solid #E2E7F1; border-radius: 14px; background: #FAFBFE; }
    .panel-box h2 { margin-top: 0; }
    .lbl { display: block; font-size: 13px; font-weight: 700; margin: 4px 0 6px; }
    .area { width: 100%; box-sizing: border-box; border: 1px solid #C3CCE0; border-radius: 10px; padding: 10px 12px; font: inherit; resize: vertical; background: #fff; color: #0A1A24; }
    .row-actions { display: flex; justify-content: flex-end; gap: 10px; flex-wrap: wrap; margin-top: 12px; }
    .warn-box { margin: 0 0 12px; padding: 10px 12px; border-radius: 10px; background: #fff7e6; border: 1px solid #f5d9a8; color: #7a3e00; font-size: 13.5px; line-height: 1.45; }
    .bar { position: sticky; bottom: 0; z-index: 5; margin: 16px -28px -28px; padding: 12px 28px; background: rgba(255,255,255,.96); border-top: 1px solid #E2E7F1;
      display: flex; gap: 10px; align-items: center; justify-content: flex-end; flex-wrap: wrap; backdrop-filter: blur(6px); }
    .bar-info { margin-right: auto; color: #4F6470; font-size: 13px; font-weight: 600; }
    .brand { display: flex; align-items: center; justify-content: space-between; gap: 12px; margin-bottom: 18px; }
    .brand-mark { display: inline-flex; align-items: center; gap: 10px; }
    .logo { color: #0A7A5C; }
    .tag { display: inline-flex; align-items: center; gap: 6px; font-size: 12px; color: #0A7A5C; font-weight: 700; background: rgba(255,255,255,.75);
      border: 1px solid #D6DDEC; border-radius: 999px; padding: 6px 12px; }
    .lock { font-size: 12px; }
    .card { background: #fff; border: 1px solid #E2E7F1; border-radius: 18px; overflow: hidden;
      box-shadow: 0 1px 2px rgba(0,32,63,.05), 0 18px 40px -18px rgba(0,32,63,.28); }
    .steps { display: flex; gap: 6px; padding: 14px 24px; background: linear-gradient(135deg, #0A4F5A 0%, #0E8F8A 55%, #2BB673 100%); }
    .step { display: flex; align-items: center; gap: 8px; flex: 1; color: rgba(255,255,255,.62); font-size: 12.5px; font-weight: 600; min-width: 0; }
    .dot { width: 24px; height: 24px; border-radius: 50%; display: grid; place-items: center; flex: none; font-size: 12px; font-weight: 700;
      border: 1.5px solid rgba(255,255,255,.5); color: #fff; }
    .step.on { color: #fff; } .step.on .dot { background: #fff; color: #0A7A5C; border-color: #fff; }
    .step.done .dot { background: #3DDC84; border-color: #3DDC84; color: #064e3b; } .step.done { color: rgba(255,255,255,.85); }
    .step-name { white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
    .body { padding: 28px; }
    h1 { margin: 0 0 6px; font-size: 22px; letter-spacing: -.01em; color: #0A1A24; }
    h2 { margin: 24px 0 10px; font-size: 15px; color: #0A1A24; }
    .sub { color: #4F6470; margin: 0 0 18px; line-height: 1.5; }
    .facts { display: grid; grid-template-columns: repeat(auto-fit, minmax(190px, 1fr)); gap: 12px 18px; margin: 0 0 18px; padding: 14px 16px;
      background: #F5F7FB; border: 1px solid #E2E7F1; border-radius: 12px; }
    .facts dt { font-size: 11.5px; color: #4F6470; font-weight: 600; margin-bottom: 2px; } .facts dd { margin: 0; font-weight: 700; word-break: break-word; }
    .notice { display: flex; gap: 12px; align-items: flex-start; padding: 12px 14px; border-radius: 12px; background: #E6F7F1; border: 1px solid #CDEFF3;
      color: #234; line-height: 1.5; margin-bottom: 18px; }
    .notice-ic { font-size: 18px; line-height: 1.2; }
    .btn { color: #0A1A24; border: 1px solid #C3CCE0; background: #fff; border-radius: 12px; padding: 11px 20px; font: inherit; font-weight: 700; cursor: pointer; transition: transform .06s, box-shadow .15s; }
    .btn.primary { background: linear-gradient(135deg, #12B5C9 0%, #3DDC84 100%); border-color: transparent; color: #03241D; box-shadow: 0 6px 14px -9px rgba(10,120,90,.6); }
    .btn.primary:hover:not(:disabled) { background: linear-gradient(135deg, #1CC8DC 0%, #52EB98 100%); box-shadow: 0 8px 18px -9px rgba(10,120,90,.7); transform: translateY(-1px); }
    .btn.big { width: 100%; padding: 14px; font-size: 15px; margin-top: 6px; }
    .btn.link { border: 0; background: none; color: #0A7A5C; padding: 0; text-decoration: underline; }
    .btn:disabled { opacity: .5; cursor: not-allowed; box-shadow: none; transform: none; }
    .code-wrap { display: flex; justify-content: center; margin: 8px 0 20px; }
    .code { width: 100%; max-width: 320px; height: 62px; text-align: center; font-size: 30px; letter-spacing: 14px; padding-left: 14px; border: 1.5px solid #B4EBD6;
      border-radius: 14px; font-weight: 700; color: #0A7A5C; background: #FAFBFE; font-family: Consolas, Menlo, monospace; outline: none; }
    .code:focus { border-color: #12B5C9; box-shadow: 0 0 0 4px rgba(18,181,201,.20); background: #fff; }
    .code::placeholder { color: #C3CCE0; }
    .resend { text-align: center; font-size: 13px; color: #4F6470; margin: 16px 0 0; }
    .docfile { display: flex; align-items: center; gap: 14px; padding: 14px 16px; border: 1px solid #D6DDEC; border-radius: 14px; background: #F5F7FB;
      text-decoration: none; color: #0A1A24; transition: background .15s, border-color .15s; }
    .docfile:hover, .docfile:focus-visible { background: #E6F7F1; border-color: #7DD6B4; outline: none; }
    .docfile-ic { flex: none; width: 44px; height: 52px; border-radius: 8px; background: #fff; border: 1.5px solid #B4EBD6; color: #b3261e; font-size: 11px;
      font-weight: 800; letter-spacing: .04em; display: grid; place-items: center; }
    .docfile-main { flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 2px; }
    .docfile-main strong { font-size: 15px; word-break: break-all; }
    .docfile-main small { color: #4F6470; font-size: 12.5px; line-height: 1.4; }
    .docfile-act { flex: none; padding: 8px 14px; border-radius: 999px; background: linear-gradient(135deg, #12B5C9 0%, #3DDC84 100%); color: #03241D; font-weight: 700; font-size: 13px; }
    .consent { display: flex; gap: 10px; margin-top: 16px; padding: 12px 14px; border: 1px solid #E2E7F1; border-radius: 12px; background: #FAFBFE;
      font-size: 13.5px; color: #2A4150; line-height: 1.45; cursor: pointer; }
    .consent input { margin-top: 3px; width: 17px; height: 17px; flex: none; accent-color: #0A7A5C; }
    .msg { text-align: center; padding: 20px 8px 8px; } .msg p { color: #4F6470; line-height: 1.55; max-width: 500px; margin: 0 auto; }
    .badge { width: 60px; height: 60px; border-radius: 50%; display: grid; place-items: center; font-size: 28px; font-weight: 700; margin: 0 auto 14px; }
    .badge.ok { background: #e3f7ec; color: #15803d; box-shadow: 0 0 0 8px #f1fbf5; }
    .badge.bad { background: #fde8e8; color: #b91c1c; box-shadow: 0 0 0 8px #fef4f4; }
    .badge.warn { background: #fdf1d9; color: #b45309; box-shadow: 0 0 0 8px #fef8ea; }
    .badge.info { background: #E6F7F1; color: #0A7A5C; box-shadow: 0 0 0 8px #F1FBF8; }
    .decline { margin-top: 18px; text-align: center; }
    .decline-box { text-align: left; border: 1px solid #f3d6d6; background: #fff8f8; border-radius: 12px; padding: 14px; display: flex; flex-direction: column; gap: 8px; }
    .decline-box label { font-size: 13.5px; color: #4a3a3a; line-height: 1.45; }
    .decline-box textarea { background: #fff; color: #0A1A24; width: 100%; box-sizing: border-box; border: 1px solid #d8b4b4; border-radius: 10px; padding: 10px 12px; font: inherit; resize: vertical; }
    .decline-box textarea::placeholder, .code::placeholder { color: #8DA2B0; }
    .decline-actions { display: flex; flex-wrap: wrap; gap: 10px; justify-content: flex-end; }
    .btn.danger { background: #b91c1c; border-color: #b91c1c; color: #fff; }
    .btn.danger:disabled { opacity: .5; }
    .error { margin: 16px 0 0; padding: 11px 14px; border-radius: 10px; background: #fef2f2; border: 1px solid #fbd5d5; color: #991b1b; font-size: 13.5px; }
    .foot { margin-top: 16px; text-align: center; font-size: 11.5px; color: #8DA2B0; }
    .center { display: grid; place-items: center; padding: 40px; }
    .spin { width: 30px; height: 30px; border-radius: 50%; border: 3px solid #E2E7F1; border-top-color: #0A7A5C; animation: s .8s linear infinite; }
    @keyframes s { to { transform: rotate(360deg); } }
    @media (max-width: 600px) { .bar { margin: 16px -18px -18px; padding: 10px 18px; } .bar .btn { flex: 1; } .bar-info { width: 100%; }
      .wrap { padding: 16px 12px 32px; } .body { padding: 18px; } .docfile-act { display: none; } .steps { padding: 12px 14px; } .step-name { display: none; } .code { font-size: 26px; letter-spacing: 10px; } }
    /* ── Dark: the page around the agreement turns dark; the agreement itself stays a white sheet, like a PDF ── */
    @media (prefers-color-scheme: dark) {
      :host { color: #F2F7FB;
        background: radial-gradient(1100px 520px at 12% -8%, rgba(18,181,201,.20) 0%, rgba(18,181,201,0) 60%),
                    radial-gradient(900px 480px at 100% 0%, rgba(52,211,153,.10) 0%, rgba(52,211,153,0) 55%), #0B1F2E;
        --c-surface: #102B3B; --c-surface-2: #153647; --c-ink: #F2F5FC; --c-muted: #B8CAD6; --c-line: #285265;
        --ar-desk: #153647; --ar-desk-line: #285265; }
      .card { background: #102B3B; border-color: #285265; box-shadow: 0 1px 2px rgba(0,0,0,.4), 0 18px 40px -18px rgba(0,0,0,.7); }
      h1, h2 { color: #F1FBF8; }
      .sub, .how, .bar-info, .resend, .msg p { color: #B8CAD6; }
      .logo { color: #F2F5FC; }
      .tag { background: rgba(16,43,59,.8); border-color: #285265; color: #CDEFF3; }
      .facts { background: #153647; border-color: #285265; } .facts dt { color: #B8CAD6; }
      .notice { background: #153647; border-color: #285265; color: #CFEFE2; }
      .pdf-link, .docfile { background: #153647; border-color: #285265; color: #F2F5FC; }
      .pdf-link small, .docfile-main small { color: #B8CAD6; }
      .pdf-link:hover, .docfile:hover { background: #153647; }
      .docfile-ic { background: #fff; }
      .btn { background: #153647; border-color: #285265; color: #F2F5FC; }
      .btn.primary { background: linear-gradient(135deg, #14A3B5 0%, #35C47A 100%); border-color: transparent; color: #03241D; box-shadow: 0 4px 10px -8px rgba(61,220,132,.45); }
      .btn.link { background: none; color: #55E6A0; }
      .btn.danger { background: #c53030; border-color: #c53030; }
      .code { background: #153647; border-color: #285265; color: #F2F5FC; } .code:focus { background: #102B3B; border-color: #12B5C9; }
      .code::placeholder, .decline-box textarea::placeholder { color: #8DA2B0; }
      .area, .decline-box textarea { background: #153647; border-color: #285265; color: #F2F5FC; }
      .panel-box { background: #153647; border-color: #285265; }
      .consent { background: #153647; border-color: #285265; color: #CFEFE2; }
      .warn-box { background: #3a2a0c; border-color: #6b4d12; color: #f5d9a8; }
      .decline-box { background: #2a1416; border-color: #5b2a2e; } .decline-box label { color: #f1cfcf; }
      .bar { background: rgba(16,43,59,.96); border-top-color: #285265; }
      .error { background: #3a1517; border-color: #6b2a2e; color: #fca5a5; }
      .badge.ok { background: #0f3a2a; color: #3DDC84; box-shadow: 0 0 0 8px rgba(74,222,128,.08); }
      .badge.bad { background: #3a1517; color: #f87171; box-shadow: 0 0 0 8px rgba(248,113,113,.08); }
      .badge.warn { background: #3a2a0c; color: #fbbf24; box-shadow: 0 0 0 8px rgba(251,191,36,.08); }
      .badge.info { background: #153647; color: #55E6A0; box-shadow: 0 0 0 8px rgba(85,230,160,.08); }
      .foot { color: #8DA2B0; }
      .spin { border-color: #285265; border-top-color: #12B5C9; }
    }
  `]
})
export class SignPageComponent implements OnInit, OnDestroy {
  private api = inject(PublicSigningApiService);
  private route = inject(ActivatedRoute);
  private sanitizer = inject(DomSanitizer);
  private cdr = inject(ChangeDetectorRef);

  readonly stage = signal<Stage>('loading');
  readonly info = signal<PublicSigningInfo | null>(null);
  readonly busy = signal(false);
  readonly error = signal('');
  readonly docHref = signal<SafeUrl | null>(null);
  readonly signature = signal<SignatureValue | null>(null);
  readonly declining = signal(false);

  readonly stepNames = ['Confirm email', 'Review and sign', 'Done'];
  readonly review = signal<CustomerReview | null>(null);
  readonly panel = signal<Panel>('read');
  readonly draftCount = computed(() => {
    const r = this.review();
    if (!r) return 0;
    return r.threads.reduce((n, t) => n + (t.draft ? 1 : 0) + t.replies.filter(x => x.draft).length, 0);
  });
  sendMessage = '';

  /** 1 while confirming the email, 2 while reading and signing, 3 when finished; 0 hides the bar (loading and dead ends). */
  readonly stepIndex = computed(() => {
    switch (this.stage()) {
      case 'intro': case 'code': return 1;
      case 'sign': return 2;
      case 'done': case 'sentBack': return 3;
      default: return 0;
    }
  });

  code = '';
  declineReason = '';
  consent = false;
  rawDocUrl = '';
  docName = 'contract.pdf';
  docSize = '';
  private token = '';
  private session = '';

  ngOnInit(): void {
    // The page has its own light and dark design (following the device); the CRM's theme switch never applies here.
    // It follows the device's light or dark setting, and uses the app's own theme (so the signature area looks as it does in Musubi).
    const mq = typeof matchMedia === 'function' ? matchMedia('(prefers-color-scheme: dark)') : null;
    const apply = () => document.documentElement.setAttribute('data-theme', mq?.matches ? 'dark' : 'light');
    apply();
    mq?.addEventListener?.('change', apply);
    document.documentElement.style.colorScheme = 'light dark';
    document.documentElement.classList.add('public-sign');
    // New links: /sign#<token> (the fragment never leaves the browser). Links emailed before: /sign/<token>.
    this.token = (this.route.snapshot.fragment ?? this.route.snapshot.paramMap.get('token') ?? '').trim();
    this.api.info(this.token).subscribe({
      next: i => {
        this.info.set(i);
        this.stage.set(i.state === 'READY' ? 'intro' : i.state === 'EXPIRED' ? 'expired' : 'unavailable');
      },
      // The link stops working the moment the signature is saved, so a reload (or the back button) afterwards gets a 404.
      // If this browser just finished with this link, show that result again instead of "not valid".
      error: () => this.stage.set(this.finishedHere() ?? 'invalid')
    });
  }

  private finishKey(): string { return 'econz-sign-finished:' + this.token.slice(0, 24); }

  /** Remembers, in this browser only, how the person finished with this link (the link itself is dead afterwards). */
  private rememberFinished(stage: 'done' | 'declined' | 'sentBack'): void {
    try { localStorage.setItem(this.finishKey(), stage); } catch { /* storage blocked: the page still works */ }
  }

  private finishedHere(): 'done' | 'declined' | 'sentBack' | null {
    try {
      const v = localStorage.getItem(this.finishKey());
      return v === 'done' || v === 'declined' || v === 'sentBack' ? v : null;
    } catch { return null; }
  }

  ngOnDestroy(): void {
    if (this.rawDocUrl) URL.revokeObjectURL(this.rawDocUrl);
  }

  private fail(err: unknown): void {
    this.busy.set(false);
    this.error.set(normalizeApiError(err, 'Something went wrong. Please try again.').message);
    this.cdr.markForCheck();
  }

  sendCode(): void {
    this.busy.set(true);
    this.error.set('');
    this.api.requestCode(this.token).subscribe({
      next: () => { this.busy.set(false); this.code = ''; this.stage.set('code'); },
      error: err => this.fail(err)
    });
  }

  verify(): void {
    if (this.code.trim().length < 6) return;
    this.busy.set(true);
    this.error.set('');
    this.api.verify(this.token, this.code.trim()).subscribe({
      next: session => {
        this.session = session;
        this.api.document(this.token, session).subscribe({
          next: blob => {
            this.rawDocUrl = URL.createObjectURL(blob);
            this.docName = (this.info()?.contractNumber || 'contract') + '.pdf';
            this.docSize = blob.size < 1024 * 1024 ? Math.max(1, Math.round(blob.size / 1024)) + ' KB' : (blob.size / 1048576).toFixed(1) + ' MB';
            this.docHref.set(this.sanitizer.bypassSecurityTrustUrl(this.rawDocUrl));
            this.loadReview(() => { this.busy.set(false); this.stage.set('sign'); this.cdr.markForCheck(); });
          },
          error: err => this.fail(err)
        });
      },
      error: err => this.fail(err)
    });
  }

  /** Opens the sending-back or the signing box below the document and brings it into view. */
  openPanel(p: 'send' | 'sign'): void {
    this.panel.set(p);
    setTimeout(() => document.getElementById(p === 'send' ? 'sign-send-panel' : 'sign-sign-panel')?.scrollIntoView({ behavior: 'smooth', block: 'center' }), 60);
  }

  /** The agreement as a page and the comments. */
  private loadReview(after?: () => void): void {
    this.api.review(this.token, this.session).subscribe({
      next: r => { this.review.set(r); after?.(); this.cdr.markForCheck(); },
      error: err => this.fail(err)
    });
  }

  private change<T>(call: import('rxjs').Observable<T>, done: Done): void {
    this.busy.set(true);
    this.error.set('');
    call.subscribe({
      next: () => { this.busy.set(false); done(true); this.loadReview(); },
      error: err => { done(false); this.fail(err); }
    });
  }

  addComment(e: NewComment & { done: Done }): void {
    this.change(this.api.comment(this.token, this.session, { anchorKey: e.key, anchorLabel: e.label, quote: e.quote, body: e.body }), e.done);
  }

  addReply(e: NewReply & { done: Done }): void {
    this.change(this.api.reply(this.token, this.session, e.threadId, e.body), e.done);
  }

  editComment(e: EditComment & { done: Done }): void {
    this.change(this.api.editComment(this.token, this.session, e.id, e.body), e.done);
  }

  removeComment(e: { id: string; done: Done }): void {
    this.change(this.api.deleteComment(this.token, this.session, e.id), e.done);
  }

  sendBack(): void {
    this.busy.set(true);
    this.error.set('');
    this.api.requestChanges(this.token, this.session, this.sendMessage.trim() || null).subscribe({
      next: () => { this.busy.set(false); this.rememberFinished('sentBack'); this.stage.set('sentBack'); this.cdr.markForCheck(); window.scrollTo({ top: 0, behavior: 'smooth' }); },
      error: err => this.fail(err)
    });
  }

  decline(): void {
    const reason = this.declineReason.trim();
    if (!reason) return;
    this.busy.set(true);
    this.error.set('');
    this.api.decline(this.token, this.session, reason).subscribe({
      next: () => { this.busy.set(false); this.rememberFinished('declined'); this.stage.set('declined'); this.cdr.markForCheck(); },
      error: err => this.fail(err)
    });
  }

  submit(): void {
    const sig = this.signature();
    if (!sig || !this.consent) return;
    this.busy.set(true);
    this.error.set('');
    this.api.sign(this.token, this.session, sig, this.consent).subscribe({
      next: () => { this.busy.set(false); this.rememberFinished('done'); this.stage.set('done'); },
      error: err => this.fail(err)
    });
  }
}
