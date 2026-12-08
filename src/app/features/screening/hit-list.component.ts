import { ChangeDetectionStrategy, Component, Input } from '@angular/core';
import { ScreeningHit } from '../../core/models';

/** Ranked list of potential watchlist matches with an expandable record for each. */
@Component({
  selector: 'app-hit-list',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <app-empty-state *ngIf="!hits.length" icon="shield-check" title="No potential matches" message="No watchlist entry scored above the match threshold. The name can be cleared."></app-empty-state>
    <ul class="hits" *ngIf="hits.length">
      <li *ngFor="let h of hits; let i = index" class="hit" [class.is-open]="open === i">
        <button type="button" class="hit__row" (click)="open = open === i ? -1 : i" [attr.aria-expanded]="open === i">
          <span class="hit__score" [ngClass]="'hit__score--' + band(h.score)">{{ h.score }}</span>
          <span class="hit__main">
            <strong>{{ h.entry.name }}</strong>
            <span class="muted small">Matched on “{{ h.matchedOn }}” · {{ h.entry.type | statusLabel }} · {{ h.entry.country | flag }} {{ h.entry.country | countryName }}</span>
          </span>
          <span class="chip chip--sm hit__source" [ngClass]="h.entry.source === 'PEP' ? 'chip--pep' : 'chip--sanction'">{{ h.entry.source }}</span>
          <span class="hit__bar hide-sm"><span [style.width.%]="h.score" [ngClass]="'hit__bar-fill--' + band(h.score)"></span></span>
          <app-icon [name]="open === i ? 'chevron-up' : 'chevron-down'" [size]="16"></app-icon>
        </button>
        <div class="hit__detail" *ngIf="open === i">
          <dl class="dl dl--wide">
            <dt>List entry ID</dt><dd class="mono">{{ h.entry.id }}</dd>
            <dt>Source list</dt><dd>{{ h.entry.source }}</dd>
            <dt>Programme</dt><dd>{{ h.entry.program }}</dd>
            <dt>Aliases</dt><dd>{{ h.entry.aliases.join(' · ') || '—' }}</dd>
            <dt *ngIf="h.entry.dob">Date of birth</dt><dd *ngIf="h.entry.dob">{{ h.entry.dob | date: 'MMM d, y' }}</dd>
            <dt>Listed since</dt><dd>{{ h.entry.addedAt | date: 'MMM d, y' }}</dd>
          </dl>
        </div>
      </li>
    </ul>
  `,
})
export class HitListComponent {
  @Input() hits: ScreeningHit[] = [];
  open = -1;

  band(score: number): 'strong' | 'possible' | 'weak' {
    return score >= 95 ? 'strong' : score >= 90 ? 'possible' : 'weak';
  }
}
