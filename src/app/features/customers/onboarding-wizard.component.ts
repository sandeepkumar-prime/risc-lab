import { Component, OnDestroy, OnInit } from '@angular/core';
import { AbstractControl, AsyncValidatorFn, FormBuilder, FormControl, FormRecord, ValidationErrors, ValidatorFn, Validators } from '@angular/forms';
import { Router } from '@angular/router';
import { Observable, of, Subject, timer } from 'rxjs';
import { catchError, map, startWith, switchMap, takeUntil } from 'rxjs/operators';
import { HasUnsavedChanges } from '../../core/guards/pending-changes.guard';
import { INDUSTRIES, OCCUPATIONS } from '../../core/mock/reference-data';
import { Account, CustomerType, KycDocument, OnboardingRequest, OnboardingResult, RiskFactor, RiskLevel, Segment } from '../../core/models';
import { CustomerService } from '../../core/services/customer.service';
import { ReferenceDataService } from '../../core/services/reference-data.service';
import { calculateRisk } from '../../core/utils/risk-scoring';

export function adultValidator(minAge = 18): ValidatorFn {
  return (control: AbstractControl): ValidationErrors | null => {
    if (!control.value) return null;
    const dob = new Date(control.value);
    if (isNaN(dob.getTime())) return { date: true };
    const age = (Date.now() - dob.getTime()) / (365.25 * 86_400_000);
    if (age < 0) return { future: true };
    return age < minAge ? { minAge: { required: minAge, actual: Math.floor(age) } } : null;
  };
}

/** Async validator: debounced lookup so existing customers are not onboarded twice. */
export function uniqueEmailValidator(customers: CustomerService): AsyncValidatorFn {
  return (control: AbstractControl): Observable<ValidationErrors | null> => {
    const value = String(control.value ?? '').trim().toLowerCase();
    if (!value || control.hasError('email')) return of(null);
    return timer(400).pipe(
      switchMap(() => customers.list({ q: value, pageSize: 5 })),
      map(r => (r.items.some(c => c.email.toLowerCase() === value) ? { emailTaken: true } : null)),
      catchError(() => of(null)),
    );
  };
}

const REQUIRED_DOCS: Record<CustomerType, KycDocument['type'][]> = {
  individual: ['passport', 'utility_bill'],
  business: ['incorporation', 'ubo_declaration', 'bank_statement'],
};

const DOC_LABEL: Record<KycDocument['type'], string> = {
  passport: 'Passport or national ID',
  national_id: 'National ID',
  utility_bill: 'Proof of address (≤ 3 months)',
  incorporation: 'Certificate of incorporation',
  ubo_declaration: 'Beneficial ownership (UBO) declaration',
  bank_statement: 'Recent bank statement',
};

@Component({
  selector: 'app-onboarding-wizard',
  templateUrl: './onboarding-wizard.component.html',
})
export class OnboardingWizardComponent implements OnInit, OnDestroy, HasUnsavedChanges {
  readonly steps = ['Identity', 'Business profile', 'Documents & account', 'Review'];
  readonly industries = INDUSTRIES;
  readonly occupations = OCCUPATIONS;
  readonly countries$ = this.refData.countries$;
  readonly docLabel = DOC_LABEL;
  step = 0;
  submitting = false;
  result: OnboardingResult | null = null;
  risk: { score: number; level: RiskLevel; factors: RiskFactor[] } = { score: 0, level: 'low', factors: [] };
  private destroy$ = new Subject<void>();

  readonly received = new FormRecord<FormControl<boolean>>({});

  form = this.fb.nonNullable.group({
    identity: this.fb.nonNullable.group({
      type: ['individual' as CustomerType],
      name: ['', [Validators.required, Validators.minLength(3), Validators.maxLength(120)]],
      dob: ['', [Validators.required, adultValidator(18)]],
      country: ['', Validators.required],
      email: ['', [Validators.required, Validators.email], [uniqueEmailValidator(this.customers)]],
      phone: ['', [Validators.required, Validators.pattern(/^\+?[0-9 ()-]{7,20}$/)]],
      address: ['', [Validators.required, Validators.minLength(8)]],
    }),
    profile: this.fb.nonNullable.group({
      segment: ['retail' as Segment, Validators.required],
      industry: ['', Validators.required],
      occupation: [''],
      expectedMonthlyVolume: [10000, [Validators.required, Validators.min(0), Validators.max(100_000_000)]],
      cashIntensive: [false],
      pep: [false],
      adverseMedia: [false],
    }),
    documents: this.fb.nonNullable.group({
      received: this.received,
      accountType: ['checking' as Account['type'], Validators.required],
      currency: ['USD', Validators.required],
      consent: [false, Validators.requiredTrue],
    }),
  });

  constructor(private fb: FormBuilder, private customers: CustomerService, private refData: ReferenceDataService, private router: Router) {}

  ngOnInit(): void {
    const identity = this.form.controls.identity.controls;
    identity.type.valueChanges.pipe(startWith(identity.type.value), takeUntil(this.destroy$)).subscribe(type => this.applyType(type));
    this.form.valueChanges.pipe(startWith(this.form.value), takeUntil(this.destroy$)).subscribe(() => this.recalculate());
  }

  ngOnDestroy(): void {
    this.destroy$.next();
    this.destroy$.complete();
  }

  hasUnsavedChanges(): boolean {
    return this.form.dirty && !this.result;
  }

  get type(): CustomerType {
    return this.form.controls.identity.controls.type.value;
  }

  get requiredDocs(): KycDocument['type'][] {
    return REQUIRED_DOCS[this.type];
  }

  get currentGroup(): AbstractControl {
    return [this.form.controls.identity, this.form.controls.profile, this.form.controls.documents][Math.min(this.step, 2)];
  }

  get missingDocs(): string[] {
    const received = this.received.value;
    return this.requiredDocs.filter(d => !received[d]).map(d => DOC_LABEL[d]);
  }

  get declarations(): string[] {
    const p = this.form.controls.profile.value;
    return [p.pep && 'PEP', p.adverseMedia && 'Adverse media', p.cashIntensive && 'Cash intensive'].filter((x): x is string => !!x);
  }

  err(path: string, code?: string): boolean {
    const c = this.form.get(path);
    if (!c || !(c.touched || c.dirty)) return false;
    return code ? c.hasError(code) : c.invalid;
  }

  next(): void {
    const group = this.currentGroup;
    if (group.pending) {
      // Async validation re-run when a step re-renders does not emit statusChanges, so retry shortly.
      timer(50).pipe(takeUntil(this.destroy$)).subscribe(() => this.next());
      return;
    }
    if (group.invalid) {
      group.markAllAsTouched();
      return;
    }
    this.step = Math.min(this.step + 1, this.steps.length - 1);
    window.scrollTo({ top: 0 });
  }

  back(): void {
    this.step = Math.max(0, this.step - 1);
  }

  goTo(i: number): void {
    // Only allow jumping back, or forward over steps that are already valid.
    const groups = [this.form.controls.identity, this.form.controls.profile, this.form.controls.documents];
    if (i <= this.step || groups.slice(0, i).every(g => g.valid)) this.step = i;
  }

  submit(): void {
    if (this.form.invalid) {
      this.form.markAllAsTouched();
      return;
    }
    const { identity, profile, documents } = this.form.getRawValue();
    const req: OnboardingRequest = {
      ...identity,
      ...profile,
      dob: identity.type === 'individual' ? identity.dob : undefined,
      occupation: identity.type === 'individual' ? profile.occupation : undefined,
      documents: Object.entries(documents.received)
        .filter(([, v]) => v)
        .map(([k]) => k as KycDocument['type']),
      accountType: documents.accountType,
      currency: documents.currency,
    };
    this.submitting = true;
    this.customers.onboard(req).subscribe({
      next: res => {
        this.result = res;
        this.submitting = false;
        this.form.markAsPristine();
      },
      error: () => (this.submitting = false),
    });
  }

  startOver(): void {
    this.result = null;
    this.step = 0;
    this.form.reset();
    this.applyType('individual');
  }

  view(): void {
    if (this.result) this.router.navigate(['/customers', this.result.customer.id]);
  }

  private applyType(type: CustomerType): void {
    const { dob } = this.form.controls.identity.controls;
    const { segment, occupation } = this.form.controls.profile.controls;
    const { accountType } = this.form.controls.documents.controls;
    if (type === 'individual') {
      dob.setValidators([Validators.required, adultValidator(18)]);
      occupation.setValidators([Validators.required]);
      if (segment.value === 'sme' || segment.value === 'corporate') segment.setValue('retail');
      if (accountType.value === 'business') accountType.setValue('checking');
    } else {
      dob.clearValidators();
      dob.setValue('');
      occupation.clearValidators();
      if (segment.value === 'retail' || segment.value === 'private') segment.setValue('sme');
      accountType.setValue('business');
    }
    dob.updateValueAndValidity({ emitEvent: false });
    occupation.updateValueAndValidity({ emitEvent: false });

    const received = this.received;
    Object.keys(received.controls).forEach(k => received.removeControl(k, { emitEvent: false }));
    REQUIRED_DOCS[type].forEach(d => received.addControl(d, this.fb.nonNullable.control(false), { emitEvent: false }));
    received.setValidators((g: AbstractControl) => (Object.values(g.value as Record<string, boolean>).every(Boolean) ? null : { missingDocs: true }));
    received.updateValueAndValidity();
  }

  private recalculate(): void {
    const { identity, profile } = this.form.getRawValue();
    this.risk = calculateRisk({
      type: identity.type,
      segment: profile.segment,
      country: identity.country,
      industry: profile.industry,
      pep: profile.pep,
      sanctionsHit: false,
      adverseMedia: profile.adverseMedia,
      expectedMonthlyVolume: Number(profile.expectedMonthlyVolume) || 0,
      cashIntensive: profile.cashIntensive,
    });
  }
}
