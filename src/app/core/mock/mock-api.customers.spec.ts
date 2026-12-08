import { ApiHarness, USERS } from '../../../testing/api-harness';
import { Customer, CustomerProfile, OnboardingRequest, OnboardingResult, Paged, Transaction } from '../models';

const ONBOARD: OnboardingRequest = {
  name: 'Kavya Raman',
  type: 'individual',
  segment: 'retail',
  country: 'IN',
  dob: '1988-04-12',
  industry: 'Software',
  occupation: 'Engineer',
  email: 'kavya.raman@example.com',
  phone: '+91 98450 12345',
  address: '14 MG Road, Bengaluru 560001',
  pep: false,
  adverseMedia: false,
  expectedMonthlyVolume: 10000,
  cashIntensive: false,
  documents: ['passport', 'utility_bill'],
  accountType: 'checking',
  currency: 'INR',
};

describe('Mock API · customers', () => {
  let h: ApiHarness;
  beforeEach(() => (h = new ApiHarness().as(USERS.analyst)));
  const list = (q: Record<string, string | number> = {}) => h.get<Paged<Customer>>('/api/customers', q);

  describe('GET /api/customers', () => {
    it('sorts by risk score descending by default', () => {
      const r = list();
      expect(r.total).toBe(140);
      expect(r.items[0].riskScore).toBe(82);
      for (let i = 1; i < r.items.length; i++) expect(r.items[i - 1].riskScore >= r.items[i].riskScore).toBe(true);
    });

    it('filters by risk level (CSV), KYC status, type, segment and country', () => {
      expect(list({ riskLevel: 'high,critical' }).total).toBe(13);
      expect(list({ type: 'business' }).total).toBe(42);
      expect(list({ segment: 'retail', pageSize: 200 }).items.every(c => c.segment === 'retail')).toBe(true);
      expect(list({ kycStatus: 'expired', pageSize: 200 }).items.every(c => c.kycStatus === 'expired')).toBe(true);
      expect(list({ country: 'IN', pageSize: 200 }).items.every(c => c.country === 'IN')).toBe(true);
    });

    it('requires every selected flag (AND semantics)', () => {
      expect(list({ flags: 'sanctions' }).total).toBe(7);
      expect(list({ flags: 'pep' }).total).toBe(3);
      expect(list({ flags: 'pep,sanctions', pageSize: 200 }).items.every(c => c.pep && c.sanctionsHit)).toBe(true);
    });

    it('filters reviews due within 30 days and searches name, ID, email and industry', () => {
      const due = list({ reviewDue: 'true', pageSize: 200 }).items;
      expect(due.every(c => Date.parse(c.nextReviewAt) < Date.now() + 30 * 86_400_000)).toBe(true);
      expect(list({ q: 'leila rahman' }).total).toBe(2);
      expect(list({ q: 'arash.fernandez@example.com' }).items[0].id).toBe('C10001');
    });
  });

  describe('GET /api/customers/:id', () => {
    it('returns the profile with alerts, cases, 4 months of activity and channel mix', () => {
      const p = h.get<CustomerProfile>('/api/customers/C10020');
      expect(p.customer.name).toBe('Leila Rahman');
      expect(p.monthlyActivity.length).toBe(4);
      expect(p.alerts.every(a => a.customerId === 'C10020')).toBe(true);
      expect(p.cases.every(c => c.customerId === 'C10020')).toBe(true);
      for (let i = 1; i < p.channelMix.length; i++) expect(p.channelMix[i - 1].value >= p.channelMix[i].value).toBe(true);
    });
    it('returns 404 for an unknown customer', () => expect(h.error('GET', '/api/customers/C0').message).toBe('Customer C0 not found'));
  });

  describe('POST /api/customers (onboarding)', () => {
    it('approves a low-risk customer, opens an account and verifies KYC', () => {
      const r = h.post<OnboardingResult>('/api/customers', ONBOARD);
      expect(r.decision).toBe('approved');
      expect(r.customer.id).toBe('C10141');
      expect(r.customer.kycStatus).toBe('verified');
      expect(r.customer.riskLevel).toBe('low');
      expect(r.customer.accounts.length).toBe(1);
      expect(r.customer.accounts[0].currency).toBe('INR');
      expect(r.customer.documents.map(d => d.type)).toEqual(['passport', 'utility_bill']);
      expect(r.customer.relationshipManager).toBe('Priya Sharma');
      expect(list({ q: 'kavya' }).total).toBe(1);
      expect(h.state.audit[0].action).toBe('CUSTOMER_ONBOARDED');
    });

    it('requires enhanced due diligence for a declared PEP', () => {
      const r = h.post<OnboardingResult>('/api/customers', { ...ONBOARD, pep: true });
      expect(r.decision).toBe('edd_required');
      expect(r.customer.kycStatus).toBe('pending');
      expect(r.customer.riskScore).toBeGreaterThanOrEqual(55);
    });

    it('flags an undeclared PEP found by screening', () => {
      const r = h.post<OnboardingResult>('/api/customers', { ...ONBOARD, name: 'Yusuf Silva', country: 'RU' });
      expect(r.customer.pep).toBe(true);
      expect(r.decision).toBe('edd_required');
      expect(r.screening[0].entry.source).toBe('PEP');
    });

    it('blocks a sanctions match: no account, KYC rejected, critical risk', () => {
      const r = h.post<OnboardingResult>('/api/customers', { ...ONBOARD, name: 'Aisha Lebedev', country: 'RU' });
      expect(r.decision).toBe('blocked');
      expect(r.customer.accounts.length).toBe(0);
      expect(r.customer.kycStatus).toBe('rejected');
      expect(r.customer.riskLevel).toBe('critical');
      expect(r.screening[0].score).toBe(100);
    });

    it('rejects duplicates (409) and missing required fields (422)', () => {
      expect(h.error('POST', '/api/customers', { ...ONBOARD, email: 'ARASH.FERNANDEZ@example.com' }).status).toBe(409);
      expect(h.error('POST', '/api/customers', { ...ONBOARD, name: ' ' }).status).toBe(422);
      expect(h.error('POST', '/api/customers', { ...ONBOARD, country: '' }).status).toBe(422);
    });
  });

  describe('PATCH /api/customers/:id', () => {
    it('completes a KYC review: verified, pending documents verified, next review reset', () => {
      const c = h.patch<Customer>('/api/customers/C10001', { action: 'complete_review' });
      expect(c.kycStatus).toBe('verified');
      expect(c.documents.every(d => d.status !== 'pending')).toBe(true);
      const years = (Date.parse(c.nextReviewAt) - Date.now()) / (365 * 86_400_000);
      expect(Math.round(years)).toBe(3);
    });

    it('only lets compliance officers and admins override risk', () => {
      expect(h.error('PATCH', '/api/customers/C10001', { riskOverride: 'high', reason: 'x' }).status).toBe(403);
      const c = h.as(USERS.officer).patch<Customer>('/api/customers/C10001', { riskOverride: 'high', reason: 'Negative news' });
      expect(c.riskLevel).toBe('high');
      expect(h.state.audit[0].details).toContain('Negative news');
    });

    it('freezes and unfreezes an account', () => {
      expect(h.patch<Customer>('/api/customers/C10001', { accountId: 'C10001-A1', accountStatus: 'frozen' }).accounts[0].status).toBe('frozen');
      expect(h.patch<Customer>('/api/customers/C10001', { accountId: 'C10001-A1', accountStatus: 'active' }).accounts[0].status).toBe('active');
      expect(h.error('PATCH', '/api/customers/C10001', { accountId: 'nope', accountStatus: 'frozen' }).status).toBe(404);
    });
  });
});

describe('Mock API · transactions', () => {
  let h: ApiHarness;
  beforeEach(() => (h = new ApiHarness().as(USERS.analyst)));
  const list = (q: Record<string, string | number> = {}) => h.get<Paged<Transaction> & { totals: { inflow: number; outflow: number; flagged: number } }>('/api/transactions', q);

  it('lists all transactions with totals over the whole filtered set', () => {
    const r = list();
    expect(r.total).toBe(2656);
    expect(r.totals.flagged).toBe(522);
    const all = h.state.transactions;
    expect(r.totals.inflow).toBe(Math.round(all.filter(t => t.direction === 'in').reduce((s, t) => s + t.amount, 0)));
  });

  it('filters by channel (CSV), direction and flagged', () => {
    expect(list({ channel: 'cash' }).total).toBe(333);
    expect(list({ channel: 'cash,crypto' }).total).toBe(401);
    expect(list({ direction: 'out', pageSize: 200 }).items.every(t => t.direction === 'out')).toBe(true);
    expect(list({ flagged: 'true' }).total).toBe(522);
  });

  it('filters by amount range, date range (inclusive end day), country, customer and text', () => {
    expect(list({ minAmount: 10000, maxAmount: 20000, pageSize: 200 }).items.every(t => t.amount >= 10000 && t.amount <= 20000)).toBe(true);
    const day = h.state.transactions[0].date.slice(0, 10);
    expect(list({ from: day, to: day, pageSize: 200 }).items.every(t => t.date.slice(0, 10) === day)).toBe(true);
    expect(list({ customerId: 'C10001', pageSize: 200 }).items.every(t => t.customerId === 'C10001')).toBe(true);
    expect(list({ country: 'IR', pageSize: 200 }).items.every(t => t.counterpartyCountry === 'IR')).toBe(true);
    expect(list({ q: 'BTC OTC Desk', pageSize: 200 }).items.every(t => t.counterparty === 'BTC OTC Desk' || t.description.includes('BTC OTC Desk'))).toBe(true);
  });
});
