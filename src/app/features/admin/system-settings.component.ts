import { Component } from '@angular/core';
import { map } from 'rxjs/operators';
import { MockDbService, MockSettings } from '../../core/mock/mock-db.service';
import { ConfirmService } from '../../core/services/confirm.service';
import { ReferenceDataService } from '../../core/services/reference-data.service';
import { ToastService } from '../../core/services/toast.service';

@Component({
  selector: 'app-system-settings',
  template: `
    <div class="grid grid--2">
      <section class="card">
        <h2 class="card__title">Mock API behaviour</h2>
        <p class="muted mb">Every <code>/api/*</code> call is served in the browser by an HTTP interceptor. Tune it to exercise loading and error states.</p>
        <div class="form-row">
          <label class="field">
            <span class="field__label">Min latency (ms)</span>
            <input class="input" type="number" min="0" max="5000" step="50" [(ngModel)]="draft.minLatency" />
          </label>
          <label class="field">
            <span class="field__label">Max latency (ms)</span>
            <input class="input" type="number" min="0" max="10000" step="50" [(ngModel)]="draft.maxLatency" />
          </label>
        </div>
        <label class="field">
          <span class="field__label">Random failure rate: {{ draft.failureRate * 100 | number: '1.0-0' }}%</span>
          <input type="range" min="0" max="0.5" step="0.05" [(ngModel)]="draft.failureRate" />
          <span class="field__hint">Fails that share of requests with HTTP 503 so you can see error and retry states.</span>
        </label>
        <label class="toggle-row">
          <input type="checkbox" [(ngModel)]="draft.persist" />
          <span><strong>Persist demo data in this browser</strong><small>Saves changes to localStorage so they survive a reload.</small></span>
        </label>
        <span class="field__error" *ngIf="invalid">Max latency must be greater than or equal to min latency.</span>
        <div class="form-actions">
          <button class="btn btn--ghost" (click)="presets('fast')">Instant</button>
          <button class="btn btn--ghost" (click)="presets('slow')">Slow network</button>
          <button class="btn btn--ghost" (click)="presets('flaky')">Flaky</button>
          <span class="toolbar__spacer"></span>
          <button class="btn btn--primary" [disabled]="invalid" (click)="apply()">Apply settings</button>
        </div>
      </section>

      <section class="card">
        <h2 class="card__title">Demo data</h2>
        <p class="muted">Generated deterministically on {{ db.state.seededAt | date: 'MMM d, y, h:mm a' }}. Seed version {{ db.state.version }}.</p>
        <div class="kv-grid kv-grid--3">
          <div *ngFor="let c of counts"><span>{{ c.label }}</span><strong>{{ c.value | number }}</strong></div>
        </div>
        <div class="callout callout--danger mt">
          <div><strong>Reset demo data</strong><p class="muted small">Discards every alert decision, case, SAR, onboarding and setting change, then reseeds.</p></div>
          <button class="btn btn--danger" (click)="reset()"><app-icon name="refresh" [size]="16"></app-icon> Reset</button>
        </div>
      </section>

      <section class="card">
        <h2 class="card__title">Public data sources</h2>
        <ul class="source-list">
          <li>
            <app-icon name="globe" [size]="18"></app-icon>
            <div><strong>Country reference data</strong><span class="muted small">jsDelivr · world-countries dataset, with a bundled fallback list</span></div>
            <app-badge [value]="(countryCount$ | async) ? 'live' : 'loading'" [toneOverride]="'success'" [label]="((countryCount$ | async) || 0) + ' countries'"></app-badge>
          </li>
          <li *ngIf="fx$ | async as fx">
            <app-icon name="trend-up" [size]="18"></app-icon>
            <div><strong>FX rates</strong><span class="muted small">open.er-api.com · base {{ fx.base }} · {{ fx.updatedAt | date: 'MMM d, HH:mm' }}</span></div>
            <app-badge [value]="fx.source" [toneOverride]="fx.source === 'live' ? 'success' : 'warning'" [label]="fx.source === 'live' ? 'Live' : 'Fallback'"></app-badge>
          </li>
        </ul>
      </section>

      <section class="card">
        <h2 class="card__title">Session</h2>
        <dl class="dl">
          <dt>Build</dt><dd>Angular 15 · NgModules · RxJS 7</dd>
          <dt>Storage used</dt><dd>{{ storageKb | number: '1.0-0' }} KB</dd>
          <dt>Theme</dt><dd>{{ theme }}</dd>
        </dl>
      </section>
    </div>
  `,
})
export class SystemSettingsComponent {
  draft: MockSettings = { ...this.db.settings };
  readonly fx$ = this.refData.fx$;
  readonly countryCount$ = this.refData.countries$.pipe(map(c => c.length));

  constructor(public db: MockDbService, private refData: ReferenceDataService, private confirm: ConfirmService, private toast: ToastService) {}

  get invalid(): boolean {
    return Number(this.draft.maxLatency) < Number(this.draft.minLatency);
  }

  get counts(): { label: string; value: number }[] {
    const s = this.db.state;
    return [
      { label: 'Customers', value: s.customers.length },
      { label: 'Transactions', value: s.transactions.length },
      { label: 'Alerts', value: s.alerts.length },
      { label: 'Cases', value: s.cases.length },
      { label: 'SARs', value: s.sars.length },
      { label: 'Watchlist entries', value: s.watchlist.length },
      { label: 'Screenings', value: s.screenings.length },
      { label: 'Audit entries', value: s.audit.length },
      { label: 'Users', value: s.users.length },
    ];
  }

  get storageKb(): number {
    return (localStorage.getItem('riskguard.mockdb')?.length ?? 0) / 1024;
  }

  get theme(): string {
    return document.documentElement.dataset['theme'] === 'dark' ? 'Dark' : 'Light';
  }

  presets(kind: 'fast' | 'slow' | 'flaky'): void {
    const p: Record<typeof kind, Partial<MockSettings>> = {
      fast: { minLatency: 0, maxLatency: 0, failureRate: 0 },
      slow: { minLatency: 1200, maxLatency: 2500, failureRate: 0 },
      flaky: { minLatency: 150, maxLatency: 550, failureRate: 0.25 },
    };
    this.draft = { ...this.draft, ...p[kind] };
  }

  apply(): void {
    this.db.updateSettings({
      minLatency: Number(this.draft.minLatency),
      maxLatency: Number(this.draft.maxLatency),
      failureRate: Number(this.draft.failureRate),
      persist: this.draft.persist,
    });
    this.toast.success('Mock API updated', this.draft.failureRate ? `${Math.round(this.draft.failureRate * 100)}% of requests will fail.` : 'Settings applied.');
  }

  reset(): void {
    this.confirm
      .ask({ title: 'Reset all demo data?', message: 'This cannot be undone. The app will reload with freshly generated data.', confirmLabel: 'Reset and reload', danger: true })
      .subscribe(r => {
        if (!r.confirmed) return;
        this.db.reset();
        location.reload();
      });
  }
}
