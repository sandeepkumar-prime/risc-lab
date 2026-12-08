import { NgModule } from '@angular/core';
import { RouterModule } from '@angular/router';
import { SharedModule } from '../../shared/shared.module';
import { TransactionExplorerComponent } from './transaction-explorer.component';

@NgModule({
  declarations: [TransactionExplorerComponent],
  imports: [SharedModule, RouterModule.forChild([{ path: '', component: TransactionExplorerComponent }])],
})
export class TransactionsModule {}
