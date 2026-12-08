import { Component, OnDestroy, OnInit } from '@angular/core';
import { ActivatedRoute, ParamMap, Router } from '@angular/router';
import { BehaviorSubject, combineLatest, EMPTY, Subject } from 'rxjs';
import { catchError, map, switchMap, takeUntil, tap } from 'rxjs/operators';
import { errorMessage } from '../../core/interceptors/error.interceptor';
import { Paged, Sar, SarStatus } from '../../core/models';
import { SarService } from '../../core/services/compliance.service';
import { SAR_STATUS_LABEL } from '../../core/utils/workflow';
import { SortState } from '../../shared/components/ui.components';

type SarFilters = {
  q: string;
  status: string;
  jurisdiction: string;
  sort: string;
  dir: 'asc' | 'desc';
  page: number;
  pageSize: number;
};

const DEFAULTS: SarFilters = { q: '', status: '', jurisdiction: '', sort: 'updatedAt', dir: 'desc', page: 1, pageSize: 20 };

export const JURISDICTIONS: Sar['jurisdiction'][] = ['FinCEN (US)', 'NCA (UK)', 'FIU-IND (India)', 'AUSTRAC (AU)'];

@Component({
  selector: 'app-sar-list',
  template: `
    <app-page-header title="SAR filings" subtitle="Suspicious activity reports: drafting, four-eyes review and regulator filing.">
      <a class="btn btn--secondary" routerLink="/cases" [queryParams]="{ status: 'pending_review,escalated' }"><app-icon name="folder" [size]="16"></app-icon> Cases awaiting SAR decision</a>
    </app-page-header>

    <div class="status-strip">
      <button type="button" *ngFor="let s of statuses" class="status-strip__item" [class.is-active]="filters.status === s" (click)="update({ status: filters.status === s ? '' : s })">
        <app-badge [value]="s" kind="sar"></app-badge>
        <strong>{{ counts ? counts[s] ?? 0 : '–' }}</strong>
      </button>
    </div>

    <section class="card card--flush">
      <form class="toolbar" (ngSubmit)="update({ q: box.value })">
        <div class="input-icon">
          <app-icon name="search" [size]="16"></app-icon>
          <input #box class="input" type="search" placeholder="Search SAR, case, customer or reference…" [value]="filters.q" (search)="update({ q: box.value })" aria-label="Search SARs" />
        </div>
        <select class="input" [ngModel]="filters.jurisdiction" name="jurisdiction" (ngModelChange)="update({ jurisdiction: $event })" aria-label="Jurisdiction">
          <option value="">All jurisdictions</option>
          <option *ngFor="let j of jurisdictions" [value]="j">{{ j }}</option>
        </select>
        <button type="button" class="btn btn--ghost" *ngIf="filters.q || filters.status || filters.jurisdiction" (click)="clear()"><app-icon name="x" [size]="14"></app-icon> Clear</button>
      </form>

      <app-error-state *ngIf="error" [message]="error" (retry)="refresh$.next()"></app-error-state>
      <app-skeleton *ngIf="loading && !result" [rows]="8" class="pad"></app-skeleton>

      <ng-container *ngIf="!error && result">
        <app-empty-state *ngIf="!result.items.length" icon="file" title="No SARs match" message="SARs are drafted from a case once suspicion is confirmed."></app-empty-state>
        <div class="table-wrap" *ngIf="result.items.length" [class.is-loading]="loading">
          <table class="table table--clickable">
            <thead>
              <tr>
                <th appSort="id" [state]="sortState" (sortChange)="update($event)">SAR</th>
                <th appSort="customerName" [state]="sortState" (sortChange)="update($event)">Subject</th>
                <th appSort="status" [state]="sortState" (sortChange)="update($event)">Status</th>
                <th class="hide-md">Jurisdiction</th>
                <th appSort="amount" [state]="sortState" (sortChange)="update($event)" class="num">Amount</th>
                <th class="hide-md">Prepared by</th>
                <th appSort="updatedAt" [state]="sortState" (sortChange)="update($event)" class="hide-sm">Updated</th>
              </tr>
            </thead>
            <tbody>
              <tr *ngFor="let s of result.items" (click)="open(s)">
                <td><a class="link-strong mono" [routerLink]="s.id" (click)="$event.stopPropagation()">{{ s.id }}</a><div class="muted small">{{ s.caseId }}</div></td>
                <td><strong>{{ s.customerName }}</strong><div class="muted small truncate">{{ s.typologies.join(', ') || 'No typology selected' }}</div></td>
                <td><app-badge [value]="s.status" kind="sar"></app-badge><div class="muted small mono" *ngIf="s.referenceNo">{{ s.referenceNo }}</div></td>
                <td class="hide-md">{{ s.jurisdiction }}</td>
                <td class="num">{{ s.amount | money }}</td>
                <td class="hide-md">{{ s.preparedBy }}<div class="muted small" *ngIf="s.reviewer">Reviewed by {{ s.reviewer }}</div></td>
                <td class="hide-sm">{{ s.updatedAt | relativeTime }}</td>
              </tr>
            </tbody>
          </table>
        </div>
        <app-pagination [page]="filters.page" [pageSize]="filters.pageSize" [total]="result.total" (pageChange)="update({ page: $event })" (pageSizeChange)="update({ pageSize: $event })"></app-pagination>
      </ng-container>
    </section>
  `,
})
export class SarListComponent implements OnInit, OnDestroy {
  readonly statuses = Object.keys(SAR_STATUS_LABEL) as SarStatus[];
  readonly jurisdictions = JURISDICTIONS;
  filters: SarFilters = { ...DEFAULTS };
  result: Paged<Sar> | null = null;
  counts: Partial<Record<SarStatus, number>> | null = null;
  loading = true;
  error = '';
  readonly refresh$ = new BehaviorSubject<void>(undefined);
  private destroy$ = new Subject<void>();

  constructor(private route: ActivatedRoute, private router: Router, private sars: SarService) {}

  ngOnInit(): void {
    this.sars.list({ pageSize: 1000 }).subscribe(r => {
      this.counts = r.items.reduce((acc, s) => ({ ...acc, [s.status]: (acc[s.status] ?? 0) + 1 }), {} as Partial<Record<SarStatus, number>>);
    });
    combineLatest([this.route.queryParamMap.pipe(map(p => this.parse(p))), this.refresh$])
      .pipe(
        tap(([f]) => {
          this.filters = f;
          this.loading = true;
          this.error = '';
        }),
        switchMap(([f]) =>
          this.sars.list(f).pipe(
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

  get sortState(): SortState {
    return { sort: this.filters.sort, dir: this.filters.dir };
  }

  open(s: Sar): void {
    this.router.navigate([s.id], { relativeTo: this.route });
  }

  update(patch: Partial<SarFilters>): void {
    const next = { ...this.filters, page: 1, ...patch };
    const queryParams: Record<string, string | number | null> = {};
    (Object.keys(DEFAULTS) as (keyof SarFilters)[]).forEach(k => (queryParams[k] = next[k] === DEFAULTS[k] ? null : next[k]));
    this.router.navigate([], { relativeTo: this.route, queryParams });
  }

  clear(): void {
    this.router.navigate([], { relativeTo: this.route, queryParams: {} });
  }

  private parse(p: ParamMap): SarFilters {
    const out = { ...DEFAULTS };
    (Object.keys(DEFAULTS) as (keyof SarFilters)[]).forEach(k => {
      const v = p.get(k);
      if (v === null) return;
      if (k === 'page' || k === 'pageSize') out[k] = Number(v) || DEFAULTS[k];
      else if (k === 'dir') out.dir = v === 'asc' ? 'asc' : 'desc';
      else (out as Record<string, unknown>)[k] = v;
    });
    return out;
  }
}
