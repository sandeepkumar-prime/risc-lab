import { HttpClient } from '@angular/common/http';
import { Injectable } from '@angular/core';
import { Observable, of } from 'rxjs';
import { catchError, map, shareReplay, timeout } from 'rxjs/operators';
import { COUNTRIES } from '../mock/reference-data';
import { Country, User } from '../models';

export interface FxRates {
  base: string;
  rates: Record<string, number>;
  updatedAt: string;
  source: 'live' | 'fallback';
}

const FALLBACK_RATES: FxRates = {
  base: 'USD',
  rates: { USD: 1, EUR: 0.92, GBP: 0.79, INR: 83.2, AED: 3.67, SGD: 1.35, CHF: 0.88, JPY: 149.5, AUD: 1.53, CAD: 1.36, HKD: 7.82 },
  updatedAt: new Date().toISOString(),
  source: 'fallback',
};

interface RestCountry {
  cca2: string;
  name: { common: string };
  region: string;
}

/**
 * Reference data from public, key-less APIs. Each stream falls back to bundled
 * data so the app keeps working offline or behind a firewall.
 */
@Injectable({ providedIn: 'root' })
export class ReferenceDataService {
  readonly countries$: Observable<Country[]> = this.http
    .get<RestCountry[]>('https://cdn.jsdelivr.net/npm/world-countries@5/countries.json')
    .pipe(
      timeout(5000),
      map(list => list.map(c => ({ code: c.cca2, name: c.name.common, region: c.region })).sort((a, b) => a.name.localeCompare(b.name))),
      catchError(() => of([...COUNTRIES].sort((a, b) => a.name.localeCompare(b.name)))),
      shareReplay(1),
    );

  readonly fx$: Observable<FxRates> = this.http.get<{ result: string; rates: Record<string, number>; time_last_update_utc: string }>('https://open.er-api.com/v6/latest/USD').pipe(
    timeout(5000),
    map(r => (r.result === 'success' ? { base: 'USD', rates: r.rates, updatedAt: new Date(r.time_last_update_utc).toISOString(), source: 'live' as const } : FALLBACK_RATES)),
    catchError(() => of(FALLBACK_RATES)),
    shareReplay(1),
  );

  readonly users$: Observable<User[]> = this.http.get<User[]>('/api/users').pipe(shareReplay(1));

  constructor(private http: HttpClient) {}

  countryName(code: string): string {
    return COUNTRIES.find(c => c.code === code)?.name ?? code;
  }
}
