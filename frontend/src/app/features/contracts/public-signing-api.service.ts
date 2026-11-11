import { Injectable, inject } from '@angular/core';
import { HttpClient, HttpHeaders } from '@angular/common/http';
import { Observable, map } from 'rxjs';
import { environment } from '../../../environments/environment';
import { ContractKind, SignatureValue } from './models/contract.model';

export type SigningState = 'READY' | 'EXPIRED' | 'UNAVAILABLE';

export interface PublicSigningInfo {
  state: SigningState;
  contractNumber: string;
  title: string;
  kind: ContractKind;
  customerName: string;
  signerName: string;
  maskedEmail: string;
  senderName: string | null;
}

/**
 * The calls of the customer's signing page. There is no CRM login here: the link token and the emailed code are the
 * credentials. The token goes in a header, never in the URL, so it does not end up in any server or proxy log.
 */
@Injectable({ providedIn: 'root' })
export class PublicSigningApiService {
  private http = inject(HttpClient);
  private base = environment.apiBaseUrl + '/public/sign';

  info(token: string): Observable<PublicSigningInfo> {
    return this.http.get<{ data: PublicSigningInfo }>(this.base, { headers: this.headers(token) }).pipe(map(r => r.data));
  }

  requestCode(token: string): Observable<void> {
    return this.http.post<void>(`${this.base}/code`, {}, { headers: this.headers(token) });
  }

  /** Returns the signing session that the next calls carry. */
  verify(token: string, code: string): Observable<string> {
    return this.http.post<{ data: { session: string } }>(`${this.base}/verify`, { code }, { headers: this.headers(token) })
      .pipe(map(r => r.data.session));
  }

  document(token: string, session: string): Observable<Blob> {
    return this.http.get(`${this.base}/document`, { headers: this.headers(token, session), responseType: 'blob' });
  }

  sign(token: string, session: string, signature: SignatureValue, consent: boolean): Observable<void> {
    return this.http.post<void>(`${this.base}/sign`,
      { signature: { type: signature.type, typedName: signature.typedName, pngBase64: signature.pngBase64 }, consent },
      { headers: this.headers(token, session) });
  }

  decline(token: string, session: string, reason: string): Observable<void> {
    return this.http.post<void>(`${this.base}/decline`, { reason }, { headers: this.headers(token, session) });
  }

  private headers(token: string, session?: string): HttpHeaders {
    let h = new HttpHeaders({ 'X-Signing-Token': token });
    if (session) h = h.set('X-Signing-Session', session);
    return h;
  }
}
