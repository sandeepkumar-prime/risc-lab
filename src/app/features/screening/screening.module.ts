import { Component, NgModule } from '@angular/core';
import { RouterModule } from '@angular/router';
import { SharedModule } from '../../shared/shared.module';
import { HitListComponent } from './hit-list.component';
import { ScreeningHistoryComponent } from './screening-history.component';
import { ScreeningSearchComponent } from './screening-search.component';
import { WatchlistComponent } from './watchlist.component';

@Component({
  selector: 'app-screening-layout',
  template: `
    <app-page-header title="Sanctions & PEP screening" subtitle="Fuzzy-match names against OFAC SDN, UN, EU, UK HMT and PEP lists."></app-page-header>
    <nav class="tabs" aria-label="Screening sections">
      <a class="tabs__tab" routerLink="./" routerLinkActive="tabs__tab--active" [routerLinkActiveOptions]="{ exact: true }"><app-icon name="search" [size]="14"></app-icon> Screen a name</a>
      <a class="tabs__tab" routerLink="history" routerLinkActive="tabs__tab--active"><app-icon name="clock" [size]="14"></app-icon> Screening history</a>
      <a class="tabs__tab" routerLink="watchlists" routerLinkActive="tabs__tab--active"><app-icon name="database" [size]="14"></app-icon> Watchlists</a>
    </nav>
    <router-outlet></router-outlet>
  `,
})
export class ScreeningLayoutComponent {}

@NgModule({
  declarations: [ScreeningLayoutComponent, ScreeningSearchComponent, ScreeningHistoryComponent, WatchlistComponent, HitListComponent],
  imports: [
    SharedModule,
    RouterModule.forChild([
      {
        path: '',
        component: ScreeningLayoutComponent,
        children: [
          { path: '', component: ScreeningSearchComponent },
          { path: 'history', component: ScreeningHistoryComponent, title: 'Screening history · RiskGuard' },
          { path: 'watchlists', component: WatchlistComponent, title: 'Watchlists · RiskGuard' },
        ],
      },
    ]),
  ],
})
export class ScreeningModule {}
