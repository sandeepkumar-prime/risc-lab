import { AlertStatus, CaseStatus, RiskLevel, Role, SarStatus } from '../models';

export interface CaseTransition {
  to: CaseStatus;
  label: string;
  roles?: Role[];
  requiresComment?: boolean;
}

export const CASE_TRANSITIONS: Record<CaseStatus, CaseTransition[]> = {
  open: [
    { to: 'investigating', label: 'Start investigation' },
    { to: 'closed', label: 'Close (no action)', requiresComment: true },
  ],
  investigating: [
    { to: 'pending_review', label: 'Submit for QA review' },
    { to: 'closed', label: 'Close (no action)', requiresComment: true },
  ],
  pending_review: [
    { to: 'investigating', label: 'Return to investigator', roles: ['compliance_officer', 'admin'], requiresComment: true },
    { to: 'escalated', label: 'Escalate for SAR', roles: ['compliance_officer', 'admin'] },
    { to: 'closed', label: 'Approve closure', roles: ['compliance_officer', 'admin'], requiresComment: true },
  ],
  escalated: [
    { to: 'sar_filed', label: 'Mark SAR filed', roles: ['compliance_officer', 'admin'] },
    { to: 'closed', label: 'Close without SAR', roles: ['compliance_officer', 'admin'], requiresComment: true },
  ],
  sar_filed: [{ to: 'closed', label: 'Close case', roles: ['compliance_officer', 'admin'], requiresComment: true }],
  closed: [{ to: 'investigating', label: 'Reopen case', roles: ['investigator', 'compliance_officer', 'admin'], requiresComment: true }],
};

export const CASE_STATUS_ORDER: CaseStatus[] = ['open', 'investigating', 'pending_review', 'escalated', 'sar_filed', 'closed'];

export const CASE_STATUS_LABEL: Record<CaseStatus, string> = {
  open: 'Open',
  investigating: 'Investigating',
  pending_review: 'Pending review',
  escalated: 'Escalated',
  sar_filed: 'SAR filed',
  closed: 'Closed',
};

export const ALERT_STATUS_LABEL: Record<AlertStatus, string> = {
  new: 'New',
  in_review: 'In review',
  escalated: 'Escalated',
  closed_fp: 'Closed – false positive',
  closed_tp: 'Closed – true positive',
};

export const SAR_STATUS_LABEL: Record<SarStatus, string> = {
  draft: 'Draft',
  in_review: 'In review',
  approved: 'Approved',
  filed: 'Filed',
  rejected: 'Returned',
};

export const ROLE_LABEL: Record<Role, string> = {
  analyst: 'L1 Analyst',
  investigator: 'Investigator',
  compliance_officer: 'Compliance Officer',
  admin: 'Administrator',
};

export const RISK_RANK: Record<RiskLevel, number> = { low: 0, medium: 1, high: 2, critical: 3 };

export const SCENARIO_LABEL: Record<string, string> = {
  large_cash: 'Large cash',
  structuring: 'Structuring',
  velocity: 'Velocity',
  high_risk_geo: 'High-risk geography',
  round_amount: 'Round amounts',
  rapid_movement: 'Rapid movement',
};

export function canTransition(t: CaseTransition, role: Role): boolean {
  return !t.roles || t.roles.includes(role);
}
