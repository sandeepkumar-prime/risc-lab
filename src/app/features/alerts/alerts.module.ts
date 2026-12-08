import { NgModule } from '@angular/core';
import { RouterModule } from '@angular/router';
import { SharedModule } from '../../shared/shared.module';
import { AlertDetailComponent } from './alert-detail.component';
import { AlertListComponent } from './alert-list.component';

@NgModule({
  declarations: [AlertListComponent, AlertDetailComponent],
  imports: [
    SharedModule,
    RouterModule.forChild([
      { path: '', component: AlertListComponent },
      { path: ':id', component: AlertDetailComponent },
    ]),
  ],
})
export class AlertsModule {}
