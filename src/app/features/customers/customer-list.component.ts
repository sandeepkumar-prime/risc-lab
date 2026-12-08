import { Component, OnDestroy, OnInit } from '@angular/core';
import { ActivatedRoute, ParamMap, Router } from '@angular/router';
import { BehaviorSubject, combineLatest, EMPTY, Subject } from 'rxjs';
import { catchError, map, switchMap, takeUntil, tap } from 'rxjs/operators';
import { errorMessage } from '../../core/interceptors/error.interceptor';
import { Customer, Paged } from '../../core/models';
import { CustomerService } from '../../core/services/customer.service';
import { SortState } from '../../shared/components/ui.components';

type CustomerFilters = {
  q: string;
  riskLevel: string;
  kycStatus: string;
  type: string;
  segment: string;
  flags: string;
  reviewDue: string;
  sort: string;
  dir: 'asc' | 'desc';
  page: number;
  pageSize: number;
};

const DEFAULTS: CustomerFilters = { q: '', riskLevel: '', kycStatus: '', type: '', segment: '', flags: '', reviewDue: '', sort: 'riskScore', dir: 'desc', page: 1, pageSize: 20 };

@Component({
  selector: 'app-customer-list',
  templateUrl: './customer-list.component.html',
})
export class CustomerListComponent implements OnInit, OnDestroy {
  readonly riskLevels = ['critical', 'high', 'medium', 'low'];
  readonly flagOptions = [
    { value: 'pep', label: 'PEP' },
    { value: 'sanctions', label: 'Sanctions hit' },
    { value: 'media', label: 'Adverse media' },
  ];
  filters: CustomerFilters = { ...DEFAULTS };
  result: Paged<Customer> | null = null;
  loading = true;
  error = '';
  private refresh$ = new BehaviorSubject<void>(undefined);
  private destroy$ = new Subject<void>();

  constructor(private route: ActivatedRoute, private router: Router, private customers: CustomerService) {}

  ngOnInit(): void {
    combineLatest([this.route.queryParamMap.pipe(map(p => this.parse(p))), this.refresh$])
      .pipe(
        tap(([f]) => {
          this.filters = f;
          this.loading = true;
          this.error = '';
        }),
        switchMap(([f]) =>
          this.customers.list(f).pipe(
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

  get activeFilterCount(): number {
    return (['q', 'riskLevel', 'kycStatus', 'type', 'segment', 'flags', 'reviewDue'] as const).filter(k => this.filters[k]).length;
  }

  hasRisk(level: string): boolean {
    return this.filters.riskLevel.split(',').includes(level);
  }

  toggleRisk(level: string): void {
    this.update({ riskLevel: this.toggleList(this.filters.riskLevel, level) });
  }

  hasFlag(flag: string): boolean {
    return this.filters.flags.split(',').includes(flag);
  }

  toggleFlag(flag: string): void {
    this.update({ flags: this.toggleList(this.filters.flags, flag) });
  }

  isReviewDue(c: Customer): boolean {
    return Date.parse(c.nextReviewAt) < Date.now() + 30 * 86_400_000;
  }

  update(patch: Partial<CustomerFilters>): void {
    const next = { ...this.filters, page: 1, ...patch };
    const queryParams: Record<string, string | number | null> = {};
    (Object.keys(DEFAULTS) as (keyof CustomerFilters)[]).forEach(k => (queryParams[k] = next[k] === DEFAULTS[k] ? null : next[k]));
    this.router.navigate([], { relativeTo: this.route, queryParams });
  }

  clearFilters(): void {
    this.router.navigate([], { relativeTo: this.route, queryParams: {} });
  }

  retry(): void {
    this.refresh$.next();
  }

  private toggleList(csv: string, value: string): string {
    const set = new Set(csv ? csv.split(',') : []);
    set.has(value) ? set.delete(value) : set.add(value);
    return [...set].join(',');
  }

  private parse(p: ParamMap): CustomerFilters {
    const out = { ...DEFAULTS };
    (Object.keys(DEFAULTS) as (keyof CustomerFilters)[]).forEach(k => {
      const v = p.get(k);
      if (v === null) return;
      if (k === 'page' || k === 'pageSize') out[k] = Number(v) || DEFAULTS[k];
      else if (k === 'dir') out.dir = v === 'asc' ? 'asc' : 'desc';
      else (out as Record<string, unknown>)[k] = v;
    });
    return out;
  }
}
