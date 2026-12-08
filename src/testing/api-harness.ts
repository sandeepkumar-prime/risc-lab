import { HttpParams } from '@angular/common/http';
import { ApiError, MockApi } from '../app/core/mock/mock-api';
import { MockDbService } from '../app/core/mock/mock-db.service';
import { buildSeed, DbState, DEMO_PASSWORD } from '../app/core/mock/seed';

/**
 * Drives the in-browser mock API directly (no HTTP, no Angular DI) so the API
 * contract can be verified in isolation. After a migration only the two
 * framework touch points below need adapting: the query object type
 * (HttpParams → URLSearchParams has the same `.get()`) and the db constructor.
 */

export const USERS = {
  analyst: 'priya.sharma@riskguard.demo',
  analyst2: 'daniel.okafor@riskguard.demo',
  investigator: 'mei.lin@riskguard.demo',
  investigator2: 'carlos.mendes@riskguard.demo',
  inactive: 'tom.becker@riskguard.demo',
  officer: 'sarah.whitfield@riskguard.demo',
  admin: 'arjun.mehta@riskguard.demo',
} as const;

let pristine: DbState | null = null;

function seed(): DbState {
  pristine ??= buildSeed();
  return JSON.parse(JSON.stringify(pristine)) as DbState;
}

export class ApiHarness {
  readonly db: MockDbService;
  readonly api: MockApi;
  token: string | null = null;

  constructor() {
    this.db = new MockDbService();
    this.db.settings = { ...this.db.settings, persist: false };
    this.db.state = seed();
    this.api = new MockApi(this.db);
  }

  get state(): DbState {
    return this.db.state;
  }

  /** Signs in as one of the demo users and keeps the token for later calls. */
  as(email: string): this {
    this.token = null;
    const res = this.post<{ token: string }>('/api/auth/login', { email, password: DEMO_PASSWORD });
    this.token = res.token;
    return this;
  }

  get<T = any>(path: string, query: Record<string, string | number | boolean> = {}): T {
    return this.call<T>('GET', path, undefined, query);
  }

  post<T = any>(path: string, body: unknown = {}): T {
    return this.call<T>('POST', path, body);
  }

  put<T = any>(path: string, body: unknown = {}): T {
    return this.call<T>('PUT', path, body);
  }

  patch<T = any>(path: string, body: unknown = {}): T {
    return this.call<T>('PATCH', path, body);
  }

  delete<T = any>(path: string): T {
    return this.call<T>('DELETE', path);
  }

  /** Runs a request that is expected to fail and returns the error for assertions. */
  error(method: string, path: string, body: unknown = {}, query: Record<string, string | number | boolean> = {}): ApiError {
    try {
      this.call(method, path, body, query);
    } catch (e) {
      if (e instanceof ApiError) return e;
      throw e;
    }
    throw new Error(`Expected ${method} ${path} to fail, but it succeeded`);
  }

  call<T>(method: string, path: string, body?: unknown, query: Record<string, string | number | boolean> = {}): T {
    const params = new HttpParams({ fromObject: Object.fromEntries(Object.entries(query).map(([k, v]) => [k, String(v)])) });
    return this.api.handle(method, path, params, body, this.token).body as T;
  }
}
