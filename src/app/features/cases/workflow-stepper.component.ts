import { ChangeDetectionStrategy, Component, Input } from '@angular/core';
import { CaseStatus } from '../../core/models';
import { CASE_STATUS_LABEL } from '../../core/utils/workflow';

const FLOW: CaseStatus[] = ['open', 'investigating', 'pending_review', 'escalated', 'sar_filed'];

@Component({
  selector: 'app-workflow-stepper',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <ol class="stepper" [class.stepper--closed]="status === 'closed'">
      <li *ngFor="let s of steps; let i = index" class="stepper__step" [class.is-done]="i < current" [class.is-current]="i === current">
        <span class="stepper__dot"><app-icon *ngIf="i < current" name="check" [size]="12" [stroke]="3"></app-icon><ng-container *ngIf="i >= current">{{ i + 1 }}</ng-container></span>
        <span class="stepper__label">{{ labels[s] }}</span>
      </li>
      <li class="stepper__step stepper__step--closed" *ngIf="status === 'closed'"><span class="stepper__dot"><app-icon name="lock" [size]="12"></app-icon></span><span class="stepper__label">Closed</span></li>
    </ol>
  `,
})
export class WorkflowStepperComponent {
  @Input() status: CaseStatus = 'open';
  /** Furthest stage reached before closure, inferred from the timeline by the parent. */
  @Input() reached: CaseStatus = 'open';
  readonly steps = FLOW;
  readonly labels = CASE_STATUS_LABEL;

  get current(): number {
    if (this.status === 'closed') return FLOW.indexOf(this.reached) + 1;
    return FLOW.indexOf(this.status);
  }
}
