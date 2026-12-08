import { Component, OnDestroy, OnInit } from '@angular/core';
import { ActivatedRoute, ParamMap, Router } from '@angular/router';
import { BehaviorSubject, combineLatest, EMPTY, Subject } from 'rxjs';
import { catchError, map, switchMap, takeUntil, tap } from 'rxjs/operators';
import { errorMessage } from '../../core/interceptors/error.interceptor';
import { Alert, ListQuery, Paged } from '../../core/models';
import { AlertService } from '../../core/services/alert.service';
import { ReferenceDataService } from '../../core/services/reference-data.service';
import { ToastService } from '../../core/services/toast.service';
import { SCENARIO_LABEL } from '../../core/utils/workflow';
import { SortState } from '../../shared/components/ui.components';

interface AlertFilters {
  q: string;
  status: string;
  priority: string;
  scenario: string;
  assignee: string;
  sort: string;
  dir: 'asc' | 'desc';
  page: number;
  pageSize: number;
}

const DEFAULTS: AlertFilters = { q: '', status: 'open', priority: '', scenario: '', assignee: '', sort: 'createdAt', dir: 'desc', page: 1, pageSize: 20 };

@Component({
  selector: 'app-alert-list',
  templateUrl: './alert-list.component.html',
})
export class AlertListComponent implements OnInit, OnDestroy {
  readonly scenarios = Object.entries(SCENARIO_LABEL).map(([value, label]) => ({ value, label }));
  readonly statusOptions = [
    { value: 'open', label: 'Open (new + in review)' },
    { value: 'new', label: 'New' },
    { value: 'in_review', label: 'In review' },
    { value: 'escalated', label: 'Escalated' },
    { value: 'closed_fp', label: 'Closed – false positive' },
    { value: 'closed_tp', label: 'Closed – true positive' },
    { value: 'all', label: 'All statuses' },
  ];
  readonly users$ = this.refData.users$.pipe(map(users => users.filter(u => u.active && u.role !== 'admin')));

  filters: AlertFilters = { ...DEFAULTS };
  result: Paged<Alert> | null = null;
  loading = true;
  error = '';
  selected = new Set<string>();
  bulkOpen = false;
  bulkAssignee = '';
  bulkBusy = false;

  private refresh$ = new BehaviorSubject<void>(undefined);
  private destroy$ = new Subject<void>();

  constructor(private route: ActivatedRoute, private router: Router, private alerts: AlertService, private refData: ReferenceDataService, private toast: ToastService) {}

  ngOnInit(): void {
    combineLatest([this.route.queryParamMap.pipe(map(p => this.parse(p))), this.refresh$])
      .pipe(
        tap(([f]) => {
          this.filters = f;
          this.loading = true;
          this.error = '';
        }),
        switchMap(([f]) =>
          this.alerts.list(this.toQuery(f)).pipe(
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
        this.selected.forEach(id => !res.items.some(a => a.id === id) && this.selected.delete(id));
      });
  }

  ngOnDestroy(): void {
    this.destroy$.next();
    this.destroy$.complete();
  }

  get sortState(): SortState {
    return { sort: this.filters.sort, dir: this.filters.dir };
  }

  get activeFilterCount(): number {
    return (['q', 'priority', 'scenario', 'assignee'] as const).filter(k => this.filters[k]).length + (this.filters.status !== DEFAULTS.status ? 1 : 0);
  }

  update(patch: Partial<AlertFilters>): void {
    const next = { ...this.filters, page: 1, ...patch };
    const queryParams: Record<string, string | number | null> = {};
    (Object.keys(DEFAULTS) as (keyof AlertFilters)[]).forEach(k => (queryParams[k] = next[k] === DEFAULTS[k] ? null : next[k]));
    this.router.navigate([], { relativeTo: this.route, queryParams });
  }

  clearFilters(): void {
    this.router.navigate([], { relativeTo: this.route, queryParams: {} });
  }

  retry(): void {
    this.refresh$.next();
  }

  toggle(id: string): void {
    this.selected.has(id) ? this.selected.delete(id) : this.selected.add(id);
  }

  get selectableIds(): string[] {
    return (this.result?.items ?? []).filter(a => a.status === 'new' || a.status === 'in_review').map(a => a.id);
  }

  get allSelected(): boolean {
    return this.selectableIds.length > 0 && this.selectableIds.every(id => this.selected.has(id));
  }

  toggleAll(): void {
    const ids = this.selectableIds;
    if (this.allSelected) ids.forEach(id => this.selected.delete(id));
    else ids.forEach(id => this.selected.add(id));
  }

  isOverdue(a: Alert): boolean {
    return (a.status === 'new' || a.status === 'in_review') && Date.parse(a.dueAt) < Date.now();
  }

  bulkAssign(): void {
    this.bulkBusy = true;
    this.alerts.bulkAssign([...this.selected], this.bulkAssignee || null).subscribe({
      next: r => {
        this.toast.success('Alerts reassigned', `${r.updated} alert(s) updated.`);
        this.selected.clear();
        this.bulkOpen = false;
        this.bulkBusy = false;
        this.refresh$.next();
      },
      error: () => (this.bulkBusy = false),
    });
  }

  trackById(_: number, a: Alert): string {
    return a.id;
  }

  private parse(p: ParamMap): AlertFilters {
    return {
      q: p.get('q') ?? DEFAULTS.q,
      status: p.get('status') ?? DEFAULTS.status,
      priority: p.get('priority') ?? '',
      scenario: p.get('scenario') ?? '',
      assignee: p.get('assignee') ?? '',
      sort: p.get('sort') ?? DEFAULTS.sort,
      dir: (p.get('dir') as 'asc' | 'desc') ?? DEFAULTS.dir,
      page: Number(p.get('page')) || 1,
      pageSize: Number(p.get('pageSize')) || DEFAULTS.pageSize,
    };
  }

  private toQuery(f: AlertFilters): ListQuery {
    return { ...f, status: f.status === 'all' ? undefined : f.status };
  }
}
