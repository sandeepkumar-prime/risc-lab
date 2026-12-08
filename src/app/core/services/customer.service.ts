import { HttpClient } from '@angular/common/http';
import { Injectable } from '@angular/core';
import { Observable } from 'rxjs';
import { Account, Customer, CustomerProfile, ListQuery, OnboardingRequest, OnboardingResult, Paged, RiskLevel, Transaction } from '../models';
import { toParams } from './http-params';

export interface TransactionPage extends Paged<Transaction> {
  totals: { inflow: number; outflow: number; flagged: number };
}

@Injectable({ providedIn: 'root' })
export class CustomerService {
  constructor(private http: HttpClient) {}

  list(query: ListQuery): Observable<Paged<Customer>> {
    return this.http.get<Paged<Customer>>('/api/customers', { params: toParams(query) });
  }

  profile(id: string): Observable<CustomerProfile> {
    return this.http.get<CustomerProfile>(`/api/customers/${id}`);
  }

  onboard(req: OnboardingRequest): Observable<OnboardingResult> {
    return this.http.post<OnboardingResult>('/api/customers', req);
  }

  completeReview(id: string): Observable<Customer> {
    return this.http.patch<Customer>(`/api/customers/${id}`, { action: 'complete_review' });
  }

  overrideRisk(id: string, riskOverride: RiskLevel, reason: string): Observable<Customer> {
    return this.http.patch<Customer>(`/api/customers/${id}`, { riskOverride, reason });
  }

  setAccountStatus(id: string, accountId: string, accountStatus: Account['status']): Observable<Customer> {
    return this.http.patch<Customer>(`/api/customers/${id}`, { accountId, accountStatus });
  }

  transactions(query: ListQuery): Observable<TransactionPage> {
    return this.http.get<TransactionPage>('/api/transactions', { params: toParams(query) });
  }
}
