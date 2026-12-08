import { Component, OnDestroy, OnInit } from '@angular/core';
import { ActivatedRoute, ParamMap, Router } from '@angular/router';
import { BehaviorSubject, combineLatest, EMPTY, Subject } from 'rxjs';
import { catchError, map, switchMap, takeUntil, tap } from 'rxjs/operators';
import { errorMessage } from '../../core/interceptors/error.interceptor';
import { Channel, Transaction } from '../../core/models';
import { CustomerService, TransactionPage } from '../../core/services/customer.service';
import { ReferenceDataService } from '../../core/services/reference-data.service';
import { ToastService } from '../../core/services/toast.service';
import { HIGH_RISK_COUNTRIES } from '../../core/utils/risk-scoring';
import { SortState } from '../../shared/components/ui.components';

type TxFilters = {
  q: string;
  channel: string;
  direction: string;
  flagged: string;
  country: string;
  minAmount: string;
  maxAmount: string;
  from: string;
  to: string;
  customerId: string;
  sort: string;
  dir: 'asc' | 'desc';
  page: number;
  pageSize: number;
}

const DEFAULTS: TxFilters = { q: '', channel: '', direction: '', flagged: '', country: '', minAmount: '', maxAmount: '', from: '', to: '', customerId: '', sort: 'date', dir: 'desc', page: 1, pageSize: 25 };
const ADVANCED: (keyof TxFilters)[] = ['country', 'minAmount', 'maxAmount', 'from', 'to'];

@Component({
  selector: 'app-transaction-explorer',
  templateUrl: './transaction-explorer.component.html',
})
export class TransactionExplorerComponent implements OnInit, OnDestroy {
  readonly channels: Channel[] = ['wire', 'ach', 'card', 'cash', 'check', 'crypto'];
  readonly countries$ = this.refData.countries$;
  readonly quickRanges = [
    { label: 'Last 7 days', days: 7 },
    { label: 'Last 30 days', days: 30 },
    { label: 'Last 90 days', days: 90 },
  ];

  filters: TxFilters = { ...DEFAULTS };
  result: TransactionPage | null = null;
  loading = true;
  error = '';
  showAdvanced = false;
  selected: Transaction | null = null;
  exporting = false;

  private refresh$ = new BehaviorSubject<void>(undefined);
  private destroy$ = new Subject<void>();

  constructor(private route: ActivatedRoute, private router: Router, private customers: CustomerService, private refData: ReferenceDataService, private toast: ToastService) {}

  ngOnInit(): void {
    combineLatest([this.route.queryParamMap.pipe(map(p => this.parse(p))), this.refresh$])
      .pipe(
        tap(([f]) => {
          this.filters = f;
          this.showAdvanced = this.showAdvanced || ADVANCED.some(k => !!f[k]);
          this.loading = true;
          this.error = '';
        }),
        switchMap(([f]) =>
          this.customers.transactions(f).pipe(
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
    return (Object.keys(DEFAULTS) as (keyof TxFilters)[]).filter(k => !['sort', 'dir', 'page', 'pageSize'].includes(k) && this.filters[k] !== DEFAULTS[k]).length;
  }

  get net(): number {
    return (this.result?.totals.inflow ?? 0) - (this.result?.totals.outflow ?? 0);
  }

  isHighRisk(code: string): boolean {
    return HIGH_RISK_COUNTRIES.includes(code);
  }

  update(patch: Partial<TxFilters>): void {
    const next = { ...this.filters, page: 1, ...patch };
    const queryParams: Record<string, string | number | null> = {};
    (Object.keys(DEFAULTS) as (keyof TxFilters)[]).forEach(k => (queryParams[k] = next[k] === DEFAULTS[k] ? null : next[k]));
    this.router.navigate([], { relativeTo: this.route, queryParams });
  }

  toggleChannel(c: Channel): void {
    const set = new Set(this.filters.channel ? this.filters.channel.split(',') : []);
    set.has(c) ? set.delete(c) : set.add(c);
    this.update({ channel: [...set].join(',') });
  }

  hasChannel(c: Channel): boolean {
    return this.filters.channel.split(',').includes(c);
  }

  setRange(days: number): void {
    const to = new Date();
    const from = new Date(Date.now() - days * 86_400_000);
    this.update({ from: from.toISOString().slice(0, 10), to: to.toISOString().slice(0, 10) });
  }

  clearFilters(): void {
    this.router.navigate([], { relativeTo: this.route, queryParams: {} });
  }

  retry(): void {
    this.refresh$.next();
  }

  /** Exports every row matching the current filters (not just the visible page) as CSV. */
  exportCsv(): void {
    if (!this.result) return;
    this.exporting = true;
    this.customers.transactions({ ...this.filters, page: 1, pageSize: 200 }).subscribe({
      next: res => {
        const header = ['id', 'date', 'customerId', 'customerName', 'direction', 'channel', 'amount', 'currency', 'counterparty', 'counterpartyCountry', 'flagged', 'description'];
        const escape = (v: unknown) => `"${String(v ?? '').replace(/"/g, '""')}"`;
        const rows = res.items.map(t => header.map(h => escape(t[h as keyof Transaction])).join(','));
        const blob = new Blob([[header.join(','), ...rows].join('\n')], { type: 'text/csv;charset=utf-8' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `transactions-${new Date().toISOString().slice(0, 10)}.csv`;
        a.click();
        URL.revokeObjectURL(url);
        this.exporting = false;
        this.toast.success('Export ready', `${res.items.length} of ${res.total} transactions exported${res.total > 200 ? ' (first 200)' : ''}.`);
      },
      error: () => (this.exporting = false),
    });
  }

  trackById(_: number, t: Transaction): string {
    return t.id;
  }

  private parse(p: ParamMap): TxFilters {
    const out = { ...DEFAULTS };
    (Object.keys(DEFAULTS) as (keyof TxFilters)[]).forEach(k => {
      const v = p.get(k);
      if (v === null) return;
      if (k === 'page' || k === 'pageSize') out[k] = Number(v) || DEFAULTS[k];
      else if (k === 'dir') out.dir = v === 'asc' ? 'asc' : 'desc';
      else (out as Record<string, unknown>)[k] = v;
    });
    return out;
  }
}
