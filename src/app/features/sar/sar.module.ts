import { NgModule } from '@angular/core';
import { RouterModule } from '@angular/router';
import { PendingChangesGuard } from '../../core/guards/pending-changes.guard';
import { SharedModule } from '../../shared/shared.module';
import { SarEditorComponent } from './sar-editor.component';
import { SarListComponent } from './sar-list.component';

@NgModule({
  declarations: [SarListComponent, SarEditorComponent],
  imports: [
    SharedModule,
    RouterModule.forChild([
      { path: '', component: SarListComponent },
      { path: ':id', component: SarEditorComponent, canDeactivate: [PendingChangesGuard], title: 'SAR' },
    ]),
  ],
})
export class SarModule {}
