import { Component, OnInit } from '@angular/core';
import { ActivatedRoute, Router } from '@angular/router';
import { Observable, of } from 'rxjs';
import { catchError, map, switchMap } from 'rxjs/operators';
import { errorMessage } from '../../core/interceptors/error.interceptor';
import { AlertDetail, Case, User } from '../../core/models';
import { AlertService } from '../../core/services/alert.service';
import { AuthService } from '../../core/services/auth.service';
import { CaseService } from '../../core/services/case.service';
import { ReferenceDataService } from '../../core/services/reference-data.service';
import { ToastService } from '../../core/services/toast.service';

const FP_REASONS = [
  'Activity consistent with customer profile',
  'Documented business rationale provided',
  'Known counterparty / internal transfer',
  'Duplicate of previously reviewed alert',
  'Data quality issue',
];
const TP_REASONS = ['Confirmed suspicious; reported via existing case', 'Customer exited per policy', 'Referred to fraud team'];

@Component({
  selector: 'app-alert-detail',
  templateUrl: './alert-detail.component.html',
})
export class AlertDetailComponent implements OnInit {
  alert: AlertDetail | null = null;
  loading = true;
  error = '';
  tab = 'overview';
  busy = false;
  noteBusy = false;

  users$: Observable<User[]> = this.refData.users$.pipe(map(u => u.filter(x => x.active && x.role !== 'admin')));
  customerCases: Case[] = [];

  closeOpen = false;
  closeKind: 'closed_fp' | 'closed_tp' = 'closed_fp';
  closeReason = '';
  closeComment = '';

  escalateOpen = false;
  escalateMode: 'new' | 'existing' = 'new';
  escalateCaseId = '';
  escalateTitle = '';
  escalateSummary = '';
  escalateAssignee = '';

  constructor(
    private route: ActivatedRoute,
    private router: Router,
    private alerts: AlertService,
    private cases: CaseService,
    private refData: ReferenceDataService,
    private toast: ToastService,
    public auth: AuthService,
  ) {}

  ngOnInit(): void {
    this.route.paramMap.pipe(switchMap(p => this.fetch(p.get('id')!))).subscribe();
  }

  get isOpen(): boolean {
    return !!this.alert && (this.alert.status === 'new' || this.alert.status === 'in_review');
  }

  get reasons(): string[] {
    return this.closeKind === 'closed_fp' ? FP_REASONS : TP_REASONS;
  }

  get tabs() {
    const a = this.alert;
    return [
      { id: 'overview', label: 'Overview' },
      { id: 'transactions', label: 'Transactions', count: a?.transactions.length },
      { id: 'notes', label: 'Notes', count: a?.notes.length },
      { id: 'timeline', label: 'History', count: a?.timeline.length },
    ];
  }

  get totals() {
    const tx = this.alert?.transactions ?? [];
    return {
      inflow: tx.filter(t => t.direction === 'in').reduce((s, t) => s + t.amount, 0),
      outflow: tx.filter(t => t.direction === 'out').reduce((s, t) => s + t.amount, 0),
      countries: [...new Set(tx.map(t => t.counterpartyCountry))],
    };
  }

  reload(): void {
    if (this.alert) this.fetch(this.alert.id).subscribe();
  }

  assignToMe(): void {
    this.assign(this.auth.user!.id);
  }

  assign(userId: string | null): void {
    if (!this.alert) return;
    this.busy = true;
    this.alerts.assign(this.alert.id, userId).subscribe({
      next: () => {
        this.toast.success('Assignment updated');
        this.reload();
      },
      error: () => (this.busy = false),
    });
  }

  openClose(kind: 'closed_fp' | 'closed_tp'): void {
    this.closeKind = kind;
    this.closeReason = this.reasons[0];
    this.closeComment = '';
    this.closeOpen = true;
  }

  confirmClose(): void {
    if (!this.alert) return;
    const disposition = this.closeComment.trim() ? `${this.closeReason} – ${this.closeComment.trim()}` : this.closeReason;
    this.busy = true;
    this.alerts.setStatus(this.alert.id, this.closeKind, disposition).subscribe({
      next: () => {
        this.closeOpen = false;
        this.toast.success('Alert closed', disposition);
        this.reload();
      },
      error: () => (this.busy = false),
    });
  }

  openEscalate(): void {
    if (!this.alert) return;
    this.escalateMode = this.customerCases.length ? 'existing' : 'new';
    this.escalateCaseId = this.customerCases[0]?.id ?? '';
    this.escalateTitle = `${this.alert.customerName} – ${this.alert.ruleName}`;
    this.escalateSummary = `${this.alert.ruleName} triggered on ${this.alert.transactions.length} transaction(s) totalling $${Math.round(this.alert.amount).toLocaleString('en-US')}.`;
    this.escalateAssignee = '';
    this.escalateOpen = true;
  }

  confirmEscalate(): void {
    if (!this.alert) return;
    this.busy = true;
    const payload =
      this.escalateMode === 'existing'
        ? { caseId: this.escalateCaseId }
        : { title: this.escalateTitle, summary: this.escalateSummary, assigneeId: this.escalateAssignee || undefined };
    this.alerts.escalate(this.alert.id, payload).subscribe({
      next: c => {
        this.escalateOpen = false;
        this.toast.success('Alert escalated', `Linked to case ${c.id}`);
        this.router.navigate(['/cases', c.id]);
      },
      error: () => (this.busy = false),
    });
  }

  addNote(text: string): void {
    if (!this.alert) return;
    this.noteBusy = true;
    this.alerts.addNote(this.alert.id, text).subscribe({
      next: n => {
        this.alert!.notes.push(n);
        this.noteBusy = false;
      },
      error: () => (this.noteBusy = false),
    });
  }

  private fetch(id: string): Observable<unknown> {
    this.loading = !this.alert || this.alert.id !== id;
    this.error = '';
    return this.alerts.get(id).pipe(
      switchMap(alert => {
        this.alert = alert;
        this.loading = false;
        this.busy = false;
        return this.cases.list({ customerId: alert.customerId, status: 'active', pageSize: 50 }).pipe(
          map(r => (this.customerCases = r.items)),
          catchError(() => of(null)),
        );
      }),
      catchError(err => {
        this.error = errorMessage(err);
        this.loading = false;
        return of(null);
      }),
    );
  }
}
