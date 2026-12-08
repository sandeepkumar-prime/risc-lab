import { Component, OnDestroy, OnInit } from '@angular/core';
import { AbstractControl, FormArray, FormBuilder, ValidationErrors, ValidatorFn, Validators } from '@angular/forms';
import { ActivatedRoute } from '@angular/router';
import { EMPTY, Observable, of, Subject } from 'rxjs';
import { catchError, switchMap, takeUntil, tap } from 'rxjs/operators';
import { HasUnsavedChanges } from '../../core/guards/pending-changes.guard';
import { errorMessage } from '../../core/interceptors/error.interceptor';
import { TYPOLOGIES } from '../../core/mock/reference-data';
import { Sar, SarStatus } from '../../core/models';
import { AuthService } from '../../core/services/auth.service';
import { SarService } from '../../core/services/compliance.service';
import { ConfirmService } from '../../core/services/confirm.service';
import { ToastService } from '../../core/services/toast.service';
import { JURISDICTIONS } from './sar-list.component';

export const MIN_NARRATIVE = 200;

const dateRangeValidator: ValidatorFn = (group: AbstractControl): ValidationErrors | null => {
  const start = group.get('activityStart')?.value;
  const end = group.get('activityEnd')?.value;
  return start && end && end < start ? { dateRange: true } : null;
};

const nonEmptyArray: ValidatorFn = (c: AbstractControl): ValidationErrors | null => (Array.isArray(c.value) && c.value.length ? null : { required: true });

const NARRATIVE_PROMPTS = [
  'Who is conducting the suspicious activity?',
  'What instruments or mechanisms were used?',
  'When did the activity take place?',
  'Where did it occur (accounts, branches, countries)?',
  'Why is the activity suspicious compared to the expected profile?',
  'How was the activity conducted (pattern, sequence)?',
];

@Component({
  selector: 'app-sar-editor',
  templateUrl: './sar-editor.component.html',
})
export class SarEditorComponent implements OnInit, OnDestroy, HasUnsavedChanges {
  readonly typologyOptions = TYPOLOGIES;
  readonly jurisdictions = JURISDICTIONS;
  readonly prompts = NARRATIVE_PROMPTS;
  readonly minNarrative = MIN_NARRATIVE;
  readonly flow: SarStatus[] = ['draft', 'in_review', 'approved', 'filed'];
  sar: Sar | null = null;
  error = '';
  busy = false;
  private destroy$ = new Subject<void>();

  form = this.fb.nonNullable.group(
    {
      jurisdiction: ['FinCEN (US)' as Sar['jurisdiction'], Validators.required],
      amount: [0, [Validators.required, Validators.min(0.01)]],
      activityStart: ['', Validators.required],
      activityEnd: ['', Validators.required],
      typologies: [[] as string[], nonEmptyArray],
      subjects: this.fb.array([this.subjectGroup()]),
      narrative: ['', [Validators.required, Validators.minLength(MIN_NARRATIVE), Validators.maxLength(8000)]],
    },
    { validators: dateRangeValidator },
  );

  constructor(
    private route: ActivatedRoute,
    private fb: FormBuilder,
    private sars: SarService,
    private confirm: ConfirmService,
    private toast: ToastService,
    public auth: AuthService,
  ) {}

  ngOnInit(): void {
    this.route.paramMap
      .pipe(
        tap(() => {
          this.sar = null;
          this.error = '';
        }),
        switchMap(p =>
          this.sars.get(p.get('id')!).pipe(
            catchError(err => {
              this.error = errorMessage(err);
              return EMPTY;
            }),
          ),
        ),
        takeUntil(this.destroy$),
      )
      .subscribe(sar => this.load(sar));
  }

  ngOnDestroy(): void {
    this.destroy$.next();
    this.destroy$.complete();
  }

  hasUnsavedChanges(): boolean {
    return this.editable && this.form.dirty;
  }

  get subjects(): FormArray {
    return this.form.controls.subjects;
  }

  get editable(): boolean {
    return !!this.sar && (this.sar.status === 'draft' || this.sar.status === 'rejected') && this.auth.hasRole('investigator', 'compliance_officer', 'admin');
  }

  get isReviewer(): boolean {
    return this.auth.hasRole('compliance_officer', 'admin');
  }

  get isPreparer(): boolean {
    return this.sar?.preparedBy === this.auth.user?.name;
  }

  get narrativeLength(): number {
    return this.form.controls.narrative.value.trim().length;
  }

  get flowIndex(): number {
    if (!this.sar) return 0;
    return this.sar.status === 'rejected' ? 0 : this.flow.indexOf(this.sar.status);
  }

  get checklist(): { label: string; ok: boolean }[] {
    const v = this.form.getRawValue();
    return [
      { label: 'Activity period and amount', ok: this.form.controls.amount.valid && !!v.activityStart && !!v.activityEnd && !this.form.hasError('dateRange') },
      { label: 'At least one typology', ok: v.typologies.length > 0 },
      { label: 'Subject details', ok: this.subjects.valid && this.subjects.length > 0 },
      { label: `Narrative ≥ ${MIN_NARRATIVE} characters`, ok: this.narrativeLength >= MIN_NARRATIVE },
    ];
  }

  hasTypology(t: string): boolean {
    return this.form.controls.typologies.value.includes(t);
  }

  toggleTypology(t: string): void {
    const ctl = this.form.controls.typologies;
    const set = new Set(ctl.value);
    set.has(t) ? set.delete(t) : set.add(t);
    ctl.setValue([...set]);
    ctl.markAsDirty();
    ctl.markAsTouched();
  }

  addSubject(): void {
    this.subjects.push(this.subjectGroup({ name: '', role: 'Associated party' }));
    this.form.markAsDirty();
  }

  removeSubject(i: number): void {
    this.subjects.removeAt(i);
    this.form.markAsDirty();
  }

  err(path: string, code?: string): boolean {
    const c = this.form.get(path);
    if (!c || !c.touched) return false;
    return code ? c.hasError(code) : c.invalid;
  }

  save(): void {
    this.persist().subscribe(() => this.toast.success('Draft saved', this.sar!.id));
  }

  submit(): void {
    this.form.markAllAsTouched();
    if (this.form.invalid) {
      this.toast.error('SAR is incomplete', 'Complete every item in the filing checklist before submitting.');
      return;
    }
    this.persist()
      .pipe(switchMap(sar => this.sars.action(sar.id, 'submit')))
      .subscribe(sar => {
        this.load(sar);
        this.toast.success('Submitted for review', 'A compliance officer must approve it before filing.');
      });
  }

  approve(): void {
    this.confirm
      .ask({ title: `Approve ${this.sar!.id}?`, message: 'You confirm the narrative and supporting evidence meet the filing standard.', confirmLabel: 'Approve', commentLabel: 'Reviewer comment (optional)' })
      .pipe(this.runAction('approve'))
      .subscribe(sar => this.toast.success('SAR approved', `${sar.id} is ready to file.`));
  }

  returnToPreparer(): void {
    this.confirm
      .ask({ title: 'Return to preparer', message: `${this.sar!.preparedBy} will be asked to revise the SAR.`, confirmLabel: 'Return SAR', danger: true, commentLabel: 'What needs to change?', commentRequired: true })
      .pipe(this.runAction('reject'))
      .subscribe(sar => this.toast.info('SAR returned', `${sar.id} sent back to ${sar.preparedBy}.`));
  }

  file(): void {
    this.confirm
      .ask({ title: `File with ${this.sar!.jurisdiction}?`, message: 'The report will be transmitted to the regulator (simulated) and can no longer be edited.', confirmLabel: 'File SAR' })
      .pipe(this.runAction('file'))
      .subscribe(sar => this.toast.success('SAR filed', `Regulator reference ${sar.referenceNo}`));
  }

  private runAction(action: 'approve' | 'reject' | 'file') {
    return (src: Observable<{ confirmed: boolean; comment: string }>) =>
      src.pipe(
        switchMap(r => (r.confirmed ? this.sars.action(this.sar!.id, action, r.comment) : EMPTY)),
        tap(sar => this.load(sar)),
      );
  }

  private persist(): Observable<Sar> {
    if (!this.sar) return EMPTY;
    if (!this.form.dirty) return of(this.sar);
    const v = this.form.getRawValue();
    this.busy = true;
    const next: Sar = {
      ...this.sar,
      ...v,
      amount: Number(v.amount),
      activityStart: new Date(v.activityStart).toISOString(),
      activityEnd: new Date(v.activityEnd).toISOString(),
    };
    return this.sars.save(next).pipe(
      tap(sar => {
        this.busy = false;
        this.sar = sar;
        this.form.markAsPristine();
      }),
      catchError(() => {
        this.busy = false;
        return EMPTY;
      }),
    );
  }

  private load(sar: Sar): void {
    this.sar = sar;
    this.subjects.clear();
    sar.subjects.forEach(s => this.subjects.push(this.subjectGroup(s)));
    this.form.reset({
      jurisdiction: sar.jurisdiction,
      amount: sar.amount,
      activityStart: sar.activityStart.slice(0, 10),
      activityEnd: sar.activityEnd.slice(0, 10),
      typologies: [...sar.typologies],
      narrative: sar.narrative,
    });
    this.editable ? this.form.enable({ emitEvent: false }) : this.form.disable({ emitEvent: false });
  }

  private subjectGroup(s: Partial<Sar['subjects'][number]> = {}) {
    return this.fb.nonNullable.group({
      name: [s.name ?? '', [Validators.required, Validators.minLength(2)]],
      role: [s.role ?? 'Primary subject', Validators.required],
      idNumber: [s.idNumber ?? ''],
    });
  }
}
