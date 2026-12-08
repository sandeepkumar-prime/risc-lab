import { CaseStatus, Role } from '../models';
import { pad, Prng } from './prng';
import { ALERT_STATUS_LABEL, CASE_STATUS_LABEL, CASE_STATUS_ORDER, CASE_TRANSITIONS, canTransition, RISK_RANK, ROLE_LABEL, SAR_STATUS_LABEL, SCENARIO_LABEL } from './workflow';

const ROLES: Role[] = ['analyst', 'investigator', 'compliance_officer', 'admin'];
const allowed = (from: CaseStatus, role: Role) => CASE_TRANSITIONS[from].filter(t => canTransition(t, role)).map(t => t.to);

describe('workflow', () => {
  it('defines transitions for every case status, all pointing at known statuses', () => {
    for (const status of CASE_STATUS_ORDER) {
      expect(CASE_TRANSITIONS[status]).toBeDefined();
      for (const t of CASE_TRANSITIONS[status]) expect(CASE_STATUS_ORDER).toContain(t.to);
    }
  });

  it('lets any role start, submit or close an open/investigating case', () => {
    for (const role of ROLES) {
      expect(allowed('open', role)).toEqual(['investigating', 'closed']);
      expect(allowed('investigating', role)).toEqual(['pending_review', 'closed']);
    }
  });

  it('restricts QA review, SAR escalation and closing filed cases to compliance officers and admins', () => {
    for (const status of ['pending_review', 'escalated', 'sar_filed'] as CaseStatus[]) {
      expect(allowed(status, 'analyst')).toEqual([]);
      expect(allowed(status, 'investigator')).toEqual([]);
      expect(allowed(status, 'compliance_officer').length).toBe(CASE_TRANSITIONS[status].length);
      expect(allowed(status, 'admin').length).toBe(CASE_TRANSITIONS[status].length);
    }
  });

  it('only allows investigators and above to reopen a closed case', () => {
    expect(allowed('closed', 'analyst')).toEqual([]);
    expect(allowed('closed', 'investigator')).toEqual(['investigating']);
  });

  it('requires a comment for every transition into "closed" and for returns/reopens', () => {
    for (const status of CASE_STATUS_ORDER) {
      for (const t of CASE_TRANSITIONS[status]) {
        if (t.to === 'closed' || (status === 'pending_review' && t.to === 'investigating') || status === 'closed') expect(t.requiresComment).toBe(true);
      }
    }
  });

  it('has a human label for every status, role and scenario', () => {
    expect(Object.keys(CASE_STATUS_LABEL).sort()).toEqual([...CASE_STATUS_ORDER].sort());
    expect(Object.keys(ALERT_STATUS_LABEL).sort()).toEqual(['closed_fp', 'closed_tp', 'escalated', 'in_review', 'new']);
    expect(SAR_STATUS_LABEL.rejected).toBe('Returned');
    expect(Object.keys(ROLE_LABEL).sort()).toEqual([...ROLES].sort());
    expect(Object.keys(SCENARIO_LABEL).length).toBe(6);
  });

  it('orders risk levels low < medium < high < critical', () => {
    expect(RISK_RANK.low).toBeLessThan(RISK_RANK.medium);
    expect(RISK_RANK.medium).toBeLessThan(RISK_RANK.high);
    expect(RISK_RANK.high).toBeLessThan(RISK_RANK.critical);
  });
});

describe('Prng', () => {
  it('produces the same sequence for the same seed', () => {
    const a = new Prng(42);
    const b = new Prng(42);
    const seqA = Array.from({ length: 20 }, () => a.next());
    expect(Array.from({ length: 20 }, () => b.next())).toEqual(seqA);
  });

  it('produces a different sequence for a different seed', () => {
    expect(new Prng(1).next()).not.toBe(new Prng(2).next());
  });

  it('pins the first values of the seed used by the demo data', () => {
    // Changing the generator changes every seeded ID and count the other suites rely on.
    const r = new Prng(20230415);
    expect([r.next(), r.next(), r.next()].map(v => Math.round(v * 1e6))).toEqual([379064, 62325, 834940]);
  });

  it('keeps next() in [0, 1) and int() within inclusive bounds', () => {
    const r = new Prng(7);
    const seen = new Set<number>();
    for (let i = 0; i < 2000; i++) {
      const f = r.next();
      expect(f >= 0 && f < 1).toBe(true);
      const n = r.int(1, 6);
      expect(n >= 1 && n <= 6).toBe(true);
      seen.add(n);
    }
    expect(seen.size).toBe(6);
  });

  it('never picks a zero-weight item and returns distinct items from sample()', () => {
    const r = new Prng(9);
    for (let i = 0; i < 500; i++) expect(r.pickWeighted<string>([['a', 1], ['never', 0], ['b', 1]])).not.toBe('never');
    const s = r.sample([1, 2, 3, 4, 5], 5);
    expect(new Set(s).size).toBe(5);
    expect(r.sample([1, 2], 5).length).toBe(2);
  });

  it('pads numbers with leading zeros', () => {
    expect(pad(7, 3)).toBe('007');
    expect(pad(1234, 3)).toBe('1234');
  });
});
