import { ChangeDetectionStrategy, ChangeDetectorRef, Component, DestroyRef, OnDestroy, OnInit, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute } from '@angular/router';
import { DomSanitizer, SafeResourceUrl } from '@angular/platform-browser';
import { SignaturePadComponent } from '../../shared/components/signature-pad/signature-pad.component';
import { PublicSigningApiService, PublicSigningInfo } from '../../features/contracts/public-signing-api.service';
import { SignatureValue } from '../../features/contracts/models/contract.model';
import { normalizeApiError } from '../../core/utils/error-normalizer';

type Stage = 'loading' | 'invalid' | 'unavailable' | 'expired' | 'intro' | 'code' | 'sign' | 'done';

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
      <header class="brand"><span class="logo">ECONZ</span><span class="tag">Secure signing</span></header>

      <main class="card" aria-live="polite">
        <ng-container [ngSwitch]="stage()">

          <div *ngSwitchCase="'loading'" class="center"><div class="spin" aria-label="Loading"></div></div>

          <div *ngSwitchCase="'invalid'" class="msg">
            <h1>This link is not valid</h1>
            <p>It may have been mistyped, or replaced by a newer one. Please use the most recent email you received, or ask the sender for a new link.</p>
          </div>

          <div *ngSwitchCase="'expired'" class="msg">
            <h1>This link has expired</h1>
            <p>Please ask {{ info()?.senderName || 'the sender' }} at Econz to send you a new one.</p>
          </div>

          <div *ngSwitchCase="'unavailable'" class="msg">
            <h1>Nothing to sign here</h1>
            <p>This contract is no longer waiting for your signature. It may already be signed, or it was withdrawn. If you think this is a mistake, contact {{ info()?.senderName || 'the sender' }} at Econz.</p>
          </div>

          <ng-container *ngSwitchCase="'intro'">
            <h1>{{ info()?.title }}</h1>
            <dl class="facts">
              <div><dt>Contract</dt><dd>{{ info()?.contractNumber }}</dd></div>
              <div><dt>For</dt><dd>{{ info()?.customerName }}</dd></div>
              <div><dt>Signer</dt><dd>{{ info()?.signerName }}</dd></div>
              <div *ngIf="info()?.senderName"><dt>Sent by</dt><dd>{{ info()?.senderName }}, Econz</dd></div>
            </dl>
            <p class="lead">To keep this contract safe we first confirm it is really you. We will email a six-digit code to <strong>{{ info()?.maskedEmail }}</strong>.</p>
            <button class="btn primary" (click)="sendCode()" [disabled]="busy()" id="sign-send-code">{{ busy() ? 'Sending…' : 'Email me a code' }}</button>
          </ng-container>

          <ng-container *ngSwitchCase="'code'">
            <h1>Enter your code</h1>
            <p class="lead">We emailed a code to <strong>{{ info()?.maskedEmail }}</strong>. It works for 10 minutes.</p>
            <input class="code" inputmode="numeric" autocomplete="one-time-code" maxlength="6" [(ngModel)]="code" (keyup.enter)="verify()" placeholder="••••••" aria-label="Six-digit code" id="sign-code" />
            <div class="actions">
              <button class="btn primary" (click)="verify()" [disabled]="busy() || code.trim().length < 6" id="sign-verify">{{ busy() ? 'Checking…' : 'Continue' }}</button>
              <button class="btn link" (click)="sendCode()" [disabled]="busy()">Send a new code</button>
            </div>
          </ng-container>

          <ng-container *ngSwitchCase="'sign'">
            <h1>Review and sign</h1>
            <p class="lead">{{ info()?.title }} · {{ info()?.contractNumber }}</p>
            <div class="doc">
              <iframe *ngIf="docUrl()" [src]="docUrl()!" title="Contract document" class="frame"></iframe>
              <p class="doc-fallback" *ngIf="docUrl()">If the document does not appear, <a [href]="rawDocUrl" target="_blank" rel="noopener">open it in a new tab</a>.</p>
            </div>
            <h2>Your signature</h2>
            <crm-signature-pad [defaultName]="info()?.signerName || ''" (changed)="signature.set($event)"></crm-signature-pad>
            <label class="consent">
              <input type="checkbox" [(ngModel)]="consent" id="sign-consent" />
              <span>I have read the document and I agree to sign it. I understand my signature, the time and my IP address are recorded.</span>
            </label>
            <button class="btn primary big" (click)="submit()" [disabled]="busy() || !signature() || !consent" id="sign-submit">{{ busy() ? 'Signing…' : 'Sign the contract' }}</button>
          </ng-container>

          <div *ngSwitchCase="'done'" class="msg done">
            <div class="tick" aria-hidden="true">✓</div>
            <h1>Signed. Thank you.</h1>
            <p>{{ info()?.title }} is now signed by both sides. We have emailed you a copy of the signed document.</p>
          </div>
        </ng-container>

        <p class="error" *ngIf="error()" role="alert">{{ error() }}</p>
      </main>

      <footer class="foot">Your signature is recorded with the time and your IP address as evidence of signing.</footer>
    </div>
  `,
  styles: [`
    :host { display: block; min-height: 100vh; background: #f1f5f9; color: #0a2342; font-family: 'Inter', system-ui, sans-serif; }
    .wrap { max-width: 860px; margin: 0 auto; padding: 24px 16px 40px; }
    .brand { display: flex; align-items: baseline; gap: 12px; margin-bottom: 16px; }
    .logo { font-weight: 800; letter-spacing: .12em; color: #104b7f; font-size: 18px; }
    .tag { font-size: 12px; color: #64748b; font-weight: 600; }
    .card { background: #fff; border: 1px solid #e4e7eb; border-radius: 16px; padding: 28px; box-shadow: 0 1px 2px rgba(0,32,63,.05), 0 10px 30px -14px rgba(0,32,63,.18); }
    h1 { margin: 0 0 14px; font-size: 22px; letter-spacing: -.01em; }
    h2 { margin: 22px 0 8px; font-size: 15px; }
    .lead { color: #475569; margin: 6px 0 16px; line-height: 1.5; }
    .facts { display: grid; grid-template-columns: repeat(auto-fit, minmax(180px, 1fr)); gap: 10px 18px; margin: 0 0 12px; }
    .facts dt { font-size: 11.5px; color: #64748b; font-weight: 600; } .facts dd { margin: 0; font-weight: 600; }
    .btn { border: 1px solid #d8dee6; background: #fff; border-radius: 10px; padding: 10px 18px; font: inherit; font-weight: 700; cursor: pointer; }
    .btn.primary { background: #104b7f; border-color: #104b7f; color: #fff; }
    .btn.primary:hover:not(:disabled) { background: #0d3f6a; }
    .btn.big { margin-top: 18px; width: 100%; padding: 13px; font-size: 15px; }
    .btn.link { border: 0; background: none; color: #104b7f; }
    .btn:disabled { opacity: .5; cursor: not-allowed; }
    .code { width: 220px; height: 52px; text-align: center; font-size: 26px; letter-spacing: 8px; border: 1px solid #cbd5e1; border-radius: 12px; font-weight: 700; }
    .actions { display: flex; gap: 10px; align-items: center; margin-top: 16px; flex-wrap: wrap; }
    .doc { border: 1px solid #e4e7eb; border-radius: 12px; overflow: hidden; background: #f8fafc; }
    .frame { width: 100%; height: 560px; border: 0; display: block; }
    .doc-fallback { margin: 0; padding: 8px 12px; font-size: 12px; color: #64748b; }
    .consent { display: flex; gap: 10px; margin-top: 16px; font-size: 13.5px; color: #334155; line-height: 1.45; cursor: pointer; }
    .consent input { margin-top: 3px; width: 17px; height: 17px; flex: none; }
    .msg { text-align: center; padding: 18px 8px; } .msg p { color: #475569; line-height: 1.5; max-width: 520px; margin: 0 auto; }
    .tick { width: 56px; height: 56px; border-radius: 50%; background: #e7f6ec; color: #15803d; display: grid; place-items: center; font-size: 28px; margin: 0 auto 12px; }
    .error { margin: 16px 0 0; padding: 10px 14px; border-radius: 10px; background: #fef2f2; color: #991b1b; font-size: 13.5px; }
    .foot { margin-top: 14px; text-align: center; font-size: 11.5px; color: #94a3b8; }
    .center { display: grid; place-items: center; padding: 40px; }
    .spin { width: 28px; height: 28px; border-radius: 50%; border: 3px solid #e4e7eb; border-top-color: #104b7f; animation: s .8s linear infinite; }
    @keyframes s { to { transform: rotate(360deg); } }
    @media (max-width: 600px) { .card { padding: 18px; } .frame { height: 420px; } }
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
  readonly docUrl = signal<SafeResourceUrl | null>(null);
  readonly signature = signal<SignatureValue | null>(null);

  code = '';
  consent = false;
  rawDocUrl = '';
  private token = '';
  private session = '';

  ngOnInit(): void {
    this.token = this.route.snapshot.paramMap.get('token') ?? '';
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
            this.docUrl.set(this.sanitizer.bypassSecurityTrustResourceUrl(this.rawDocUrl));
            this.busy.set(false);
            this.stage.set('sign');
          },
          error: err => this.fail(err)
        });
      },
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
