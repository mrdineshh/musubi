import { ChangeDetectionStrategy, ChangeDetectorRef, Component, DestroyRef, OnDestroy, OnInit, computed, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute } from '@angular/router';
import { DomSanitizer, SafeUrl } from '@angular/platform-browser';
import { SignaturePadComponent } from '../../shared/components/signature-pad/signature-pad.component';
import { PublicSigningApiService, PublicSigningInfo } from '../../features/contracts/public-signing-api.service';
import { SignatureValue } from '../../features/contracts/models/contract.model';
import { normalizeApiError } from '../../core/utils/error-normalizer';

type Stage = 'loading' | 'invalid' | 'unavailable' | 'expired' | 'intro' | 'code' | 'sign' | 'done' | 'declined';

/**
 * The page a customer opens from the emailed link. No CRM account: they confirm their email with a code, read the
 * document, and sign. Reached at /sign/:token.
 */
@Component({
  selector: 'crm-sign-page',
  standalone: true,
  imports: [CommonModule, FormsModule, SignaturePadComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="wrap">
      <header class="brand">
        <span class="brand-mark">
          <img class="logo-img" src="login_page_logo.png" alt="" (error)="logoFailed = true" *ngIf="!logoFailed" />
          <span class="logo">ECONZ</span>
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
              <p>It may have been mistyped, or replaced by a newer one. Please use the most recent email you received, or ask the sender for a new link.</p>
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
              <h1>Review and sign</h1>
              <p class="sub">{{ info()?.title }} &middot; {{ info()?.contractNumber }}</p>
              <a class="docfile" *ngIf="docHref()" [href]="docHref()!" [attr.download]="docName" id="sign-doc-download">
                <span class="docfile-ic" aria-hidden="true">PDF</span>
                <span class="docfile-main"><strong>{{ docName }}</strong><small>{{ docSize }} &middot; tap to download and read it before you sign</small></span>
                <span class="docfile-act">Download</span>
              </a>
              <h2>Your signature</h2>
              <crm-signature-pad [defaultName]="info()?.signerName || ''" (changed)="signature.set($event)"></crm-signature-pad>
              <label class="consent">
                <input type="checkbox" [(ngModel)]="consent" id="sign-consent" />
                <span>I have read the document and I agree to sign it. I understand my signature, the time and my IP address are recorded.</span>
              </label>
              <button class="btn primary big" (click)="submit()" [disabled]="busy() || !signature() || !consent || declining()" id="sign-submit">{{ busy() ? 'Signing…' : 'Sign the contract' }}</button>

              <div class="decline">
                <button *ngIf="!declining()" class="btn link" (click)="declining.set(true)" [disabled]="busy()" id="sign-decline-open">I do not want to sign this</button>
                <div *ngIf="declining()" class="decline-box">
                  <label for="sign-decline-reason"><strong>Why are you not signing?</strong> This goes to {{ info()?.senderName || 'the sender' }} at Econz.</label>
                  <textarea id="sign-decline-reason" rows="3" maxlength="700" [(ngModel)]="declineReason" placeholder="For example: the term is longer than we agreed"></textarea>
                  <div class="decline-actions">
                    <button class="btn" (click)="declining.set(false)" [disabled]="busy()">Back</button>
                    <button class="btn danger" (click)="decline()" [disabled]="busy() || !declineReason.trim()" id="sign-decline-confirm">{{ busy() ? 'Sending…' : 'Decline to sign' }}</button>
                  </div>
                </div>
              </div>
            </ng-container>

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
    :host { display: block; min-height: 100vh; color-scheme: light; font-size: 15px; line-height: 1.5; color: #0a2342; font-family: 'Inter', system-ui, -apple-system, 'Segoe UI', sans-serif;
      background: radial-gradient(1100px 520px at 12% -8%, #cfe6f5 0%, rgba(207,230,245,0) 60%),
                  radial-gradient(900px 480px at 100% 0%, #d6f1e8 0%, rgba(214,241,232,0) 55%), #f3f7fb; }
    .wrap { max-width: 820px; margin: 0 auto; padding: 28px 16px 44px; }
    .brand { display: flex; align-items: center; justify-content: space-between; gap: 12px; margin-bottom: 18px; }
    .brand-mark { display: inline-flex; align-items: center; gap: 10px; }
    .logo-img { height: 32px; width: auto; display: block; }
    .logo { font-weight: 800; letter-spacing: .14em; color: #0b3a6b; font-size: 18px; }
    .tag { display: inline-flex; align-items: center; gap: 6px; font-size: 12px; color: #0b3a6b; font-weight: 700; background: rgba(255,255,255,.75);
      border: 1px solid #d3e2ee; border-radius: 999px; padding: 6px 12px; }
    .lock { font-size: 12px; }
    .card { background: #fff; border: 1px solid #dfe7ef; border-radius: 18px; overflow: hidden;
      box-shadow: 0 1px 2px rgba(0,32,63,.05), 0 18px 40px -18px rgba(0,32,63,.28); }
    .steps { display: flex; gap: 6px; padding: 14px 24px; background: linear-gradient(135deg, #061c36 0%, #0b3a6b 55%, #1b8fc4 100%); }
    .step { display: flex; align-items: center; gap: 8px; flex: 1; color: rgba(255,255,255,.62); font-size: 12.5px; font-weight: 600; min-width: 0; }
    .dot { width: 24px; height: 24px; border-radius: 50%; display: grid; place-items: center; flex: none; font-size: 12px; font-weight: 700;
      border: 1.5px solid rgba(255,255,255,.5); color: #fff; }
    .step.on { color: #fff; } .step.on .dot { background: #fff; color: #0b3a6b; border-color: #fff; }
    .step.done .dot { background: #34d399; border-color: #34d399; color: #064e3b; } .step.done { color: rgba(255,255,255,.85); }
    .step-name { white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
    .body { padding: 28px; }
    h1 { margin: 0 0 6px; font-size: 22px; letter-spacing: -.01em; color: #0a2342; }
    h2 { margin: 24px 0 10px; font-size: 15px; color: #0a2342; }
    .sub { color: #52627a; margin: 0 0 18px; line-height: 1.5; }
    .facts { display: grid; grid-template-columns: repeat(auto-fit, minmax(190px, 1fr)); gap: 12px 18px; margin: 0 0 18px; padding: 14px 16px;
      background: #f6f9fc; border: 1px solid #e3ebf3; border-radius: 12px; }
    .facts dt { font-size: 11.5px; color: #64748b; font-weight: 600; margin-bottom: 2px; } .facts dd { margin: 0; font-weight: 700; word-break: break-word; }
    .notice { display: flex; gap: 12px; align-items: flex-start; padding: 12px 14px; border-radius: 12px; background: #eef6fb; border: 1px solid #cfe3f2;
      color: #234; line-height: 1.5; margin-bottom: 18px; }
    .notice-ic { font-size: 18px; line-height: 1.2; }
    .btn { color: #0a2342; border: 1px solid #c5d0dc; background: #fff; border-radius: 12px; padding: 11px 20px; font: inherit; font-weight: 700; cursor: pointer; transition: transform .06s, box-shadow .15s; }
    .btn.primary { color: #fff; background: linear-gradient(135deg, #0b3a6b 0%, #1b8fc4 100%); border-color: #0b3a6b; color: #fff; box-shadow: 0 6px 16px -8px rgba(11,58,107,.7); }
    .btn.primary:hover:not(:disabled) { box-shadow: 0 8px 20px -8px rgba(11,58,107,.85); transform: translateY(-1px); }
    .btn.big { width: 100%; padding: 14px; font-size: 15px; margin-top: 6px; }
    .btn.link { border: 0; background: none; color: #0b6fa8; padding: 0; text-decoration: underline; }
    .btn:disabled { opacity: .5; cursor: not-allowed; box-shadow: none; transform: none; }
    .code-wrap { display: flex; justify-content: center; margin: 8px 0 20px; }
    .code { width: 100%; max-width: 320px; height: 62px; text-align: center; font-size: 30px; letter-spacing: 14px; padding-left: 14px; border: 1.5px solid #bcd0e2;
      border-radius: 14px; font-weight: 700; color: #0b3a6b; background: #f8fbfe; font-family: Consolas, Menlo, monospace; outline: none; }
    .code:focus { border-color: #1b8fc4; box-shadow: 0 0 0 4px rgba(27,143,196,.18); background: #fff; }
    .code::placeholder { color: #c3d0dd; }
    .resend { text-align: center; font-size: 13px; color: #64748b; margin: 16px 0 0; }
    .docfile { display: flex; align-items: center; gap: 14px; padding: 14px 16px; border: 1px solid #cfdceb; border-radius: 14px; background: #f6f9fc;
      text-decoration: none; color: #0a2342; transition: background .15s, border-color .15s; }
    .docfile:hover, .docfile:focus-visible { background: #eaf3fb; border-color: #9fc3e3; outline: none; }
    .docfile-ic { flex: none; width: 44px; height: 52px; border-radius: 8px; background: #fff; border: 1.5px solid #b9cde0; color: #b3261e; font-size: 11px;
      font-weight: 800; letter-spacing: .04em; display: grid; place-items: center; }
    .docfile-main { flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 2px; }
    .docfile-main strong { font-size: 15px; word-break: break-all; }
    .docfile-main small { color: #52627a; font-size: 12.5px; line-height: 1.4; }
    .docfile-act { flex: none; padding: 8px 14px; border-radius: 10px; background: #0b3a6b; color: #fff; font-weight: 700; font-size: 13px; }
    .consent { display: flex; gap: 10px; margin-top: 16px; padding: 12px 14px; border: 1px solid #e3ebf3; border-radius: 12px; background: #f9fbfd;
      font-size: 13.5px; color: #334155; line-height: 1.45; cursor: pointer; }
    .consent input { margin-top: 3px; width: 17px; height: 17px; flex: none; accent-color: #0b3a6b; }
    .msg { text-align: center; padding: 20px 8px 8px; } .msg p { color: #52627a; line-height: 1.55; max-width: 500px; margin: 0 auto; }
    .badge { width: 60px; height: 60px; border-radius: 50%; display: grid; place-items: center; font-size: 28px; font-weight: 700; margin: 0 auto 14px; }
    .badge.ok { background: #e3f7ec; color: #15803d; box-shadow: 0 0 0 8px #f1fbf5; }
    .badge.bad { background: #fde8e8; color: #b91c1c; box-shadow: 0 0 0 8px #fef4f4; }
    .badge.warn { background: #fdf1d9; color: #b45309; box-shadow: 0 0 0 8px #fef8ea; }
    .badge.info { background: #e3effa; color: #0b3a6b; box-shadow: 0 0 0 8px #f0f6fc; }
    .decline { margin-top: 18px; text-align: center; }
    .decline-box { text-align: left; border: 1px solid #f3d6d6; background: #fff8f8; border-radius: 12px; padding: 14px; display: flex; flex-direction: column; gap: 8px; }
    .decline-box label { font-size: 13.5px; color: #4a3a3a; line-height: 1.45; }
    .decline-box textarea { background: #fff; color: #0a2342; width: 100%; box-sizing: border-box; border: 1px solid #d8b4b4; border-radius: 10px; padding: 10px 12px; font: inherit; resize: vertical; }
    .decline-box textarea::placeholder, .code::placeholder { color: #8a99ad; }
    .decline-actions { display: flex; flex-wrap: wrap; gap: 10px; justify-content: flex-end; }
    .btn.danger { background: #b91c1c; border-color: #b91c1c; color: #fff; }
    .btn.danger:disabled { opacity: .5; }
    .error { margin: 16px 0 0; padding: 11px 14px; border-radius: 10px; background: #fef2f2; border: 1px solid #fbd5d5; color: #991b1b; font-size: 13.5px; }
    .foot { margin-top: 16px; text-align: center; font-size: 11.5px; color: #8a99ad; }
    .center { display: grid; place-items: center; padding: 40px; }
    .spin { width: 30px; height: 30px; border-radius: 50%; border: 3px solid #e4e7eb; border-top-color: #0b3a6b; animation: s .8s linear infinite; }
    @keyframes s { to { transform: rotate(360deg); } }
    @media (max-width: 600px) { .wrap { padding: 16px 12px 32px; } .body { padding: 18px; } .docfile-act { display: none; } .steps { padding: 12px 14px; } .step-name { display: none; } .code { font-size: 26px; letter-spacing: 10px; } }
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

  logoFailed = false;
  readonly stepNames = ['Confirm email', 'Review and sign', 'Done'];

  /** 1 while confirming the email, 2 while reading and signing, 3 when finished; 0 hides the bar (loading and dead ends). */
  readonly stepIndex = computed(() => {
    switch (this.stage()) {
      case 'intro': case 'code': return 1;
      case 'sign': return 2;
      case 'done': return 3;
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
    // New links: /sign#<token> (the fragment never leaves the browser). Links emailed before: /sign/<token>.
    this.token = (this.route.snapshot.fragment ?? this.route.snapshot.paramMap.get('token') ?? '').trim();
    this.api.info(this.token).subscribe({
      next: i => {
        this.info.set(i);
        this.stage.set(i.state === 'READY' ? 'intro' : i.state === 'EXPIRED' ? 'expired' : 'unavailable');
      },
      error: () => this.stage.set('invalid')
    });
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
            this.busy.set(false);
            this.stage.set('sign');
          },
          error: err => this.fail(err)
        });
      },
      error: err => this.fail(err)
    });
  }

  decline(): void {
    const reason = this.declineReason.trim();
    if (!reason) return;
    this.busy.set(true);
    this.error.set('');
    this.api.decline(this.token, this.session, reason).subscribe({
      next: () => { this.busy.set(false); this.stage.set('declined'); this.cdr.markForCheck(); },
      error: err => this.fail(err)
    });
  }

  submit(): void {
    const sig = this.signature();
    if (!sig || !this.consent) return;
    this.busy.set(true);
    this.error.set('');
    this.api.sign(this.token, this.session, sig, this.consent).subscribe({
      next: () => { this.busy.set(false); this.stage.set('done'); },
      error: err => this.fail(err)
    });
  }
}
