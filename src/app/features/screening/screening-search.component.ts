import { Component, OnInit } from '@angular/core';
import { NgForm } from '@angular/forms';
import { ActivatedRoute } from '@angular/router';
import { of } from 'rxjs';
import { catchError, map, switchMap } from 'rxjs/operators';
import { errorMessage } from '../../core/interceptors/error.interceptor';
import { ScreeningRequest, ScreeningRun, WatchlistSource } from '../../core/models';
import { ScreeningService } from '../../core/services/compliance.service';
import { ConfirmService } from '../../core/services/confirm.service';
import { ReferenceDataService } from '../../core/services/reference-data.service';
import { ToastService } from '../../core/services/toast.service';

const ALL_SOURCES: WatchlistSource[] = ['OFAC SDN', 'UN Consolidated', 'EU Sanctions', 'UK HMT', 'PEP'];

/** Template-driven form on purpose: the app mixes both Angular form styles, as real codebases do. */
@Component({
  selector: 'app-screening-search',
  templateUrl: './screening-search.component.html',
})
export class ScreeningSearchComponent implements OnInit {
  readonly sources = ALL_SOURCES;
  readonly countries$ = this.refData.countries$;
  examples: string[] = [];

  model: ScreeningRequest = { name: '', country: '', type: '', threshold: 85, sources: [...ALL_SOURCES] };
  run: ScreeningRun | null = null;
  running = false;
  deciding = false;
  error = '';
  recent: ScreeningRun[] = [];

  constructor(private route: ActivatedRoute, private screening: ScreeningService, private refData: ReferenceDataService, private confirm: ConfirmService, private toast: ToastService) {}

  ngOnInit(): void {
    const p = this.route.snapshot.queryParamMap;
    if (p.get('name')) {
      this.model.name = p.get('name')!;
      this.model.country = p.get('country') ?? '';
      this.screen();
    }
    this.loadRecent();
    this.screening.watchlist({ pageSize: 40, sort: 'id', dir: 'asc' }).subscribe(r => {
      const people = r.items.filter(e => e.type === 'individual');
      const entity = r.items.find(e => e.type === 'entity');
      const [a, b, c] = people;
      // Deliberately imperfect variants to demonstrate fuzzy matching.
      this.examples = [
        a && a.name.split(' ').reverse().join(' '),
        b && b.name.replace(/(\w)(\w)(\w*)$/, '$1$3'),
        c && c.name.normalize('NFD').toUpperCase(),
        entity?.name,
      ].filter((x): x is string => !!x);
    });
  }

  toggleSource(s: WatchlistSource): void {
    this.model.sources = this.model.sources.includes(s) ? this.model.sources.filter(x => x !== s) : [...this.model.sources, s];
  }

  useExample(name: string): void {
    this.model.name = name;
    this.screen();
  }

  screen(form?: NgForm): void {
    if (form?.invalid || this.model.name.trim().length < 2 || !this.model.sources.length) {
      form?.control.markAllAsTouched();
      return;
    }
    this.running = true;
    this.error = '';
    this.screening.search({ ...this.model, name: this.model.name.trim() }).subscribe({
      next: run => {
        this.run = run;
        this.running = false;
        this.loadRecent();
      },
      error: err => {
        this.error = errorMessage(err);
        this.running = false;
      },
    });
  }

  decide(decision: ScreeningRun['decision']): void {
    if (!this.run) return;
    const run = this.run;
    const labels: Record<string, string> = { cleared: 'Clear as no match', true_match: 'Confirm true match', escalated: 'Escalate for review' };
    this.confirm
      .ask({
        title: labels[decision],
        message:
          decision === 'cleared'
            ? `Record that “${run.query}” is not the listed party. Your rationale is kept in the audit trail.`
            : `Record “${run.query}” as ${decision === 'true_match' ? 'a confirmed match. Related accounts should be frozen per sanctions policy.' : 'requiring compliance officer review.'}`,
        confirmLabel: labels[decision],
        commentLabel: 'Rationale',
        commentRequired: decision !== 'escalated',
        danger: decision === 'true_match',
      })
      .pipe(
        switchMap(r => {
          if (!r.confirmed) return of(null);
          this.deciding = true;
          return this.screening.decide(run.id, decision, r.comment).pipe(catchError(() => of(null)));
        }),
      )
      .subscribe(updated => {
        this.deciding = false;
        if (!updated) return;
        this.run = { ...run, decision: updated.decision };
        this.toast.success('Decision recorded', `${run.id}: ${updated.decision.replace('_', ' ')}`);
        this.loadRecent();
      });
  }

  reset(form: NgForm): void {
    form.resetForm({ name: '', country: '', type: '', threshold: 85 });
    this.model.sources = [...ALL_SOURCES];
    this.run = null;
    this.error = '';
  }

  private loadRecent(): void {
    this.screening
      .history({ pageSize: 6 })
      .pipe(
        map(r => r.items),
        catchError(() => of([])),
      )
      .subscribe(items => (this.recent = items));
  }
}
