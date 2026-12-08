import { ApiHarness, USERS } from '../../../testing/api-harness';
import { AuthSession, DashboardSummary, Paged, SearchResults, Alert } from '../models';

describe('Mock API · auth, session and dashboard', () => {
  let h: ApiHarness;
  beforeEach(() => (h = new ApiHarness()));

  describe('POST /api/auth/login', () => {
    it('returns a token, the user and an expiry 8 hours out', () => {
      const s = h.post<AuthSession>('/api/auth/login', { email: USERS.officer, password: 'demo123' });
      expect(s.token).toMatch(/^mock-token\.U007\./);
      expect(s.user.name).toBe('Sarah Whitfield');
      expect(s.user.role).toBe('compliance_officer');
      const hours = (Date.parse(s.expiresAt) - Date.now()) / 3_600_000;
      expect(hours).toBeGreaterThan(7.9);
      expect(hours).toBeLessThanOrEqual(8);
    });

    it('treats the email case-insensitively and trims it', () => {
      expect(h.post<AuthSession>('/api/auth/login', { email: '  MEI.LIN@RiskGuard.Demo ', password: 'demo123' }).user.id).toBe('U004');
    });

    it('rejects a wrong password or unknown email with 401', () => {
      const wrong = h.error('POST', '/api/auth/login', { email: USERS.analyst, password: 'nope' });
      expect(wrong.status).toBe(401);
      expect(wrong.message).toBe('Invalid email or password.');
      expect(h.error('POST', '/api/auth/login', { email: 'ghost@riskguard.demo', password: 'demo123' }).status).toBe(401);
    });

    it('rejects a deactivated account with 403', () => {
      const e = h.error('POST', '/api/auth/login', { email: USERS.inactive, password: 'demo123' });
      expect(e.status).toBe(403);
      expect(e.message).toContain('deactivated');
    });

    it('writes a LOGIN audit entry and updates lastLogin', () => {
      h.as(USERS.analyst);
      expect(h.state.audit[0].action).toBe('LOGIN');
      expect(h.state.audit[0].actor).toBe('Priya Sharma');
      expect(Date.now() - Date.parse(h.state.users[0].lastLogin)).toBeLessThan(5000);
    });
  });

  describe('session enforcement', () => {
    it('requires a token for every non-public route', () => {
      for (const path of ['/api/dashboard/summary', '/api/alerts', '/api/customers', '/api/rules', '/api/users']) {
        const e = h.error('GET', path);
        expect(e.status).toBe(401);
        expect(e.message).toContain('Session expired');
      }
    });

    it('rejects malformed tokens and tokens of users deactivated after sign-in', () => {
      h.token = 'garbage';
      expect(h.error('GET', '/api/auth/me').status).toBe(401);
      h.as(USERS.analyst);
      h.state.users[0].active = false;
      expect(h.error('GET', '/api/auth/me').status).toBe(401);
    });

    it('GET /api/auth/me returns the signed-in user', () => {
      expect(h.as(USERS.admin).get('/api/auth/me').name).toBe('Arjun Mehta');
    });

    it('POST /api/auth/logout records a LOGOUT audit entry', () => {
      h.as(USERS.analyst).post('/api/auth/logout');
      expect(h.state.audit[0].action).toBe('LOGOUT');
    });

    it('returns 404 for unknown routes', () => {
      const e = h.as(USERS.analyst).error('GET', '/api/nope');
      expect(e.status).toBe(404);
      expect(e.message).toBe('No mock route for GET /api/nope');
    });
  });

  describe('GET /api/dashboard/summary', () => {
    let d: DashboardSummary;
    beforeEach(() => (d = h.as(USERS.analyst).get<DashboardSummary>('/api/dashboard/summary')));

    it('counts open alerts consistently with the alert list', () => {
      expect(d.openAlerts).toBe(108);
      expect(d.openAlerts).toBe(h.get<Paged<Alert>>('/api/alerts', { status: 'open' }).total);
    });

    it('reports cases, high-risk customers and the false-positive rate', () => {
      expect(d.openCases).toBe(25);
      expect(d.highRiskCustomers).toBe(13);
      expect(d.falsePositiveRate).toBe(Math.round((85 / 118) * 100));
    });

    it('returns a 30-day trend and a risk distribution covering every customer', () => {
      expect(d.alertTrend.length).toBe(30);
      expect(d.riskDistribution.map(r => r.label)).toEqual(['low', 'medium', 'high', 'critical']);
      expect(d.riskDistribution.reduce((s, r) => s + r.value, 0)).toBe(140);
    });

    it('lists at most 5 top rules (by 30-day alerts), 6 SLA breaches and 8 activity items', () => {
      expect(d.topRules.length).toBe(5);
      expect(d.topRules[0].code).toBe('TM-CASH-01');
      for (let i = 1; i < d.topRules.length; i++) expect(d.topRules[i - 1].alerts >= d.topRules[i].alerts).toBe(true);
      expect(d.slaBreaches.length).toBeLessThanOrEqual(6);
      expect(d.recentActivity.length).toBe(8);
    });

    it('groups alerts by scenario label, largest first', () => {
      const total = d.alertsByScenario.reduce((s, x) => s + x.value, 0);
      expect(total).toBe(249);
      expect(d.alertsByScenario[0].value >= d.alertsByScenario[d.alertsByScenario.length - 1].value).toBe(true);
    });
  });

  describe('GET /api/search', () => {
    beforeEach(() => h.as(USERS.analyst));

    it('returns nothing for queries shorter than 2 characters', () => {
      expect(h.get<SearchResults>('/api/search', { q: 'a' })).toEqual({ customers: [], alerts: [], cases: [] });
    });

    it('finds customers, alerts and cases by ID or name, at most 5 of each', () => {
      expect(h.get<SearchResults>('/api/search', { q: 'C10020' }).customers[0].name).toBe('Leila Rahman');
      expect(h.get<SearchResults>('/api/search', { q: 'AL-00051' }).alerts.length).toBe(1);
      expect(h.get<SearchResults>('/api/search', { q: 'CS-0205' }).cases.length).toBe(5);
      const r = h.get<SearchResults>('/api/search', { q: 'leila' });
      expect(r.customers.length).toBeGreaterThan(0);
      expect(r.customers.length).toBeLessThanOrEqual(5);
    });
  });

  describe('notifications', () => {
    it('lists notifications and marks them all read', () => {
      h.as(USERS.analyst);
      expect(h.get<{ read: boolean }[]>('/api/notifications').filter(n => !n.read).length).toBe(5);
      const after = h.post<{ read: boolean }[]>('/api/notifications/read-all');
      expect(after.every(n => n.read)).toBe(true);
    });
  });
});
