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

/** The calls of the customer's signing page. There is no CRM login here: the link token and the emailed code are the credentials. */
@Injectable({ providedIn: 'root' })
export class PublicSigningApiService {
  private http = inject(HttpClient);
  private base = environment.apiBaseUrl + '/public/sign';

  info(token: string): Observable<PublicSigningInfo> {
    return this.http.get<{ data: PublicSigningInfo }>(`${this.base}/${token}`).pipe(map(r => r.data));
  }

  requestCode(token: string): Observable<void> {
    return this.http.post<void>(`${this.base}/${token}/code`, {});
  }

  /** Returns the signing session that the next calls carry. */
  verify(token: string, code: string): Observable<string> {
    return this.http.post<{ data: { session: string } }>(`${this.base}/${token}/verify`, { code }).pipe(map(r => r.data.session));
  }

  document(token: string, session: string): Observable<Blob> {
    return this.http.get(`${this.base}/${token}/document`, { headers: this.session(session), responseType: 'blob' });
  }

  sign(token: string, session: string, signature: SignatureValue, consent: boolean): Observable<void> {
    return this.http.post<void>(`${this.base}/${token}/sign`,
      { signature: { type: signature.type, typedName: signature.typedName, pngBase64: signature.pngBase64 }, consent },
      { headers: this.session(session) });
  }

  private session(session: string): HttpHeaders {
    return new HttpHeaders({ 'X-Signing-Session': session });
  }
}
