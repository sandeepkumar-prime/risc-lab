import { Component, OnDestroy, OnInit } from '@angular/core';
import { ActivatedRoute, Router } from '@angular/router';
import { BehaviorSubject, combineLatest, EMPTY, Subject } from 'rxjs';
import { catchError, map, switchMap, takeUntil, tap } from 'rxjs/operators';
import { errorMessage } from '../../core/interceptors/error.interceptor';
import { Paged, ScreeningRun } from '../../core/models';
import { ScreeningService } from '../../core/services/compliance.service';
import { ConfirmService } from '../../core/services/confirm.service';
import { ToastService } from '../../core/services/toast.service';
import { SortState } from '../../shared/components/ui.components';
import { decisionPrompt } from './screening-decision';

type HistoryFilters = {
  q: string;
  decision: string;
  sort: string;
  dir: 'asc' | 'desc';
  page: number;
  pageSize: number;
}

const DEFAULTS: HistoryFilters = { q: '', decision: '', sort: 'at', dir: 'desc', page: 1, pageSize: 20 };

@Component({
  selector: 'app-screening-history',
  template: `
    <section class="card card--flush">
      <form class="toolbar" (ngSubmit)="update({ q: box.value })">
        <div class="input-icon">
          <app-icon name="search" [size]="16"></app-icon>
          <input #box class="input" type="search" placeholder="Search name, run ID or analyst…" [value]="filters.q" (search)="update({ q: box.value })" aria-label="Search screenings" />
        </div>
        <select class="input" [ngModel]="filters.decision" name="decision" (ngModelChange)="update({ decision: $event })" aria-label="Decision">
          <option value="">All decisions</option>
          <option value="pending">Pending review</option>
          <option value="escalated">Escalated</option>
          <option value="true_match">True match</option>
          <option value="cleared">Cleared</option>
        </select>
      </form>

      <app-error-state *ngIf="error" [message]="error" (retry)="refresh$.next()"></app-error-state>
      <app-skeleton *ngIf="loading && !result" [rows]="8" class="pad"></app-skeleton>

      <ng-container *ngIf="!error && result">
        <app-empty-state *ngIf="!result.items.length" icon="clock" title="No screenings found" message="Run a screening or change the filters."></app-empty-state>
        <div class="table-wrap" *ngIf="result.items.length" [class.is-loading]="loading">
          <table class="table table--clickable">
            <thead>
              <tr>
                <th appSort="id" [state]="sortState" (sortChange)="update($event)" class="hide-sm">Run</th>
                <th appSort="query" [state]="sortState" (sortChange)="update($event)">Screened name</th>
                <th appSort="hitCount" [state]="sortState" (sortChange)="update($event)" class="num">Matches</th>
                <th appSort="topScore" [state]="sortState" (sortChange)="update($event)" class="num">Top score</th>
                <th appSort="decision" [state]="sortState" (sortChange)="update($event)">Decision</th>
                <th appSort="by" [state]="sortState" (sortChange)="update($event)" class="hide-md">Analyst</th>
                <th appSort="at" [state]="sortState" (sortChange)="update($event)" class="hide-sm">When</th>
              </tr>
            </thead>
            <tbody>
              <tr *ngFor="let r of result.items" (click)="selected = r" tabindex="0" (keydown.enter)="selected = r">
                <td class="mono hide-sm">{{ r.id }}</td>
                <td><strong>{{ r.query }}</strong><div class="muted small" *ngIf="r.country">{{ r.country | flag }} {{ r.country | countryName }}</div></td>
                <td class="num">{{ r.hitCount }}</td>
                <td class="num"><span [class.text-danger]="r.topScore >= 95">{{ r.topScore || '—' }}</span></td>
                <td><app-badge [value]="r.decision"></app-badge></td>
                <td class="hide-md"><span class="assignee"><app-avatar [name]="r.by" [size]="22"></app-avatar>{{ r.by }}</span></td>
                <td class="hide-sm">{{ r.at | relativeTime }}</td>
              </tr>
            </tbody>
          </table>
        </div>
        <app-pagination [page]="filters.page" [pageSize]="filters.pageSize" [total]="result.total" (pageChange)="update({ page: $event })" (pageSizeChange)="update({ pageSize: $event })"></app-pagination>
      </ng-container>
    </section>

    <app-modal [open]="!!selected" [title]="selected ? 'Screening ' + selected.id : ''" size="lg" (close)="selected = null">
      <ng-container *ngIf="selected as r">
        <div class="kv-grid">
          <div><span>Screened name</span><strong>{{ r.query }}</strong></div>
          <div><span>Analyst</span><strong>{{ r.by }}</strong></div>
          <div><span>Decision</span><app-badge [value]="r.decision"></app-badge></div>
        </div>
        <app-hit-list [hits]="r.hits"></app-hit-list>
      </ng-container>
      <div modal-footer>
        <ng-container *ngIf="selected?.decision === 'pending' && selected?.hitCount">
          <button class="btn btn--secondary" (click)="decide('cleared')">No match</button>
          <button class="btn btn--secondary" (click)="decide('escalated')">Escalate</button>
          <button class="btn btn--danger" (click)="decide('true_match')">Confirm true match</button>
        </ng-container>
        <a class="btn btn--primary" *ngIf="selected" routerLink="/screening" [queryParams]="{ name: selected.query, country: selected.country }">Re-screen</a>
      </div>
    </app-modal>
  `,
})
export class ScreeningHistoryComponent implements OnInit, OnDestroy {
  filters: HistoryFilters = { ...DEFAULTS };
  result: Paged<ScreeningRun> | null = null;
  loading = true;
  error = '';
  selected: ScreeningRun | null = null;
  readonly refresh$ = new BehaviorSubject<void>(undefined);
  private destroy$ = new Subject<void>();

  constructor(private route: ActivatedRoute, private router: Router, private screening: ScreeningService, private confirm: ConfirmService, private toast: ToastService) {}

  ngOnInit(): void {
    combineLatest([
      this.route.queryParamMap.pipe(
        map(p => ({
          q: p.get('q') ?? '',
          decision: p.get('decision') ?? '',
          sort: p.get('sort') ?? DEFAULTS.sort,
          dir: (p.get('dir') === 'asc' ? 'asc' : 'desc') as 'asc' | 'desc',
          page: Number(p.get('page')) || 1,
          pageSize: Number(p.get('pageSize')) || DEFAULTS.pageSize,
        })),
      ),
      this.refresh$,
    ])
      .pipe(
        tap(([f]) => {
          this.filters = f;
          this.loading = true;
          this.error = '';
        }),
        switchMap(([f]) =>
          this.screening.history(f).pipe(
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
        // Deep link from "Recent screenings" opens the run directly.
        if (this.filters.q.startsWith('SCR-') && res.items.length === 1) this.selected = res.items[0];
      });
  }

  ngOnDestroy(): void {
    this.destroy$.next();
    this.destroy$.complete();
  }

  get sortState(): SortState {
    return { sort: this.filters.sort, dir: this.filters.dir };
  }

  update(patch: Partial<HistoryFilters>): void {
    const next = { ...this.filters, page: 1, ...patch };
    const queryParams: Record<string, string | number | null> = {};
    (Object.keys(DEFAULTS) as (keyof HistoryFilters)[]).forEach(k => (queryParams[k] = next[k] === DEFAULTS[k] ? null : next[k]));
    this.router.navigate([], { relativeTo: this.route, queryParams });
  }

  decide(decision: ScreeningRun['decision']): void {
    if (!this.selected) return;
    const selected = this.selected;
    this.confirm
      .ask(decisionPrompt(selected, decision))
      .pipe(
        switchMap(r => (r.confirmed ? this.screening.decide(selected.id, decision, r.comment).pipe(catchError(() => EMPTY)) : EMPTY)),
      )
      .subscribe(run => {
        this.toast.success('Decision recorded', `${run.id}: ${run.decision.replace('_', ' ')}`);
        this.selected = null;
        this.refresh$.next();
      });
  }
}
