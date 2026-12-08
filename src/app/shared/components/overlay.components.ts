import { ChangeDetectionStrategy, Component } from '@angular/core';
import { ConfirmService } from '../../core/services/confirm.service';
import { Toast, ToastService } from '../../core/services/toast.service';
import { fade, slideIn } from '../animations';

@Component({
  selector: 'app-confirm-dialog',
  template: `
    <ng-container *ngIf="confirm.pending$ | async as pending">
      <div class="modal-backdrop" @fade (click)="cancel()">
        <div class="modal modal--sm" role="alertdialog" aria-modal="true" [attr.aria-label]="pending.options.title" (click)="$event.stopPropagation()">
          <header class="modal__header"><h2>{{ pending.options.title }}</h2></header>
          <div class="modal__body">
            <p>{{ pending.options.message }}</p>
            <label class="field" *ngIf="pending.options.commentLabel">
              <span class="field__label">{{ pending.options.commentLabel }}<em *ngIf="pending.options.commentRequired"> *</em></span>
              <textarea class="input" rows="3" [(ngModel)]="comment" appAutofocus></textarea>
            </label>
          </div>
          <footer class="modal__footer">
            <button class="btn btn--ghost" (click)="cancel()">{{ pending.options.cancelLabel || 'Cancel' }}</button>
            <button class="btn" [ngClass]="pending.options.danger ? 'btn--danger' : 'btn--primary'" [disabled]="pending.options.commentRequired && !comment.trim()" (click)="ok()">
              {{ pending.options.confirmLabel || 'Confirm' }}
            </button>
          </footer>
        </div>
      </div>
    </ng-container>
  `,
  animations: [fade],
})
export class ConfirmDialogComponent {
  comment = '';

  constructor(public confirm: ConfirmService) {}

  ok(): void {
    this.confirm.resolve(true, this.comment.trim());
    this.comment = '';
  }

  cancel(): void {
    this.confirm.resolve(false);
    this.comment = '';
  }
}

@Component({
  selector: 'app-toast-container',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="toasts" aria-live="polite">
      <div *ngFor="let t of toast.toasts$ | async; trackBy: trackById" class="toast" [ngClass]="'toast--' + t.kind" @slideIn>
        <app-icon [name]="icon(t)" [size]="18"></app-icon>
        <div class="toast__body">
          <strong>{{ t.title }}</strong>
          <p *ngIf="t.message">{{ t.message }}</p>
        </div>
        <button class="btn btn--ghost btn--icon btn--sm" (click)="toast.dismiss(t.id)" aria-label="Dismiss"><app-icon name="x" [size]="14"></app-icon></button>
      </div>
    </div>
  `,
  animations: [slideIn],
})
export class ToastContainerComponent {
  constructor(public toast: ToastService) {}

  trackById(_: number, t: Toast): number {
    return t.id;
  }

  icon(t: Toast): string {
    return { success: 'check', error: 'alert', info: 'info', warning: 'alert' }[t.kind];
  }
}
