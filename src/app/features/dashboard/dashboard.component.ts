import { ChangeDetectionStrategy, Component } from '@angular/core';
import { BehaviorSubject, Observable } from 'rxjs';
import { switchMap } from 'rxjs/operators';
import { DashboardSummary } from '../../core/models';
import { AuthService } from '../../core/services/auth.service';
import { DashboardService } from '../../core/services/compliance.service';
import { LoadState, withLoadState } from '../../shared/load-state';

@Component({
  selector: 'app-dashboard',
  templateUrl: './dashboard.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class DashboardComponent {
  private refresh$ = new BehaviorSubject<void>(undefined);
  readonly state$: Observable<LoadState<DashboardSummary>> = this.refresh$.pipe(switchMap(() => this.dashboard.summary().pipe(withLoadState())));
  readonly riskColors = ['#10b981', '#f59e0b', '#f97316', '#ef4444'];
  readonly greeting = this.buildGreeting();

  constructor(private dashboard: DashboardService, public auth: AuthService) {}

  reload(): void {
    this.refresh$.next();
  }

  private buildGreeting(): string {
    const h = new Date().getHours();
    const first = this.auth.user?.name.split(' ')[0] ?? '';
    return `${h < 12 ? 'Good morning' : h < 18 ? 'Good afternoon' : 'Good evening'}, ${first}`;
  }
}
