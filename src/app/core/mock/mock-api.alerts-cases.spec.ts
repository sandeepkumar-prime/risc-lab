import { ApiHarness, USERS } from '../../../testing/api-harness';
import { Alert, AlertDetail, Case, CaseDetail, Paged } from '../models';

describe('Mock API · alerts', () => {
  let h: ApiHarness;
  beforeEach(() => (h = new ApiHarness().as(USERS.analyst)));
  const list = (q: Record<string, string | number> = {}) => h.get<Paged<Alert>>('/api/alerts', q);

  describe('GET /api/alerts', () => {
    it('pages 20 at a time by default, newest first', () => {
      const r = list();
      expect(r.total).toBe(249);
      expect(r.items.length).toBe(20);
      expect(r.page).toBe(1);
      expect(r.pageSize).toBe(20);
      for (let i = 1; i < r.items.length; i++) expect(r.items[i - 1].createdAt >= r.items[i].createdAt).toBe(true);
    });

    it('clamps pageSize to 1..200 and page to ≥ 1', () => {
      expect(list({ pageSize: 500 }).items.length).toBe(200);
      expect(list({ pageSize: 0 }).pageSize).toBe(20);
      expect(list({ page: -3 }).page).toBe(1);
      expect(list({ page: 13, pageSize: 20 }).items.length).toBe(9);
      expect(list({ page: 99 }).items.length).toBe(0);
    });

    it('sorts by any field in either direction, ranking priority by severity', () => {
      const asc = list({ sort: 'amount', dir: 'asc', pageSize: 200 }).items;
      for (let i = 1; i < asc.length; i++) expect(asc[i - 1].amount <= asc[i].amount).toBe(true);
      const prio = list({ sort: 'priority', dir: 'desc', pageSize: 5 }).items;
      expect(prio.every(a => a.priority === 'critical')).toBe(true);
    });

    it('treats status=open as new + in_review and accepts CSV filters', () => {
      expect(list({ status: 'open' }).total).toBe(108);
      expect(list({ status: 'closed_fp,closed_tp' }).total).toBe(118);
      expect(list({ status: 'new', priority: 'critical,high' }).items.every(a => a.status === 'new' && (a.priority === 'critical' || a.priority === 'high'))).toBe(true);
    });

    it('filters by scenario, customer and free text', () => {
      expect(list({ scenario: 'structuring' }).total).toBe(20);
      expect(list({ customerId: 'C10063' }).items.every(a => a.customerId === 'C10063')).toBe(true);
      expect(list({ q: 'TM-GEO-01' }).total).toBe(53);
    });

    it('filters by assignee: me, unassigned or a user ID', () => {
      const mine = list({ assignee: 'me', pageSize: 200 }).items;
      expect(mine.every(a => a.assigneeId === 'U001')).toBe(true);
      expect(list({ assignee: 'unassigned', pageSize: 200 }).items.every(a => !a.assigneeId)).toBe(true);
      expect(list({ assignee: 'U005', pageSize: 200 }).items.every(a => a.assigneeId === 'U005')).toBe(true);
    });
  });

  describe('GET /api/alerts/:id', () => {
    it('includes the customer, the rule and the transactions', () => {
      const a = h.get<AlertDetail>('/api/alerts/AL-00051');
      expect(a.customer.id).toBe('C10063');
      expect(a.rule.code).toBe('TM-CASH-01');
      expect(a.transactions.length).toBe(a.transactionIds.length);
    });
    it('returns 404 for an unknown alert', () => expect(h.error('GET', '/api/alerts/AL-99999').status).toBe(404));
  });

  describe('PATCH /api/alerts/:id', () => {
    it('assigning a new alert moves it to in_review and logs the change', () => {
      const a = h.patch<Alert>('/api/alerts/AL-00051', { assigneeId: 'U001' });
      expect(a.assigneeName).toBe('Priya Sharma');
      expect(a.status).toBe('in_review');
      expect(a.timeline[a.timeline.length - 1].message).toBe('Assigned to Priya Sharma');
      expect(h.state.audit[0].action).toBe('ALERT_UPDATED');
    });

    it('unassigns with assigneeId null', () => {
      expect(h.patch<Alert>('/api/alerts/AL-00084', { assigneeId: null }).assigneeId).toBeUndefined();
    });

    it('requires a disposition to close', () => {
      const e = h.error('PATCH', '/api/alerts/AL-00051', { status: 'closed_fp' });
      expect(e.status).toBe(422);
      expect(e.message).toContain('disposition');
      const a = h.patch<Alert>('/api/alerts/AL-00051', { status: 'closed_fp', disposition: 'Payroll deposit, expected activity' });
      expect(a.status).toBe('closed_fp');
      expect(a.timeline[a.timeline.length - 1].type).toBe('disposition');
    });

    it('refuses to change the status of an escalated alert', () => {
      expect(h.error('PATCH', '/api/alerts/AL-00007', { status: 'in_review' }).status).toBe(409);
    });
  });

  describe('notes, bulk assignment and escalation', () => {
    it('adds trimmed notes and rejects empty ones', () => {
      expect(h.error('POST', '/api/alerts/AL-00051/notes', { text: '   ' }).status).toBe(422);
      const n = h.post('/api/alerts/AL-00051/notes', { text: '  Called the branch.  ' });
      expect(n.text).toBe('Called the branch.');
      expect(n.authorName).toBe('Priya Sharma');
    });

    it('bulk-assigns only open alerts', () => {
      const r = h.post('/api/alerts/bulk-assign', { ids: ['AL-00051', 'AL-00084', 'AL-00144'], assigneeId: 'U002' });
      expect(r.updated).toBe(2);
      expect(h.state.alerts.find(a => a.id === 'AL-00144')!.assigneeId).not.toBe('U002');
    });

    it('escalates an open alert into a new case', () => {
      const c = h.post<Case>('/api/alerts/AL-00051/escalate', { title: 'Cash investigation' });
      expect(c.id).toBe('CS-02056');
      expect(c.status).toBe('open');
      expect(c.alertIds).toEqual(['AL-00051']);
      const a = h.state.alerts.find(x => x.id === 'AL-00051')!;
      expect(a.status).toBe('escalated');
      expect(a.caseId).toBe(c.id);
    });

    it('escalates into an existing case, adding the amount and transactions', () => {
      const before = h.state.cases.find(c => c.id === 'CS-02001')!.totalAmount;
      const alert = h.state.alerts.find(a => a.id === 'AL-00051')!;
      const c = h.post<Case>('/api/alerts/AL-00051/escalate', { caseId: 'CS-02001' });
      expect(c.totalAmount).toBe(before + alert.amount);
      expect(c.alertIds).toContain('AL-00051');
    });

    it('refuses to escalate a closed alert', () => {
      expect(h.error('POST', '/api/alerts/AL-00144/escalate', {}).status).toBe(409);
    });
  });
});

describe('Mock API · cases', () => {
  let h: ApiHarness;
  beforeEach(() => (h = new ApiHarness()));
  const transition = (id: string, to: string, comment?: string) => h.post<Case>(`/api/cases/${id}/transition`, { to, comment });

  describe('GET /api/cases', () => {
    beforeEach(() => h.as(USERS.analyst));
    it('lists 55 cases; status=active means not closed or SAR filed', () => {
      expect(h.get<Paged<Case>>('/api/cases').total).toBe(55);
      expect(h.get<Paged<Case>>('/api/cases', { status: 'active' }).total).toBe(25);
    });
    it('filters overdue, priority, type, customer and text', () => {
      const overdue = h.get<Paged<Case>>('/api/cases', { overdue: 'true', pageSize: 200 }).items;
      expect(overdue.every(c => Date.parse(c.dueAt) < Date.now() && !['closed', 'sar_filed'].includes(c.status))).toBe(true);
      expect(h.get<Paged<Case>>('/api/cases', { q: 'CS-02051' }).items[0].id).toBe('CS-02051');
      expect(h.get<Paged<Case>>('/api/cases', { type: 'aml', priority: 'critical', pageSize: 200 }).items.every(c => c.type === 'aml' && c.priority === 'critical')).toBe(true);
    });
    it('returns case detail with customer, alerts and transactions', () => {
      const c = h.get<CaseDetail>('/api/cases/CS-02001');
      expect(c.customer.id).toBe(c.customerId);
      expect(c.alerts.length).toBe(2);
    });
  });

  describe('POST /api/cases', () => {
    it('is forbidden for analysts', () => {
      expect(h.as(USERS.analyst).error('POST', '/api/cases', { title: 'x', customerId: 'C10001' }).status).toBe(403);
    });

    it('validates the title and the customer', () => {
      h.as(USERS.investigator);
      expect(h.error('POST', '/api/cases', { title: ' ', customerId: 'C10001' }).status).toBe(422);
      expect(h.error('POST', '/api/cases', { title: 'x', customerId: 'C0' }).status).toBe(404);
    });

    it('creates a case, sets the SLA from priority and escalates linked alerts', () => {
      const c = h.as(USERS.investigator).post<Case>('/api/cases', { title: '  Funnel account  ', customerId: 'C10063', priority: 'critical', alertIds: ['AL-00051'], assigneeId: 'U004' });
      expect(c.title).toBe('Funnel account');
      expect(c.assigneeName).toBe('Mei Lin');
      expect(Math.round((Date.parse(c.dueAt) - Date.parse(c.createdAt)) / 86_400_000)).toBe(10);
      expect(c.totalAmount).toBe(Math.round(h.state.alerts.find(a => a.id === 'AL-00051')!.amount));
      expect(h.state.alerts.find(a => a.id === 'AL-00051')!.status).toBe('escalated');
      expect(c.timeline.map(e => e.type)).toEqual(['created', 'assignment']);
    });
  });

  describe('POST /api/cases/:id/transition', () => {
    it('allows any role to submit an investigating case for review', () => {
      h.as(USERS.analyst);
      expect(transition('CS-02051', 'pending_review').status).toBe('pending_review');
    });

    it('rejects transitions that are not in the workflow (409)', () => {
      const e = h.as(USERS.officer).error('POST', '/api/cases/CS-02051/transition', { to: 'sar_filed' });
      expect(e.status).toBe(409);
      expect(e.message).toBe('Cannot move a case from Investigating to SAR filed.');
    });

    it('enforces roles on QA transitions (403)', () => {
      const e = h.as(USERS.investigator).error('POST', '/api/cases/CS-02053/transition', { to: 'escalated' });
      expect(e.status).toBe(403);
      expect(e.message).toContain('compliance officer');
    });

    it('requires a comment where the workflow says so (422)', () => {
      expect(h.as(USERS.officer).error('POST', '/api/cases/CS-02053/transition', { to: 'closed' }).status).toBe(422);
      const c = transition('CS-02053', 'closed', 'No suspicious activity');
      expect(c.status).toBe('closed');
      expect(c.resolution).toBe('No suspicious activity');
    });

    it('only marks a case SAR-filed once its SAR is filed', () => {
      h.as(USERS.officer);
      expect(h.error('POST', '/api/cases/CS-02005/transition', { to: 'sar_filed' }).message).toContain('SAR must be filed');
      h.post('/api/sars/SAR-00504/file');
      expect(transition('CS-02005', 'sar_filed').status).toBe('sar_filed');
    });

    it('records the transition on the timeline and in the audit log', () => {
      h.as(USERS.analyst);
      const c = transition('CS-02051', 'pending_review');
      expect(c.timeline[c.timeline.length - 1].message).toBe('Submit for QA review');
      expect(h.state.audit[0].action).toBe('CASE_STATUS_CHANGED');
    });
  });

  describe('PATCH, notes and documents', () => {
    beforeEach(() => h.as(USERS.investigator));

    it('updates priority, summary, title and assignee', () => {
      const c = h.patch<Case>('/api/cases/CS-02051', { priority: 'critical', summary: 'Updated', title: 'New title', assigneeId: 'U005' });
      expect(c.priority).toBe('critical');
      expect(c.summary).toBe('Updated');
      expect(c.title).toBe('New title');
      expect(c.assigneeName).toBe('Carlos Mendes');
    });

    it('adds notes and rejects empty ones', () => {
      expect(h.error('POST', '/api/cases/CS-02051/notes', { text: '' }).status).toBe(422);
      expect(h.post('/api/cases/CS-02051/notes', { text: 'Requested statements' }).authorName).toBe('Mei Lin');
    });

    it('uploads documents up to 10 MB and deletes them', () => {
      expect(h.error('POST', '/api/cases/CS-02051/documents', { name: 'huge.zip', size: 10 * 1024 * 1024 + 1 }).status).toBe(413);
      expect(h.error('POST', '/api/cases/CS-02051/documents', { size: 10 }).status).toBe(422);
      const doc = h.post('/api/cases/CS-02051/documents', { name: 'kyc.pdf', size: 2048 });
      expect(doc.uploadedBy).toBe('Mei Lin');
      expect(h.delete('/api/cases/CS-02051/documents/' + doc.id)).toEqual({ ok: true });
      expect(h.state.cases.find(c => c.id === 'CS-02051')!.documents.some(d => d.id === doc.id)).toBe(false);
      expect(h.error('DELETE', '/api/cases/CS-02051/documents/nope').status).toBe(404);
    });
  });
});
