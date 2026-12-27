import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { provideHttpClient } from '@angular/common/http';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';

import { BrowserLocation } from '../../core/browser-location';
import { KRATOS_PUBLIC_URL } from '../../core/gatehouse-endpoints';
import { KratosFlow } from '../../core/kratos/kratos-flow.model';
import { Login } from './login';

const flow: KratosFlow = {
  id: 'flow-1',
  ui: {
    action: `${KRATOS_PUBLIC_URL}/self-service/login?flow=flow-1`,
    method: 'POST',
    nodes: [],
  },
};

const secondFactorUrl = `${KRATOS_PUBLIC_URL}/self-service/login/browser?aal=aal2`;

describe('Login', () => {
  let fixture: ComponentFixture<Login>;
  let httpMock: HttpTestingController;
  let router: Router;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [Login],
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        provideRouter([{ path: 'login', component: Login }]),
      ],
    }).compileComponents();

    fixture = TestBed.createComponent(Login);
    httpMock = TestBed.inject(HttpTestingController);
    router = TestBed.inject(Router);
  });

  afterEach(() => httpMock.verify());

  it('initiates a login flow on load', () => {
    fixture.detectChanges();

    const request = httpMock.expectOne(`${KRATOS_PUBLIC_URL}/self-service/login/browser`);
    expect(request.request.withCredentials).toBeTrue();
    request.flush(flow);

    expect(fixture.componentInstance.flow()).toEqual(flow);
  });

  it('navigates to /products once the flow reports success', () => {
    fixture.detectChanges();
    httpMock.expectOne(`${KRATOS_PUBLIC_URL}/self-service/login/browser`).flush(flow);

    const navigateSpy = spyOn(router, 'navigateByUrl');
    fixture.componentInstance.onSubmitted({ identifier: 'jane@example.test', password: 'secret' });

    httpMock.expectOne(flow.ui.action).flush({});

    expect(navigateSpy).toHaveBeenCalledWith('/products');
  });

  it('resumes the flow Kratos redirected here with ?flow= and returns to its return_to', async () => {
    const browserLocation = TestBed.inject(BrowserLocation);
    const assignSpy = spyOn(browserLocation, 'assign');
    const returnTo = `${KRATOS_PUBLIC_URL}/self-service/settings?flow=settings-1`;
    const harness = await RouterTestingHarness.create();
    const login = await harness.navigateByUrl('/login?flow=flow-1', Login);

    httpMock
      .expectOne(`${KRATOS_PUBLIC_URL}/self-service/login/flows?id=flow-1`)
      .flush({ ...flow, return_to: returnTo });
    // The beforeEach fixture's own (plain) login init, ticked by the harness.
    httpMock.match(`${KRATOS_PUBLIC_URL}/self-service/login/browser`);

    const navigateSpy = spyOn(router, 'navigateByUrl');
    login.onSubmitted({ password: 'secret' });
    httpMock.expectOne(flow.ui.action).flush({});

    expect(assignSpy).toHaveBeenCalledWith(returnTo);
    expect(navigateSpy).not.toHaveBeenCalled();
  });

  it('follows the redirect to the second factor after a correct password', () => {
    const assignSpy = spyOn(TestBed.inject(BrowserLocation), 'assign');
    fixture.detectChanges();
    httpMock.expectOne(`${KRATOS_PUBLIC_URL}/self-service/login/browser`).flush(flow);

    fixture.componentInstance.onSubmitted({ identifier: 'jane@example.test', password: 'secret' });
    httpMock
      .expectOne(flow.ui.action)
      .flush(
        { error: { id: 'browser_location_change_required' }, redirect_browser_to: secondFactorUrl },
        { status: 422, statusText: 'Unprocessable Entity' },
      );

    expect(assignSpy).toHaveBeenCalledWith(secondFactorUrl);
  });

  describe('when a session already exists', () => {
    let assignSpy: jasmine.Spy;

    beforeEach(() => {
      assignSpy = spyOn(TestBed.inject(BrowserLocation), 'assign');
      fixture.detectChanges();
      httpMock
        .expectOne(`${KRATOS_PUBLIC_URL}/self-service/login/browser`)
        .flush(
          { error: { id: 'session_already_available' } },
          { status: 400, statusText: 'Bad Request' },
        );
    });

    it('resumes a second factor that was left unfinished', () => {
      httpMock
        .expectOne(`${KRATOS_PUBLIC_URL}/sessions/whoami`)
        .flush(
          { error: { id: 'session_aal2_required' }, redirect_browser_to: secondFactorUrl },
          { status: 403, statusText: 'Forbidden' },
        );

      expect(assignSpy).toHaveBeenCalledWith(secondFactorUrl);
      expect(fixture.componentInstance.error()).toBeNull();
    });

    it('reports an error when the session is already complete', () => {
      httpMock.expectOne(`${KRATOS_PUBLIC_URL}/sessions/whoami`).flush({});

      expect(assignSpy).not.toHaveBeenCalled();
      expect(fixture.componentInstance.error()).toContain('Could not start login');
    });
  });

  it('surfaces an error message when the flow fails outright', () => {
    fixture.detectChanges();
    httpMock.expectOne(`${KRATOS_PUBLIC_URL}/self-service/login/browser`).flush(flow);

    fixture.componentInstance.onSubmitted({ identifier: 'jane@example.test', password: 'wrong' });

    httpMock
      .expectOne(flow.ui.action)
      .flush({ error: 'gone' }, { status: 410, statusText: 'Gone' });

    expect(fixture.componentInstance.error()).toContain('failed');
  });
});
