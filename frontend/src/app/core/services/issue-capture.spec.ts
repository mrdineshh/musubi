import { HttpClient, HttpErrorResponse, provideHttpClient, withInterceptors } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { AuthService } from '../auth/auth.service';
import { ClientIssueService, ReportingErrorHandler, issueCaptureInterceptor } from './issue-capture';

/** What the browser tells the server about its own problems: only when signed in, never twice in a row, never private. */
describe('issue capture', () => {
  let http: HttpTestingController;
  let issues: ClientIssueService;
  let signedIn: boolean;

  const reports = () => http.match(r => r.url.endsWith('/client-issues'));

  beforeEach(() => {
    signedIn = true;
    vi.spyOn(console, 'error').mockImplementation(() => {});
    Object.defineProperty(document, 'visibilityState', { value: 'visible', configurable: true });
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(withInterceptors([issueCaptureInterceptor])),
        provideHttpClientTesting(),
        { provide: AuthService, useValue: { user: () => (signedIn ? { id: 'u1' } : null) } },
        ReportingErrorHandler
      ]
    });
    http = TestBed.inject(HttpTestingController);
    issues = TestBed.inject(ClientIssueService);
  });

  afterEach(() => vi.restoreAllMocks());

  describe('ClientIssueService.report', () => {
    it('sends a problem with its kind, message and where it was', () => {
      issues.report('CRASH', 'TypeError: x is undefined', 'a\nb');
      const sent = reports();
      expect(sent.length).toBe(1);
      expect(sent[0].request.body).toMatchObject({ kind: 'CRASH', message: 'TypeError: x is undefined', stack: 'a\nb', page: window.location.pathname });
    });

    it('says nothing when nobody is signed in, or when there is no message', () => {
      signedIn = false;
      issues.report('CRASH', 'boom');
      signedIn = true;
      issues.report('CRASH', '');
      expect(reports().length).toBe(0);
    });

    it('keeps long messages and stacks short', () => {
      issues.report('CRASH', 'm'.repeat(5000), Array.from({ length: 40 }, (_, i) => 'line ' + i).join('\n'));
      const body = reports()[0].request.body as { message: string; stack: string };
      expect(body.message.length).toBe(600);
      expect(body.stack.split('\n').length).toBe(12);
    });

    it('does not repeat the same problem straight away, but reports a different one', () => {
      issues.report('CRASH', 'same');
      issues.report('CRASH', 'same');
      issues.report('CRASH', 'other');
      expect(reports().length).toBe(2);
    });

    it('stops after 20 different problems in ten minutes', () => {
      for (let i = 0; i < 30; i++) issues.report('CRASH', 'problem ' + i);
      expect(reports().length).toBe(20);
    });

    it('remembers a click by its id and classes only, never its text or ids built from digits', () => {
      issues.start();
      document.body.innerHTML = '<button id="save-btn" class="btn primary ng-star">Pay 5000 to Asha</button><table><tbody><tr id="row123" class="odd"><td>x</td></tr></tbody></table>';
      document.querySelector('button')!.dispatchEvent(new MouseEvent('click', { bubbles: true }));
      document.querySelector('td')!.dispatchEvent(new MouseEvent('click', { bubbles: true }));
      issues.report('CRASH', 'after clicks');
      const clicks = (reports()[0].request.body as { clicks: string[] }).clicks;
      expect(clicks).toEqual(['button#save-btn.btn.primary', 'tr.odd']);
      expect(JSON.stringify(clicks)).not.toContain('Asha');
    });
  });

  describe('ReportingErrorHandler', () => {
    const handle = (e: unknown) => TestBed.inject(ReportingErrorHandler).handleError(e);

    it('reports an ordinary error as a crash', () => {
      handle(new TypeError('x is not a function'));
      expect(reports()[0].request.body).toMatchObject({ kind: 'CRASH', message: 'TypeError: x is not a function' });
    });

    it('calls a missing page file an outdated page, not a crash', () => {
      handle(new Error('Failed to fetch dynamically imported module: https://musubi.econz.ai/chunk-ABC.js'));
      expect(reports()[0].request.body).toMatchObject({ kind: 'OUTDATED_PAGE' });
    });

    it('ignores browser extensions, harmless resize notices and failed requests', () => {
      handle(Object.assign(new Error('boom'), { stack: 'at chrome-extension://abc/content.js:1' }));
      handle(new Error('ResizeObserver loop completed with undelivered notifications'));
      handle(new HttpErrorResponse({ status: 500 }));
      handle({ rejection: new HttpErrorResponse({ status: 500 }) });
      expect(reports().length).toBe(0);
    });
  });

  describe('issueCaptureInterceptor', () => {
    const call = (url: string, status: number, body: object | null = null) => {
      TestBed.inject(HttpClient).get(url).subscribe({ error: () => {} });
      http.expectOne(url).flush(body, { status, statusText: 'x' });
    };

    it('reports a request nothing answered, with the address stripped of ids', () => {
      call('/api/v1/deals/0f9e7cb0-697b-4c57-833e-b9c49de3be4c', 0);
      expect(reports()[0].request.body).toMatchObject({ kind: 'REQUEST_FAILED', message: 'No answer from the server: GET /deals/{id}' });
    });

    it('reports a server that is unavailable, but not one that answered with a reason', () => {
      call('/api/v1/contacts', 503);
      expect(reports().length).toBe(1);
      call('/api/v1/companies', 503, { error: { code: 'ASSISTANT_DISABLED' } });
      expect(reports().length).toBe(0);
    });

    it('leaves ordinary refusals and errors to the server', () => {
      call('/api/v1/deals', 400);
      call('/api/v1/deals', 403);
      call('/api/v1/deals', 500);
      expect(reports().length).toBe(0);
    });

    it('does not report on the reporting address itself', () => {
      TestBed.inject(HttpClient).post('/api/v1/client-issues', {}).subscribe({ error: () => {} });
      http.expectOne('/api/v1/client-issues').flush(null, { status: 0, statusText: 'x' });
      expect(reports().length).toBe(0);
    });
  });
});
