import { Component, OnInit } from '@angular/core';
import { Rule } from '../../core/models';
import { AuthService } from '../../core/services/auth.service';
import { RuleService } from '../../core/services/compliance.service';
import { ConfirmService } from '../../core/services/confirm.service';
import { ToastService } from '../../core/services/toast.service';
import { errorMessage } from '../../core/interceptors/error.interceptor';

@Component({
  selector: 'app-rule-list',
  template: `
    <app-page-header title="Detection rules" subtitle="Transaction-monitoring scenarios. Tune thresholds, backtest the impact, and keep a versioned audit trail."></app-page-header>

    <div class="grid grid--stats" *ngIf="rules">
      <app-stat-card label="Active rules" [value]="enabledCount + ' / ' + rules.length" icon="sliders" tone="blue"></app-stat-card>
      <app-stat-card label="Alerts (30 days)" [value]="totalAlerts" icon="bell" tone="amber"></app-stat-card>
      <app-stat-card label="Avg. false-positive rate" [value]="avgFp + '%'" hint="Closed as false positive" icon="activity" [tone]="avgFp > 60 ? 'red' : 'green'"></app-stat-card>
      <app-stat-card label="Noisiest rule" [value]="noisiest?.code ?? '–'" [hint]="noisiest ? noisiest.falsePositiveRate + '% false positives' : ''" icon="alert" tone="violet"></app-stat-card>
    </div>

    <section class="card card--flush mt">
      <app-error-state *ngIf="error" [message]="error" (retry)="load()"></app-error-state>
      <app-skeleton *ngIf="!rules && !error" [rows]="8" class="pad"></app-skeleton>
      <div class="table-wrap" *ngIf="rules">
        <table class="table">
          <thead>
            <tr><th>Rule</th><th class="hide-md">Scenario</th><th>Severity</th><th class="num">Alerts 30d</th><th class="hide-sm">False positives</th><th class="hide-md">Version</th><th>Enabled</th></tr>
          </thead>
          <tbody>
            <tr *ngFor="let r of rules" [class.is-muted]="!r.enabled">
              <td><a class="link-strong" [routerLink]="r.id">{{ r.code }} · {{ r.name }}</a><div class="muted small truncate rule-desc">{{ r.description }}</div></td>
              <td class="hide-md"><app-badge [value]="r.category" kind="scenario" [dot]="false"></app-badge></td>
              <td><app-badge [value]="r.severity"></app-badge></td>
              <td class="num">{{ r.alertsLast30 }}</td>
              <td class="hide-sm">
                <div class="factor-bar"><div class="bar-list__track"><div class="bar-list__fill" [style.width.%]="r.falsePositiveRate" [style.background]="r.falsePositiveRate > 70 ? '#ef4444' : r.falsePositiveRate > 45 ? '#f59e0b' : '#10b981'"></div></div><span>{{ r.falsePositiveRate }}%</span></div>
              </td>
              <td class="hide-md">v{{ r.version }}<div class="muted small">{{ r.updatedAt | relativeTime }} · {{ r.updatedBy }}</div></td>
              <td>
                <label class="switch" [class.is-disabled]="!canEdit" [title]="canEdit ? '' : 'Only compliance officers and admins can change rules'">
                  <input type="checkbox" [checked]="r.enabled" [disabled]="!canEdit || busyId === r.id" (change)="toggle(r, $event)" [attr.aria-label]="'Enable ' + r.code" />
                  <span class="switch__track"></span>
                </label>
              </td>
            </tr>
          </tbody>
        </table>
      </div>
    </section>
  `,
})
export class RuleListComponent implements OnInit {
  rules: Rule[] | null = null;
  error = '';
  busyId = '';

  constructor(private ruleService: RuleService, private auth: AuthService, private confirm: ConfirmService, private toast: ToastService) {}

  ngOnInit(): void {
    this.load();
  }

  get canEdit(): boolean {
    return this.auth.hasRole('compliance_officer', 'admin');
  }

  get enabledCount(): number {
    return this.rules?.filter(r => r.enabled).length ?? 0;
  }

  get totalAlerts(): number {
    return this.rules?.reduce((s, r) => s + r.alertsLast30, 0) ?? 0;
  }

  get avgFp(): number {
    const active = this.rules?.filter(r => r.alertsLast30) ?? [];
    return active.length ? Math.round(active.reduce((s, r) => s + r.falsePositiveRate, 0) / active.length) : 0;
  }

  get noisiest(): Rule | undefined {
    return this.rules?.filter(r => r.alertsLast30).sort((a, b) => b.falsePositiveRate - a.falsePositiveRate)[0];
  }

  load(): void {
    this.error = '';
    this.ruleService.list().subscribe({ next: r => (this.rules = r), error: err => (this.error = errorMessage(err)) });
  }

  toggle(rule: Rule, ev: Event): void {
    const input = ev.target as HTMLInputElement;
    const enabled = input.checked;
    const apply = () => {
      this.busyId = rule.id;
      this.ruleService.save(rule.id, { enabled }).subscribe({
        next: saved => {
          this.rules = this.rules!.map(r => (r.id === saved.id ? saved : r));
          this.busyId = '';
          this.toast.success(enabled ? 'Rule enabled' : 'Rule disabled', `${saved.code} saved as v${saved.version}`);
        },
        error: () => {
          input.checked = !enabled;
          this.busyId = '';
        },
      });
    };
    if (enabled) return apply();
    this.confirm
      .ask({ title: `Disable ${rule.code}?`, message: 'Transactions will no longer be monitored for this scenario. Regulators expect documented justification for coverage gaps.', confirmLabel: 'Disable rule', danger: true })
      .subscribe(r => (r.confirmed ? apply() : (input.checked = true)));
  }
}
