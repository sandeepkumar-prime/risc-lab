import { HttpErrorResponse, HttpEvent, HttpHandler, HttpInterceptor, HttpRequest, HttpResponse } from '@angular/common/http';
import { Injectable } from '@angular/core';
import { Observable, of, throwError, timer } from 'rxjs';
import { mergeMap } from 'rxjs/operators';
import { ApiError, MockApi } from './mock-api';
import { MockDbService } from './mock-db.service';

/**
 * Intercepts every request to `/api/*` and answers it from the in-browser mock
 * database with realistic latency. Requests to other origins (public APIs)
 * pass straight through to the network.
 */
@Injectable()
export class FakeBackendInterceptor implements HttpInterceptor {
  private api: MockApi;

  constructor(private db: MockDbService) {
    this.api = new MockApi(db);
  }

  intercept(req: HttpRequest<unknown>, next: HttpHandler): Observable<HttpEvent<unknown>> {
    const url = new URL(req.urlWithParams, window.location.origin);
    if (url.origin !== window.location.origin || !url.pathname.startsWith('/api/')) return next.handle(req);

    const { minLatency, maxLatency, failureRate } = this.db.settings;
    const latency = minLatency + Math.random() * Math.max(0, maxLatency - minLatency);
    const token = req.headers.get('Authorization')?.replace(/^Bearer\s+/i, '') ?? null;

    return timer(latency).pipe(
      mergeMap(() => {
        if (failureRate > 0 && Math.random() < failureRate && !url.pathname.startsWith('/api/auth')) {
          return throwError(() => new HttpErrorResponse({ status: 503, statusText: 'Service Unavailable', url: req.url, error: { message: 'Simulated outage (failure injection is enabled in Administration → System & mock API).' } }));
        }
        try {
          // Deep-clone through JSON so components can never mutate the "server" state by reference.
          const body = req.body ? JSON.parse(JSON.stringify(req.body)) : null;
          const { status, body: result } = this.api.handle(req.method, url.pathname, req.params, body, token);
          return of(new HttpResponse({ status, url: req.url, body: result === null ? null : JSON.parse(JSON.stringify(result)) }));
        } catch (e) {
          const status = e instanceof ApiError ? e.status : 500;
          const message = e instanceof Error ? e.message : 'Unexpected mock server error';
          if (!(e instanceof ApiError)) console.error('[mock-api]', e);
          return throwError(() => new HttpErrorResponse({ status, statusText: message, url: req.url, error: { message } }));
        }
      }),
    );
  }
}
