import { Component, OnDestroy, OnInit } from '@angular/core';
import { NavigationEnd, Router } from '@angular/router';
import { BehaviorSubject, Observable, of, Subject } from 'rxjs';
import { catchError, debounceTime, distinctUntilChanged, filter, map, switchMap, takeUntil } from 'rxjs/operators';
import { AppNotification, SearchResults, User } from '../core/models';
import { AuthService } from '../core/services/auth.service';
import { DashboardService } from '../core/services/compliance.service';
import { LoadingService } from '../core/services/loading.service';
import { NAV_ITEMS, NavItem } from './nav';

@Component({
  selector: 'app-shell',
  templateUrl: './shell.component.html',
})
export class ShellComponent implements OnInit, OnDestroy {
  sidebarOpen = false;
  collapsed = localStorage.getItem('riskguard.sidebar') === 'collapsed';
  dark = document.documentElement.dataset['theme'] === 'dark';
  userMenuOpen = false;
  notificationsOpen = false;
  searchOpen = false;
  searchTerm = '';

  readonly user$: Observable<User | null>;
  readonly sections$: Observable<{ name: string; items: NavItem[] }[]>;
  readonly loading$: Observable<boolean>;
  readonly notifications$ = new BehaviorSubject<AppNotification[]>([]);
  readonly unread$ = this.notifications$.pipe(map(list => list.filter(n => !n.read).length));
  readonly searchResults$: Observable<SearchResults | null>;

  private search$ = new BehaviorSubject<string>('');
  private destroy$ = new Subject<void>();

  constructor(public auth: AuthService, private router: Router, private dashboard: DashboardService, loading: LoadingService) {
    this.user$ = auth.user$;
    this.loading$ = loading.loading$;
    this.sections$ = auth.user$.pipe(
      map(user => {
        const visible = NAV_ITEMS.filter(i => !i.roles || (user && i.roles.includes(user.role)));
        return (['Monitor', 'Investigate', 'Govern'] as const)
          .map(name => ({ name, items: visible.filter(i => i.section === name) }))
          .filter(s => s.items.length);
      }),
    );
    this.searchResults$ = this.search$.pipe(
      debounceTime(250),
      map(q => q.trim()),
      distinctUntilChanged(),
      switchMap(q => (q.length < 2 ? of(null) : this.dashboard.search(q).pipe(catchError(() => of(null))))),
    );
  }

  ngOnInit(): void {
    this.dashboard.notifications().pipe(catchError(() => of([]))).subscribe(n => this.notifications$.next(n));
    this.router.events
      .pipe(
        filter(e => e instanceof NavigationEnd),
        takeUntil(this.destroy$),
      )
      .subscribe(() => {
        this.sidebarOpen = false;
        this.searchOpen = false;
        this.userMenuOpen = false;
        this.notificationsOpen = false;
      });
  }

  ngOnDestroy(): void {
    this.destroy$.next();
    this.destroy$.complete();
  }

  onSearch(term: string): void {
    this.searchTerm = term;
    this.searchOpen = true;
    this.search$.next(term);
  }

  hasResults(r: SearchResults): boolean {
    return !!(r.customers.length || r.alerts.length || r.cases.length);
  }

  toggleCollapsed(): void {
    this.collapsed = !this.collapsed;
    localStorage.setItem('riskguard.sidebar', this.collapsed ? 'collapsed' : 'expanded');
  }

  toggleTheme(): void {
    this.dark = !this.dark;
    document.documentElement.dataset['theme'] = this.dark ? 'dark' : 'light';
    localStorage.setItem('riskguard.theme', this.dark ? 'dark' : 'light');
  }

  openNotification(n: AppNotification): void {
    this.notificationsOpen = false;
    this.router.navigateByUrl(n.link);
  }

  markAllRead(): void {
    this.dashboard.markAllRead().subscribe(n => this.notifications$.next(n));
  }

  logout(): void {
    this.auth.logout();
  }
}
