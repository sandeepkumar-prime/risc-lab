import { NgModule } from '@angular/core';
import { RouterModule } from '@angular/router';
import { PendingChangesGuard } from '../../core/guards/pending-changes.guard';
import { SharedModule } from '../../shared/shared.module';
import { RuleEditorComponent } from './rule-editor.component';
import { RuleListComponent } from './rule-list.component';

@NgModule({
  declarations: [RuleListComponent, RuleEditorComponent],
  imports: [
    SharedModule,
    RouterModule.forChild([
      { path: '', component: RuleListComponent },
      { path: ':id', component: RuleEditorComponent, canDeactivate: [PendingChangesGuard], title: 'Rule' },
    ]),
  ],
})
export class RulesModule {}
