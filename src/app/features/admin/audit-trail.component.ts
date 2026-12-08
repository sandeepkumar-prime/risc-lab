import { Component, OnDestroy, OnInit } from '@angular/core';
import { ActivatedRoute, ParamMap, Router } from '@angular/router';
import { BehaviorSubject, combineLatest, EMPTY, Subject } from 'rxjs';
import { catchError, map, switchMap, takeUntil, tap } from 'rxjs/operators';
import { errorMessage } from '../../core/interceptors/error.interceptor';
import { AuditEntry, Paged } from '../../core/models';
import { AdminService } from '../../core/services/compliance.service';
import { ReferenceDataService } from '../../core/services/reference-data.service';

type AuditFilters = { q: string; entityType: string; actor: string; page: number; pageSize: number };

const DEFAULTS: AuditFilters = { q: '', entityType: '', actor: '', page: 1, pageSize: 25 };

const ENTITY_LINK: Partial<Record<AuditEntry['entityType'], string>> = {
  alert: '/alerts',
  case: '/cases',
  customer: '/customers',
  sar: '/sar',
  rule: '/rules',
};

@Component({
  selector: 'app-audit-trail',
  template: `
    <section class="card card--flush">
      <form class="toolbar" (ngSubmit)="update({ q: box.value })">
        <div class="input-icon">
          <app-icon name="search" [size]="16"></app-icon>
          <input #box class="input" type="search" placeholder="Search action, record ID or details…" [value]="filters.q" (search)="update({ q: box.value })" aria-label="Search audit trail" />
        </div>
        <select class="input" [ngModel]="filters.entityType" name="entityType" (ngModelChange)="update({ entityType: $event })" aria-label="Record type">
          <option value="">All record types</option>
          <option *ngFor="let t of entityTypes" [value]="t">{{ t | statusLabel }}</option>
        </select>
        <select class="input" [ngModel]="filters.actor" name="actor" (ngModelChange)="update({ actor: $event })" aria-label="User">
          <option value="">All users</option>
          <option *ngFor="let u of users$ | async" [value]="u.name">{{ u.name }}</option>
          <option value="System">System</option>
        </select>
        <button type="button" class="btn btn--ghost" *ngIf="filters.q || filters.entityType || filters.actor" (click)="clear()"><app-icon name="x" [size]="14"></app-icon> Clear</button>
        <span class="toolbar__spacer"></span>
        <button type="button" class="btn btn--secondary" [disabled]="!result?.items?.length" (click)="exportCsv()"><app-icon name="download" [size]="16"></app-icon> Export page</button>
      </form>

      <app-error-state *ngIf="error" [message]="error" (retry)="refresh$.next()"></app-error-state>
      <app-skeleton *ngIf="loading && !result" [rows]="10" class="pad"></app-skeleton>
      <ng-container *ngIf="!error && result">
        <app-empty-state *ngIf="!result.items.length" icon="list" title="No audit entries match"></app-empty-state>
        <div class="table-wrap" *ngIf="result.items.length" [class.is-loading]="loading">
          <table class="table table--compact">
            <thead><tr><th>When</th><th>User</th><th>Action</th><th>Record</th><th class="hide-sm">Details</th></tr></thead>
            <tbody>
              <tr *ngFor="let e of result.items">
                <td class="nowrap" [title]="e.at | date: 'medium'">{{ e.at | date: 'MMM d, HH:mm' }}</td>
                <td class="nowrap">{{ e.actor }}</td>
                <td><code class="code-tag">{{ e.action }}</code></td>
                <td class="nowrap">
                  <a class="link-strong mono" *ngIf="link(e) as l; else plain" [routerLink]="[l, e.entityId]">{{ e.entityId }}</a>
                  <ng-template #plain><span class="mono">{{ e.entityId }}</span></ng-template>
                  <div class="muted small">{{ e.entityType | statusLabel }}</div>
                </td>
                <td class="hide-sm muted">{{ e.details }}</td>
              </tr>
            </tbody>
          </table>
        </div>
        <app-pagination [page]="filters.page" [pageSize]="filters.pageSize" [total]="result.total" [sizes]="[25, 50, 100]" (pageChange)="update({ page: $event })" (pageSizeChange)="update({ pageSize: $event })"></app-pagination>
      </ng-container>
    </section>
  `,
})
export class AuditTrailComponent implements OnInit, OnDestroy {
  readonly entityTypes: AuditEntry['entityType'][] = ['alert', 'case', 'customer', 'sar', 'rule', 'screening', 'user', 'session'];
  readonly users$ = this.refData.users$;
  filters: AuditFilters = { ...DEFAULTS };
  result: Paged<AuditEntry> | null = null;
  loading = true;
  error = '';
  readonly refresh$ = new BehaviorSubject<void>(undefined);
  private destroy$ = new Subject<void>();

  constructor(private route: ActivatedRoute, private router: Router, private admin: AdminService, private refData: ReferenceDataService) {}

  ngOnInit(): void {
    combineLatest([this.route.queryParamMap.pipe(map(p => this.parse(p))), this.refresh$])
      .pipe(
        tap(([f]) => {
          this.filters = f;
          this.loading = true;
          this.error = '';
        }),
        switchMap(([f]) =>
          this.admin.audit(f).pipe(
            catchError(err => {
              this.error = errorMessage(err);
              this.loading = false;
              return EMPTY;
            }),
          ),
        ),
        takeUntil(this.destroy$),
      )
      .subscribe(res => {
        this.result = res;
        this.loading = false;
      });
  }

  ngOnDestroy(): void {
    this.destroy$.next();
    this.destroy$.complete();
  }

  link(e: AuditEntry): string | undefined {
    return ENTITY_LINK[e.entityType];
  }

  update(patch: Partial<AuditFilters>): void {
    const next = { ...this.filters, page: 1, ...patch };
    const queryParams: Record<string, string | number | null> = {};
    (Object.keys(DEFAULTS) as (keyof AuditFilters)[]).forEach(k => (queryParams[k] = next[k] === DEFAULTS[k] ? null : next[k]));
    this.router.navigate([], { relativeTo: this.route, queryParams });
  }

  clear(): void {
    this.router.navigate([], { relativeTo: this.route, queryParams: {} });
  }

  exportCsv(): void {
    const rows = [['timestamp', 'actor', 'action', 'entity_type', 'entity_id', 'details'], ...this.result!.items.map(e => [e.at, e.actor, e.action, e.entityType, e.entityId, e.details])];
    const csv = rows.map(r => r.map(v => `"${String(v).replace(/"/g, '""')}"`).join(',')).join('\n');
    const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv' }));
    const a = document.createElement('a');
    a.href = url;
    a.download = `riskguard-audit-page${this.filters.page}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  }

  private parse(p: ParamMap): AuditFilters {
    const out = { ...DEFAULTS };
    (Object.keys(DEFAULTS) as (keyof AuditFilters)[]).forEach(k => {
      const v = p.get(k);
      if (v === null) return;
      if (k === 'page' || k === 'pageSize') out[k] = Number(v) || DEFAULTS[k];
      else out[k] = v;
    });
    return out;
  }
}
