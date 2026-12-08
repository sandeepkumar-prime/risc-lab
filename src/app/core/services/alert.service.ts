import { HttpClient } from '@angular/common/http';
import { Injectable } from '@angular/core';
import { Observable } from 'rxjs';
import { Alert, AlertDetail, AlertStatus, Case, ListQuery, Note, Paged } from '../models';
import { toParams } from './http-params';

@Injectable({ providedIn: 'root' })
export class AlertService {
  constructor(private http: HttpClient) {}

  list(query: ListQuery): Observable<Paged<Alert>> {
    return this.http.get<Paged<Alert>>('/api/alerts', { params: toParams(query) });
  }

  get(id: string): Observable<AlertDetail> {
    return this.http.get<AlertDetail>(`/api/alerts/${id}`);
  }

  assign(id: string, assigneeId: string | null): Observable<Alert> {
    return this.http.patch<Alert>(`/api/alerts/${id}`, { assigneeId });
  }

  setStatus(id: string, status: AlertStatus, disposition?: string): Observable<Alert> {
    return this.http.patch<Alert>(`/api/alerts/${id}`, { status, disposition });
  }

  bulkAssign(ids: string[], assigneeId: string | null): Observable<{ updated: number }> {
    return this.http.post<{ updated: number }>('/api/alerts/bulk-assign', { ids, assigneeId });
  }

  addNote(id: string, text: string): Observable<Note> {
    return this.http.post<Note>(`/api/alerts/${id}/notes`, { text });
  }

  escalate(id: string, payload: { caseId?: string; title?: string; summary?: string; assigneeId?: string }): Observable<Case> {
    return this.http.post<Case>(`/api/alerts/${id}/escalate`, payload);
  }
}
