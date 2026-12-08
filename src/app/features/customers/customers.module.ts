import { Injectable, NgModule } from '@angular/core';
import { ActivatedRouteSnapshot, Resolve, Router, RouterModule } from '@angular/router';
import { EMPTY, Observable } from 'rxjs';
import { catchError } from 'rxjs/operators';
import { PendingChangesGuard } from '../../core/guards/pending-changes.guard';
import { errorMessage } from '../../core/interceptors/error.interceptor';
import { CustomerProfile } from '../../core/models';
import { CustomerService } from '../../core/services/customer.service';
import { ToastService } from '../../core/services/toast.service';
import { SharedModule } from '../../shared/shared.module';
import { CustomerDetailComponent } from './customer-detail.component';
import { CustomerListComponent } from './customer-list.component';
import { OnboardingWizardComponent } from './onboarding-wizard.component';

/** Class-based resolver (the Angular 15 idiom) so the profile is loaded before the page renders. */
@Injectable({ providedIn: 'root' })
export class CustomerProfileResolver implements Resolve<CustomerProfile> {
  constructor(private customers: CustomerService, private router: Router, private toast: ToastService) {}

  resolve(route: ActivatedRouteSnapshot): Observable<CustomerProfile> {
    return this.customers.profile(route.paramMap.get('id')!).pipe(
      catchError(err => {
        this.toast.error('Could not open customer', errorMessage(err));
        this.router.navigate(['/customers']);
        return EMPTY;
      }),
    );
  }
}

@NgModule({
  declarations: [CustomerListComponent, CustomerDetailComponent, OnboardingWizardComponent],
  imports: [
    SharedModule,
    RouterModule.forChild([
      { path: '', component: CustomerListComponent },
      { path: 'onboard', component: OnboardingWizardComponent, canDeactivate: [PendingChangesGuard], title: 'Onboard customer · RiskGuard' },
      { path: ':id', component: CustomerDetailComponent, resolve: { profile: CustomerProfileResolver }, runGuardsAndResolvers: 'always' },
    ]),
  ],
})
export class CustomersModule {}
