import { buildSeed, DB_VERSION, DbState, DEMO_PASSWORD } from './seed';
import { calculateRisk, scoreToLevel } from '../utils/risk-scoring';

/**
 * Golden-dataset checks. The demo data is generated from a fixed PRNG seed, so
 * the end-to-end suite can rely on exact IDs and counts. A migrated app must
 * reproduce this dataset exactly (port seed.ts + prng.ts unchanged).
 */
describe('seed (golden dataset)', () => {
  let s: DbState;
  const countBy = <T>(items: T[], key: (i: T) => string) => items.reduce<Record<string, number>>((m, i) => ((m[key(i)] = (m[key(i)] ?? 0) + 1), m), {});

  beforeAll(() => (s = buildSeed()));

  it('has the expected collection sizes', () => {
    expect(s.version).toBe(DB_VERSION);
    expect(s.users.length).toBe(8);
    expect(s.customers.length).toBe(140);
    expect(s.transactions.length).toBe(2656);
    expect(s.rules.length).toBe(10);
    expect(s.alerts.length).toBe(249);
    expect(s.cases.length).toBe(55);
    expect(s.sars.length).toBe(29);
    expect(s.watchlist.length).toBe(180);
    expect(s.screenings.length).toBe(25);
    expect(s.notifications.length).toBe(6);
    expect(s.audit.length).toBeGreaterThan(800);
  });

  it('has the expected status distributions', () => {
    expect(countBy(s.customers, c => c.riskLevel)).toEqual({ low: 99, medium: 28, high: 6, critical: 7 });
    expect(countBy(s.customers, c => c.type)).toEqual({ individual: 98, business: 42 });
    expect(countBy(s.alerts, a => a.status)).toEqual({ new: 37, in_review: 71, closed_fp: 85, escalated: 23, closed_tp: 33 });
    expect(countBy(s.cases, c => c.status)).toEqual({ pending_review: 12, investigating: 6, escalated: 7, closed: 12, sar_filed: 18 });
    expect(countBy(s.sars, x => x.status)).toEqual({ draft: 4, approved: 5, filed: 18, in_review: 2 });
    expect(countBy(s.watchlist, w => w.source)).toEqual({ 'UN Consolidated': 25, 'EU Sanctions': 29, PEP: 47, 'OFAC SDN': 56, 'UK HMT': 23 });
  });

  it('pins well-known records used by the end-to-end suite', () => {
    expect(s.customers[0].id).toBe('C10001');
    expect(s.customers[0].name).toBe('Arash Fernandez');
    expect(s.customers.find(c => c.id === 'C10020')!.name).toBe('Leila Rahman');
    expect(s.watchlist[0].name).toBe('Kuznetsov Petroleum LLC');
    expect(s.sars.find(x => x.id === 'SAR-00501')!.status).toBe('draft');
    expect(s.sars.find(x => x.id === 'SAR-00528')!.status).toBe('in_review');
    expect(s.alerts.find(a => a.id === 'AL-00051')!.status).toBe('new');
  });

  it('is deterministic for a given clock and stable across days', () => {
    const now = Date.now();
    expect(JSON.stringify(buildSeed(now))).toBe(JSON.stringify(buildSeed(now)));
    const earlier = buildSeed(now - 3 * 86_400_000);
    expect(earlier.customers.map(c => c.id + c.name + c.riskLevel)).toEqual(s.customers.map(c => c.id + c.name + c.riskLevel));
    expect(earlier.alerts.length).toBe(s.alerts.length);
  });

  it('uses unique IDs in every collection', () => {
    for (const key of ['users', 'customers', 'transactions', 'rules', 'alerts', 'cases', 'sars', 'watchlist', 'screenings', 'audit'] as const) {
      const ids = (s[key] as { id: string }[]).map(x => x.id);
      expect(new Set(ids).size).toBe(ids.length);
    }
  });

  it('keeps referential integrity between alerts, cases, SARs, customers and rules', () => {
    const customers = new Set(s.customers.map(c => c.id));
    const txns = new Set(s.transactions.map(t => t.id));
    const rules = new Set(s.rules.map(r => r.id));
    const cases = new Map(s.cases.map(c => [c.id, c]));
    for (const a of s.alerts) {
      expect(customers.has(a.customerId)).toBe(true);
      expect(rules.has(a.ruleId)).toBe(true);
      expect(a.transactionIds.every(t => txns.has(t))).toBe(true);
      if (a.caseId) expect(cases.has(a.caseId)).toBe(true);
    }
    for (const c of s.cases) {
      expect(customers.has(c.customerId)).toBe(true);
      expect(c.alertIds.every(id => s.alerts.some(a => a.id === id))).toBe(true);
    }
    for (const sar of s.sars) {
      expect(cases.get(sar.caseId)!.sarId).toBe(sar.id);
      expect(sar.customerId).toBe(cases.get(sar.caseId)!.customerId);
    }
  });

  it('only raises alerts for enabled rules', () => {
    const disabled = s.rules.filter(r => !r.enabled).map(r => r.id);
    expect(disabled).toEqual(['R008', 'R009']);
    expect(s.alerts.some(a => disabled.includes(a.ruleId))).toBe(false);
  });

  it('derives each customer risk level from its score, and the score from its factors', () => {
    for (const c of s.customers) {
      expect(c.riskLevel).toBe(scoreToLevel(c.riskScore));
      expect(c.riskFactors.length).toBe(7);
    }
    const c = s.customers[0];
    const recalculated = calculateRisk({ type: c.type, segment: c.segment, country: c.country, industry: c.industry, pep: c.pep, sanctionsHit: c.sanctionsHit, adverseMedia: c.adverseMedia, expectedMonthlyVolume: c.expectedMonthlyVolume, cashIntensive: ['Retail', 'Hospitality', 'Car Dealership', 'Precious Metals', 'Casino & Gaming'].includes(c.industry) });
    expect(recalculated.score).toBe(c.riskScore);
  });

  it('marks every sanctions hit as critical', () => {
    const hits = s.customers.filter(c => c.sanctionsHit);
    expect(hits.length).toBe(7);
    expect(hits.every(c => c.riskLevel === 'critical')).toBe(true);
  });

  it('seeds the demo users, with Tom Becker inactive', () => {
    expect(s.users.map(u => u.role)).toEqual(['analyst', 'analyst', 'analyst', 'investigator', 'investigator', 'investigator', 'compliance_officer', 'admin']);
    expect(s.users.filter(u => !u.active).map(u => u.name)).toEqual(['Tom Becker']);
    expect(s.users.every(u => u.email.endsWith('@riskguard.demo'))).toBe(true);
    expect(DEMO_PASSWORD).toBe('demo123');
  });

  it('gives filed SARs a reference number and filing date, and only filed SARs', () => {
    for (const sar of s.sars) {
      expect(!!sar.referenceNo).toBe(sar.status === 'filed');
      expect(!!sar.filedAt).toBe(sar.status === 'filed');
    }
  });

  it('records the audit log newest first', () => {
    for (let i = 1; i < s.audit.length; i++) expect(s.audit[i - 1].at >= s.audit[i].at).toBe(true);
  });

  it('keeps every transaction amount positive and dated in the past', () => {
    const now = Date.now();
    expect(s.transactions.every(t => t.amount > 0 && Date.parse(t.date) <= now)).toBe(true);
  });

  it('never dates timeline or audit events after the moment of seeding', () => {
    const now = Date.parse('2026-12-08T12:00:00Z');
    const seeded = buildSeed(now);
    const future = [
      ...seeded.alerts.flatMap(a => a.timeline),
      ...seeded.cases.flatMap(c => c.timeline),
      ...seeded.audit,
    ].filter(e => Date.parse(e.at) > now);
    expect(future.length).toBe(0);
  });
});
