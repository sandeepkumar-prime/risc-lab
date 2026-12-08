import { Component, OnDestroy, OnInit } from '@angular/core';
import { ActivatedRoute, ParamMap, Router } from '@angular/router';
import { BehaviorSubject, combineLatest, EMPTY, Subject } from 'rxjs';
import { catchError, map, switchMap, takeUntil, tap } from 'rxjs/operators';
import { errorMessage } from '../../core/interceptors/error.interceptor';
import { Case, Paged } from '../../core/models';
import { CaseService } from '../../core/services/case.service';
import { ReferenceDataService } from '../../core/services/reference-data.service';
import { CASE_STATUS_LABEL, CASE_STATUS_ORDER } from '../../core/utils/workflow';
import { SortState } from '../../shared/components/ui.components';

interface CaseFilters {
  q: string;
  status: string;
  priority: string;
  type: string;
  assignee: string;
  overdue: string;
  sort: string;
  dir: 'asc' | 'desc';
  page: number;
  pageSize: number;
  view: 'table' | 'board';
}

const DEFAULTS: CaseFilters = { q: '', status: 'active', priority: '', type: '', assignee: '', overdue: '', sort: 'updatedAt', dir: 'desc', page: 1, pageSize: 20, view: 'table' };

@Component({
  selector: 'app-case-list',
  templateUrl: './case-list.component.html',
})
export class CaseListComponent implements OnInit, OnDestroy {
  readonly statusLabels = CASE_STATUS_LABEL;
  readonly statusOrder = CASE_STATUS_ORDER;
  readonly boardColumns = ['open', 'investigating', 'pending_review', 'escalated'] as const;
  readonly users$ = this.refData.users$.pipe(map(u => u.filter(x => x.role !== 'analyst' && x.role !== 'admin')));

  filters: CaseFilters = { ...DEFAULTS };
  result: Paged<Case> | null = null;
  loading = true;
  error = '';
  private refresh$ = new BehaviorSubject<void>(undefined);
  private destroy$ = new Subject<void>();

  constructor(private route: ActivatedRoute, private router: Router, private cases: CaseService, private refData: ReferenceDataService) {}

  ngOnInit(): void {
    combineLatest([this.route.queryParamMap.pipe(map(p => this.parse(p))), this.refresh$])
      .pipe(
        tap(([f]) => {
          this.filters = f;
          this.loading = true;
          this.error = '';
        }),
        switchMap(([f]) =>
          this.cases
            .list({
              ...f,
              status: f.view === 'board' ? 'active' : f.status === 'all' ? undefined : f.status,
              pageSize: f.view === 'board' ? 200 : f.pageSize,
              page: f.view === 'board' ? 1 : f.page,
            })
            .pipe(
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

  column(status: string): Case[] {
    return (this.result?.items ?? []).filter(c => c.status === status);
  }

  isOverdue(c: Case): boolean {
    return c.status !== 'closed' && c.status !== 'sar_filed' && Date.parse(c.dueAt) < Date.now();
  }

  update(patch: Partial<CaseFilters>): void {
    const next = { ...this.filters, page: 1, ...patch };
    const queryParams: Record<string, string | number | null> = {};
    (Object.keys(DEFAULTS) as (keyof CaseFilters)[]).forEach(k => (queryParams[k] = next[k] === DEFAULTS[k] ? null : next[k]));
    this.router.navigate([], { relativeTo: this.route, queryParams });
  }

  clearFilters(): void {
    this.router.navigate([], { relativeTo: this.route, queryParams: this.filters.view === 'board' ? { view: 'board' } : {} });
  }

  retry(): void {
    this.refresh$.next();
  }

  private parse(p: ParamMap): CaseFilters {
    return {
      q: p.get('q') ?? '',
      status: p.get('status') ?? DEFAULTS.status,
      priority: p.get('priority') ?? '',
      type: p.get('type') ?? '',
      assignee: p.get('assignee') ?? '',
      overdue: p.get('overdue') ?? '',
      sort: p.get('sort') ?? DEFAULTS.sort,
      dir: (p.get('dir') as 'asc' | 'desc') ?? DEFAULTS.dir,
      page: Number(p.get('page')) || 1,
      pageSize: Number(p.get('pageSize')) || DEFAULTS.pageSize,
      view: p.get('view') === 'board' ? 'board' : 'table',
    };
  }
}
