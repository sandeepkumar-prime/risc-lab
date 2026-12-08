import { ScreeningRun } from '../../core/models';
import { ConfirmOptions } from '../../core/services/confirm.service';

const LABELS: Record<string, string> = { cleared: 'Clear as no match', true_match: 'Confirm true match', escalated: 'Escalate for review' };

/** Confirmation prompt for a screening decision. Clearing or confirming a match always needs a rationale. */
export function decisionPrompt(run: Pick<ScreeningRun, 'query'>, decision: ScreeningRun['decision']): ConfirmOptions {
  return {
    title: LABELS[decision],
    message:
      decision === 'cleared'
        ? `Record that “${run.query}” is not the listed party. Your rationale is kept in the audit trail.`
        : `Record “${run.query}” as ${decision === 'true_match' ? 'a confirmed match. Related accounts should be frozen per sanctions policy.' : 'requiring compliance officer review.'}`,
    confirmLabel: LABELS[decision],
    commentLabel: 'Rationale',
    commentRequired: decision !== 'escalated',
    danger: decision === 'true_match',
  };
}
