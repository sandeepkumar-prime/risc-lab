import { HttpClient } from '@angular/common/http';
import { Injectable } from '@angular/core';
import { Observable } from 'rxjs';
import { Case, CaseDetail, CaseDocument, CaseStatus, CaseType, ListQuery, Note, Paged, RiskLevel } from '../models';
import { toParams } from './http-params';

export interface CreateCaseRequest {
  title: string;
  type: CaseType;
  customerId: string;
  priority: RiskLevel;
  assigneeId?: string;
  summary: string;
  alertIds: string[];
}

@Injectable({ providedIn: 'root' })
export class CaseService {
  constructor(private http: HttpClient) {}

  list(query: ListQuery): Observable<Paged<Case>> {
    return this.http.get<Paged<Case>>('/api/cases', { params: toParams(query) });
  }

  get(id: string): Observable<CaseDetail> {
    return this.http.get<CaseDetail>(`/api/cases/${id}`);
  }

  create(req: CreateCaseRequest): Observable<Case> {
    return this.http.post<Case>('/api/cases', req);
  }

  update(id: string, patch: Partial<Pick<Case, 'priority' | 'summary' | 'title'>> & { assigneeId?: string | null }): Observable<Case> {
    return this.http.patch<Case>(`/api/cases/${id}`, patch);
  }

  transition(id: string, to: CaseStatus, comment?: string): Observable<Case> {
    return this.http.post<Case>(`/api/cases/${id}/transition`, { to, comment });
  }

  addNote(id: string, text: string): Observable<Note> {
    return this.http.post<Note>(`/api/cases/${id}/notes`, { text });
  }

  uploadDocument(id: string, file: { name: string; size: number }): Observable<CaseDocument> {
    return this.http.post<CaseDocument>(`/api/cases/${id}/documents`, file);
  }

  deleteDocument(id: string, docId: string): Observable<unknown> {
    return this.http.delete(`/api/cases/${id}/documents/${docId}`);
  }
}
