import { Rule, Transaction } from '../models';
import { HIGH_RISK_COUNTRIES } from './risk-scoring';

export interface RuleHit {
  customerId: string;
  customerName: string;
  transactionIds: string[];
  amount: number;
  reason: string;
}

const DAY = 86_400_000;

function param(rule: Pick<Rule, 'params'>, key: string, fallback: number): number {
  return rule.params.find(p => p.key === key)?.value ?? fallback;
}

function byCustomer(txns: Transaction[]): Map<string, Transaction[]> {
  const map = new Map<string, Transaction[]>();
  for (const t of txns) {
    const list = map.get(t.customerId) ?? [];
    list.push(t);
    map.set(t.customerId, list);
  }
  map.forEach(list => list.sort((a, b) => a.date.localeCompare(b.date)));
  return map;
}

function sum(txns: Transaction[]): number {
  return Math.round(txns.reduce((s, t) => s + t.amount, 0));
}

function money(n: number): string {
  return '$' + Math.round(n).toLocaleString('en-US');
}

/** Finds a window of transactions within `days` that satisfies `predicate`; returns the first matching window. */
function slidingWindow(list: Transaction[], days: number, predicate: (w: Transaction[]) => boolean): Transaction[] | null {
  let start = 0;
  for (let end = 0; end < list.length; end++) {
    const endTime = Date.parse(list[end].date);
    while (endTime - Date.parse(list[start].date) > days * DAY) start++;
    const window = list.slice(start, end + 1);
    if (predicate(window)) return window;
  }
  return null;
}

export function evaluateRule(rule: Pick<Rule, 'category' | 'params'>, txns: Transaction[]): RuleHit[] {
  const hits: RuleHit[] = [];
  const grouped = byCustomer(txns);

  grouped.forEach((list, customerId) => {
    const customerName = list[0].customerName;
    let matched: Transaction[] | null = null;
    let reason = '';

    switch (rule.category) {
      case 'large_cash': {
        const threshold = param(rule, 'threshold', 10000);
        matched = list.filter(t => t.channel === 'cash' && t.amount >= threshold);
        reason = `${matched.length} cash transaction(s) at or above ${money(threshold)}`;
        break;
      }
      case 'structuring': {
        const threshold = param(rule, 'threshold', 10000);
        const lower = threshold * (param(rule, 'bandPct', 20) / 100);
        const minCount = param(rule, 'minCount', 3);
        const windowDays = param(rule, 'windowDays', 7);
        const candidates = list.filter(
          t => t.channel === 'cash' && t.direction === 'in' && t.amount < threshold && t.amount >= threshold - lower,
        );
        matched = slidingWindow(candidates, windowDays, w => w.length >= minCount) ?? [];
        reason = `${matched.length} cash deposits just below ${money(threshold)} within ${windowDays} days`;
        break;
      }
      case 'velocity': {
        const maxPerDay = param(rule, 'maxPerDay', 8);
        const minAmount = param(rule, 'minAmount', 500);
        const eligible = list.filter(t => t.amount >= minAmount);
        matched = slidingWindow(eligible, 1, w => w.length > maxPerDay) ?? [];
        reason = `${matched.length} transactions over ${money(minAmount)} within 24 hours (limit ${maxPerDay})`;
        break;
      }
      case 'high_risk_geo': {
        const minAmount = param(rule, 'minAmount', 5000);
        matched = list.filter(t => HIGH_RISK_COUNTRIES.includes(t.counterpartyCountry) && t.amount >= minAmount);
        reason = `${matched.length} payment(s) with high-risk jurisdictions above ${money(minAmount)}`;
        break;
      }
      case 'round_amount': {
        const multiple = param(rule, 'multiple', 1000);
        const minAmount = param(rule, 'minAmount', 5000);
        const minCount = param(rule, 'minCount', 3);
        const rounds = list.filter(t => t.amount >= minAmount && t.amount % multiple === 0);
        matched = rounds.length >= minCount ? rounds : [];
        reason = `${rounds.length} round-amount transactions (multiples of ${money(multiple)})`;
        break;
      }
      case 'rapid_movement': {
        const pct = param(rule, 'pctOut', 80) / 100;
        const windowDays = param(rule, 'windowDays', 3);
        const minAmount = param(rule, 'minAmount', 20000);
        matched = [];
        for (const inbound of list.filter(t => t.direction === 'in' && t.amount >= minAmount)) {
          const t0 = Date.parse(inbound.date);
          const outs = list.filter(
            t => t.direction === 'out' && Date.parse(t.date) >= t0 && Date.parse(t.date) - t0 <= windowDays * DAY,
          );
          if (sum(outs) >= inbound.amount * pct) {
            matched = [inbound, ...outs];
            break;
          }
        }
        reason = `Funds in and ${Math.round(pct * 100)}%+ out again within ${windowDays} days`;
        break;
      }
    }

    if (matched && matched.length) {
      hits.push({ customerId, customerName, transactionIds: matched.map(t => t.id), amount: sum(matched), reason });
    }
  });

  return hits.sort((a, b) => b.amount - a.amount);
}
