import { Component, OnInit } from '@angular/core';
import { BehaviorSubject, EMPTY } from 'rxjs';
import { catchError, debounceTime, switchMap, tap } from 'rxjs/operators';
import { errorMessage } from '../../core/interceptors/error.interceptor';
import { Paged, WatchlistEntry, WatchlistSource } from '../../core/models';
import { ScreeningService } from '../../core/services/compliance.service';
import { SortState } from '../../shared/components/ui.components';

type WatchlistQuery = {
  q: string;
  source: string;
  type: string;
  sort: string;
  dir: 'asc' | 'desc';
  page: number;
  pageSize: number;
}

/** Local component state (not URL-driven) – a deliberately different pattern from the other lists. */
@Component({
  selector: 'app-watchlist',
  template: `
    <div class="source-cards">
      <button type="button" *ngFor="let s of sources" class="source-card" [class.is-active]="query.source === s" (click)="set({ source: query.source === s ? '' : s })">
        <span class="chip chip--sm" [ngClass]="s === 'PEP' ? 'chip--pep' : 'chip--sanction'">{{ s }}</span>
        <small class="muted">{{ descriptions[s] }}</small>
      </button>
    </div>

    <section class="card card--flush mt">
      <div class="toolbar">
        <div class="input-icon">
          <app-icon name="search" [size]="16"></app-icon>
          <input class="input" type="search" placeholder="Search name, alias, programme or ID…" [ngModel]="query.q" (ngModelChange)="set({ q: $event })" aria-label="Search watchlist" />
        </div>
        <select class="input" [ngModel]="query.type" (ngModelChange)="set({ type: $event })" aria-label="Type">
          <option value="">Individuals &amp; entities</option>
          <option value="individual">Individuals</option>
          <option value="entity">Entities</option>
        </select>
        <span class="chip"><app-icon name="database" [size]="14"></app-icon> {{ result?.total ?? '…' }} entries</span>
      </div>

      <app-error-state *ngIf="error" [message]="error" (retry)="set({})"></app-error-state>
      <app-skeleton *ngIf="loading && !result" [rows]="8" class="pad"></app-skeleton>

      <ng-container *ngIf="!error && result">
        <app-empty-state *ngIf="!result.items.length" icon="database" title="No list entries match"></app-empty-state>
        <div class="table-wrap" *ngIf="result.items.length" [class.is-loading]="loading">
          <table class="table">
            <thead>
              <tr>
                <th appSort="name" [state]="sortState" (sortChange)="set($event)">Listed party</th>
                <th appSort="source" [state]="sortState" (sortChange)="set($event)">List</th>
                <th appSort="program" [state]="sortState" (sortChange)="set($event)" class="hide-sm">Programme</th>
                <th appSort="country" [state]="sortState" (sortChange)="set($event)" class="hide-sm">Country</th>
                <th class="hide-md">Aliases</th>
                <th appSort="addedAt" [state]="sortState" (sortChange)="set($event)" class="hide-md">Listed</th>
                <th></th>
              </tr>
            </thead>
            <tbody>
              <tr *ngFor="let e of result.items">
                <td><strong>{{ e.name }}</strong><div class="muted small">{{ e.id }} · {{ e.type | statusLabel }}<span *ngIf="e.dob"> · b. {{ e.dob | date: 'y' }}</span></div></td>
                <td><span class="chip chip--sm" [ngClass]="e.source === 'PEP' ? 'chip--pep' : 'chip--sanction'">{{ e.source }}</span></td>
                <td class="hide-sm">{{ e.program }}</td>
                <td class="hide-sm">{{ e.country | flag }} {{ e.country | countryName }}</td>
                <td class="hide-md muted small">{{ e.aliases.join(' · ') }}</td>
                <td class="hide-md">{{ e.addedAt | date: 'MMM y' }}</td>
                <td><a class="btn btn--ghost btn--sm" routerLink="/screening" [queryParams]="{ name: e.name, country: e.country }" title="Screen this name">Test</a></td>
              </tr>
            </tbody>
          </table>
        </div>
        <app-pagination [page]="query.page" [pageSize]="query.pageSize" [total]="result.total" (pageChange)="set({ page: $event })" (pageSizeChange)="set({ pageSize: $event, page: 1 })"></app-pagination>
      </ng-container>
    </section>
  `,
})
export class WatchlistComponent implements OnInit {
  readonly sources: WatchlistSource[] = ['OFAC SDN', 'UN Consolidated', 'EU Sanctions', 'UK HMT', 'PEP'];
  readonly descriptions: Record<WatchlistSource, string> = {
    'OFAC SDN': 'US Treasury Specially Designated Nationals',
    'UN Consolidated': 'UN Security Council sanctions',
    'EU Sanctions': 'EU consolidated financial sanctions',
    'UK HMT': 'UK OFSI consolidated list',
    PEP: 'Politically exposed persons & associates',
  };

  query: WatchlistQuery = { q: '', source: '', type: '', sort: 'name', dir: 'asc', page: 1, pageSize: 20 };
  result: Paged<WatchlistEntry> | null = null;
  loading = true;
  error = '';
  private query$ = new BehaviorSubject<WatchlistQuery>(this.query);

  constructor(private screening: ScreeningService) {}

  ngOnInit(): void {
    this.query$
      .pipe(
        debounceTime(200),
        tap(() => {
          this.loading = true;
          this.error = '';
        }),
        switchMap(q =>
          this.screening.watchlist(q).pipe(
            catchError(err => {
              this.error = errorMessage(err);
              this.loading = false;
              return EMPTY;
            }),
          ),
        ),
      )
      .subscribe(res => {
        this.result = res;
        this.loading = false;
      });
  }

  get sortState(): SortState {
    return { sort: this.query.sort, dir: this.query.dir };
  }

  set(patch: Partial<WatchlistQuery>): void {
    this.query = { ...this.query, page: 'page' in patch ? patch.page! : 1, ...patch };
    this.query$.next(this.query);
  }
}
