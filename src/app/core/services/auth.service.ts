import { HttpClient } from '@angular/common/http';
import { Injectable } from '@angular/core';
import { Router } from '@angular/router';
import { BehaviorSubject, Observable } from 'rxjs';
import { map, tap } from 'rxjs/operators';
import { AuthSession, Role, User } from '../models';

const SESSION_KEY = 'riskguard.session';

@Injectable({ providedIn: 'root' })
export class AuthService {
  private sessionSubject = new BehaviorSubject<AuthSession | null>(this.restore());
  readonly session$ = this.sessionSubject.asObservable();
  readonly user$: Observable<User | null> = this.session$.pipe(map(s => s?.user ?? null));

  constructor(private http: HttpClient, private router: Router) {}

  get token(): string | null {
    return this.sessionSubject.value?.token ?? null;
  }

  get user(): User | null {
    return this.sessionSubject.value?.user ?? null;
  }

  get isAuthenticated(): boolean {
    const s = this.sessionSubject.value;
    return !!s && Date.parse(s.expiresAt) > Date.now();
  }

  hasRole(...roles: Role[]): boolean {
    return !!this.user && roles.includes(this.user.role);
  }

  login(email: string, password: string): Observable<AuthSession> {
    return this.http.post<AuthSession>('/api/auth/login', { email, password }).pipe(tap(session => this.setSession(session)));
  }

  logout(redirect = true): void {
    if (this.token) this.http.post('/api/auth/logout', {}).subscribe({ error: () => undefined });
    this.setSession(null);
    if (redirect) this.router.navigate(['/login']);
  }

  /** Called when the server rejects the token (e.g. the account was deactivated). */
  expire(returnUrl: string): void {
    this.setSession(null);
    this.router.navigate(['/login'], { queryParams: { returnUrl, expired: 1 } });
  }

  refreshProfile(): void {
    this.http.get<User>('/api/auth/me').subscribe(user => {
      const s = this.sessionSubject.value;
      if (s && user) this.setSession({ ...s, user });
    });
  }

  private setSession(session: AuthSession | null): void {
    if (session) localStorage.setItem(SESSION_KEY, JSON.stringify(session));
    else localStorage.removeItem(SESSION_KEY);
    this.sessionSubject.next(session);
  }

  private restore(): AuthSession | null {
    try {
      const s = JSON.parse(localStorage.getItem(SESSION_KEY) ?? 'null') as AuthSession | null;
      return s && Date.parse(s.expiresAt) > Date.now() ? s : null;
    } catch {
      return null;
    }
  }
}
