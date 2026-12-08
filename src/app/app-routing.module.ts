import { NgModule } from '@angular/core';
import { PreloadAllModules, RouterModule, Routes } from '@angular/router';
import { AuthGuard, RoleGuard } from './core/guards/auth.guard';
import { LoginComponent } from './features/auth/login.component';
import { NotFoundComponent } from './features/auth/not-found.component';
import { ShellComponent } from './layout/shell.component';

const routes: Routes = [
  { path: 'login', component: LoginComponent, title: 'Sign in · RiskGuard' },
  {
    path: '',
    component: ShellComponent,
    canActivate: [AuthGuard],
    canActivateChild: [AuthGuard],
    children: [
      { path: '', pathMatch: 'full', redirectTo: 'dashboard' },
      { path: 'dashboard', loadChildren: () => import('./features/dashboard/dashboard.module').then(m => m.DashboardModule), title: 'Dashboard · RiskGuard' },
      { path: 'alerts', loadChildren: () => import('./features/alerts/alerts.module').then(m => m.AlertsModule), title: 'Alerts · RiskGuard' },
      { path: 'cases', loadChildren: () => import('./features/cases/cases.module').then(m => m.CasesModule), title: 'Cases · RiskGuard' },
      { path: 'customers', loadChildren: () => import('./features/customers/customers.module').then(m => m.CustomersModule), title: 'Customers · RiskGuard' },
      { path: 'transactions', loadChildren: () => import('./features/transactions/transactions.module').then(m => m.TransactionsModule), title: 'Transactions · RiskGuard' },
      { path: 'screening', loadChildren: () => import('./features/screening/screening.module').then(m => m.ScreeningModule), title: 'Screening · RiskGuard' },
      {
        path: 'sar',
        canActivate: [RoleGuard],
        data: { roles: ['investigator', 'compliance_officer', 'admin'] },
        loadChildren: () => import('./features/sar/sar.module').then(m => m.SarModule),
        title: 'SAR filings · RiskGuard',
      },
      {
        path: 'rules',
        canActivate: [RoleGuard],
        data: { roles: ['compliance_officer', 'admin'] },
        loadChildren: () => import('./features/rules/rules.module').then(m => m.RulesModule),
        title: 'Detection rules · RiskGuard',
      },
      {
        path: 'admin',
        canActivate: [RoleGuard],
        data: { roles: ['compliance_officer', 'admin'] },
        loadChildren: () => import('./features/admin/admin.module').then(m => m.AdminModule),
        title: 'Administration · RiskGuard',
      },
      { path: '**', component: NotFoundComponent, title: 'Not found · RiskGuard' },
    ],
  },
];

@NgModule({
  imports: [RouterModule.forRoot(routes, { preloadingStrategy: PreloadAllModules, scrollPositionRestoration: 'top' })],
  exports: [RouterModule],
})
export class AppRoutingModule {}
