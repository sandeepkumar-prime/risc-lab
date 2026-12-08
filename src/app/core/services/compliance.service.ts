import { HttpClient } from '@angular/common/http';
import { Injectable } from '@angular/core';
import { Observable } from 'rxjs';
import {
  AppNotification,
  AuditEntry,
  BacktestResult,
  DashboardSummary,
  ListQuery,
  Paged,
  Rule,
  RuleParam,
  Sar,
  ScreeningRequest,
  ScreeningRun,
  SearchResults,
  User,
  WatchlistEntry,
} from '../models';
import { toParams } from './http-params';

@Injectable({ providedIn: 'root' })
export class DashboardService {
  constructor(private http: HttpClient) {}

  summary(): Observable<DashboardSummary> {
    return this.http.get<DashboardSummary>('/api/dashboard/summary');
  }

  search(q: string): Observable<SearchResults> {
    return this.http.get<SearchResults>('/api/search', { params: toParams({ q }) });
  }

  notifications(): Observable<AppNotification[]> {
    return this.http.get<AppNotification[]>('/api/notifications');
  }

  markAllRead(): Observable<AppNotification[]> {
    return this.http.post<AppNotification[]>('/api/notifications/read-all', {});
  }
}

@Injectable({ providedIn: 'root' })
export class ScreeningService {
  constructor(private http: HttpClient) {}

  search(req: ScreeningRequest): Observable<ScreeningRun> {
    return this.http.post<ScreeningRun>('/api/screening/search', req);
  }

  history(query: ListQuery): Observable<Paged<ScreeningRun>> {
    return this.http.get<Paged<ScreeningRun>>('/api/screening/history', { params: toParams(query) });
  }

  decide(id: string, decision: ScreeningRun['decision'], comment?: string): Observable<ScreeningRun> {
    return this.http.patch<ScreeningRun>(`/api/screening/history/${id}`, { decision, comment });
  }

  watchlist(query: ListQuery): Observable<Paged<WatchlistEntry>> {
    return this.http.get<Paged<WatchlistEntry>>('/api/watchlist', { params: toParams(query) });
  }
}

@Injectable({ providedIn: 'root' })
export class SarService {
  constructor(private http: HttpClient) {}

  list(query: ListQuery): Observable<Paged<Sar>> {
    return this.http.get<Paged<Sar>>('/api/sars', { params: toParams(query) });
  }

  get(id: string): Observable<Sar> {
    return this.http.get<Sar>(`/api/sars/${id}`);
  }

  createFromCase(caseId: string): Observable<Sar> {
    return this.http.post<Sar>('/api/sars', { caseId });
  }

  save(sar: Sar): Observable<Sar> {
    return this.http.put<Sar>(`/api/sars/${sar.id}`, sar);
  }

  action(id: string, action: 'submit' | 'approve' | 'reject' | 'file', comment?: string): Observable<Sar> {
    return this.http.post<Sar>(`/api/sars/${id}/${action}`, { comment });
  }
}

@Injectable({ providedIn: 'root' })
export class RuleService {
  constructor(private http: HttpClient) {}

  list(): Observable<Rule[]> {
    return this.http.get<Rule[]>('/api/rules');
  }

  get(id: string): Observable<Rule> {
    return this.http.get<Rule>(`/api/rules/${id}`);
  }

  save(id: string, patch: Partial<Pick<Rule, 'enabled' | 'severity' | 'description' | 'params'>>): Observable<Rule> {
    return this.http.put<Rule>(`/api/rules/${id}`, patch);
  }

  backtest(id: string, params: RuleParam[], days: number): Observable<BacktestResult> {
    return this.http.post<BacktestResult>(`/api/rules/${id}/backtest`, { params, days });
  }
}

@Injectable({ providedIn: 'root' })
export class AdminService {
  constructor(private http: HttpClient) {}

  users(): Observable<User[]> {
    return this.http.get<User[]>('/api/users');
  }

  updateUser(id: string, patch: Partial<Pick<User, 'role' | 'active' | 'team'>>): Observable<User> {
    return this.http.patch<User>(`/api/users/${id}`, patch);
  }

  audit(query: ListQuery): Observable<Paged<AuditEntry>> {
    return this.http.get<Paged<AuditEntry>>('/api/audit', { params: toParams(query) });
  }
}
