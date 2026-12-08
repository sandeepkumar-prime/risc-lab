import { Injectable } from '@angular/core';
import { AuditEntry } from '../models';
import { buildSeed, DB_VERSION, DbState } from './seed';

const STORAGE_KEY = 'riskguard.mockdb';
const SETTINGS_KEY = 'riskguard.mocksettings';

export interface MockSettings {
  minLatency: number;
  maxLatency: number;
  failureRate: number;
  persist: boolean;
}

/**
 * In-browser "database" behind the fake backend. Mutations are persisted to
 * localStorage so the demo survives reloads; "Reset demo data" reseeds it.
 */
@Injectable({ providedIn: 'root' })
export class MockDbService {
  state: DbState;
  settings: MockSettings;
  private saveTimer?: ReturnType<typeof setTimeout>;

  constructor() {
    this.settings = { minLatency: 150, maxLatency: 550, failureRate: 0, persist: true, ...this.readJson<MockSettings>(SETTINGS_KEY) };
    const stored = this.settings.persist ? this.readJson<DbState>(STORAGE_KEY) : null;
    this.state = stored && stored.version === DB_VERSION ? stored : buildSeed();
    // Writes are debounced; a reload or tab close inside that window must not lose them.
    if (typeof window !== 'undefined') window.addEventListener('pagehide', () => this.flush());
  }

  save(): void {
    if (!this.settings.persist) return;
    clearTimeout(this.saveTimer);
    this.saveTimer = setTimeout(() => this.flush(), 300);
  }

  flush(): void {
    if (this.saveTimer === undefined) return;
    clearTimeout(this.saveTimer);
    this.saveTimer = undefined;
    if (!this.settings.persist) return;
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(this.state));
    } catch {
      // Storage quota exceeded or unavailable: keep working in memory only.
    }
  }

  reset(): void {
    clearTimeout(this.saveTimer);
    this.saveTimer = undefined;
    localStorage.removeItem(STORAGE_KEY);
    this.state = buildSeed();
  }

  updateSettings(patch: Partial<MockSettings>): void {
    this.settings = { ...this.settings, ...patch };
    localStorage.setItem(SETTINGS_KEY, JSON.stringify(this.settings));
    if (!this.settings.persist) localStorage.removeItem(STORAGE_KEY);
    else this.save();
  }

  nextId(prefix: string, items: { id: string }[], width = 5): string {
    const max = items.reduce((m, i) => {
      const n = parseInt(i.id.replace(/\D/g, ''), 10);
      return Number.isFinite(n) && n > m ? n : m;
    }, 0);
    return `${prefix}${String(max + 1).padStart(width, '0')}`;
  }

  audit(actor: string, action: string, entityType: AuditEntry['entityType'], entityId: string, details: string): void {
    this.state.audit.unshift({
      id: this.nextId('AU-', this.state.audit, 6),
      at: new Date().toISOString(),
      actor,
      action,
      entityType,
      entityId,
      details,
    });
  }

  private readJson<T>(key: string): T | null {
    try {
      const raw = localStorage.getItem(key);
      return raw ? (JSON.parse(raw) as T) : null;
    } catch {
      return null;
    }
  }
}
