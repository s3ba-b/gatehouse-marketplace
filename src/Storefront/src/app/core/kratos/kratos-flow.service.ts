import { HttpClient, HttpErrorResponse, HttpHeaders } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable, catchError, map, of, throwError } from 'rxjs';

import { KRATOS_PUBLIC_URL } from '../gatehouse-endpoints';
import { toNestedPayload } from './flow-payload';
import { KratosFlow, isBrowserLocationRedirect, isKratosFlow } from './kratos-flow.model';

export type FlowSubmitResult =
  | { kind: 'success' }
  | { kind: 'needs-input'; flow: KratosFlow }
  | { kind: 'redirect'; url: string };

// Requesting with Accept: application/json is what makes Kratos answer a
// browser-type flow with JSON instead of a 303 redirect to its own (absent)
// UI — see https://www.ory.sh/docs/kratos/concepts/ui-user-interface.
const JSON_HEADERS = new HttpHeaders({ Accept: 'application/json' });

@Injectable({ providedIn: 'root' })
export class KratosFlowService {
  private readonly http = inject(HttpClient);

  initRegistrationFlow(): Observable<KratosFlow> {
    return this.initFlow('/self-service/registration/browser');
  }

  initLoginFlow(): Observable<KratosFlow> {
    return this.initFlow('/self-service/login/browser');
  }

  initVerificationFlow(): Observable<KratosFlow> {
    return this.initFlow('/self-service/verification/browser');
  }

  initRecoveryFlow(): Observable<KratosFlow> {
    return this.initFlow('/self-service/recovery/browser');
  }

  initSettingsFlow(): Observable<KratosFlow> {
    return this.initFlow('/self-service/settings/browser');
  }

  // Resumes the settings flow recovery hands off to: recovery's completion
  // redirects the browser here with ?flow=<id> rather than returning the
  // settings flow body directly (see submitFlow's 'redirect' outcome below).
  getSettingsFlow(id: string): Observable<KratosFlow> {
    return this.http.get<KratosFlow>(`${KRATOS_PUBLIC_URL}/self-service/settings/flows`, {
      headers: JSON_HEADERS,
      params: { id },
      withCredentials: true,
    });
  }

  // Resumes the refresh login a too-old settings submit hands off to: Kratos
  // redirects the browser to the login ui_url with ?flow=<id> (verified
  // against a real container), rather than the Storefront starting one.
  getLoginFlow(id: string): Observable<KratosFlow> {
    return this.http.get<KratosFlow>(`${KRATOS_PUBLIC_URL}/self-service/login/flows`, {
      headers: JSON_HEADERS,
      params: { id },
      withCredentials: true,
    });
  }

  // Resumes a flow by id instead of starting a new one — what the
  // Storefront's verification page needs when the browser lands on it via
  // the ?flow=<id> query param Kratos redirects to after the user clicks the
  // link in the verification mail (as opposed to typing the code), rather
  // than through initVerificationFlow() (verified against a real container:
  // GETting the mailed link 303s to exactly that ui_url?flow=<id>).
  getVerificationFlow(id: string): Observable<KratosFlow> {
    return this.http.get<KratosFlow>(`${KRATOS_PUBLIC_URL}/self-service/verification/flows`, {
      headers: JSON_HEADERS,
      params: { id },
      withCredentials: true,
    });
  }

  // Generic across registration, login, and verification (and any future
  // method Kratos adds): submits to whatever action/method the flow itself
  // specifies, with whatever field values the flow-node form collected.
  submitFlow(
    flow: KratosFlow,
    values: Readonly<Record<string, unknown>>,
  ): Observable<FlowSubmitResult> {
    return this.http
      .request(flow.ui.method, flow.ui.action, {
        body: toNestedPayload(values),
        headers: JSON_HEADERS,
        withCredentials: true,
      })
      .pipe(
        map((body): FlowSubmitResult =>
          // Registration/login answer a real 200 only once the flow is fully
          // done (the body is a session, not a flow). Verification (and any
          // other flow without a session outcome) answers 200 with the flow
          // body at EVERY step — e.g. "code sent, now enter it" is a 200, not
          // a 400 (verified against a real container) — so the body shape,
          // not the status code, is what tells success from "render this
          // next step" apart.
          isKratosFlow(body) ? { kind: 'needs-input', flow: body } : { kind: 'success' },
        ),
        catchError((error: HttpErrorResponse) => {
          // Kratos answers an intermediate step of a multi-step flow (e.g.
          // collecting the profile trait before the credential method) with
          // 400 and the updated flow to render next — not a real failure.
          if (error.status === 400 && isKratosFlow(error.error)) {
            return of<FlowSubmitResult>({ kind: 'needs-input', flow: error.error });
          }

          // Recovery's completion has no flow-body or session outcome of its
          // own (unlike verification), so Kratos answers 422
          // browser_location_change_required with the settings URL to send
          // the browser to instead (verified against a real container).
          //
          // Settings answers a submit from a session older than kratos.yml's
          // privileged_session_max_age the same way, only as 403
          // session_refresh_required pointing at a refresh login (verified
          // against a real container) — the same outcome for the caller.
          //
          // Login answers a correct password with 422 too when the identity
          // has a second factor: the URL starts the AAL2 login flow (issue
          // #28, verified against a real container).
          if (
            (error.status === 422 || error.status === 403) &&
            isBrowserLocationRedirect(error.error)
          ) {
            return of<FlowSubmitResult>({ kind: 'redirect', url: error.error.redirect_browser_to });
          }

          return throwError(() => error);
        }),
      );
  }

  // The URL that starts the second-factor login if the current session still
  // needs one, otherwise null. kratos.yml's session.whoami.required_aal makes
  // whoami answer such a session with 403 session_aal2_required and that URL
  // (verified against a real container).
  getSecondFactorUrl(): Observable<string | null> {
    return this.http
      .get(`${KRATOS_PUBLIC_URL}/sessions/whoami`, {
        headers: JSON_HEADERS,
        withCredentials: true,
      })
      .pipe(
        map(() => null),
        catchError((error: HttpErrorResponse) =>
          error.status === 403 && isBrowserLocationRedirect(error.error)
            ? of(error.error.redirect_browser_to)
            : throwError(() => error),
        ),
      );
  }

  private initFlow(path: string): Observable<KratosFlow> {
    return this.http.get<KratosFlow>(`${KRATOS_PUBLIC_URL}${path}`, {
      headers: JSON_HEADERS,
      withCredentials: true,
    });
  }
}
