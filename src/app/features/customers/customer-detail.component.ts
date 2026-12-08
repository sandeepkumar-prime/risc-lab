import { Component, OnDestroy, OnInit } from '@angular/core';
import { ActivatedRoute, Router } from '@angular/router';
import { Subject } from 'rxjs';
import { map, switchMap, takeUntil } from 'rxjs/operators';
import { Account, CustomerProfile, RiskLevel } from '../../core/models';
import { AuthService } from '../../core/services/auth.service';
import { ConfirmService } from '../../core/services/confirm.service';
import { CustomerService } from '../../core/services/customer.service';
import { FxRates, ReferenceDataService } from '../../core/services/reference-data.service';
import { ToastService } from '../../core/services/toast.service';
import { Series } from '../../shared/components/charts.components';

const DOC_LABEL: Record<string, string> = {
  passport: 'Passport',
  national_id: 'National ID',
  utility_bill: 'Proof of address (utility bill)',
  incorporation: 'Certificate of incorporation',
  ubo_declaration: 'Ultimate beneficial owner declaration',
  bank_statement: 'Bank statement',
};

@Component({
  selector: 'app-customer-detail',
  templateUrl: './customer-detail.component.html',
})
export class CustomerDetailComponent implements OnInit, OnDestroy {
  profile!: CustomerProfile;
  fx: FxRates | null = null;
  tab = 'overview';
  overrideOpen = false;
  overrideLevel: RiskLevel = 'high';
  overrideReason = '';
  busy = false;
  readonly docLabel = DOC_LABEL;
  private destroy$ = new Subject<void>();

  constructor(
    private route: ActivatedRoute,
    private router: Router,
    private customers: CustomerService,
    private refData: ReferenceDataService,
    private confirm: ConfirmService,
    private toast: ToastService,
    public auth: AuthService,
  ) {}

  ngOnInit(): void {
    this.route.data.pipe(map(d => d['profile'] as CustomerProfile), takeUntil(this.destroy$)).subscribe(p => (this.profile = p));
    this.refData.fx$.pipe(takeUntil(this.destroy$)).subscribe(fx => (this.fx = fx));
  }

  ngOnDestroy(): void {
    this.destroy$.next();
    this.destroy$.complete();
  }

  get c() {
    return this.profile.customer;
  }

  get tabs() {
    return [
      { id: 'overview', label: 'Overview' },
      { id: 'risk', label: 'Risk assessment' },
      { id: 'accounts', label: 'Accounts', count: this.c.accounts.length },
      { id: 'kyc', label: 'KYC documents', count: this.c.documents.length },
      { id: 'alerts', label: 'Alerts', count: this.profile.alerts.length },
      { id: 'cases', label: 'Cases', count: this.profile.cases.length },
    ];
  }

  get activitySeries(): Series[] {
    return [
      { name: 'Inflow', color: '#10b981', values: this.profile.monthlyActivity.map(m => m.inflow) },
      { name: 'Outflow', color: '#6366f1', values: this.profile.monthlyActivity.map(m => m.outflow) },
    ];
  }

  get activityLabels(): string[] {
    return this.profile.monthlyActivity.map(m => m.label);
  }

  get lastMonthVolume(): number {
    const last = this.profile.monthlyActivity[this.profile.monthlyActivity.length - 1];
    return last ? last.inflow + last.outflow : 0;
  }

  get volumeRatio(): number {
    return this.c.expectedMonthlyVolume ? Math.round((this.lastMonthVolume / this.c.expectedMonthlyVolume) * 100) : 0;
  }

  get reviewOverdue(): boolean {
    return Date.parse(this.c.nextReviewAt) < Date.now();
  }

  get openAlerts(): number {
    return this.profile.alerts.filter(a => a.status === 'new' || a.status === 'in_review').length;
  }

  toUsd(a: Account): number | null {
    const rate = this.fx?.rates[a.currency];
    return rate ? a.balance / rate : null;
  }

  get totalUsd(): number {
    return this.c.accounts.reduce((s, a) => s + (this.toUsd(a) ?? 0), 0);
  }

  completeReview(): void {
    this.confirm
      .ask({ title: 'Complete periodic KYC review', message: `Confirm that ${this.c.name}'s identity, ownership and source of funds have been re-verified. The next review date will be reset based on the risk rating.`, confirmLabel: 'Complete review' })
      .pipe(switchMap(r => (r.confirmed ? this.customers.completeReview(this.c.id) : [])))
      .subscribe(customer => {
        this.profile = { ...this.profile, customer };
        this.toast.success('KYC review completed', `Next review ${new Date(customer.nextReviewAt).toLocaleDateString('en-US', { month: 'short', year: 'numeric' })}`);
      });
  }

  openOverride(): void {
    this.overrideLevel = this.c.riskLevel;
    this.overrideReason = '';
    this.overrideOpen = true;
  }

  saveOverride(): void {
    this.busy = true;
    this.customers.overrideRisk(this.c.id, this.overrideLevel, this.overrideReason).subscribe({
      next: customer => {
        this.profile = { ...this.profile, customer };
        this.overrideOpen = false;
        this.busy = false;
        this.toast.success('Risk rating overridden', `${customer.name} is now ${customer.riskLevel} risk.`);
      },
      error: () => (this.busy = false),
    });
  }

  toggleFreeze(a: Account): void {
    const freeze = a.status !== 'frozen';
    this.confirm
      .ask({
        title: freeze ? 'Freeze account?' : 'Unfreeze account?',
        message: freeze ? `All debits on ${a.number} will be blocked until the account is unfrozen.` : `${a.number} will return to active status.`,
        confirmLabel: freeze ? 'Freeze account' : 'Unfreeze',
        danger: freeze,
        commentLabel: 'Reason',
        commentRequired: freeze,
      })
      .pipe(switchMap(r => (r.confirmed ? this.customers.setAccountStatus(this.c.id, a.id, freeze ? 'frozen' : 'active') : [])))
      .subscribe(customer => {
        this.profile = { ...this.profile, customer };
        this.toast.success(freeze ? 'Account frozen' : 'Account unfrozen', a.number);
      });
  }

  openCase(): void {
    this.router.navigate(['/cases/new'], { queryParams: { customerId: this.c.id } });
  }
}
