import { Component, OnDestroy, OnInit } from '@angular/core';
import { FormBuilder, Validators } from '@angular/forms';
import { ActivatedRoute, Router } from '@angular/router';
import { of, Subject } from 'rxjs';
import { catchError, debounceTime, distinctUntilChanged, map, switchMap, takeUntil } from 'rxjs/operators';
import { HasUnsavedChanges } from '../../core/guards/pending-changes.guard';
import { Alert, CaseType, Customer, RiskLevel } from '../../core/models';
import { AlertService } from '../../core/services/alert.service';
import { CaseService } from '../../core/services/case.service';
import { CustomerService } from '../../core/services/customer.service';
import { ReferenceDataService } from '../../core/services/reference-data.service';
import { ToastService } from '../../core/services/toast.service';

@Component({
  selector: 'app-case-create',
  templateUrl: './case-create.component.html',
})
export class CaseCreateComponent implements OnInit, OnDestroy, HasUnsavedChanges {
  form = this.fb.nonNullable.group({
    customerSearch: [''],
    customerId: ['', Validators.required],
    title: ['', [Validators.required, Validators.minLength(8), Validators.maxLength(120)]],
    type: ['aml' as CaseType, Validators.required],
    priority: ['medium' as RiskLevel, Validators.required],
    assigneeId: [''],
    summary: ['', [Validators.required, Validators.minLength(20)]],
    alertIds: [[] as string[]],
  });

  customer: Customer | null = null;
  suggestions: Customer[] = [];
  openAlerts: Alert[] = [];
  submitting = false;
  readonly investigators$ = this.refData.users$.pipe(map(u => u.filter(x => x.active && (x.role === 'investigator' || x.role === 'compliance_officer'))));
  private saved = false;
  private destroy$ = new Subject<void>();

  constructor(
    private fb: FormBuilder,
    private customers: CustomerService,
    private alerts: AlertService,
    private cases: CaseService,
    private refData: ReferenceDataService,
    private toast: ToastService,
    private router: Router,
    private route: ActivatedRoute,
  ) {}

  ngOnInit(): void {
    this.form.controls.customerSearch.valueChanges
      .pipe(
        debounceTime(250),
        distinctUntilChanged(),
        switchMap(q => (q.trim().length < 2 || q === this.customer?.name ? of([]) : this.customers.list({ q, pageSize: 6 }).pipe(map(r => r.items), catchError(() => of([]))))),
        takeUntil(this.destroy$),
      )
      .subscribe(list => (this.suggestions = list));

    const preset = this.route.snapshot.queryParamMap.get('customerId');
    if (preset) {
      this.customers.profile(preset).subscribe(p => this.selectCustomer(p.customer));
    }
  }

  ngOnDestroy(): void {
    this.destroy$.next();
    this.destroy$.complete();
  }

  hasUnsavedChanges(): boolean {
    return this.form.dirty && !this.saved;
  }

  selectCustomer(c: Customer): void {
    this.customer = c;
    this.suggestions = [];
    this.form.patchValue({ customerId: c.id, customerSearch: c.name, priority: c.riskLevel, type: c.sanctionsHit ? 'sanctions' : 'aml', alertIds: [] });
    if (!this.form.controls.title.value) this.form.controls.title.setValue(`${c.name} – `);
    this.alerts.list({ customerId: c.id, status: 'open', pageSize: 50 }).subscribe(r => (this.openAlerts = r.items));
  }

  clearCustomer(): void {
    this.customer = null;
    this.openAlerts = [];
    this.form.patchValue({ customerId: '', customerSearch: '', alertIds: [] });
  }

  toggleAlert(id: string): void {
    const ids = this.form.controls.alertIds.value;
    this.form.controls.alertIds.setValue(ids.includes(id) ? ids.filter(x => x !== id) : [...ids, id]);
    this.form.markAsDirty();
  }

  get linkedAmount(): number {
    const ids = this.form.controls.alertIds.value;
    return this.openAlerts.filter(a => ids.includes(a.id)).reduce((s, a) => s + a.amount, 0);
  }

  invalid(name: 'customerId' | 'title' | 'summary'): boolean {
    const c = this.form.controls[name];
    return c.invalid && (c.touched || c.dirty);
  }

  submit(): void {
    if (this.form.invalid) {
      this.form.markAllAsTouched();
      return;
    }
    const { customerSearch, assigneeId, ...value } = this.form.getRawValue();
    this.submitting = true;
    this.cases.create({ ...value, assigneeId: assigneeId || undefined }).subscribe({
      next: c => {
        this.saved = true;
        this.toast.success('Case created', `${c.id} has been opened.`);
        this.router.navigate(['/cases', c.id]);
      },
      error: () => (this.submitting = false),
    });
  }
}
