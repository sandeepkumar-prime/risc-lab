import { NgModule } from '@angular/core';
import { RouterModule } from '@angular/router';
import { SharedModule } from '../../shared/shared.module';
import { AdminLayoutComponent } from './admin-layout.component';
import { AuditTrailComponent } from './audit-trail.component';
import { SystemSettingsComponent } from './system-settings.component';
import { UserManagementComponent } from './user-management.component';

@NgModule({
  declarations: [AdminLayoutComponent, UserManagementComponent, AuditTrailComponent, SystemSettingsComponent],
  imports: [
    SharedModule,
    RouterModule.forChild([
      {
        path: '',
        component: AdminLayoutComponent,
        children: [
          { path: '', component: UserManagementComponent },
          { path: 'audit', component: AuditTrailComponent, title: 'Audit trail · RiskGuard' },
          { path: 'system', component: SystemSettingsComponent, title: 'System · RiskGuard' },
        ],
      },
    ]),
  ],
})
export class AdminModule {}
