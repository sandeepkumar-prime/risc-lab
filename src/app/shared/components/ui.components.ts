import { ChangeDetectionStrategy, Component, EventEmitter, HostBinding, HostListener, Input, OnChanges, Output } from '@angular/core';
import { Note, TimelineEvent } from '../../core/models';
import { fade } from '../animations';

@Component({
  selector: 'app-page-header',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <nav class="breadcrumbs" *ngIf="crumbs.length" aria-label="Breadcrumb">
      <ng-container *ngFor="let c of crumbs; let last = last">
        <a *ngIf="c.link; else plain" [routerLink]="c.link">{{ c.label }}</a>
        <ng-template #plain><span>{{ c.label }}</span></ng-template>
        <app-icon *ngIf="!last" name="chevron-right" [size]="14"></app-icon>
      </ng-container>
    </nav>
    <div class="page-header">
      <div class="page-header__text">
        <h1>{{ title }} <ng-content select="[header-badge]"></ng-content></h1>
        <p *ngIf="subtitle">{{ subtitle }}</p>
      </div>
      <div class="page-header__actions"><ng-content></ng-content></div>
    </div>
  `,
})
export class PageHeaderComponent {
  @Input() title = '';
  @Input() subtitle = '';
  @Input() crumbs: { label: string; link?: string }[] = [];
}

@Component({
  selector: 'app-stat-card',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <a class="stat-card" [class]="'stat-card stat-card--' + tone" [routerLink]="link" [queryParams]="queryParams">
      <div class="stat-card__icon"><app-icon [name]="icon" [size]="20"></app-icon></div>
      <div class="stat-card__body">
        <span class="stat-card__label">{{ label }}</span>
        <strong class="stat-card__value">{{ value }}</strong>
        <span class="stat-card__hint" *ngIf="hint">{{ hint }}</span>
      </div>
    </a>
  `,
})
export class StatCardComponent {
  @Input() label = '';
  @Input() value: string | number | null = '';
  @Input() hint = '';
  @Input() icon = 'activity';
  @Input() tone: 'blue' | 'red' | 'amber' | 'green' | 'violet' | 'slate' = 'blue';
  @Input() link: string | any[] | null = null;
  @Input() queryParams: Record<string, string> | null = null;
}

const TONES: Record<string, string> = {
  new: 'info',
  in_review: 'warning',
  escalated: 'violet',
  closed_fp: 'neutral',
  closed_tp: 'danger',
  open: 'info',
  investigating: 'warning',
  pending_review: 'violet',
  sar_filed: 'danger',
  closed: 'neutral',
  draft: 'neutral',
  approved: 'success',
  filed: 'success',
  rejected: 'danger',
  low: 'success',
  medium: 'warning',
  high: 'orange',
  critical: 'danger',
  verified: 'success',
  pending: 'warning',
  expired: 'danger',
  cleared: 'success',
  true_match: 'danger',
  active: 'success',
  dormant: 'neutral',
  frozen: 'danger',
  inactive: 'neutral',
};

@Component({
  selector: 'app-badge',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `<span class="badge" [ngClass]="'badge--' + tone"><span class="badge__dot" *ngIf="dot"></span>{{ label || (value | statusLabel: kind) }}</span>`,
})
export class BadgeComponent {
  @Input() value: string | null | undefined = '';
  @Input() kind: 'alert' | 'case' | 'sar' | 'role' | 'scenario' | 'plain' = 'plain';
  @Input() label = '';
  @Input() dot = true;
  @Input() toneOverride = '';

  get tone(): string {
    return this.toneOverride || TONES[this.value ?? ''] || 'neutral';
  }
}

@Component({
  selector: 'app-risk-score',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="risk-gauge" [style.width.px]="size" [style.height.px]="size" [attr.title]="'Risk score ' + score">
      <svg [attr.viewBox]="'0 0 36 36'">
        <circle cx="18" cy="18" r="15.9" class="risk-gauge__track"></circle>
        <circle cx="18" cy="18" r="15.9" class="risk-gauge__bar" [ngClass]="'risk-gauge__bar--' + level" [attr.stroke-dasharray]="score + ' 100'"></circle>
      </svg>
      <span class="risk-gauge__value" [style.font-size.px]="size / 3.2">{{ score }}</span>
    </div>
  `,
})
export class RiskScoreComponent {
  @Input() score = 0;
  @Input() level = 'low';
  @Input() size = 44;
}

@Component({
  selector: 'app-avatar',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `<span class="avatar" [style.background]="color" [style.width.px]="size" [style.height.px]="size" [style.font-size.px]="size * 0.4" [attr.title]="name">{{ name | initials }}</span>`,
})
export class AvatarComponent {
  @Input() name: string | null | undefined = '';
  @Input() size = 28;

  get color(): string {
    const palette = ['#4f46e5', '#0891b2', '#059669', '#d97706', '#db2777', '#7c3aed', '#2563eb', '#dc2626'];
    const hash = (this.name ?? '').split('').reduce((h, c) => h + c.charCodeAt(0), 0);
    return palette[hash % palette.length];
  }
}

@Component({
  selector: 'app-pagination',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="pagination" *ngIf="total > 0">
      <span class="pagination__summary">{{ start }}–{{ end }} of {{ total | number }}</span>
      <div class="pagination__controls">
        <select class="input input--sm" [ngModel]="pageSize" (ngModelChange)="pageSizeChange.emit(+$event)" aria-label="Rows per page">
          <option *ngFor="let s of sizes" [value]="s">{{ s }} / page</option>
        </select>
        <button class="btn btn--ghost btn--icon" [disabled]="page <= 1" (click)="pageChange.emit(page - 1)" aria-label="Previous page">
          <app-icon name="chevron-left"></app-icon>
        </button>
        <span class="pagination__page">Page {{ page }} / {{ pages }}</span>
        <button class="btn btn--ghost btn--icon" [disabled]="page >= pages" (click)="pageChange.emit(page + 1)" aria-label="Next page">
          <app-icon name="chevron-right"></app-icon>
        </button>
      </div>
    </div>
  `,
})
export class PaginationComponent {
  @Input() page = 1;
  @Input() pageSize = 20;
  @Input() total = 0;
  @Input() sizes = [10, 20, 50, 100];
  @Output() pageChange = new EventEmitter<number>();
  @Output() pageSizeChange = new EventEmitter<number>();

  get pages(): number {
    return Math.max(1, Math.ceil(this.total / this.pageSize));
  }
  get start(): number {
    return (this.page - 1) * this.pageSize + 1;
  }
  get end(): number {
    return Math.min(this.total, this.page * this.pageSize);
  }
}

export interface SortState {
  sort: string;
  dir: 'asc' | 'desc';
}

@Component({
  selector: 'th[appSort]',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <button type="button" class="sort-header" (click)="toggle()">
      <ng-content></ng-content>
      <app-icon [name]="active && state.dir === 'asc' ? 'chevron-up' : 'chevron-down'" [size]="14" [class.sort-header__icon--idle]="!active"></app-icon>
    </button>
  `,
})
export class SortHeaderComponent {
  @Input('appSort') key = '';
  @Input() state: SortState = { sort: '', dir: 'desc' };
  @Output() sortChange = new EventEmitter<SortState>();

  @HostBinding('attr.aria-sort') get ariaSort(): string {
    return this.active ? (this.state.dir === 'asc' ? 'ascending' : 'descending') : 'none';
  }

  get active(): boolean {
    return this.state.sort === this.key;
  }

  toggle(): void {
    this.sortChange.emit({ sort: this.key, dir: this.active && this.state.dir === 'desc' ? 'asc' : 'desc' });
  }
}

@Component({
  selector: 'app-empty-state',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="state">
      <div class="state__icon"><app-icon [name]="icon" [size]="28"></app-icon></div>
      <h3>{{ title }}</h3>
      <p *ngIf="message">{{ message }}</p>
      <ng-content></ng-content>
    </div>
  `,
})
export class EmptyStateComponent {
  @Input() title = 'Nothing here yet';
  @Input() message = '';
  @Input() icon = 'search';
}

@Component({
  selector: 'app-error-state',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="state state--error" role="alert">
      <div class="state__icon"><app-icon name="alert" [size]="28"></app-icon></div>
      <h3>{{ title }}</h3>
      <p>{{ message }}</p>
      <button class="btn btn--secondary" (click)="retry.emit()"><app-icon name="refresh" [size]="16"></app-icon> Try again</button>
    </div>
  `,
})
export class ErrorStateComponent {
  @Input() title = 'Could not load data';
  @Input() message = '';
  @Output() retry = new EventEmitter<void>();
}

@Component({
  selector: 'app-skeleton',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `<div class="skeleton" *ngFor="let r of rowsArr" [style.height.px]="height"></div>`,
  styles: [':host { display: grid; gap: 10px; }'],
})
export class SkeletonComponent implements OnChanges {
  @Input() rows = 5;
  @Input() height = 38;
  rowsArr: number[] = [];

  ngOnChanges(): void {
    this.rowsArr = Array.from({ length: this.rows }, (_, i) => i);
  }
}

@Component({
  selector: 'app-tabs',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="tabs" role="tablist">
      <button *ngFor="let t of tabs" type="button" role="tab" class="tabs__tab" [class.tabs__tab--active]="t.id === active" [attr.aria-selected]="t.id === active" (click)="activeChange.emit(t.id)">
        {{ t.label }} <span class="tabs__count" *ngIf="t.count !== undefined">{{ t.count }}</span>
      </button>
    </div>
  `,
})
export class TabsComponent {
  @Input() tabs: { id: string; label: string; count?: number }[] = [];
  @Input() active = '';
  @Output() activeChange = new EventEmitter<string>();
}

const EVENT_ICON: Record<TimelineEvent['type'], string> = {
  created: 'plus',
  status: 'refresh',
  assignment: 'user',
  note: 'message',
  alert: 'alert',
  document: 'paperclip',
  sar: 'file',
  disposition: 'check',
};

@Component({
  selector: 'app-timeline',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <ol class="timeline">
      <li *ngFor="let e of sorted" class="timeline__item">
        <span class="timeline__icon"><app-icon [name]="icon(e)" [size]="14"></app-icon></span>
        <div>
          <p class="timeline__msg">{{ e.message }}</p>
          <span class="timeline__meta">{{ e.actor }} · {{ e.at | date: 'MMM d, y, HH:mm' }}</span>
        </div>
      </li>
    </ol>
  `,
})
export class TimelineComponent {
  @Input() events: TimelineEvent[] = [];

  get sorted(): TimelineEvent[] {
    return [...this.events].sort((a, b) => b.at.localeCompare(a.at));
  }

  icon(e: TimelineEvent): string {
    return EVENT_ICON[e.type] ?? 'info';
  }
}

@Component({
  selector: 'app-notes',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <form class="notes__form" (ngSubmit)="submit()" *ngIf="!readonly">
      <textarea class="input" rows="3" name="note" [(ngModel)]="draft" [placeholder]="placeholder" maxlength="2000"></textarea>
      <div class="notes__actions">
        <span class="muted">{{ draft.length }}/2000</span>
        <button class="btn btn--primary btn--sm" type="submit" [disabled]="!draft.trim() || busy">
          <app-icon name="send" [size]="14"></app-icon> {{ busy ? 'Saving…' : 'Add note' }}
        </button>
      </div>
    </form>
    <app-empty-state *ngIf="!notes.length" icon="message" title="No notes yet" message="Document your findings so reviewers can follow your reasoning."></app-empty-state>
    <ul class="notes__list">
      <li *ngFor="let n of sorted" class="note">
        <app-avatar [name]="n.authorName" [size]="30"></app-avatar>
        <div>
          <div class="note__meta"><strong>{{ n.authorName }}</strong> <span class="muted">{{ n.createdAt | date: 'MMM d, y, HH:mm' }}</span></div>
          <p class="note__text">{{ n.text }}</p>
        </div>
      </li>
    </ul>
  `,
})
export class NotesComponent {
  @Input() notes: Note[] = [];
  @Input() busy = false;
  @Input() readonly = false;
  @Input() placeholder = 'Add an investigation note…';
  @Output() add = new EventEmitter<string>();
  draft = '';

  get sorted(): Note[] {
    return [...this.notes].sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  }

  submit(): void {
    if (!this.draft.trim()) return;
    this.add.emit(this.draft.trim());
    this.draft = '';
  }
}

@Component({
  selector: 'app-modal',
  template: `
    <div class="modal-backdrop" *ngIf="open" (click)="close.emit()" @fade>
      <div class="modal" [ngClass]="'modal--' + size" role="dialog" aria-modal="true" [attr.aria-label]="title" (click)="$event.stopPropagation()">
        <header class="modal__header">
          <h2>{{ title }}</h2>
          <button class="btn btn--ghost btn--icon" (click)="close.emit()" aria-label="Close"><app-icon name="x"></app-icon></button>
        </header>
        <div class="modal__body"><ng-content></ng-content></div>
        <footer class="modal__footer"><ng-content select="[modal-footer]"></ng-content></footer>
      </div>
    </div>
  `,
  animations: [fade],
})
export class ModalComponent {
  @Input() open = false;
  @Input() title = '';
  @Input() size: 'sm' | 'md' | 'lg' = 'md';
  @Output() close = new EventEmitter<void>();

  @HostListener('document:keydown.escape')
  onEscape(): void {
    if (this.open) this.close.emit();
  }
}
