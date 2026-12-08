export type RiskLevel = 'low' | 'medium' | 'high' | 'critical';
export type Role = 'analyst' | 'investigator' | 'compliance_officer' | 'admin';

export interface User {
  id: string;
  name: string;
  email: string;
  role: Role;
  team: string;
  active: boolean;
  lastLogin: string;
}

export interface AuthSession {
  token: string;
  user: User;
  expiresAt: string;
}

export interface Paged<T> {
  items: T[];
  total: number;
  page: number;
  pageSize: number;
}

export interface ListQuery {
  page?: number;
  pageSize?: number;
  sort?: string;
  dir?: 'asc' | 'desc';
  q?: string;
  [key: string]: string | number | boolean | undefined;
}

export type KycStatus = 'verified' | 'pending' | 'expired' | 'rejected';
export type CustomerType = 'individual' | 'business';
export type Segment = 'retail' | 'private' | 'sme' | 'corporate';

export interface RiskFactor {
  key: string;
  label: string;
  weight: number;
  score: number;
  detail: string;
}

export interface Account {
  id: string;
  number: string;
  type: 'checking' | 'savings' | 'business' | 'brokerage' | 'loan';
  currency: string;
  balance: number;
  openedAt: string;
  status: 'active' | 'dormant' | 'frozen' | 'closed';
}

export interface KycDocument {
  id: string;
  type: 'passport' | 'national_id' | 'utility_bill' | 'incorporation' | 'ubo_declaration' | 'bank_statement';
  status: 'verified' | 'pending' | 'expired' | 'rejected';
  uploadedAt: string;
  expiresAt?: string;
}

export interface Customer {
  id: string;
  name: string;
  type: CustomerType;
  segment: Segment;
  country: string;
  nationality?: string;
  dob?: string;
  industry: string;
  occupation?: string;
  email: string;
  phone: string;
  address: string;
  onboardedAt: string;
  nextReviewAt: string;
  riskScore: number;
  riskLevel: RiskLevel;
  riskFactors: RiskFactor[];
  kycStatus: KycStatus;
  pep: boolean;
  sanctionsHit: boolean;
  adverseMedia: boolean;
  expectedMonthlyVolume: number;
  accounts: Account[];
  documents: KycDocument[];
  relationshipManager: string;
}

export type Channel = 'wire' | 'ach' | 'card' | 'cash' | 'crypto' | 'check';

export interface Transaction {
  id: string;
  customerId: string;
  customerName: string;
  accountId: string;
  date: string;
  amount: number;
  currency: string;
  direction: 'in' | 'out';
  channel: Channel;
  counterparty: string;
  counterpartyCountry: string;
  description: string;
  flagged: boolean;
}

export interface Note {
  id: string;
  authorId: string;
  authorName: string;
  createdAt: string;
  text: string;
}

export interface TimelineEvent {
  id: string;
  at: string;
  actor: string;
  type: 'created' | 'status' | 'assignment' | 'note' | 'alert' | 'document' | 'sar' | 'disposition';
  message: string;
}

export type AlertStatus = 'new' | 'in_review' | 'escalated' | 'closed_fp' | 'closed_tp';

export interface Alert {
  id: string;
  ruleId: string;
  ruleCode: string;
  ruleName: string;
  scenario: RuleCategory;
  customerId: string;
  customerName: string;
  customerRisk: RiskLevel;
  createdAt: string;
  dueAt: string;
  score: number;
  priority: RiskLevel;
  status: AlertStatus;
  assigneeId?: string;
  assigneeName?: string;
  transactionIds: string[];
  amount: number;
  disposition?: string;
  caseId?: string;
  notes: Note[];
  timeline: TimelineEvent[];
}

export interface AlertDetail extends Alert {
  customer: Customer;
  transactions: Transaction[];
  rule: Rule;
}

export type CaseStatus = 'open' | 'investigating' | 'pending_review' | 'escalated' | 'sar_filed' | 'closed';
export type CaseType = 'aml' | 'fraud' | 'sanctions' | 'kyc';

export interface CaseDocument {
  id: string;
  name: string;
  size: number;
  uploadedBy: string;
  uploadedAt: string;
}

export interface Case {
  id: string;
  title: string;
  type: CaseType;
  customerId: string;
  customerName: string;
  status: CaseStatus;
  priority: RiskLevel;
  assigneeId?: string;
  assigneeName?: string;
  createdAt: string;
  updatedAt: string;
  dueAt: string;
  alertIds: string[];
  transactionIds: string[];
  totalAmount: number;
  summary: string;
  notes: Note[];
  timeline: TimelineEvent[];
  documents: CaseDocument[];
  sarId?: string;
  resolution?: string;
}

export interface CaseDetail extends Case {
  customer: Customer;
  alerts: Alert[];
  transactions: Transaction[];
}

export type WatchlistSource = 'OFAC SDN' | 'UN Consolidated' | 'EU Sanctions' | 'UK HMT' | 'PEP';

export interface WatchlistEntry {
  id: string;
  name: string;
  aliases: string[];
  source: WatchlistSource;
  type: 'individual' | 'entity';
  country: string;
  dob?: string;
  program: string;
  addedAt: string;
}

export interface ScreeningHit {
  entry: WatchlistEntry;
  score: number;
  matchedOn: string;
}

export interface ScreeningRequest {
  name: string;
  country?: string;
  type?: 'individual' | 'entity' | '';
  threshold: number;
  sources: WatchlistSource[];
}

export interface ScreeningRun {
  id: string;
  query: string;
  country?: string;
  at: string;
  by: string;
  hitCount: number;
  topScore: number;
  decision: 'pending' | 'cleared' | 'true_match' | 'escalated';
  hits: ScreeningHit[];
}

export type SarStatus = 'draft' | 'in_review' | 'approved' | 'filed' | 'rejected';

export interface Sar {
  id: string;
  caseId: string;
  customerId: string;
  customerName: string;
  status: SarStatus;
  jurisdiction: 'FinCEN (US)' | 'NCA (UK)' | 'FIU-IND (India)' | 'AUSTRAC (AU)';
  createdAt: string;
  updatedAt: string;
  filedAt?: string;
  referenceNo?: string;
  amount: number;
  activityStart: string;
  activityEnd: string;
  typologies: string[];
  subjects: { name: string; role: string; idNumber?: string }[];
  narrative: string;
  preparedBy: string;
  reviewer?: string;
  reviewComment?: string;
}

export type RuleCategory =
  | 'large_cash'
  | 'structuring'
  | 'velocity'
  | 'high_risk_geo'
  | 'round_amount'
  | 'rapid_movement';

export interface RuleParam {
  key: string;
  label: string;
  value: number;
  unit: string;
  min: number;
  max: number;
}

export interface Rule {
  id: string;
  code: string;
  name: string;
  description: string;
  category: RuleCategory;
  enabled: boolean;
  severity: RiskLevel;
  params: RuleParam[];
  alertsLast30: number;
  falsePositiveRate: number;
  version: number;
  updatedAt: string;
  updatedBy: string;
}

export interface BacktestResult {
  ruleId: string;
  evaluatedTransactions: number;
  alerts: number;
  customersImpacted: number;
  estimatedFalsePositiveRate: number;
  sample: { customerId: string; customerName: string; amount: number; count: number; reason: string }[];
}

export interface AuditEntry {
  id: string;
  at: string;
  actor: string;
  action: string;
  entityType: 'alert' | 'case' | 'customer' | 'sar' | 'rule' | 'user' | 'screening' | 'session';
  entityId: string;
  details: string;
}

export interface DashboardSummary {
  openAlerts: number;
  newAlertsToday: number;
  openCases: number;
  overdueCases: number;
  highRiskCustomers: number;
  sarsFiledYtd: number;
  falsePositiveRate: number;
  avgHandlingHours: number;
  alertTrend: { label: string; value: number }[];
  alertsByScenario: { label: string; value: number }[];
  casesByStatus: { label: string; value: number }[];
  riskDistribution: { label: string; value: number }[];
  topRules: { id: string; code: string; name: string; alerts: number; fpRate: number }[];
  slaBreaches: Alert[];
  recentActivity: AuditEntry[];
}

export interface CustomerProfile {
  customer: Customer;
  alerts: Alert[];
  cases: Case[];
  monthlyActivity: { label: string; inflow: number; outflow: number }[];
  channelMix: { label: string; value: number }[];
}

export interface OnboardingRequest {
  name: string;
  type: CustomerType;
  segment: Segment;
  country: string;
  dob?: string;
  industry: string;
  occupation?: string;
  email: string;
  phone: string;
  address: string;
  pep: boolean;
  adverseMedia: boolean;
  expectedMonthlyVolume: number;
  cashIntensive: boolean;
  documents: KycDocument['type'][];
  accountType: Account['type'];
  currency: string;
}

export interface OnboardingResult {
  customer: Customer;
  screening: ScreeningHit[];
  decision: 'approved' | 'edd_required' | 'blocked';
}

export interface SearchResults {
  customers: Customer[];
  alerts: Alert[];
  cases: Case[];
}

export interface Country {
  code: string;
  name: string;
  region: string;
}

export interface AppNotification {
  id: string;
  at: string;
  title: string;
  message: string;
  link: string;
  read: boolean;
}
