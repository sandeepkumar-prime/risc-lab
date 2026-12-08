import { NgModule } from '@angular/core';
import { RouterModule } from '@angular/router';
import { RoleGuard } from '../../core/guards/auth.guard';
import { PendingChangesGuard } from '../../core/guards/pending-changes.guard';
import { SharedModule } from '../../shared/shared.module';
import { CaseCreateComponent } from './case-create.component';
import { CaseDetailComponent } from './case-detail.component';
import { CaseListComponent } from './case-list.component';
import { WorkflowStepperComponent } from './workflow-stepper.component';

@NgModule({
  declarations: [CaseListComponent, CaseDetailComponent, CaseCreateComponent, WorkflowStepperComponent],
  imports: [
    SharedModule,
    RouterModule.forChild([
      { path: '', component: CaseListComponent },
      {
        path: 'new',
        component: CaseCreateComponent,
        canActivate: [RoleGuard],
        canDeactivate: [PendingChangesGuard],
        data: { roles: ['investigator', 'compliance_officer', 'admin'] },
        title: 'New case · RiskGuard',
      },
      { path: ':id', component: CaseDetailComponent },
    ]),
  ],
})
export class CasesModule {}
