import { Component, OnInit } from '@angular/core';
import { ActivatedRoute, Router } from '@angular/router';
import { Observable, of } from 'rxjs';
import { catchError, map, switchMap, tap } from 'rxjs/operators';
import { errorMessage } from '../../core/interceptors/error.interceptor';
import { CaseDetail, CaseDocument, CaseStatus, RiskLevel, Sar, User } from '../../core/models';
import { AuthService } from '../../core/services/auth.service';
import { CaseService } from '../../core/services/case.service';
import { SarService } from '../../core/services/compliance.service';
import { ConfirmService } from '../../core/services/confirm.service';
import { ReferenceDataService } from '../../core/services/reference-data.service';
import { ToastService } from '../../core/services/toast.service';
import { CASE_TRANSITIONS, CaseTransition, canTransition } from '../../core/utils/workflow';

const MAX_UPLOAD = 10 * 1024 * 1024;

@Component({
  selector: 'app-case-detail',
  templateUrl: './case-detail.component.html',
})
export class CaseDetailComponent implements OnInit {
  data: CaseDetail | null = null;
  sar: Sar | null = null;
  loading = true;
  error = '';
  busy = false;
  noteBusy = false;
  tab = 'overview';
  editingSummary = false;
  summaryDraft = '';
  dragOver = false;
  readonly investigators$: Observable<User[]> = this.refData.users$.pipe(map(u => u.filter(x => x.active && x.role !== 'analyst' && x.role !== 'admin')));

  constructor(
    private route: ActivatedRoute,
    private router: Router,
    private cases: CaseService,
    private sars: SarService,
    private refData: ReferenceDataService,
    private confirm: ConfirmService,
    private toast: ToastService,
    public auth: AuthService,
  ) {}

  ngOnInit(): void {
    this.route.paramMap.pipe(switchMap(p => this.fetch(p.get('id')!))).subscribe();
  }

  get transitions(): (CaseTransition & { allowed: boolean })[] {
    if (!this.data || !this.auth.user) return [];
    return CASE_TRANSITIONS[this.data.status].map(t => ({ ...t, allowed: canTransition(t, this.auth.user!.role) }));
  }

  get isActive(): boolean {
    return !!this.data && this.data.status !== 'closed';
  }

  get reached(): CaseStatus {
    const order: CaseStatus[] = ['open', 'investigating', 'pending_review', 'escalated', 'sar_filed'];
    const msgs = (this.data?.timeline ?? []).map(e => e.message.toLowerCase());
    let best = 0;
    order.forEach((s, i) => msgs.some(m => m.includes(s.replace('_', ' '))) && (best = Math.max(best, i)));
    return order[best];
  }

  get tabs() {
    const d = this.data;
    return [
      { id: 'overview', label: 'Overview' },
      { id: 'transactions', label: 'Transactions', count: d?.transactions.length },
      { id: 'notes', label: 'Notes', count: d?.notes.length },
      { id: 'documents', label: 'Evidence', count: d?.documents.length },
      { id: 'timeline', label: 'Timeline', count: d?.timeline.length },
    ];
  }

  get counterparties(): { name: string; country: string; count: number; amount: number }[] {
    const map = new Map<string, { name: string; country: string; count: number; amount: number }>();
    (this.data?.transactions ?? []).forEach(t => {
      const key = `${t.counterparty}|${t.counterpartyCountry}`;
      const e = map.get(key) ?? { name: t.counterparty, country: t.counterpartyCountry, count: 0, amount: 0 };
      e.count++;
      e.amount += t.amount;
      map.set(key, e);
    });
    return [...map.values()].sort((a, b) => b.amount - a.amount);
  }

  reload(): void {
    if (this.data) this.fetch(this.data.id).subscribe();
  }

  runTransition(t: CaseTransition): void {
    if (!this.data) return;
    const id = this.data.id;
    this.confirm
      .ask({
        title: t.label,
        message: `Move ${id} to “${t.to.replace('_', ' ')}”. This is recorded in the case timeline and audit trail.`,
        confirmLabel: t.label,
        commentLabel: t.requiresComment ? 'Comment' : 'Comment (optional)',
        commentRequired: t.requiresComment,
        danger: t.to === 'closed',
      })
      .pipe(
        switchMap(r => (r.confirmed ? this.cases.transition(id, t.to, r.comment) : of(null))),
        catchError(() => of(null)),
      )
      .subscribe(res => {
        if (res) {
          this.toast.success('Case updated', `${id} is now ${res.status.replace('_', ' ')}.`);
          this.reload();
        }
      });
  }

  assign(assigneeId: string): void {
    if (!this.data) return;
    this.cases.update(this.data.id, { assigneeId: assigneeId || null }).subscribe(() => {
      this.toast.success('Investigator updated');
      this.reload();
    });
  }

  setPriority(priority: RiskLevel): void {
    if (!this.data) return;
    this.cases.update(this.data.id, { priority }).subscribe(() => this.reload());
  }

  startEditSummary(): void {
    this.summaryDraft = this.data?.summary ?? '';
    this.editingSummary = true;
  }

  saveSummary(): void {
    if (!this.data) return;
    this.cases.update(this.data.id, { summary: this.summaryDraft }).subscribe(c => {
      this.data!.summary = c.summary;
      this.editingSummary = false;
      this.toast.success('Summary saved');
    });
  }

  addNote(text: string): void {
    if (!this.data) return;
    this.noteBusy = true;
    this.cases.addNote(this.data.id, text).subscribe({
      next: n => {
        this.data!.notes.push(n);
        this.noteBusy = false;
      },
      error: () => (this.noteBusy = false),
    });
  }

  onFiles(files: FileList | null): void {
    this.dragOver = false;
    if (!files || !this.data) return;
    Array.from(files).forEach(f => {
      if (f.size > MAX_UPLOAD) {
        this.toast.error('File too large', `${f.name} exceeds the 10 MB limit.`);
        return;
      }
      // Only metadata is sent: the mock backend does not store file contents.
      this.cases.uploadDocument(this.data!.id, { name: f.name, size: f.size }).subscribe(doc => {
        this.data!.documents.push(doc);
        this.toast.success('Evidence uploaded', doc.name);
      });
    });
  }

  removeDocument(doc: CaseDocument): void {
    if (!this.data) return;
    const id = this.data.id;
    this.confirm
      .ask({ title: 'Remove evidence?', message: `${doc.name} will be removed from ${id}.`, confirmLabel: 'Remove', danger: true })
      .pipe(switchMap(r => (r.confirmed ? this.cases.deleteDocument(id, doc.id).pipe(map(() => true)) : of(false))))
      .subscribe(done => {
        if (done) this.data!.documents = this.data!.documents.filter(d => d.id !== doc.id);
      });
  }

  draftSar(): void {
    if (!this.data) return;
    this.busy = true;
    this.sars.createFromCase(this.data.id).subscribe({
      next: sar => {
        this.toast.success('SAR draft created', sar.id);
        this.router.navigate(['/sar', sar.id]);
      },
      error: () => (this.busy = false),
    });
  }

  private fetch(id: string): Observable<unknown> {
    this.loading = !this.data || this.data.id !== id;
    this.error = '';
    return this.cases.get(id).pipe(
      tap(d => {
        this.data = d;
        this.loading = false;
        this.busy = false;
      }),
      switchMap(d => (d.sarId ? this.sars.get(d.sarId).pipe(catchError(() => of(null))) : of(null))),
      tap(sar => (this.sar = sar)),
      catchError(err => {
        this.error = errorMessage(err);
        this.loading = false;
        return of(null);
      }),
    );
  }
}
