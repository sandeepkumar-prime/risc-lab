import {
  Account,
  Alert,
  AlertStatus,
  AppNotification,
  AuditEntry,
  Case,
  CaseStatus,
  CaseType,
  Channel,
  Customer,
  KycDocument,
  Note,
  RiskLevel,
  Rule,
  RuleParam,
  Sar,
  ScreeningRun,
  Segment,
  TimelineEvent,
  Transaction,
  User,
  WatchlistEntry,
  WatchlistSource,
} from '../models';
import { evaluateRule } from '../utils/rule-engine';
import { calculateRisk, HIGH_RISK_COUNTRIES, scoreToLevel } from '../utils/risk-scoring';
import { nameSimilarity } from '../utils/fuzzy-match';
import { pad, Prng } from '../utils/prng';
import { COUNTRIES, INDUSTRIES, OCCUPATIONS, TYPOLOGIES } from './reference-data';

export interface DbState {
  version: number;
  seededAt: string;
  users: User[];
  customers: Customer[];
  transactions: Transaction[];
  rules: Rule[];
  alerts: Alert[];
  cases: Case[];
  sars: Sar[];
  watchlist: WatchlistEntry[];
  screenings: ScreeningRun[];
  audit: AuditEntry[];
  notifications: AppNotification[];
}

export const DB_VERSION = 3;

const HOUR = 3_600_000;
const DAY = 24 * HOUR;

const FIRST = ['James', 'Aisha', 'Wei', 'Olga', 'Rahul', 'Fatima', 'Lucas', 'Sofia', 'Kenji', 'Amara', 'Mateo', 'Ingrid', 'Omar', 'Chloe', 'Viktor', 'Ananya', 'Diego', 'Hannah', 'Yusuf', 'Leila', 'Noah', 'Mariana', 'Arash', 'Grace', 'Dmitri', 'Nadia', 'Samuel', 'Elif', 'Kwame', 'Isabel'];
const LAST = ['Anderson', 'Rahman', 'Zhang', 'Ivanova', 'Kapoor', 'Haddad', 'Moreau', 'Rossi', 'Tanaka', 'Okonkwo', 'Fernandez', 'Larsen', 'Farouk', 'Dubois', 'Sokolov', 'Iyer', 'Castillo', 'Weber', 'Demir', 'Nasser', 'Thompson', 'Silva', 'Karimi', 'Mensah', 'Volkov', 'Aziz', 'Brennan', 'Yilmaz', 'Asante', 'Navarro'];
const BIZ_PREFIX = ['Northwind', 'Bluewater', 'Silverline', 'Crescent', 'Atlas', 'Harbor', 'Summit', 'Golden Gate', 'Orion', 'Meridian', 'Falcon', 'Evergreen', 'Pioneer', 'Sapphire', 'Redstone', 'Lotus', 'Polaris', 'Cobalt'];
const BIZ_SUFFIX = ['Trading LLC', 'Holdings Ltd', 'Logistics Inc', 'Ventures', 'Exports Pvt Ltd', 'Capital Partners', 'Imports GmbH', 'Group SA', 'Commodities FZE', 'Industries Co'];
const COUNTERPARTIES = ['Amazon Marketplace', 'Shell Fuel', 'Payroll - ADP', 'Landlord Properties', 'Unknown Beneficiary', 'Al Noor Exchange', 'Pacific Rim Traders', 'Global Gold Bullion', 'BTC OTC Desk', 'City Utilities', 'Insurance Premium', 'Delta Shipping', 'Sunrise Jewellers', 'Consulting Fees', 'Family Transfer', 'Car Showroom', 'Offshore Trust Co', 'Tuition Payment', 'Supplier Invoice'];
const STREETS = ['Market St', 'High Street', 'MG Road', 'Orchard Rd', 'Sheikh Zayed Rd', 'Bahnhofstrasse', 'Rue de Rivoli', 'King St', 'Queens Rd', 'Park Avenue'];

export const DEMO_PASSWORD = 'demo123';

function seedUsers(now: number): User[] {
  const raw: [string, string, User['role'], string][] = [
    ['Priya Sharma', 'priya.sharma', 'analyst', 'L1 Alert Review'],
    ['Daniel Okafor', 'daniel.okafor', 'analyst', 'L1 Alert Review'],
    ['Elena Petrova', 'elena.petrova', 'analyst', 'Sanctions Screening'],
    ['Mei Lin', 'mei.lin', 'investigator', 'L2 Investigations'],
    ['Carlos Mendes', 'carlos.mendes', 'investigator', 'L2 Investigations'],
    ['Tom Becker', 'tom.becker', 'investigator', 'Fraud Investigations'],
    ['Sarah Whitfield', 'sarah.whitfield', 'compliance_officer', 'BSA / AML Office'],
    ['Arjun Mehta', 'arjun.mehta', 'admin', 'Platform Administration'],
  ];
  return raw.map(([name, handle, role, team], i) => ({
    id: `U${pad(i + 1, 3)}`,
    name,
    email: `${handle}@riskguard.demo`,
    role,
    team,
    active: handle !== 'tom.becker',
    lastLogin: new Date(now - (i + 1) * 5 * HOUR).toISOString(),
  }));
}

function seedRules(now: number): Rule[] {
  const p = (key: string, label: string, value: number, unit: string, min: number, max: number): RuleParam => ({ key, label, value, unit, min, max });
  const defs: Omit<Rule, 'alertsLast30' | 'falsePositiveRate' | 'version' | 'updatedAt' | 'updatedBy'>[] = [
    { id: 'R001', code: 'TM-CASH-01', name: 'Large cash transaction', description: 'Single cash deposit or withdrawal at or above the CTR reporting threshold.', category: 'large_cash', enabled: true, severity: 'medium', params: [p('threshold', 'Cash threshold', 10000, 'USD', 1000, 100000)] },
    { id: 'R002', code: 'TM-STR-01', name: 'Cash structuring below threshold', description: 'Multiple cash deposits just under the reporting threshold within a short window.', category: 'structuring', enabled: true, severity: 'high', params: [p('threshold', 'Reporting threshold', 10000, 'USD', 1000, 50000), p('bandPct', 'Band below threshold', 20, '%', 5, 50), p('minCount', 'Minimum deposits', 3, 'txns', 2, 10), p('windowDays', 'Window', 7, 'days', 1, 30)] },
    { id: 'R003', code: 'TM-GEO-01', name: 'High-risk jurisdiction wire', description: 'Payments to or from FATF high-risk / sanctioned jurisdictions.', category: 'high_risk_geo', enabled: true, severity: 'high', params: [p('minAmount', 'Minimum amount', 5000, 'USD', 0, 100000)] },
    { id: 'R004', code: 'TM-VEL-01', name: 'Transaction velocity spike', description: 'Unusually high number of transactions in a 24-hour period.', category: 'velocity', enabled: true, severity: 'medium', params: [p('maxPerDay', 'Max transactions / day', 6, 'txns', 2, 50), p('minAmount', 'Minimum amount', 500, 'USD', 0, 20000)] },
    { id: 'R005', code: 'TM-RND-01', name: 'Repeated round-amount transfers', description: 'Pattern of round-dollar transfers often associated with layering.', category: 'round_amount', enabled: true, severity: 'low', params: [p('multiple', 'Round to multiple of', 1000, 'USD', 100, 10000), p('minAmount', 'Minimum amount', 5000, 'USD', 0, 50000), p('minCount', 'Minimum occurrences', 4, 'txns', 2, 20)] },
    { id: 'R006', code: 'TM-RMF-01', name: 'Rapid movement of funds', description: 'Large inbound funds moved out again within days (pass-through / funnel behaviour).', category: 'rapid_movement', enabled: true, severity: 'critical', params: [p('pctOut', 'Outflow ratio', 80, '%', 50, 100), p('windowDays', 'Window', 3, 'days', 1, 14), p('minAmount', 'Minimum inbound', 25000, 'USD', 1000, 500000)] },
    { id: 'R007', code: 'TM-CASH-02', name: 'Very large cash (private banking)', description: 'Cash activity above the elevated private-banking threshold.', category: 'large_cash', enabled: true, severity: 'high', params: [p('threshold', 'Cash threshold', 40000, 'USD', 10000, 250000)] },
    { id: 'R008', code: 'TM-GEO-02', name: 'Any sanctioned-country exposure', description: 'Zero-tolerance monitoring of any amount to sanctioned jurisdictions.', category: 'high_risk_geo', enabled: false, severity: 'critical', params: [p('minAmount', 'Minimum amount', 0, 'USD', 0, 10000)] },
    { id: 'R009', code: 'TM-VEL-02', name: 'Card testing burst', description: 'Many small card transactions in a short period (card testing / mule activity).', category: 'velocity', enabled: false, severity: 'low', params: [p('maxPerDay', 'Max transactions / day', 10, 'txns', 2, 50), p('minAmount', 'Minimum amount', 0, 'USD', 0, 1000)] },
    { id: 'R010', code: 'TM-STR-02', name: 'Structuring (monthly)', description: 'Sustained sub-threshold cash deposits over a month.', category: 'structuring', enabled: true, severity: 'medium', params: [p('threshold', 'Reporting threshold', 10000, 'USD', 1000, 50000), p('bandPct', 'Band below threshold', 30, '%', 5, 50), p('minCount', 'Minimum deposits', 5, 'txns', 2, 20), p('windowDays', 'Window', 30, 'days', 7, 60)] },
  ];
  return defs.map((d, i) => ({
    ...d,
    alertsLast30: 0,
    falsePositiveRate: 0,
    version: 1 + (i % 4),
    updatedAt: new Date(now - (20 + i * 7) * DAY).toISOString(),
    updatedBy: i % 2 ? 'Sarah Whitfield' : 'Arjun Mehta',
  }));
}

function seedWatchlist(rng: Prng, now: number): WatchlistEntry[] {
  const programs: Record<WatchlistSource, string[]> = {
    'OFAC SDN': ['SDGT', 'IRAN', 'RUSSIA-EO14024', 'VENEZUELA', 'DPRK3', 'SYRIA'],
    'UN Consolidated': ['1267 Al-Qaida', '1718 DPRK', '1970 Libya', '2140 Yemen'],
    'EU Sanctions': ['Reg. 269/2014', 'Reg. 2580/2001', 'Belarus Reg. 765/2006'],
    'UK HMT': ['Russia', 'Global Human Rights', 'Counter-Terrorism'],
    PEP: ['Head of State', 'Senior Minister', 'Central Bank Official', 'State-owned Enterprise Executive', 'Senior Judiciary', 'Family Member of PEP'],
  };
  const extraFirst = ['Abdul', 'Ivan', 'Kim', 'Hassan', 'Nicolas', 'Sergei', 'Ali', 'Viktor', 'Maria', 'Ahmed', 'Boris', 'Juan', 'Ri', 'Mohammad', 'Alexander'];
  const extraLast = ['Karimov', 'Petrenko', 'Jong', 'Al-Rashid', 'Moreno', 'Kuznetsov', 'Hosseini', 'Orlov', 'Gutierrez', 'Mansour', 'Lebedev', 'Cabello', 'Song', 'Rezaei', 'Markov'];
  const entities = ['Trading', 'Shipping', 'Petroleum', 'Bank', 'Logistics', 'Metals', 'Exchange House', 'Aviation'];
  const out: WatchlistEntry[] = [];
  for (let i = 0; i < 180; i++) {
    const source = rng.pickWeighted<WatchlistSource>([['OFAC SDN', 4], ['UN Consolidated', 2], ['EU Sanctions', 2], ['UK HMT', 2], ['PEP', 3]]);
    const isEntity = source !== 'PEP' && rng.chance(0.3);
    const country = source === 'PEP' ? rng.pick(COUNTRIES).code : rng.pick(HIGH_RISK_COUNTRIES.concat(['AE', 'TR', 'PA', 'CY']));
    const name = isEntity
      ? `${rng.pick(BIZ_PREFIX.concat(extraLast))} ${rng.pick(entities)} ${rng.pick(['LLC', 'Ltd', 'FZE', 'JSC', 'Co'])}`
      : `${rng.pick(extraFirst.concat(FIRST))} ${rng.pick(extraLast.concat(LAST))}`;
    const parts = name.split(' ');
    const aliases = isEntity
      ? [parts.slice(0, 2).join(' ')]
      : [`${parts[1]}, ${parts[0]}`, `${parts[0][0]}. ${parts[1]}`].concat(rng.chance(0.4) ? [`${parts[0]}o ${parts[1]}a`] : []);
    out.push({
      id: `WL${pad(i + 1, 4)}`,
      name,
      aliases,
      source,
      type: isEntity ? 'entity' : 'individual',
      country,
      dob: isEntity ? undefined : `${rng.int(1945, 1990)}-${pad(rng.int(1, 12), 2)}-${pad(rng.int(1, 28), 2)}`,
      program: rng.pick(programs[source]),
      addedAt: new Date(now - rng.int(30, 2500) * DAY).toISOString(),
    });
  }
  return out;
}

function seedCustomers(rng: Prng, now: number, users: User[], watchlist: WatchlistEntry[]): Customer[] {
  const customers: Customer[] = [];
  const countryWeights: [string, number][] = [
    ['US', 30], ['GB', 12], ['IN', 12], ['DE', 6], ['SG', 6], ['AE', 6], ['CA', 4], ['FR', 4], ['HK', 4], ['CH', 3], ['NG', 3], ['PA', 2], ['CY', 2], ['TR', 2], ['RU', 2], ['VE', 1], ['IR', 1], ['PK', 2], ['KY', 1], ['BR', 3], ['AU', 3], ['MX', 2],
  ];
  const rms = users.filter(u => u.role !== 'admin').map(u => u.name);

  for (let i = 0; i < 140; i++) {
    const type = rng.chance(0.68) ? 'individual' : 'business';
    const country = rng.pickWeighted(countryWeights);
    const pep = type === 'individual' && rng.chance(0.06);
    let sanctionsHit = rng.chance(0.025);
    const adverseMedia = rng.chance(0.07);
    let name =
      type === 'individual'
        ? `${rng.pick(FIRST)} ${rng.pick(LAST)}`
        : `${rng.pick(BIZ_PREFIX)} ${rng.pick(BIZ_SUFFIX)}`;
    if (sanctionsHit) {
      const target = rng.pick(watchlist.filter(w => w.type === (type === 'individual' ? 'individual' : 'entity')));
      name = target.name.replace(/a/, 'aa');
    } else if (watchlist.some(w => nameSimilarity(name, w.name) >= 94)) {
      sanctionsHit = true;
    }
    const segment: Segment =
      type === 'individual' ? rng.pickWeighted<Segment>([['retail', 7], ['private', 3]]) : rng.pickWeighted<Segment>([['sme', 6], ['corporate', 4]]);
    const industry = type === 'business' ? rng.pick(INDUSTRIES) : rng.pickWeighted([[rng.pick(INDUSTRIES.slice(0, 10)), 8], [rng.pick(INDUSTRIES.slice(10)), 2]]);
    const expectedMonthlyVolume = Math.round(
      (segment === 'retail' ? rng.float(2000, 25000) : segment === 'private' ? rng.float(50000, 900000) : segment === 'sme' ? rng.float(20000, 400000) : rng.float(200000, 3000000)),
    );
    const risk = calculateRisk({ type, segment, country, industry, pep, sanctionsHit, adverseMedia, expectedMonthlyVolume, cashIntensive: ['Retail', 'Hospitality', 'Car Dealership', 'Precious Metals', 'Casino & Gaming'].includes(industry) });
    const onboardedAt = now - rng.int(60, 3200) * DAY;
    const reviewCycle = risk.level === 'critical' || risk.level === 'high' ? 365 : risk.level === 'medium' ? 730 : 1095;
    let nextReview = onboardedAt + reviewCycle * DAY;
    while (nextReview < now - 60 * DAY) nextReview += reviewCycle * DAY;
    const kycStatus = nextReview < now ? 'expired' : rng.pickWeighted<Customer['kycStatus']>([['verified', 85], ['pending', 10], ['rejected', 2]]);
    const id = `C${pad(10001 + i, 5)}`;
    const currency = country === 'GB' ? 'GBP' : country === 'IN' ? 'INR' : ['DE', 'FR', 'CY'].includes(country) ? 'EUR' : 'USD';

    const accounts: Account[] = Array.from({ length: rng.int(1, 3) }, (_, a) => ({
      id: `${id}-A${a + 1}`,
      number: `${rng.int(1000, 9999)}-${rng.int(100000, 999999)}-${pad(a + 1, 2)}`,
      type: type === 'business' ? rng.pick<Account['type']>(['business', 'checking', 'loan']) : rng.pick<Account['type']>(['checking', 'savings', 'brokerage']),
      currency,
      balance: Math.round(rng.float(0.1, 1.5) * expectedMonthlyVolume),
      openedAt: new Date(onboardedAt + a * rng.int(10, 300) * DAY).toISOString(),
      status: rng.pickWeighted<Account['status']>([['active', 90], ['dormant', 6], ['frozen', 3], ['closed', 1]]),
    }));

    const docTypes: KycDocument['type'][] = type === 'individual' ? ['passport', 'utility_bill', 'bank_statement'] : ['incorporation', 'ubo_declaration', 'bank_statement'];
    const documents: KycDocument[] = docTypes.map((t, d) => ({
      id: `${id}-D${d + 1}`,
      type: t,
      status: kycStatus === 'verified' ? 'verified' : rng.pick<KycDocument['status']>(['verified', 'pending', 'expired']),
      uploadedAt: new Date(onboardedAt + d * DAY).toISOString(),
      expiresAt: t === 'passport' || t === 'national_id' ? new Date(onboardedAt + rng.int(900, 3650) * DAY).toISOString() : undefined,
    }));

    const handle = name.toLowerCase().replace(/[^a-z]+/g, '.').replace(/^\.|\.$/g, '');
    customers.push({
      id,
      name,
      type,
      segment,
      country,
      nationality: type === 'individual' ? country : undefined,
      dob: type === 'individual' ? `${rng.int(1950, 2003)}-${pad(rng.int(1, 12), 2)}-${pad(rng.int(1, 28), 2)}` : undefined,
      industry,
      occupation: type === 'individual' ? (pep ? 'Government Official' : rng.pick(OCCUPATIONS)) : undefined,
      email: `${handle}@example.com`,
      phone: `+${rng.int(1, 99)} ${rng.int(200, 999)} ${rng.int(100, 999)} ${rng.int(1000, 9999)}`,
      address: `${rng.int(1, 999)} ${rng.pick(STREETS)}, ${COUNTRIES.find(c => c.code === country)?.name}`,
      onboardedAt: new Date(onboardedAt).toISOString(),
      nextReviewAt: new Date(nextReview).toISOString(),
      riskScore: risk.score,
      riskLevel: risk.level,
      riskFactors: risk.factors,
      kycStatus,
      pep,
      sanctionsHit,
      adverseMedia,
      expectedMonthlyVolume,
      accounts,
      documents,
      relationshipManager: rng.pick(rms),
    });
  }
  return customers;
}

function seedTransactions(rng: Prng, now: number, customers: Customer[]): Transaction[] {
  const txns: Transaction[] = [];
  let seq = 1;
  const add = (c: Customer, date: number, amount: number, direction: 'in' | 'out', channel: Channel, counterparty: string, counterpartyCountry: string, description: string) => {
    const account = c.accounts[Math.floor(rng.next() * c.accounts.length)];
    txns.push({
      id: `T${pad(seq++, 6)}`,
      customerId: c.id,
      customerName: c.name,
      accountId: account.id,
      date: new Date(date).toISOString(),
      amount: Math.round(amount * 100) / 100,
      currency: 'USD',
      direction,
      channel,
      counterparty,
      counterpartyCountry,
      description,
      flagged: false,
    });
  };

  for (const c of customers) {
    const baseCount = c.segment === 'retail' ? rng.int(8, 18) : rng.int(12, 26);
    const typical = c.expectedMonthlyVolume / 6;
    for (let k = 0; k < baseCount; k++) {
      const channel = rng.pickWeighted<Channel>([['card', 30], ['ach', 25], ['wire', 20], ['cash', 10], ['check', 8], ['crypto', 2]]);
      const direction = rng.chance(0.45) ? 'in' : 'out';
      const cpCountry = rng.chance(0.85) ? c.country : rng.pick(COUNTRIES).code;
      add(c, now - rng.float(0, 90) * DAY, Math.max(12, typical * rng.float(0.05, 1.2)), direction, channel, rng.pick(COUNTERPARTIES), cpCountry, channel === 'card' ? 'POS purchase' : direction === 'in' ? 'Incoming payment' : 'Outgoing payment');
    }

    // Inject suspicious typologies into a subset of customers so rules have something to find.
    const riskBoost = c.riskLevel === 'critical' ? 0.7 : c.riskLevel === 'high' ? 0.5 : c.riskLevel === 'medium' ? 0.35 : 0.12;
    if (rng.chance(riskBoost * 0.6)) {
      const start = now - rng.float(3, 60) * DAY;
      const n = rng.int(3, 6);
      for (let k = 0; k < n; k++) add(c, start + k * rng.float(0.3, 1.5) * DAY, rng.float(8200, 9950), 'in', 'cash', 'Branch deposit', c.country, 'Cash deposit');
    }
    if (rng.chance(riskBoost * 0.5)) {
      add(c, now - rng.float(1, 80) * DAY, rng.float(10000, 65000), rng.chance(0.7) ? 'in' : 'out', 'cash', 'Branch counter', c.country, 'Large cash transaction');
    }
    if (rng.chance(riskBoost * 0.45)) {
      const hr = rng.pick(HIGH_RISK_COUNTRIES);
      add(c, now - rng.float(1, 80) * DAY, rng.float(6000, 180000), rng.chance(0.5) ? 'out' : 'in', 'wire', rng.pick(['Al Noor Exchange', 'Offshore Trust Co', 'Pacific Rim Traders', 'Unknown Beneficiary']), hr, 'International wire');
    }
    if (rng.chance(riskBoost * 0.3)) {
      const t0 = now - rng.float(5, 70) * DAY;
      const amt = rng.float(30000, 400000);
      add(c, t0, amt, 'in', 'wire', rng.pick(COUNTERPARTIES), rng.pick(COUNTRIES).code, 'Incoming wire');
      const outs = rng.int(2, 4);
      for (let k = 0; k < outs; k++) add(c, t0 + rng.float(0.2, 2.5) * DAY, (amt * rng.float(0.85, 0.98)) / outs, 'out', rng.pick<Channel>(['wire', 'crypto']), rng.pick(['BTC OTC Desk', 'Offshore Trust Co', 'Global Gold Bullion', 'Unknown Beneficiary']), rng.pick(COUNTRIES).code, 'Outgoing transfer');
    }
    if (rng.chance(riskBoost * 0.35)) {
      const n = rng.int(4, 7);
      for (let k = 0; k < n; k++) add(c, now - rng.float(1, 85) * DAY, rng.int(5, 40) * 1000, rng.chance(0.5) ? 'in' : 'out', 'wire', rng.pick(COUNTERPARTIES), rng.pick(COUNTRIES).code, 'Transfer');
    }
    if (rng.chance(riskBoost * 0.25)) {
      const t0 = now - rng.float(1, 60) * DAY;
      const n = rng.int(8, 14);
      for (let k = 0; k < n; k++) add(c, t0 + rng.float(0, 0.9) * DAY, rng.float(600, 4000), 'out', rng.pick<Channel>(['card', 'ach']), rng.pick(COUNTERPARTIES), c.country, 'Rapid payments');
    }
  }
  return txns.sort((a, b) => b.date.localeCompare(a.date));
}

function note(rng: Prng, users: User[], at: number, text: string, idPrefix: string, n: number): Note {
  const author = rng.pick(users.filter(u => u.role !== 'admin'));
  return { id: `${idPrefix}-N${n}`, authorId: author.id, authorName: author.name, createdAt: new Date(at).toISOString(), text };
}

const ALERT_NOTES = [
  'Reviewed customer profile; activity inconsistent with stated occupation.',
  'Requested source-of-funds documentation from relationship manager.',
  'Counterparty appears on internal watch list from prior investigation.',
  'Customer explained deposits as proceeds from used car sales; receipts pending.',
  'Activity aligns with seasonal business pattern seen last year.',
  'Multiple linked accounts identified via shared address and phone number.',
];

function seedAlerts(rng: Prng, now: number, rules: Rule[], customers: Customer[], txns: Transaction[], users: User[]): Alert[] {
  const alerts: Alert[] = [];
  const analysts = users.filter(u => u.role === 'analyst' || u.role === 'investigator');
  const byId = new Map(customers.map(c => [c.id, c]));
  const txById = new Map(txns.map(t => [t.id, t]));
  let seq = 1;

  for (const rule of rules) {
    for (const hit of evaluateRule(rule, txns)) {
      const customer = byId.get(hit.customerId)!;
      const lastTx = hit.transactionIds.map(id => txById.get(id)!).sort((a, b) => b.date.localeCompare(a.date))[0];
      const createdAt = Math.min(now - HOUR, Date.parse(lastTx.date) + rng.float(2, 20) * HOUR);
      const ageDays = (now - createdAt) / DAY;
      const sevBase = { low: 30, medium: 50, high: 68, critical: 80 }[rule.severity];
      const score = Math.min(99, Math.round(sevBase + customer.riskScore * 0.2 + rng.float(-8, 10)));
      let status: AlertStatus;
      if (ageDays < 4) status = rng.pickWeighted<AlertStatus>([['new', 8], ['in_review', 2]]);
      else if (ageDays < 20) status = rng.pickWeighted<AlertStatus>([['new', 4], ['in_review', 5], ['escalated', 1], ['closed_fp', 2]]);
      else status = rng.pickWeighted<AlertStatus>([['in_review', 2], ['escalated', 2], ['closed_fp', 6], ['closed_tp', 2]]);
      const assignee = status === 'new' && rng.chance(0.6) ? undefined : rng.pick(analysts);
      const id = `AL-${pad(seq++, 5)}`;
      const timeline: TimelineEvent[] = [
        { id: `${id}-E1`, at: new Date(createdAt).toISOString(), actor: 'System', type: 'created', message: `Alert generated by ${rule.code} (score ${score})` },
      ];
      if (assignee) timeline.push({ id: `${id}-E2`, at: new Date(Math.min(createdAt + rng.float(1, 12) * HOUR, now)).toISOString(), actor: 'Priya Sharma', type: 'assignment', message: `Assigned to ${assignee.name}` });
      const notes: Note[] = [];
      if (status !== 'new' && rng.chance(0.7)) notes.push(note(rng, users, createdAt + rng.float(12, 40) * HOUR, rng.pick(ALERT_NOTES), id, 1));
      let disposition: string | undefined;
      if (status === 'closed_fp') disposition = rng.pick(['Activity consistent with customer profile', 'Documented business rationale provided', 'Duplicate of previously reviewed alert']);
      if (status === 'closed_tp') disposition = rng.pick(['Confirmed suspicious; reported via existing case', 'Customer exited per policy']);
      if (disposition) timeline.push({ id: `${id}-E3`, at: new Date(Math.min(createdAt + rng.float(30, 120) * HOUR, now)).toISOString(), actor: assignee?.name ?? 'System', type: 'disposition', message: `Closed: ${disposition}` });
      hit.transactionIds.forEach(tid => (txById.get(tid)!.flagged = true));

      alerts.push({
        id,
        ruleId: rule.id,
        ruleCode: rule.code,
        ruleName: rule.name,
        scenario: rule.category,
        customerId: customer.id,
        customerName: customer.name,
        customerRisk: customer.riskLevel,
        createdAt: new Date(createdAt).toISOString(),
        dueAt: new Date(createdAt + ({ critical: 2, high: 5, medium: 10, low: 20 }[rule.severity]) * DAY).toISOString(),
        score,
        priority: scoreToLevel(score),
        status,
        assigneeId: assignee?.id,
        assigneeName: assignee?.name,
        transactionIds: hit.transactionIds,
        amount: hit.amount,
        disposition,
        notes,
        timeline,
      });
    }
  }
  return alerts.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

const CASE_SUMMARIES: Record<CaseType, string[]> = {
  aml: [
    'Pattern of sub-threshold cash deposits followed by outbound wires to unrelated third parties.',
    'Pass-through activity: large inbound wires rapidly dispersed to multiple offshore beneficiaries.',
    'Activity volume significantly exceeds expected profile declared at onboarding.',
  ],
  fraud: ['Suspected account takeover: new device, password reset and immediate high-value transfers.', 'Possible money mule account receiving proceeds from romance scam victims.'],
  sanctions: ['Payments routed through intermediary to counterparty with potential sanctions nexus.', 'Customer name closely matches a listed individual; identity verification required.'],
  kyc: ['Beneficial ownership structure unclear after periodic review; UBO documentation outstanding.', 'Expired identity documents and unresponsive customer during refresh.'],
};

function seedCases(rng: Prng, now: number, alerts: Alert[], customers: Customer[], txns: Transaction[], users: User[]): Case[] {
  const investigators = users.filter(u => u.role === 'investigator' || u.role === 'compliance_officer');
  const byId = new Map(customers.map(c => [c.id, c]));
  const txById = new Map(txns.map(t => [t.id, t]));
  const cases: Case[] = [];

  const escalatedByCustomer = new Map<string, Alert[]>();
  alerts
    .filter(a => a.status === 'escalated' || a.status === 'closed_tp')
    .forEach(a => escalatedByCustomer.set(a.customerId, [...(escalatedByCustomer.get(a.customerId) ?? []), a]));

  const sources: { customer: Customer; alerts: Alert[] }[] = [];
  escalatedByCustomer.forEach((list, cid) => sources.push({ customer: byId.get(cid)!, alerts: list }));
  // Cases opened outside transaction monitoring (KYC refresh, sanctions hits, fraud referrals).
  customers
    .filter(c => !escalatedByCustomer.has(c.id) && (c.sanctionsHit || c.kycStatus === 'expired' || (c.adverseMedia && c.riskLevel !== 'low')))
    .slice(0, 14)
    .forEach(c => sources.push({ customer: c, alerts: [] }));

  sources.forEach(({ customer, alerts: linked }, i) => {
    const id = `CS-${pad(2001 + i, 5)}`;
    const type: CaseType = linked.length ? (rng.chance(0.85) ? 'aml' : 'fraud') : customer.sanctionsHit ? 'sanctions' : customer.kycStatus === 'expired' ? 'kyc' : 'aml';
    const created = linked.length ? Math.max(...linked.map(a => Date.parse(a.createdAt))) + rng.float(4, 48) * HOUR : now - rng.float(2, 70) * DAY;
    const createdAt = Math.min(created, now - 2 * HOUR);
    const age = (now - createdAt) / DAY;
    const status: CaseStatus =
      age < 5
        ? rng.pickWeighted<CaseStatus>([['open', 5], ['investigating', 5]])
        : age < 25
          ? rng.pickWeighted<CaseStatus>([['investigating', 6], ['pending_review', 3], ['escalated', 2], ['closed', 1]])
          : rng.pickWeighted<CaseStatus>([['pending_review', 2], ['escalated', 1], ['sar_filed', 4], ['closed', 4]]);
    const assignee = status === 'open' && rng.chance(0.5) ? undefined : rng.pick(investigators);
    const transactionIds = linked.flatMap(a => a.transactionIds);
    const priority: RiskLevel = linked.length
      ? linked.reduce<RiskLevel>((p, a) => (['low', 'medium', 'high', 'critical'].indexOf(a.priority) > ['low', 'medium', 'high', 'critical'].indexOf(p) ? a.priority : p), 'low')
      : customer.riskLevel;
    const timeline: TimelineEvent[] = [{ id: `${id}-E1`, at: new Date(createdAt).toISOString(), actor: linked.length ? linked[0].assigneeName ?? 'System' : 'System', type: 'created', message: linked.length ? `Case created from ${linked.map(a => a.id).join(', ')}` : `Case opened from ${type.toUpperCase()} referral` }];
    const flow: CaseStatus[] = ['investigating', 'pending_review', 'escalated', 'sar_filed'];
    let t = createdAt;
    for (const step of flow) {
      if (status === 'open' || (status !== 'closed' && flow.indexOf(step) > flow.indexOf(status))) break;
      if (status === 'closed' && flow.indexOf(step) > 1) break;
      t += rng.float(0.5, 5) * DAY;
      timeline.push({ id: `${id}-E${timeline.length + 1}`, at: new Date(Math.min(t, now - HOUR)).toISOString(), actor: assignee?.name ?? 'System', type: 'status', message: `Status changed to ${step.replace('_', ' ')}` });
    }
    if (status === 'closed') timeline.push({ id: `${id}-E${timeline.length + 1}`, at: new Date(Math.min(t + DAY, now - HOUR)).toISOString(), actor: assignee?.name ?? 'System', type: 'status', message: 'Case closed – no further action' });

    const notes: Note[] = Array.from({ length: rng.int(0, 3) }, (_, n) =>
      note(rng, users, createdAt + rng.float(0.2, Math.max(0.3, age * 0.9)) * DAY, rng.pick(ALERT_NOTES.concat(['Spoke with branch manager; customer visits weekly with cash.', 'Open-source search shows director linked to dissolved shell companies.', 'Requested 12 months of statements from correspondent bank.'])), id, n + 1),
    ).sort((a, b) => a.createdAt.localeCompare(b.createdAt));

    cases.push({
      id,
      title: `${customer.name} – ${rng.pick(CASE_SUMMARIES[type]).split(':')[0].split(';')[0].slice(0, 60)}`,
      type,
      customerId: customer.id,
      customerName: customer.name,
      status,
      priority,
      assigneeId: assignee?.id,
      assigneeName: assignee?.name,
      createdAt: new Date(createdAt).toISOString(),
      updatedAt: timeline[timeline.length - 1].at,
      dueAt: new Date(createdAt + ({ critical: 10, high: 20, medium: 30, low: 45 }[priority]) * DAY).toISOString(),
      alertIds: linked.map(a => a.id),
      transactionIds,
      totalAmount: Math.round(transactionIds.reduce((s, tid) => s + (txById.get(tid)?.amount ?? 0), 0)),
      summary: rng.pick(CASE_SUMMARIES[type]),
      notes,
      timeline,
      documents: rng.chance(0.6)
        ? [{ id: `${id}-F1`, name: 'source_of_funds_letter.pdf', size: rng.int(80, 900) * 1024, uploadedBy: assignee?.name ?? 'System', uploadedAt: new Date(createdAt + DAY).toISOString() }]
        : [],
      resolution: status === 'closed' ? 'Insufficient evidence of suspicious activity; enhanced monitoring applied.' : undefined,
    });
    linked.forEach(a => (a.caseId = id));
  });
  return cases.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

function seedSars(rng: Prng, now: number, cases: Case[], txns: Transaction[], users: User[]): Sar[] {
  const txById = new Map(txns.map(t => [t.id, t]));
  const co = users.find(u => u.role === 'compliance_officer')!;
  const sars: Sar[] = [];
  cases
    .filter(c => c.status === 'sar_filed' || c.status === 'escalated' || (c.status === 'pending_review' && rng.chance(0.5)))
    .forEach((c, i) => {
      const id = `SAR-${pad(501 + i, 5)}`;
      const status: Sar['status'] = c.status === 'sar_filed' ? 'filed' : c.status === 'escalated' ? rng.pick<Sar['status']>(['in_review', 'approved']) : 'draft';
      const dates = c.transactionIds.map(t => txById.get(t)?.date).filter((d): d is string => !!d).sort();
      const created = Date.parse(c.createdAt) + rng.float(2, 8) * DAY;
      const createdAt = Math.min(created, now - 3 * HOUR);
      sars.push({
        id,
        caseId: c.id,
        customerId: c.customerId,
        customerName: c.customerName,
        status,
        jurisdiction: rng.pickWeighted<Sar['jurisdiction']>([['FinCEN (US)', 6], ['NCA (UK)', 2], ['FIU-IND (India)', 2], ['AUSTRAC (AU)', 1]]),
        createdAt: new Date(createdAt).toISOString(),
        updatedAt: new Date(Math.min(createdAt + DAY, now - HOUR)).toISOString(),
        filedAt: status === 'filed' ? new Date(Math.min(createdAt + rng.float(2, 10) * DAY, now - HOUR)).toISOString() : undefined,
        referenceNo: status === 'filed' ? `BSA-${rng.int(31000000, 31999999)}` : undefined,
        amount: c.totalAmount,
        activityStart: dates[0] ?? c.createdAt,
        activityEnd: dates[dates.length - 1] ?? c.createdAt,
        typologies: rng.sample(TYPOLOGIES, rng.int(1, 3)),
        subjects: [{ name: c.customerName, role: 'Primary subject', idNumber: c.customerId }],
        narrative: `${c.summary}\n\nBetween the activity dates the subject conducted ${c.transactionIds.length} transactions totalling USD ${c.totalAmount.toLocaleString('en-US')}. The activity has no apparent economic or lawful purpose and is inconsistent with the customer's known profile.`,
        preparedBy: c.assigneeName ?? 'Mei Lin',
        reviewer: status === 'filed' || status === 'approved' ? co.name : undefined,
      });
      c.sarId = id;
    });
  return sars;
}

function seedScreenings(rng: Prng, now: number, customers: Customer[], watchlist: WatchlistEntry[], users: User[]): ScreeningRun[] {
  const screeners = users.filter(u => u.role === 'analyst');
  const queries = [...rng.sample(customers, 18).map(c => ({ name: c.name, country: c.country })), ...rng.sample(watchlist, 7).map(w => ({ name: w.aliases[0] ?? w.name, country: w.country }))];
  return queries
    .map((q, i) => {
      const hits = watchlist
        .map(entry => {
          const scores = [entry.name, ...entry.aliases].map(n => ({ n, s: nameSimilarity(q.name, n) }));
          const best = scores.sort((a, b) => b.s - a.s)[0];
          return { entry, score: best.s, matchedOn: best.n };
        })
        .filter(h => h.score >= 85)
        .sort((a, b) => b.score - a.score)
        .slice(0, 10);
      const topScore = hits[0]?.score ?? 0;
      return {
        id: `SCR-${pad(9001 + i, 5)}`,
        query: q.name,
        country: q.country,
        at: new Date(now - rng.float(0.1, 30) * DAY).toISOString(),
        by: rng.pick(screeners).name,
        hitCount: hits.length,
        topScore,
        decision: !hits.length ? 'cleared' : topScore >= 97 ? rng.pick<ScreeningRun['decision']>(['true_match', 'escalated', 'pending']) : rng.pick<ScreeningRun['decision']>(['pending', 'cleared']),
        hits,
      } as ScreeningRun;
    })
    .sort((a, b) => b.at.localeCompare(a.at));
}

function seedAudit(rng: Prng, now: number, alerts: Alert[], cases: Case[], sars: Sar[], users: User[]): AuditEntry[] {
  const entries: AuditEntry[] = [];
  alerts.forEach(a =>
    a.timeline.forEach(e => entries.push({ id: '', at: e.at, actor: e.actor, action: e.type === 'created' ? 'ALERT_CREATED' : e.type === 'assignment' ? 'ALERT_ASSIGNED' : 'ALERT_CLOSED', entityType: 'alert', entityId: a.id, details: e.message })),
  );
  cases.forEach(c =>
    c.timeline.forEach(e => entries.push({ id: '', at: e.at, actor: e.actor, action: e.type === 'created' ? 'CASE_CREATED' : 'CASE_STATUS_CHANGED', entityType: 'case', entityId: c.id, details: e.message })),
  );
  sars.filter(s => s.filedAt).forEach(s => entries.push({ id: '', at: s.filedAt!, actor: s.reviewer ?? 'Sarah Whitfield', action: 'SAR_FILED', entityType: 'sar', entityId: s.id, details: `Filed with ${s.jurisdiction}, ref ${s.referenceNo}` }));
  users.forEach(u => entries.push({ id: '', at: u.lastLogin, actor: u.name, action: 'LOGIN', entityType: 'session', entityId: u.id, details: 'Signed in' }));
  for (let i = 0; i < 10; i++) {
    entries.push({ id: '', at: new Date(now - rng.float(1, 60) * DAY).toISOString(), actor: rng.pick(['Sarah Whitfield', 'Arjun Mehta']), action: 'RULE_UPDATED', entityType: 'rule', entityId: `R00${rng.int(1, 9)}`, details: 'Threshold parameters tuned after quarterly review' });
  }
  return entries
    .sort((a, b) => b.at.localeCompare(a.at))
    .map((e, i) => ({ ...e, id: `AU-${pad(i + 1, 6)}` }));
}

export function buildSeed(now = Date.now()): DbState {
  const rng = new Prng(20230415);
  const users = seedUsers(now);
  const rules = seedRules(now);
  const watchlist = seedWatchlist(rng, now);
  const customers = seedCustomers(rng, now, users, watchlist);
  const transactions = seedTransactions(rng, now, customers);
  const alerts = seedAlerts(rng, now, rules.filter(r => r.enabled), customers, transactions, users);
  const cases = seedCases(rng, now, alerts, customers, transactions, users);
  const sars = seedSars(rng, now, cases, transactions, users);
  const screenings = seedScreenings(rng, now, customers, watchlist, users);
  const audit = seedAudit(rng, now, alerts, cases, sars, users);

  const last30 = now - 30 * DAY;
  rules.forEach(r => {
    const ruleAlerts = alerts.filter(a => a.ruleId === r.id);
    const closed = ruleAlerts.filter(a => a.status === 'closed_fp' || a.status === 'closed_tp');
    r.alertsLast30 = ruleAlerts.filter(a => Date.parse(a.createdAt) >= last30).length;
    r.falsePositiveRate = closed.length ? Math.round((closed.filter(a => a.status === 'closed_fp').length / closed.length) * 100) : 0;
  });

  const critical = alerts.filter(a => a.status === 'new' && a.priority === 'critical').slice(0, 3);
  const notifications: AppNotification[] = [
    ...critical.map((a, i) => ({ id: `NT-${i + 1}`, at: a.createdAt, title: 'Critical alert', message: `${a.ruleName} on ${a.customerName}`, link: `/alerts/${a.id}`, read: false })),
    ...cases.filter(c => c.status === 'pending_review').slice(0, 2).map((c, i) => ({ id: `NT-${i + 10}`, at: c.updatedAt, title: 'Case awaiting review', message: `${c.id} is ready for QA sign-off`, link: `/cases/${c.id}`, read: false })),
    { id: 'NT-20', at: new Date(now - 3 * DAY).toISOString(), title: 'Watchlist updated', message: 'OFAC SDN list refreshed (14 additions, 3 removals)', link: '/screening', read: true },
  ];

  return { version: DB_VERSION, seededAt: new Date(now).toISOString(), users, customers, transactions, rules, alerts, cases, sars, watchlist, screenings, audit, notifications };
}
