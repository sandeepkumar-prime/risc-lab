import { HttpParams } from '@angular/common/http';
import {
  Alert,
  AlertDetail,
  AlertStatus,
  BacktestResult,
  Case,
  CaseDetail,
  CaseStatus,
  Customer,
  CustomerProfile,
  DashboardSummary,
  OnboardingRequest,
  OnboardingResult,
  Paged,
  RiskLevel,
  Role,
  Rule,
  RuleParam,
  Sar,
  ScreeningHit,
  ScreeningRequest,
  ScreeningRun,
  SearchResults,
  TimelineEvent,
  Transaction,
  User,
  WatchlistEntry,
} from '../models';
import { nameSimilarity } from '../utils/fuzzy-match';
import { evaluateRule } from '../utils/rule-engine';
import { calculateRisk, scoreToLevel } from '../utils/risk-scoring';
import { ALERT_STATUS_LABEL, CASE_STATUS_LABEL, CASE_TRANSITIONS, canTransition, RISK_RANK, SCENARIO_LABEL } from '../utils/workflow';
import { MockDbService } from './mock-db.service';
import { DEMO_PASSWORD } from './seed';

export class ApiError extends Error {
  constructor(public status: number, message: string) {
    super(message);
  }
}

export interface RequestContext {
  method: string;
  params: Record<string, string>;
  query: HttpParams;
  body: any;
  user: User | null;
}

type Handler = (ctx: RequestContext) => unknown;

interface Route {
  method: string;
  pattern: RegExp;
  keys: string[];
  handler: Handler;
  public?: boolean;
}

const DAY = 86_400_000;
const OPEN_ALERT: AlertStatus[] = ['new', 'in_review'];
const ACTIVE_CASE: CaseStatus[] = ['open', 'investigating', 'pending_review', 'escalated'];

function sortValue(item: any, key: string): string | number {
  const v = item[key];
  if (key === 'priority' || key === 'riskLevel' || key === 'severity' || key === 'customerRisk') return RISK_RANK[v as RiskLevel] ?? -1;
  if (typeof v === 'number') return v;
  if (typeof v === 'boolean') return v ? 1 : 0;
  return (v ?? '').toString().toLowerCase();
}

function paginate<T>(items: T[], query: HttpParams, defaultSort: string, defaultDir: 'asc' | 'desc' = 'desc'): Paged<T> {
  const sort = query.get('sort') || defaultSort;
  const dir = (query.get('dir') as 'asc' | 'desc') || defaultDir;
  const page = Math.max(1, Number(query.get('page')) || 1);
  const pageSize = Math.min(200, Math.max(1, Number(query.get('pageSize')) || 20));
  const sorted = [...items].sort((a, b) => {
    const av = sortValue(a, sort);
    const bv = sortValue(b, sort);
    const cmp = av < bv ? -1 : av > bv ? 1 : 0;
    return dir === 'asc' ? cmp : -cmp;
  });
  return { items: sorted.slice((page - 1) * pageSize, page * pageSize), total: items.length, page, pageSize };
}

function textMatch(q: string | null, ...fields: (string | undefined)[]): boolean {
  if (!q) return true;
  const needle = q.toLowerCase().trim();
  return fields.some(f => f?.toLowerCase().includes(needle));
}

function listParam(query: HttpParams, key: string): string[] | null {
  const raw = query.get(key);
  return raw ? raw.split(',').filter(Boolean) : null;
}

export class MockApi {
  private routes: Route[] = [];

  constructor(private db: MockDbService) {
    this.registerRoutes();
  }

  get state() {
    return this.db.state;
  }

  handle(method: string, path: string, query: HttpParams, body: unknown, token: string | null): { status: number; body: unknown } {
    for (const route of this.routes) {
      if (route.method !== method) continue;
      const m = route.pattern.exec(path);
      if (!m) continue;
      const params: Record<string, string> = {};
      route.keys.forEach((k, i) => (params[k] = decodeURIComponent(m[i + 1])));
      const user = this.userFromToken(token);
      if (!route.public && !user) throw new ApiError(401, 'Session expired. Please sign in again.');
      const result = route.handler({ method, params, query, body, user });
      if (method !== 'GET') this.db.save();
      return { status: method === 'POST' ? 201 : 200, body: result ?? null };
    }
    throw new ApiError(404, `No mock route for ${method} ${path}`);
  }

  private userFromToken(token: string | null): User | null {
    const match = token?.match(/^mock-token\.(U\d+)\./);
    const user = match ? this.state.users.find(u => u.id === match[1]) : undefined;
    return user && user.active ? user : null;
  }

  private on(method: string, path: string, handler: Handler, isPublic = false): void {
    const keys: string[] = [];
    const pattern = new RegExp('^' + path.replace(/:(\w+)/g, (_, k) => (keys.push(k), '([^/]+)')) + '$');
    this.routes.push({ method, pattern, keys, handler, public: isPublic });
  }

  private requireRole(ctx: RequestContext, ...roles: Role[]): User {
    const user = ctx.user!;
    if (!roles.includes(user.role)) throw new ApiError(403, 'You do not have permission to perform this action.');
    return user;
  }

  private find<T extends { id: string }>(items: T[], id: string, label: string): T {
    const item = items.find(i => i.id === id);
    if (!item) throw new ApiError(404, `${label} ${id} not found`);
    return item;
  }

  private event(prefix: string, list: TimelineEvent[], actor: string, type: TimelineEvent['type'], message: string): void {
    list.push({ id: `${prefix}-E${list.length + 1}`, at: new Date().toISOString(), actor, type, message });
  }

  private registerRoutes(): void {
    this.authRoutes();
    this.dashboardRoutes();
    this.alertRoutes();
    this.caseRoutes();
    this.customerRoutes();
    this.transactionRoutes();
    this.screeningRoutes();
    this.sarRoutes();
    this.ruleRoutes();
    this.adminRoutes();
  }

  // ---------------------------------------------------------------- auth
  private authRoutes(): void {
    this.on(
      'POST',
      '/api/auth/login',
      ({ body }) => {
        const user = this.state.users.find(u => u.email.toLowerCase() === String(body?.email ?? '').toLowerCase().trim());
        if (!user || body?.password !== DEMO_PASSWORD) throw new ApiError(401, 'Invalid email or password.');
        if (!user.active) throw new ApiError(403, 'This account has been deactivated. Contact your administrator.');
        user.lastLogin = new Date().toISOString();
        this.db.audit(user.name, 'LOGIN', 'session', user.id, 'Signed in');
        return { token: `mock-token.${user.id}.${Date.now()}`, user, expiresAt: new Date(Date.now() + 8 * 3_600_000).toISOString() };
      },
      true,
    );
    this.on('GET', '/api/auth/me', ({ user }) => user);
    this.on('POST', '/api/auth/logout', ({ user }) => {
      this.db.audit(user!.name, 'LOGOUT', 'session', user!.id, 'Signed out');
      return { ok: true };
    });
  }

  // ---------------------------------------------------------------- dashboard
  private dashboardRoutes(): void {
    this.on('GET', '/api/dashboard/summary', (): DashboardSummary => {
      const { alerts, cases, customers, sars, rules, audit } = this.state;
      const now = Date.now();
      const closed = alerts.filter(a => a.status === 'closed_fp' || a.status === 'closed_tp');
      const handling = closed
        .map(a => {
          const end = a.timeline.find(e => e.type === 'disposition');
          return end ? (Date.parse(end.at) - Date.parse(a.createdAt)) / 3_600_000 : null;
        })
        .filter((h): h is number => h !== null);

      const trend = Array.from({ length: 30 }, (_, i) => {
        const dayStart = new Date(now - (29 - i) * DAY);
        dayStart.setHours(0, 0, 0, 0);
        const start = dayStart.getTime();
        return {
          label: dayStart.toLocaleDateString('en-US', { month: 'short', day: 'numeric' }),
          value: alerts.filter(a => {
            const t = Date.parse(a.createdAt);
            return t >= start && t < start + DAY;
          }).length,
        };
      });

      const count = <T>(items: T[], key: (i: T) => string) =>
        Object.entries(items.reduce<Record<string, number>>((m, i) => ((m[key(i)] = (m[key(i)] ?? 0) + 1), m), {})).map(([label, value]) => ({ label, value }));

      return {
        openAlerts: alerts.filter(a => OPEN_ALERT.includes(a.status)).length,
        newAlertsToday: alerts.filter(a => now - Date.parse(a.createdAt) < DAY).length,
        openCases: cases.filter(c => ACTIVE_CASE.includes(c.status)).length,
        overdueCases: cases.filter(c => ACTIVE_CASE.includes(c.status) && Date.parse(c.dueAt) < now).length,
        highRiskCustomers: customers.filter(c => c.riskLevel === 'high' || c.riskLevel === 'critical').length,
        sarsFiledYtd: sars.filter(s => s.status === 'filed' && s.filedAt && now - Date.parse(s.filedAt) < 365 * DAY).length,
        falsePositiveRate: closed.length ? Math.round((closed.filter(a => a.status === 'closed_fp').length / closed.length) * 100) : 0,
        avgHandlingHours: handling.length ? Math.round(handling.reduce((s, h) => s + h, 0) / handling.length) : 0,
        alertTrend: trend,
        alertsByScenario: count(alerts, a => SCENARIO_LABEL[a.scenario]).sort((a, b) => b.value - a.value),
        casesByStatus: count(cases, c => CASE_STATUS_LABEL[c.status]),
        riskDistribution: (['low', 'medium', 'high', 'critical'] as RiskLevel[]).map(l => ({ label: l, value: customers.filter(c => c.riskLevel === l).length })),
        topRules: [...rules].sort((a, b) => b.alertsLast30 - a.alertsLast30).slice(0, 5).map(r => ({ id: r.id, code: r.code, name: r.name, alerts: r.alertsLast30, fpRate: r.falsePositiveRate })),
        slaBreaches: alerts
          .filter(a => OPEN_ALERT.includes(a.status) && Date.parse(a.dueAt) < now + DAY)
          .sort((a, b) => a.dueAt.localeCompare(b.dueAt))
          .slice(0, 6),
        recentActivity: audit.slice(0, 8),
      };
    });

    this.on('GET', '/api/search', ({ query }): SearchResults => {
      const q = query.get('q') ?? '';
      if (q.trim().length < 2) return { customers: [], alerts: [], cases: [] };
      return {
        customers: this.state.customers.filter(c => textMatch(q, c.id, c.name, c.email)).slice(0, 5),
        alerts: this.state.alerts.filter(a => textMatch(q, a.id, a.customerName, a.ruleCode)).slice(0, 5),
        cases: this.state.cases.filter(c => textMatch(q, c.id, c.title, c.customerName)).slice(0, 5),
      };
    });

    this.on('GET', '/api/notifications', () => this.state.notifications);
    this.on('POST', '/api/notifications/read-all', () => {
      this.state.notifications.forEach(n => (n.read = true));
      return this.state.notifications;
    });
  }

  // ---------------------------------------------------------------- alerts
  private alertRoutes(): void {
    this.on('GET', '/api/alerts', ({ query, user }) => {
      const status = listParam(query, 'status');
      const priority = listParam(query, 'priority');
      const scenario = listParam(query, 'scenario');
      const assignee = query.get('assignee');
      const customerId = query.get('customerId');
      const q = query.get('q');
      const items = this.state.alerts.filter(
        a =>
          (!status || status.includes(a.status) || (status.includes('open') && OPEN_ALERT.includes(a.status))) &&
          (!priority || priority.includes(a.priority)) &&
          (!scenario || scenario.includes(a.scenario)) &&
          (!customerId || a.customerId === customerId) &&
          (!assignee || (assignee === 'me' ? a.assigneeId === user!.id : assignee === 'unassigned' ? !a.assigneeId : a.assigneeId === assignee)) &&
          textMatch(q, a.id, a.customerName, a.ruleCode, a.ruleName),
      );
      return paginate(items, query, 'createdAt');
    });

    this.on('GET', '/api/alerts/:id', ({ params }): AlertDetail => {
      const alert = this.find(this.state.alerts, params['id'], 'Alert');
      return {
        ...alert,
        customer: this.find(this.state.customers, alert.customerId, 'Customer'),
        rule: this.find(this.state.rules, alert.ruleId, 'Rule'),
        transactions: this.state.transactions.filter(t => alert.transactionIds.includes(t.id)),
      };
    });

    this.on('PATCH', '/api/alerts/:id', ({ params, body, user }) => {
      const alert = this.find(this.state.alerts, params['id'], 'Alert');
      if (alert.status === 'escalated' && body.status && body.status !== 'escalated') throw new ApiError(409, 'Escalated alerts are managed through their case.');
      if ('assigneeId' in body) {
        const assignee = body.assigneeId ? this.find(this.state.users, body.assigneeId, 'User') : undefined;
        alert.assigneeId = assignee?.id;
        alert.assigneeName = assignee?.name;
        this.event(alert.id, alert.timeline, user!.name, 'assignment', assignee ? `Assigned to ${assignee.name}` : 'Unassigned');
        if (assignee && alert.status === 'new') alert.status = 'in_review';
      }
      if (body.status && body.status !== alert.status) {
        if ((body.status === 'closed_fp' || body.status === 'closed_tp') && !body.disposition?.trim()) throw new ApiError(422, 'A disposition reason is required to close an alert.');
        alert.status = body.status;
        alert.disposition = body.disposition;
        this.event(alert.id, alert.timeline, user!.name, body.disposition ? 'disposition' : 'status', body.disposition ? `${ALERT_STATUS_LABEL[alert.status]}: ${body.disposition}` : `Status changed to ${ALERT_STATUS_LABEL[alert.status]}`);
      }
      this.db.audit(user!.name, 'ALERT_UPDATED', 'alert', alert.id, alert.timeline[alert.timeline.length - 1].message);
      return alert;
    });

    this.on('POST', '/api/alerts/bulk-assign', ({ body, user }) => {
      const assignee = body.assigneeId ? this.find(this.state.users, body.assigneeId, 'User') : undefined;
      const ids: string[] = body.ids ?? [];
      const updated = this.state.alerts.filter(a => ids.includes(a.id) && OPEN_ALERT.includes(a.status));
      updated.forEach(a => {
        a.assigneeId = assignee?.id;
        a.assigneeName = assignee?.name;
        if (assignee && a.status === 'new') a.status = 'in_review';
        this.event(a.id, a.timeline, user!.name, 'assignment', assignee ? `Assigned to ${assignee.name}` : 'Unassigned');
      });
      this.db.audit(user!.name, 'ALERT_BULK_ASSIGN', 'alert', ids.join(','), `${updated.length} alert(s) assigned to ${assignee?.name ?? 'nobody'}`);
      return { updated: updated.length };
    });

    this.on('POST', '/api/alerts/:id/notes', ({ params, body, user }) => {
      const alert = this.find(this.state.alerts, params['id'], 'Alert');
      if (!body.text?.trim()) throw new ApiError(422, 'Note text is required.');
      const n = { id: `${alert.id}-N${alert.notes.length + 1}`, authorId: user!.id, authorName: user!.name, createdAt: new Date().toISOString(), text: body.text.trim() };
      alert.notes.push(n);
      this.event(alert.id, alert.timeline, user!.name, 'note', 'Added a note');
      return n;
    });

    this.on('POST', '/api/alerts/:id/escalate', ({ params, body, user }) => {
      const alert = this.find(this.state.alerts, params['id'], 'Alert');
      if (!OPEN_ALERT.includes(alert.status)) throw new ApiError(409, 'Only open alerts can be escalated.');
      let target: Case;
      if (body.caseId) {
        target = this.find(this.state.cases, body.caseId, 'Case');
        target.alertIds.push(alert.id);
        target.transactionIds.push(...alert.transactionIds.filter(t => !target.transactionIds.includes(t)));
        target.totalAmount += alert.amount;
        this.event(target.id, target.timeline, user!.name, 'alert', `Linked ${alert.id}`);
      } else {
        target = this.createCase(
          { title: body.title || `${alert.customerName} – ${alert.ruleName}`, type: 'aml', customerId: alert.customerId, priority: alert.priority, summary: body.summary || `Escalated from ${alert.id}: ${alert.ruleName}.`, alertIds: [alert.id], assigneeId: body.assigneeId },
          user!,
        );
      }
      alert.status = 'escalated';
      alert.caseId = target.id;
      this.event(alert.id, alert.timeline, user!.name, 'status', `Escalated to case ${target.id}`);
      this.db.audit(user!.name, 'ALERT_ESCALATED', 'alert', alert.id, `Escalated to ${target.id}`);
      return target;
    });
  }

  // ---------------------------------------------------------------- cases
  private createCase(body: any, user: User): Case {
    const customer = this.find(this.state.customers, body.customerId, 'Customer');
    if (!body.title?.trim()) throw new ApiError(422, 'Case title is required.');
    const alerts = this.state.alerts.filter(a => (body.alertIds ?? []).includes(a.id));
    const assignee = body.assigneeId ? this.find(this.state.users, body.assigneeId, 'User') : undefined;
    const priority: RiskLevel = body.priority ?? 'medium';
    const now = Date.now();
    const id = this.db.nextId('CS-', this.state.cases);
    const transactionIds = alerts.flatMap(a => a.transactionIds);
    const c: Case = {
      id,
      title: body.title.trim(),
      type: body.type ?? 'aml',
      customerId: customer.id,
      customerName: customer.name,
      status: 'open',
      priority,
      assigneeId: assignee?.id,
      assigneeName: assignee?.name,
      createdAt: new Date(now).toISOString(),
      updatedAt: new Date(now).toISOString(),
      dueAt: new Date(now + ({ critical: 10, high: 20, medium: 30, low: 45 }[priority]) * DAY).toISOString(),
      alertIds: alerts.map(a => a.id),
      transactionIds,
      totalAmount: Math.round(alerts.reduce((s, a) => s + a.amount, 0)),
      summary: body.summary ?? '',
      notes: [],
      timeline: [],
      documents: [],
    };
    this.event(id, c.timeline, user.name, 'created', alerts.length ? `Case created from ${alerts.map(a => a.id).join(', ')}` : 'Case created manually');
    if (assignee) this.event(id, c.timeline, user.name, 'assignment', `Assigned to ${assignee.name}`);
    alerts.forEach(a => {
      a.caseId = id;
      if (OPEN_ALERT.includes(a.status)) a.status = 'escalated';
    });
    this.state.cases.unshift(c);
    this.db.audit(user.name, 'CASE_CREATED', 'case', id, c.title);
    return c;
  }

  private caseRoutes(): void {
    this.on('GET', '/api/cases', ({ query, user }) => {
      const status = listParam(query, 'status');
      const priority = listParam(query, 'priority');
      const type = listParam(query, 'type');
      const assignee = query.get('assignee');
      const customerId = query.get('customerId');
      const overdue = query.get('overdue') === 'true';
      const q = query.get('q');
      const now = Date.now();
      const items = this.state.cases.filter(
        c =>
          (!status || status.includes(c.status) || (status.includes('active') && ACTIVE_CASE.includes(c.status))) &&
          (!priority || priority.includes(c.priority)) &&
          (!type || type.includes(c.type)) &&
          (!customerId || c.customerId === customerId) &&
          (!overdue || (ACTIVE_CASE.includes(c.status) && Date.parse(c.dueAt) < now)) &&
          (!assignee || (assignee === 'me' ? c.assigneeId === user!.id : assignee === 'unassigned' ? !c.assigneeId : c.assigneeId === assignee)) &&
          textMatch(q, c.id, c.title, c.customerName),
      );
      return paginate(items, query, 'updatedAt');
    });

    this.on('GET', '/api/cases/:id', ({ params }): CaseDetail => {
      const c = this.find(this.state.cases, params['id'], 'Case');
      return {
        ...c,
        customer: this.find(this.state.customers, c.customerId, 'Customer'),
        alerts: this.state.alerts.filter(a => c.alertIds.includes(a.id)),
        transactions: this.state.transactions.filter(t => c.transactionIds.includes(t.id)),
      };
    });

    this.on('POST', '/api/cases', ({ body, user }) => {
      this.requireRole({ user } as RequestContext, 'investigator', 'compliance_officer', 'admin');
      return this.createCase(body, user!);
    });

    this.on('PATCH', '/api/cases/:id', ({ params, body, user }) => {
      const c = this.find(this.state.cases, params['id'], 'Case');
      if ('assigneeId' in body) {
        const assignee = body.assigneeId ? this.find(this.state.users, body.assigneeId, 'User') : undefined;
        c.assigneeId = assignee?.id;
        c.assigneeName = assignee?.name;
        this.event(c.id, c.timeline, user!.name, 'assignment', assignee ? `Assigned to ${assignee.name}` : 'Unassigned');
      }
      if (body.priority && body.priority !== c.priority) {
        this.event(c.id, c.timeline, user!.name, 'status', `Priority changed from ${c.priority} to ${body.priority}`);
        c.priority = body.priority;
      }
      if (typeof body.summary === 'string') c.summary = body.summary;
      if (typeof body.title === 'string' && body.title.trim()) c.title = body.title.trim();
      c.updatedAt = new Date().toISOString();
      this.db.audit(user!.name, 'CASE_UPDATED', 'case', c.id, 'Case details updated');
      return c;
    });

    this.on('POST', '/api/cases/:id/transition', ({ params, body, user }) => {
      const c = this.find(this.state.cases, params['id'], 'Case');
      const transition = CASE_TRANSITIONS[c.status].find(t => t.to === body.to);
      if (!transition) throw new ApiError(409, `Cannot move a case from ${CASE_STATUS_LABEL[c.status]} to ${CASE_STATUS_LABEL[body.to as CaseStatus] ?? body.to}.`);
      if (!canTransition(transition, user!.role)) throw new ApiError(403, `Only ${transition.roles!.join(' / ').replace(/_/g, ' ')} can ${transition.label.toLowerCase()}.`);
      if (transition.requiresComment && !body.comment?.trim()) throw new ApiError(422, 'A comment is required for this action.');
      if (body.to === 'sar_filed') {
        const sar = c.sarId ? this.state.sars.find(s => s.id === c.sarId) : undefined;
        if (!sar || sar.status !== 'filed') throw new ApiError(409, 'The linked SAR must be filed before the case can be marked as SAR filed.');
      }
      c.status = body.to;
      if (body.to === 'closed') c.resolution = body.comment;
      c.updatedAt = new Date().toISOString();
      this.event(c.id, c.timeline, user!.name, 'status', `${transition.label}${body.comment ? ` – “${body.comment.trim()}”` : ''}`);
      this.db.audit(user!.name, 'CASE_STATUS_CHANGED', 'case', c.id, `Status → ${CASE_STATUS_LABEL[c.status]}`);
      return c;
    });

    this.on('POST', '/api/cases/:id/notes', ({ params, body, user }) => {
      const c = this.find(this.state.cases, params['id'], 'Case');
      if (!body.text?.trim()) throw new ApiError(422, 'Note text is required.');
      const n = { id: `${c.id}-N${c.notes.length + 1}`, authorId: user!.id, authorName: user!.name, createdAt: new Date().toISOString(), text: body.text.trim() };
      c.notes.push(n);
      c.updatedAt = n.createdAt;
      this.event(c.id, c.timeline, user!.name, 'note', 'Added an investigation note');
      return n;
    });

    this.on('POST', '/api/cases/:id/documents', ({ params, body, user }) => {
      const c = this.find(this.state.cases, params['id'], 'Case');
      if (!body.name) throw new ApiError(422, 'File name is required.');
      if (body.size > 10 * 1024 * 1024) throw new ApiError(413, 'Files larger than 10 MB are not accepted.');
      const doc = { id: `${c.id}-F${c.documents.length + 1}-${Date.now() % 10000}`, name: body.name, size: body.size ?? 0, uploadedBy: user!.name, uploadedAt: new Date().toISOString() };
      c.documents.push(doc);
      this.event(c.id, c.timeline, user!.name, 'document', `Uploaded ${doc.name}`);
      return doc;
    });

    this.on('DELETE', '/api/cases/:id/documents/:docId', ({ params, user }) => {
      const c = this.find(this.state.cases, params['id'], 'Case');
      const doc = this.find(c.documents, params['docId'], 'Document');
      c.documents = c.documents.filter(d => d.id !== doc.id);
      this.event(c.id, c.timeline, user!.name, 'document', `Removed ${doc.name}`);
      return { ok: true };
    });
  }

  // ---------------------------------------------------------------- customers
  private customerRoutes(): void {
    this.on('GET', '/api/customers', ({ query }) => {
      const risk = listParam(query, 'riskLevel');
      const kyc = listParam(query, 'kycStatus');
      const type = query.get('type');
      const segment = listParam(query, 'segment');
      const country = query.get('country');
      const flags = listParam(query, 'flags');
      const reviewDue = query.get('reviewDue') === 'true';
      const q = query.get('q');
      const now = Date.now();
      const items = this.state.customers.filter(
        c =>
          (!risk || risk.includes(c.riskLevel)) &&
          (!kyc || kyc.includes(c.kycStatus)) &&
          (!type || c.type === type) &&
          (!segment || segment.includes(c.segment)) &&
          (!country || c.country === country) &&
          (!flags || flags.every(f => (f === 'pep' ? c.pep : f === 'sanctions' ? c.sanctionsHit : f === 'media' ? c.adverseMedia : true))) &&
          (!reviewDue || Date.parse(c.nextReviewAt) < now + 30 * DAY) &&
          textMatch(q, c.id, c.name, c.email, c.industry),
      );
      return paginate(items, query, 'riskScore');
    });

    this.on('GET', '/api/customers/:id', ({ params }): CustomerProfile => {
      const customer = this.find(this.state.customers, params['id'], 'Customer');
      const txns = this.state.transactions.filter(t => t.customerId === customer.id);
      const now = new Date();
      const monthlyActivity = Array.from({ length: 4 }, (_, i) => {
        const d = new Date(now.getFullYear(), now.getMonth() - (3 - i), 1);
        const next = new Date(d.getFullYear(), d.getMonth() + 1, 1);
        const inMonth = txns.filter(t => Date.parse(t.date) >= d.getTime() && Date.parse(t.date) < next.getTime());
        return {
          label: d.toLocaleDateString('en-US', { month: 'short' }),
          inflow: Math.round(inMonth.filter(t => t.direction === 'in').reduce((s, t) => s + t.amount, 0)),
          outflow: Math.round(inMonth.filter(t => t.direction === 'out').reduce((s, t) => s + t.amount, 0)),
        };
      });
      const channels = txns.reduce<Record<string, number>>((m, t) => ((m[t.channel] = (m[t.channel] ?? 0) + t.amount), m), {});
      return {
        customer,
        alerts: this.state.alerts.filter(a => a.customerId === customer.id),
        cases: this.state.cases.filter(c => c.customerId === customer.id),
        monthlyActivity,
        channelMix: Object.entries(channels).map(([label, value]) => ({ label, value: Math.round(value) })).sort((a, b) => b.value - a.value),
      };
    });

    this.on('POST', '/api/customers', ({ body, user }): OnboardingResult => {
      const req = body as OnboardingRequest;
      if (!req.name?.trim() || !req.country || !req.email) throw new ApiError(422, 'Name, country and email are required.');
      if (this.state.customers.some(c => c.email.toLowerCase() === req.email.toLowerCase())) throw new ApiError(409, 'A customer with this email already exists.');
      const screening = this.screen({ name: req.name, country: req.country, threshold: 88, sources: ['OFAC SDN', 'UN Consolidated', 'EU Sanctions', 'UK HMT', 'PEP'] });
      const sanctionsHit = screening.some(h => h.entry.source !== 'PEP' && h.score >= 92);
      const pep = req.pep || screening.some(h => h.entry.source === 'PEP' && h.score >= 92);
      const risk = calculateRisk({ ...req, pep, sanctionsHit });
      const now = Date.now();
      const id = this.db.nextId('C', this.state.customers);
      const decision: OnboardingResult['decision'] = sanctionsHit ? 'blocked' : risk.level === 'high' || risk.level === 'critical' ? 'edd_required' : 'approved';
      const customer: Customer = {
        id,
        name: req.name.trim(),
        type: req.type,
        segment: req.segment,
        country: req.country,
        nationality: req.type === 'individual' ? req.country : undefined,
        dob: req.dob || undefined,
        industry: req.industry,
        occupation: req.occupation || undefined,
        email: req.email.trim(),
        phone: req.phone,
        address: req.address,
        onboardedAt: new Date(now).toISOString(),
        nextReviewAt: new Date(now + (risk.level === 'low' ? 1095 : risk.level === 'medium' ? 730 : 365) * DAY).toISOString(),
        riskScore: risk.score,
        riskLevel: risk.level,
        riskFactors: risk.factors,
        kycStatus: decision === 'approved' ? 'verified' : decision === 'blocked' ? 'rejected' : 'pending',
        pep,
        sanctionsHit,
        adverseMedia: req.adverseMedia,
        expectedMonthlyVolume: req.expectedMonthlyVolume,
        accounts: decision === 'blocked' ? [] : [{ id: `${id}-A1`, number: `${1000 + (now % 9000)}-${100000 + (now % 900000)}-01`, type: req.accountType, currency: req.currency, balance: 0, openedAt: new Date(now).toISOString(), status: 'active' }],
        documents: req.documents.map((t, i) => ({ id: `${id}-D${i + 1}`, type: t, status: 'pending', uploadedAt: new Date(now).toISOString() })),
        relationshipManager: user!.name,
      };
      this.state.customers.unshift(customer);
      this.db.audit(user!.name, 'CUSTOMER_ONBOARDED', 'customer', id, `${customer.name} onboarded (${decision}, risk ${risk.score})`);
      return { customer, screening, decision };
    });

    this.on('PATCH', '/api/customers/:id', ({ params, body, user }) => {
      const c = this.find(this.state.customers, params['id'], 'Customer');
      if (body.action === 'complete_review') {
        c.kycStatus = 'verified';
        c.documents.forEach(d => d.status === 'pending' && (d.status = 'verified'));
        c.nextReviewAt = new Date(Date.now() + (c.riskLevel === 'low' ? 1095 : c.riskLevel === 'medium' ? 730 : 365) * DAY).toISOString();
        this.db.audit(user!.name, 'KYC_REVIEW_COMPLETED', 'customer', c.id, 'Periodic KYC review completed');
      }
      if (body.riskOverride) {
        this.requireRole({ user } as RequestContext, 'compliance_officer', 'admin');
        c.riskLevel = body.riskOverride;
        this.db.audit(user!.name, 'RISK_OVERRIDE', 'customer', c.id, `Risk level overridden to ${body.riskOverride}: ${body.reason ?? ''}`);
      }
      if (body.accountId && body.accountStatus) {
        const account = this.find(c.accounts, body.accountId, 'Account');
        account.status = body.accountStatus;
        this.db.audit(user!.name, 'ACCOUNT_STATUS_CHANGED', 'customer', c.id, `${account.number} → ${body.accountStatus}`);
      }
      return c;
    });
  }

  // ---------------------------------------------------------------- transactions
  private transactionRoutes(): void {
    this.on('GET', '/api/transactions', ({ query }) => {
      const customerId = query.get('customerId');
      const channel = listParam(query, 'channel');
      const direction = query.get('direction');
      const flagged = query.get('flagged');
      const country = query.get('country');
      const min = Number(query.get('minAmount')) || 0;
      const max = Number(query.get('maxAmount')) || Infinity;
      const from = query.get('from') ? Date.parse(query.get('from')!) : -Infinity;
      const to = query.get('to') ? Date.parse(query.get('to')!) + DAY : Infinity;
      const q = query.get('q');
      const items = this.state.transactions.filter(t => {
        const time = Date.parse(t.date);
        return (
          (!customerId || t.customerId === customerId) &&
          (!channel || channel.includes(t.channel)) &&
          (!direction || t.direction === direction) &&
          (!flagged || String(t.flagged) === flagged) &&
          (!country || t.counterpartyCountry === country) &&
          t.amount >= min &&
          t.amount <= max &&
          time >= from &&
          time < to &&
          textMatch(q, t.id, t.customerName, t.counterparty, t.description)
        );
      });
      const page = paginate<Transaction>(items, query, 'date');
      return {
        ...page,
        totals: {
          inflow: Math.round(items.filter(t => t.direction === 'in').reduce((s, t) => s + t.amount, 0)),
          outflow: Math.round(items.filter(t => t.direction === 'out').reduce((s, t) => s + t.amount, 0)),
          flagged: items.filter(t => t.flagged).length,
        },
      };
    });
  }

  // ---------------------------------------------------------------- screening
  private screen(req: ScreeningRequest): ScreeningHit[] {
    return this.state.watchlist
      .filter(e => (!req.sources?.length || req.sources.includes(e.source)) && (!req.type || e.type === req.type))
      .map(entry => {
        const best = [entry.name, ...entry.aliases]
          .map(n => ({ n, s: nameSimilarity(req.name, n) }))
          .sort((a, b) => b.s - a.s)[0];
        const countryBoost = req.country && req.country === entry.country ? 3 : 0;
        return { entry, score: Math.min(100, best.s + countryBoost), matchedOn: best.n };
      })
      .filter(h => h.score >= req.threshold)
      .sort((a, b) => b.score - a.score)
      .slice(0, 25);
  }

  private screeningRoutes(): void {
    this.on('GET', '/api/watchlist', ({ query }) => {
      const source = listParam(query, 'source');
      const type = query.get('type');
      const q = query.get('q');
      const items = this.state.watchlist.filter(
        (e: WatchlistEntry) => (!source || source.includes(e.source)) && (!type || e.type === type) && textMatch(q, e.id, e.name, e.program, ...e.aliases),
      );
      return paginate(items, query, 'addedAt');
    });

    this.on('POST', '/api/screening/search', ({ body, user }): ScreeningRun => {
      const req = body as ScreeningRequest;
      if (!req.name || req.name.trim().length < 2) throw new ApiError(422, 'Enter at least 2 characters to screen.');
      const hits = this.screen(req);
      const run: ScreeningRun = {
        id: this.db.nextId('SCR-', this.state.screenings),
        query: req.name.trim(),
        country: req.country || undefined,
        at: new Date().toISOString(),
        by: user!.name,
        hitCount: hits.length,
        topScore: hits[0]?.score ?? 0,
        decision: hits.length ? 'pending' : 'cleared',
        hits,
      };
      this.state.screenings.unshift(run);
      this.db.audit(user!.name, 'SCREENING_RUN', 'screening', run.id, `Screened “${run.query}” – ${hits.length} potential match(es)`);
      return run;
    });

    this.on('GET', '/api/screening/history', ({ query }) => {
      const decision = listParam(query, 'decision');
      const q = query.get('q');
      const items = this.state.screenings.filter(s => (!decision || decision.includes(s.decision)) && textMatch(q, s.id, s.query, s.by));
      return paginate(items, query, 'at');
    });

    this.on('PATCH', '/api/screening/history/:id', ({ params, body, user }) => {
      const run = this.find(this.state.screenings, params['id'], 'Screening');
      run.decision = body.decision;
      this.db.audit(user!.name, 'SCREENING_DECISION', 'screening', run.id, `Decision: ${body.decision}${body.comment ? ` – ${body.comment}` : ''}`);
      return run;
    });
  }

  // ---------------------------------------------------------------- SAR
  private sarRoutes(): void {
    const editable: Sar['status'][] = ['draft', 'rejected'];

    this.on('GET', '/api/sars', ({ query }) => {
      const status = listParam(query, 'status');
      const jurisdiction = query.get('jurisdiction');
      const q = query.get('q');
      const items = this.state.sars.filter(s => (!status || status.includes(s.status)) && (!jurisdiction || s.jurisdiction === jurisdiction) && textMatch(q, s.id, s.customerName, s.caseId, s.referenceNo));
      return paginate(items, query, 'updatedAt');
    });

    this.on('GET', '/api/sars/:id', ({ params }) => this.find(this.state.sars, params['id'], 'SAR'));

    this.on('POST', '/api/sars', ({ body, user }) => {
      this.requireRole({ user } as RequestContext, 'investigator', 'compliance_officer', 'admin');
      const c = this.find(this.state.cases, body.caseId, 'Case');
      if (c.sarId) throw new ApiError(409, `Case ${c.id} already has SAR ${c.sarId}.`);
      const txns = this.state.transactions.filter(t => c.transactionIds.includes(t.id)).sort((a, b) => a.date.localeCompare(b.date));
      const now = new Date().toISOString();
      const sar: Sar = {
        id: this.db.nextId('SAR-', this.state.sars),
        caseId: c.id,
        customerId: c.customerId,
        customerName: c.customerName,
        status: 'draft',
        jurisdiction: 'FinCEN (US)',
        createdAt: now,
        updatedAt: now,
        amount: c.totalAmount,
        activityStart: txns[0]?.date ?? c.createdAt,
        activityEnd: txns[txns.length - 1]?.date ?? c.createdAt,
        typologies: [],
        subjects: [{ name: c.customerName, role: 'Primary subject', idNumber: c.customerId }],
        narrative: c.summary,
        preparedBy: user!.name,
      };
      c.sarId = sar.id;
      this.event(c.id, c.timeline, user!.name, 'sar', `SAR ${sar.id} drafted`);
      this.state.sars.unshift(sar);
      this.db.audit(user!.name, 'SAR_DRAFTED', 'sar', sar.id, `Drafted from ${c.id}`);
      return sar;
    });

    this.on('PUT', '/api/sars/:id', ({ params, body, user }) => {
      const sar = this.find(this.state.sars, params['id'], 'SAR');
      if (!editable.includes(sar.status)) throw new ApiError(409, 'Only draft or returned SARs can be edited.');
      const { jurisdiction, amount, activityStart, activityEnd, typologies, subjects, narrative } = body;
      Object.assign(sar, { jurisdiction, amount, activityStart, activityEnd, typologies, subjects, narrative, updatedAt: new Date().toISOString() });
      this.db.audit(user!.name, 'SAR_UPDATED', 'sar', sar.id, 'Draft saved');
      return sar;
    });

    const transition = (action: string, from: Sar['status'][], to: Sar['status'], roles: Role[] | null, apply?: (sar: Sar, ctx: RequestContext) => void) =>
      this.on('POST', `/api/sars/:id/${action}`, ctx => {
        if (roles) this.requireRole(ctx, ...roles);
        const sar = this.find(this.state.sars, ctx.params['id'], 'SAR');
        if (!from.includes(sar.status)) throw new ApiError(409, `Cannot ${action} a SAR that is ${sar.status.replace('_', ' ')}.`);
        apply?.(sar, ctx);
        sar.status = to;
        sar.updatedAt = new Date().toISOString();
        const c = this.state.cases.find(x => x.id === sar.caseId);
        if (c) this.event(c.id, c.timeline, ctx.user!.name, 'sar', `SAR ${sar.id} ${to.replace('_', ' ')}`);
        this.db.audit(ctx.user!.name, `SAR_${action.toUpperCase()}`, 'sar', sar.id, `Status → ${to}`);
        return sar;
      });

    transition('submit', editable, 'in_review', null, sar => {
      const problems: string[] = [];
      if (sar.narrative.trim().length < 200) problems.push('narrative must be at least 200 characters');
      if (!sar.typologies.length) problems.push('select at least one typology');
      if (!sar.subjects.length) problems.push('add at least one subject');
      if (problems.length) throw new ApiError(422, `SAR is incomplete: ${problems.join('; ')}.`);
    });
    transition('approve', ['in_review'], 'approved', ['compliance_officer', 'admin'], (sar, ctx) => {
      if (sar.preparedBy === ctx.user!.name) throw new ApiError(409, 'Four-eyes principle: the preparer cannot approve their own SAR.');
      sar.reviewer = ctx.user!.name;
      sar.reviewComment = ctx.body?.comment;
    });
    transition('reject', ['in_review', 'approved'], 'rejected', ['compliance_officer', 'admin'], (sar, ctx) => {
      if (!ctx.body?.comment?.trim()) throw new ApiError(422, 'Provide feedback for the preparer.');
      sar.reviewer = ctx.user!.name;
      sar.reviewComment = ctx.body.comment;
    });
    transition('file', ['approved'], 'filed', ['compliance_officer', 'admin'], sar => {
      sar.filedAt = new Date().toISOString();
      sar.referenceNo = `${sar.jurisdiction.split(' ')[0].replace(/\W/g, '')}-${31000000 + Math.floor(Math.random() * 999999)}`;
    });
  }

  // ---------------------------------------------------------------- rules
  private ruleRoutes(): void {
    this.on('GET', '/api/rules', () => this.state.rules);
    this.on('GET', '/api/rules/:id', ({ params }) => this.find(this.state.rules, params['id'], 'Rule'));

    this.on('PUT', '/api/rules/:id', ctx => {
      const user = this.requireRole(ctx, 'compliance_officer', 'admin');
      const rule = this.find(this.state.rules, ctx.params['id'], 'Rule');
      const { enabled, severity, description, params } = ctx.body as Partial<Rule>;
      if (params) {
        for (const p of params) {
          const def = rule.params.find(x => x.key === p.key);
          if (!def) throw new ApiError(422, `Unknown parameter ${p.key}`);
          if (p.value < def.min || p.value > def.max) throw new ApiError(422, `${def.label} must be between ${def.min} and ${def.max}.`);
        }
        rule.params = rule.params.map(def => ({ ...def, value: params.find(p => p.key === def.key)?.value ?? def.value }));
      }
      if (typeof enabled === 'boolean') rule.enabled = enabled;
      if (severity) rule.severity = severity;
      if (typeof description === 'string') rule.description = description;
      rule.version += 1;
      rule.updatedAt = new Date().toISOString();
      rule.updatedBy = user.name;
      this.db.audit(user.name, 'RULE_UPDATED', 'rule', rule.id, `${rule.code} saved as v${rule.version}${typeof enabled === 'boolean' ? (enabled ? ' (enabled)' : ' (disabled)') : ''}`);
      return rule;
    });

    this.on('POST', '/api/rules/:id/backtest', ({ params, body }): BacktestResult => {
      const rule = this.find(this.state.rules, params['id'], 'Rule');
      const candidate: Pick<Rule, 'category' | 'params'> = {
        category: rule.category,
        params: rule.params.map((p: RuleParam) => ({ ...p, value: (body?.params as RuleParam[] | undefined)?.find(x => x.key === p.key)?.value ?? p.value })),
      };
      const days = Number(body?.days) || 90;
      const since = Date.now() - days * DAY;
      const txns = this.state.transactions.filter(t => Date.parse(t.date) >= since);
      const hits = evaluateRule(candidate, txns);
      const risky = new Set(this.state.customers.filter(c => c.riskLevel === 'high' || c.riskLevel === 'critical').map(c => c.id));
      const fp = hits.length ? Math.round((hits.filter(h => !risky.has(h.customerId)).length / hits.length) * 85) : 0;
      return {
        ruleId: rule.id,
        evaluatedTransactions: txns.length,
        alerts: hits.length,
        customersImpacted: new Set(hits.map(h => h.customerId)).size,
        estimatedFalsePositiveRate: fp,
        sample: hits.slice(0, 8).map(h => ({ customerId: h.customerId, customerName: h.customerName, amount: h.amount, count: h.transactionIds.length, reason: h.reason })),
      };
    });
  }

  // ---------------------------------------------------------------- admin
  private adminRoutes(): void {
    this.on('GET', '/api/users', () => this.state.users);

    this.on('PATCH', '/api/users/:id', ctx => {
      const admin = this.requireRole(ctx, 'admin');
      const user = this.find(this.state.users, ctx.params['id'], 'User');
      if (user.id === admin.id && (ctx.body.active === false || (ctx.body.role && ctx.body.role !== 'admin'))) throw new ApiError(409, 'You cannot deactivate or demote your own account.');
      if (ctx.body.role) user.role = ctx.body.role;
      if (typeof ctx.body.active === 'boolean') user.active = ctx.body.active;
      if (ctx.body.team) user.team = ctx.body.team;
      this.db.audit(admin.name, 'USER_UPDATED', 'user', user.id, `${user.name}: role ${user.role}, ${user.active ? 'active' : 'inactive'}`);
      return user;
    });

    this.on('GET', '/api/audit', ({ query }) => {
      const type = listParam(query, 'entityType');
      const actor = query.get('actor');
      const q = query.get('q');
      const items = this.state.audit.filter(e => (!type || type.includes(e.entityType)) && (!actor || e.actor === actor) && textMatch(q, e.action, e.entityId, e.details, e.actor));
      return paginate(items, query, 'at');
    });
  }
}
