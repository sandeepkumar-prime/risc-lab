import { HttpErrorResponse, HttpEvent, HttpHandler, HttpInterceptor, HttpRequest } from '@angular/common/http';
import { Injectable } from '@angular/core';
import { Router } from '@angular/router';
import { Observable, throwError } from 'rxjs';
import { catchError } from 'rxjs/operators';
import { AuthService } from '../services/auth.service';
import { ToastService } from '../services/toast.service';

export function errorMessage(err: unknown): string {
  if (err instanceof HttpErrorResponse) {
    if (err.status === 0) return 'Network unavailable. Check your connection and try again.';
    return err.error?.message ?? err.statusText ?? `Request failed (${err.status})`;
  }
  return err instanceof Error ? err.message : 'Something went wrong.';
}

@Injectable()
export class ErrorInterceptor implements HttpInterceptor {
  constructor(private auth: AuthService, private toast: ToastService, private router: Router) {}

  intercept(req: HttpRequest<unknown>, next: HttpHandler): Observable<HttpEvent<unknown>> {
    return next.handle(req).pipe(
      catchError((err: unknown) => {
        if (err instanceof HttpErrorResponse && req.url.startsWith('/api/')) {
          if (err.status === 401 && !req.url.startsWith('/api/auth/login')) {
            this.auth.expire(this.router.url);
          } else if (req.method !== 'GET' && !req.url.startsWith('/api/auth/login')) {
            // Reads surface errors inline in the page; writes get a toast so the user knows the action failed.
            this.toast.error(err.status === 403 ? 'Not permitted' : 'Action failed', errorMessage(err));
          }
        }
        return throwError(() => err);
      }),
    );
  }
}
