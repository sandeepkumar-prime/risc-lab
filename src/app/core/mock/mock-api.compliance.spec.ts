import { ApiHarness, USERS } from '../../../testing/api-harness';
import { AuditEntry, BacktestResult, Case, Paged, Rule, Sar, ScreeningRun, User, WatchlistEntry } from '../models';

describe('Mock API · screening', () => {
  let h: ApiHarness;
  beforeEach(() => (h = new ApiHarness().as(USERS.analyst)));
  const ALL = ['OFAC SDN', 'UN Consolidated', 'EU Sanctions', 'UK HMT', 'PEP'];
  const screen = (name: string, extra: Record<string, unknown> = {}) => h.post<ScreeningRun>('/api/screening/search', { name, threshold: 85, sources: ALL, ...extra });

  it('requires at least 2 characters', () => {
    expect(h.error('POST', '/api/screening/search', { name: 'a', threshold: 85, sources: ALL }).status).toBe(422);
  });

  it('finds an exact watchlist name with score 100 and records a pending run', () => {
    const run = screen('Kuznetsov Petroleum LLC');
    expect(run.id).toBe('SCR-09026');
    expect(run.hits[0].entry.id).toBe('WL0001');
    expect(run.hits[0].score).toBe(100);
    expect(run.topScore).toBe(100);
    expect(run.decision).toBe('pending');
    expect(run.by).toBe('Priya Sharma');
    expect(h.get<Paged<ScreeningRun>>('/api/screening/history').items[0].id).toBe(run.id);
  });

  it('matches reversed names via aliases and reports what matched', () => {
    const hit = screen('Lebedev Aisha').hits.find(x => x.entry.id === 'WL0004')!;
    expect(hit.score).toBe(100);
  });

  it('boosts the score by 3 when the country matches', () => {
    const without = screen('Aisha Lebedeva').hits.find(x => x.entry.id === 'WL0004')!.score;
    const withCountry = screen('Aisha Lebedeva', { country: 'RU' }).hits.find(x => x.entry.id === 'WL0004')!.score;
    expect(withCountry).toBe(Math.min(100, without + 3));
  });

  it('respects the threshold, source and type filters and returns at most 25 hits sorted by score', () => {
    expect(screen('Kuznetsov Petroleum LLC', { sources: ['PEP'] }).hits.some(x => x.entry.id === 'WL0001')).toBe(false);
    expect(screen('Kuznetsov Petroleum LLC', { type: 'individual' }).hits.some(x => x.entry.id === 'WL0001')).toBe(false);
    const loose = screen('Ali', { threshold: 50 });
    expect(loose.hits.length).toBeLessThanOrEqual(25);
    for (let i = 1; i < loose.hits.length; i++) expect(loose.hits[i - 1].score >= loose.hits[i].score).toBe(true);
    expect(loose.hits.every(x => x.score >= 50)).toBe(true);
  });

  it('clears a name with no hits automatically', () => {
    const run = screen('Zzyzx Qwerty');
    expect(run.hitCount).toBe(0);
    expect(run.decision).toBe('cleared');
  });

  it('records decisions on a screening run', () => {
    const run = screen('Kuznetsov Petroleum LLC');
    expect(h.patch<ScreeningRun>(`/api/screening/history/${run.id}`, { decision: 'true_match', comment: 'Confirmed' }).decision).toBe('true_match');
    expect(h.state.audit[0].details).toContain('true_match');
    expect(h.get<Paged<ScreeningRun>>('/api/screening/history', { decision: 'true_match' }).total).toBe(5);
  });

  it('browses watchlists by source, type and alias text', () => {
    expect(h.get<Paged<WatchlistEntry>>('/api/watchlist', { source: 'PEP' }).total).toBe(47);
    expect(h.get<Paged<WatchlistEntry>>('/api/watchlist', { source: 'OFAC SDN,UK HMT' }).total).toBe(79);
    expect(h.get<Paged<WatchlistEntry>>('/api/watchlist', { type: 'entity', pageSize: 200 }).items.every(e => e.type === 'entity')).toBe(true);
    expect(h.get<Paged<WatchlistEntry>>('/api/watchlist', { q: 'Silva, Yusuf' }).items[0].id).toBe('WL0003');
  });
});

describe('Mock API · SAR lifecycle', () => {
  let h: ApiHarness;
  beforeEach(() => (h = new ApiHarness()));
  const act = (id: string, action: string, comment?: string) => h.post<Sar>(`/api/sars/${id}/${action}`, { comment });

  it('lists and filters SARs by status, jurisdiction and text', () => {
    h.as(USERS.investigator);
    expect(h.get<Paged<Sar>>('/api/sars').total).toBe(29);
    expect(h.get<Paged<Sar>>('/api/sars', { status: 'draft,in_review' }).total).toBe(6);
    expect(h.get<Paged<Sar>>('/api/sars', { jurisdiction: 'FinCEN (US)', pageSize: 200 }).items.every(s => s.jurisdiction === 'FinCEN (US)')).toBe(true);
    expect(h.get<Paged<Sar>>('/api/sars', { q: 'CS-02055' }).items[0].id).toBe('SAR-00501');
  });

  it('drafts a SAR from a case, pre-filled from the case, and links it', () => {
    const sar = h.as(USERS.investigator).post<Sar>('/api/sars', { caseId: 'CS-02051' });
    const c = h.state.cases.find(x => x.id === 'CS-02051')!;
    expect(sar.status).toBe('draft');
    expect(sar.preparedBy).toBe('Mei Lin');
    expect(sar.customerId).toBe(c.customerId);
    expect(sar.subjects[0].role).toBe('Primary subject');
    expect(c.sarId).toBe(sar.id);
    expect(h.error('POST', '/api/sars', { caseId: 'CS-02051' }).status).toBe(409);
  });

  it('does not let analysts draft SARs', () => {
    expect(h.as(USERS.analyst).error('POST', '/api/sars', { caseId: 'CS-02051' }).status).toBe(403);
  });

  it('edits only draft or returned SARs', () => {
    h.as(USERS.investigator);
    const sar = h.get<Sar>('/api/sars/SAR-00501');
    const saved = h.put<Sar>('/api/sars/SAR-00501', { ...sar, amount: 184500, jurisdiction: 'NCA (UK)' });
    expect(saved.amount).toBe(184500);
    expect(saved.jurisdiction).toBe('NCA (UK)');
    expect(h.error('PUT', '/api/sars/SAR-00528', h.get('/api/sars/SAR-00528')).status).toBe(409);
  });

  it('validates completeness on submit and lists every problem', () => {
    h.as(USERS.investigator);
    const sar = h.get<Sar>('/api/sars/SAR-00501');
    h.put('/api/sars/SAR-00501', { ...sar, narrative: 'Too short', typologies: [], subjects: [] });
    const e = h.error('POST', '/api/sars/SAR-00501/submit');
    expect(e.status).toBe(422);
    expect(e.message).toBe('SAR is incomplete: narrative must be at least 200 characters; select at least one typology; add at least one subject.');
  });

  it('runs draft → in review → approved → filed with a regulator reference', () => {
    h.as(USERS.investigator);
    expect(act('SAR-00501', 'submit').status).toBe('in_review');
    h.as(USERS.officer);
    const approved = act('SAR-00501', 'approve', 'Looks good');
    expect(approved.status).toBe('approved');
    expect(approved.reviewer).toBe('Sarah Whitfield');
    const filed = act('SAR-00501', 'file');
    expect(filed.status).toBe('filed');
    expect(filed.referenceNo).toMatch(/^FinCEN-3\d{7}$/);
    expect(Date.now() - Date.parse(filed.filedAt!)).toBeLessThan(5000);
    expect(h.state.audit.filter(a => a.entityId === 'SAR-00501').slice(0, 3).map(a => a.action)).toEqual(['SAR_FILE', 'SAR_APPROVE', 'SAR_SUBMIT']);
    const c = h.state.cases.find(x => x.id === 'CS-02055')!;
    expect(c.timeline[c.timeline.length - 1].message).toBe('SAR SAR-00501 filed');
  });

  it('enforces the four-eyes principle: preparers cannot approve their own SAR', () => {
    const e = h.as(USERS.officer).error('POST', '/api/sars/SAR-00526/approve');
    expect(e.status).toBe(409);
    expect(e.message).toContain('Four-eyes');
    expect(h.as(USERS.admin).post<Sar>('/api/sars/SAR-00526/approve').status).toBe('approved');
  });

  it('restricts approve, reject and file to compliance officers and admins', () => {
    h.as(USERS.investigator);
    for (const action of ['approve', 'reject', 'file']) expect(h.error('POST', `/api/sars/SAR-00528/${action}`, { comment: 'x' }).status).toBe(403);
  });

  it('returns a SAR to the preparer only with feedback, after which it is editable again', () => {
    h.as(USERS.officer);
    expect(h.error('POST', '/api/sars/SAR-00528/reject', { comment: ' ' }).status).toBe(422);
    const returned = act('SAR-00528', 'reject', 'Add the counterparty details');
    expect(returned.status).toBe('rejected');
    expect(returned.reviewComment).toBe('Add the counterparty details');
    h.as(USERS.investigator2);
    expect(h.put<Sar>('/api/sars/SAR-00528', { ...returned, amount: 40000 }).amount).toBe(40000);
    expect(act('SAR-00528', 'submit').status).toBe('in_review');
  });

  it('rejects actions from the wrong state (409)', () => {
    h.as(USERS.officer);
    expect(h.error('POST', '/api/sars/SAR-00501/approve').message).toBe('Cannot approve a SAR that is draft.');
    expect(h.error('POST', '/api/sars/SAR-00501/file').status).toBe(409);
    expect(h.error('POST', '/api/sars/SAR-00504/submit').status).toBe(409);
  });

  it('lets a filed SAR unlock the case SAR-filed transition', () => {
    h.as(USERS.officer);
    act('SAR-00504', 'file');
    expect(h.post<Case>('/api/cases/CS-02005/transition', { to: 'sar_filed' }).status).toBe('sar_filed');
  });
});

describe('Mock API · detection rules', () => {
  let h: ApiHarness;
  beforeEach(() => (h = new ApiHarness()));

  it('lists the 10 rules and returns one by ID', () => {
    h.as(USERS.analyst);
    expect(h.get<Rule[]>('/api/rules').length).toBe(10);
    expect(h.get<Rule>('/api/rules/R001').code).toBe('TM-CASH-01');
    expect(h.error('GET', '/api/rules/R999').status).toBe(404);
  });

  it('forbids rule changes for analysts and investigators', () => {
    expect(h.as(USERS.analyst).error('PUT', '/api/rules/R001', { enabled: false }).status).toBe(403);
    expect(h.as(USERS.investigator).error('PUT', '/api/rules/R001', { enabled: false }).status).toBe(403);
  });

  it('validates parameters against their bounds and keys', () => {
    h.as(USERS.officer);
    const e = h.error('PUT', '/api/rules/R001', { params: [{ key: 'threshold', value: 500 }] });
    expect(e.status).toBe(422);
    expect(e.message).toBe('Cash threshold must be between 1000 and 100000.');
    expect(h.error('PUT', '/api/rules/R001', { params: [{ key: 'bogus', value: 1 }] }).message).toBe('Unknown parameter bogus');
  });

  it('saves changes as a new version attributed to the editor', () => {
    const r = h.as(USERS.officer).put<Rule>('/api/rules/R001', { params: [{ key: 'threshold', value: 15000 }], severity: 'high', description: 'Updated' });
    expect(r.version).toBe(2);
    expect(r.updatedBy).toBe('Sarah Whitfield');
    expect(r.params[0].value).toBe(15000);
    expect(r.params[0].min).toBe(1000);
    expect(r.severity).toBe('high');
    expect(h.state.audit[0].details).toBe('TM-CASH-01 saved as v2');
  });

  it('enables and disables rules', () => {
    h.as(USERS.admin);
    expect(h.put<Rule>('/api/rules/R008', { enabled: true }).enabled).toBe(true);
    expect(h.state.audit[0].details).toContain('(enabled)');
  });

  it('backtests proposed parameters without changing the rule', () => {
    h.as(USERS.officer);
    const current = h.post<BacktestResult>('/api/rules/R001/backtest', { days: 90 });
    const looser = h.post<BacktestResult>('/api/rules/R001/backtest', { days: 90, params: [{ key: 'threshold', value: 1000 }] });
    const stricter = h.post<BacktestResult>('/api/rules/R001/backtest', { days: 90, params: [{ key: 'threshold', value: 100000 }] });
    expect(current.alerts).toBe(68);
    expect(looser.alerts).toBe(111);
    expect(stricter.alerts).toBeLessThan(current.alerts);
    expect(looser.sample.length).toBeLessThanOrEqual(8);
    expect(h.get<Rule>('/api/rules/R001').params[0].value).toBe(10000);
    expect(h.get<Rule>('/api/rules/R001').version).toBe(1);
  });

  it('evaluates fewer transactions over a shorter lookback', () => {
    h.as(USERS.officer);
    const d30 = h.post<BacktestResult>('/api/rules/R001/backtest', { days: 30 });
    const d180 = h.post<BacktestResult>('/api/rules/R001/backtest', { days: 180 });
    expect(d30.evaluatedTransactions).toBeLessThan(d180.evaluatedTransactions);
    expect(d30.estimatedFalsePositiveRate).toBeGreaterThanOrEqual(0);
    expect(d30.estimatedFalsePositiveRate).toBeLessThanOrEqual(85);
  });
});

describe('Mock API · administration', () => {
  let h: ApiHarness;
  beforeEach(() => (h = new ApiHarness()));

  it('lists users; only admins can change them', () => {
    expect(h.as(USERS.officer).get<User[]>('/api/users').length).toBe(8);
    expect(h.error('PATCH', '/api/users/U001', { role: 'investigator' }).status).toBe(403);
    const u = h.as(USERS.admin).patch<User>('/api/users/U001', { role: 'investigator', team: 'L2 Investigations' });
    expect(u.role).toBe('investigator');
    expect(u.team).toBe('L2 Investigations');
    expect(h.state.audit[0].details).toBe('Priya Sharma: role investigator, active');
  });

  it('prevents admins from demoting or deactivating themselves', () => {
    h.as(USERS.admin);
    expect(h.error('PATCH', '/api/users/U008', { role: 'analyst' }).status).toBe(409);
    expect(h.error('PATCH', '/api/users/U008', { active: false }).status).toBe(409);
    expect(h.patch<User>('/api/users/U008', { role: 'admin' }).role).toBe('admin');
  });

  it('deactivating a user blocks their sign-in; reactivating restores it', () => {
    h.as(USERS.admin).patch('/api/users/U002', { active: false });
    expect(h.error('POST', '/api/auth/login', { email: USERS.analyst2, password: 'demo123' }).status).toBe(403);
    h.as(USERS.admin).patch('/api/users/U002', { active: true });
    expect(h.as(USERS.analyst2).get('/api/auth/me').id).toBe('U002');
  });

  it('pages the audit trail newest first and filters by type (CSV), actor and text', () => {
    h.as(USERS.officer);
    const page = h.get<Paged<AuditEntry>>('/api/audit', { pageSize: 50 });
    for (let i = 1; i < page.items.length; i++) expect(page.items[i - 1].at >= page.items[i].at).toBe(true);
    expect(h.get<Paged<AuditEntry>>('/api/audit', { entityType: 'sar,rule', pageSize: 200 }).items.every(e => e.entityType === 'sar' || e.entityType === 'rule')).toBe(true);
    expect(h.get<Paged<AuditEntry>>('/api/audit', { actor: 'Arjun Mehta', pageSize: 200 }).items.every(e => e.actor === 'Arjun Mehta')).toBe(true);
    expect(h.get<Paged<AuditEntry>>('/api/audit', { q: 'SAR_FILED', pageSize: 200 }).total).toBe(18);
  });
});
