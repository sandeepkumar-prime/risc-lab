import { Component, OnDestroy, OnInit } from '@angular/core';
import { FormArray, FormBuilder, FormControl, Validators } from '@angular/forms';
import { ActivatedRoute } from '@angular/router';
import { EMPTY, forkJoin, Subject } from 'rxjs';
import { catchError, switchMap, takeUntil, tap } from 'rxjs/operators';
import { HasUnsavedChanges } from '../../core/guards/pending-changes.guard';
import { errorMessage } from '../../core/interceptors/error.interceptor';
import { BacktestResult, RiskLevel, Rule, RuleParam } from '../../core/models';
import { AuthService } from '../../core/services/auth.service';
import { RuleService } from '../../core/services/compliance.service';
import { ToastService } from '../../core/services/toast.service';

@Component({
  selector: 'app-rule-editor',
  templateUrl: './rule-editor.component.html',
})
export class RuleEditorComponent implements OnInit, OnDestroy, HasUnsavedChanges {
  rule: Rule | null = null;
  error = '';
  saving = false;
  backtesting = false;
  backtest: { current: BacktestResult; proposed: BacktestResult } | null = null;
  readonly lookbacks = [30, 60, 90, 180];
  lookback = 90;
  private destroy$ = new Subject<void>();

  form = this.fb.nonNullable.group({
    severity: ['medium' as RiskLevel, Validators.required],
    description: ['', [Validators.required, Validators.maxLength(400)]],
    params: this.fb.array<FormControl<number>>([]),
  });

  constructor(private route: ActivatedRoute, private fb: FormBuilder, private rules: RuleService, private toast: ToastService, private auth: AuthService) {}

  ngOnInit(): void {
    this.route.paramMap
      .pipe(
        switchMap(p =>
          this.rules.get(p.get('id')!).pipe(
            catchError(err => {
              this.error = errorMessage(err);
              return EMPTY;
            }),
          ),
        ),
        takeUntil(this.destroy$),
      )
      .subscribe(rule => this.load(rule));
  }

  ngOnDestroy(): void {
    this.destroy$.next();
    this.destroy$.complete();
  }

  hasUnsavedChanges(): boolean {
    return this.form.dirty;
  }

  get canEdit(): boolean {
    return this.auth.hasRole('compliance_officer', 'admin');
  }

  get paramControls(): FormArray<FormControl<number>> {
    return this.form.controls.params;
  }

  get proposedParams(): RuleParam[] {
    return this.rule!.params.map((p, i) => ({ ...p, value: Number(this.paramControls.at(i).value) }));
  }

  changed(i: number): boolean {
    return Number(this.paramControls.at(i).value) !== this.rule!.params[i].value;
  }

  delta(a: number, b: number): string {
    const d = b - a;
    return d === 0 ? '±0' : d > 0 ? `+${d}` : `${d}`;
  }

  reset(): void {
    if (!this.rule) return;
    this.backtest = null;
    this.form.reset({ severity: this.rule.severity, description: this.rule.description, params: this.rule.params.map(p => p.value) });
  }

  runBacktest(): void {
    if (!this.rule || this.paramControls.invalid) return;
    this.backtesting = true;
    forkJoin({
      current: this.rules.backtest(this.rule.id, this.rule.params, this.lookback),
      proposed: this.rules.backtest(this.rule.id, this.proposedParams, this.lookback),
    }).subscribe({
      next: r => {
        this.backtest = r;
        this.backtesting = false;
      },
      error: err => {
        this.backtesting = false;
        this.toast.error('Backtest failed', errorMessage(err));
      },
    });
  }

  save(): void {
    if (!this.rule || this.form.invalid) {
      this.form.markAllAsTouched();
      return;
    }
    const v = this.form.getRawValue();
    this.saving = true;
    this.rules
      .save(this.rule.id, { severity: v.severity, description: v.description, params: this.proposedParams })
      .pipe(tap(() => (this.saving = false)))
      .subscribe({
        next: rule => {
          this.load(rule);
          this.toast.success('Rule published', `${rule.code} is now v${rule.version}`);
        },
        error: () => (this.saving = false),
      });
  }

  private load(rule: Rule): void {
    this.rule = rule;
    this.backtest = null;
    this.paramControls.clear();
    rule.params.forEach(p => this.paramControls.push(this.fb.nonNullable.control(p.value, [Validators.required, Validators.min(p.min), Validators.max(p.max)])));
    this.form.reset({ severity: rule.severity, description: rule.description });
    this.canEdit ? this.form.enable() : this.form.disable();
  }
}
