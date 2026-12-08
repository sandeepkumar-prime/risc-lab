import { Rule, RuleCategory, Transaction } from '../models';
import { evaluateRule } from './rule-engine';

const DAY = 86_400_000;
const T0 = Date.parse('2026-06-01T09:00:00Z');
let seq = 0;

function tx(p: Partial<Transaction> & { at?: number }): Transaction {
  seq++;
  return {
    id: `T${seq}`,
    customerId: 'C1',
    customerName: 'Test Customer',
    accountId: 'C1-A1',
    date: new Date(p.at ?? T0).toISOString(),
    amount: 100,
    currency: 'USD',
    direction: 'in',
    channel: 'wire',
    counterparty: 'Someone',
    counterpartyCountry: 'US',
    description: '',
    flagged: false,
    ...p,
  };
}

function rule(category: RuleCategory, params: Record<string, number> = {}): Pick<Rule, 'category' | 'params'> {
  return { category, params: Object.entries(params).map(([key, value]) => ({ key, label: key, value, unit: '', min: 0, max: 1e9 })) };
}

describe('rule-engine', () => {
  describe('large_cash', () => {
    it('flags cash transactions at or above the threshold only', () => {
      const hits = evaluateRule(rule('large_cash', { threshold: 10000 }), [
        tx({ channel: 'cash', amount: 10000 }),
        tx({ channel: 'cash', amount: 9999 }),
        tx({ channel: 'wire', amount: 50000 }),
      ]);
      expect(hits.length).toBe(1);
      expect(hits[0].transactionIds.length).toBe(1);
      expect(hits[0].amount).toBe(10000);
      expect(hits[0].reason).toContain('$10,000');
    });

    it('defaults the threshold to 10,000 when the parameter is missing', () => {
      expect(evaluateRule(rule('large_cash'), [tx({ channel: 'cash', amount: 10000 })]).length).toBe(1);
      expect(evaluateRule(rule('large_cash'), [tx({ channel: 'cash', amount: 9000 })]).length).toBe(0);
    });
  });

  describe('structuring', () => {
    const r = rule('structuring', { threshold: 10000, bandPct: 20, minCount: 3, windowDays: 7 });

    it('flags repeated cash deposits just below the threshold inside the window', () => {
      const hits = evaluateRule(r, [tx({ channel: 'cash', amount: 9500, at: T0 }), tx({ channel: 'cash', amount: 9000, at: T0 + 2 * DAY }), tx({ channel: 'cash', amount: 8500, at: T0 + 5 * DAY })]);
      expect(hits.length).toBe(1);
      expect(hits[0].amount).toBe(27000);
    });

    it('ignores deposits spread beyond the window', () => {
      expect(evaluateRule(r, [tx({ channel: 'cash', amount: 9500, at: T0 }), tx({ channel: 'cash', amount: 9000, at: T0 + 8 * DAY }), tx({ channel: 'cash', amount: 8500, at: T0 + 16 * DAY })]).length).toBe(0);
    });

    it('ignores amounts outside the band, withdrawals and non-cash channels', () => {
      const txns = [
        tx({ channel: 'cash', amount: 7900 }),
        tx({ channel: 'cash', amount: 9500, direction: 'out' }),
        tx({ channel: 'wire', amount: 9500 }),
        tx({ channel: 'cash', amount: 10000 }),
        tx({ channel: 'cash', amount: 9800 }),
      ];
      expect(evaluateRule(r, txns).length).toBe(0);
    });
  });

  describe('velocity', () => {
    const r = rule('velocity', { maxPerDay: 6, minAmount: 500 });
    const burst = (n: number, amount = 600) => Array.from({ length: n }, (_, i) => tx({ amount, at: T0 + i * 3_600_000 }));

    it('flags more transactions than the daily limit within 24 hours', () => {
      const hits = evaluateRule(r, burst(7));
      expect(hits.length).toBe(1);
      expect(hits[0].transactionIds.length).toBe(7);
    });

    it('does not flag exactly the limit', () => {
      expect(evaluateRule(r, burst(6)).length).toBe(0);
    });

    it('ignores transactions below the minimum amount', () => {
      expect(evaluateRule(r, burst(10, 100)).length).toBe(0);
    });
  });

  describe('high_risk_geo', () => {
    it('flags payments to high-risk countries above the minimum amount', () => {
      const hits = evaluateRule(rule('high_risk_geo', { minAmount: 5000 }), [
        tx({ counterpartyCountry: 'IR', amount: 6000 }),
        tx({ counterpartyCountry: 'IR', amount: 4000 }),
        tx({ counterpartyCountry: 'GB', amount: 90000 }),
      ]);
      expect(hits.length).toBe(1);
      expect(hits[0].amount).toBe(6000);
    });
  });

  describe('round_amount', () => {
    const r = rule('round_amount', { multiple: 1000, minAmount: 5000, minCount: 4 });

    it('flags at least minCount round-amount transactions', () => {
      expect(evaluateRule(r, [5000, 6000, 7000, 8000].map(amount => tx({ amount }))).length).toBe(1);
    });

    it('does not flag fewer than minCount or non-round amounts', () => {
      expect(evaluateRule(r, [5000, 6000, 7000].map(amount => tx({ amount }))).length).toBe(0);
      expect(evaluateRule(r, [5500, 6500, 7500, 8500].map(amount => tx({ amount }))).length).toBe(0);
    });
  });

  describe('rapid_movement', () => {
    const r = rule('rapid_movement', { pctOut: 80, windowDays: 3, minAmount: 20000 });

    it('flags large inbound funds moved out again within the window', () => {
      const hits = evaluateRule(r, [tx({ amount: 50000, at: T0 }), tx({ amount: 25000, direction: 'out', at: T0 + DAY }), tx({ amount: 16000, direction: 'out', at: T0 + 2 * DAY })]);
      expect(hits.length).toBe(1);
      expect(hits[0].transactionIds.length).toBe(3);
      expect(hits[0].amount).toBe(91000);
    });

    it('does not flag outflows below the ratio or outside the window', () => {
      expect(evaluateRule(r, [tx({ amount: 50000 }), tx({ amount: 30000, direction: 'out', at: T0 + DAY })]).length).toBe(0);
      expect(evaluateRule(r, [tx({ amount: 50000 }), tx({ amount: 50000, direction: 'out', at: T0 + 5 * DAY })]).length).toBe(0);
    });

    it('ignores inbound amounts below the minimum', () => {
      expect(evaluateRule(r, [tx({ amount: 10000 }), tx({ amount: 10000, direction: 'out', at: T0 + DAY })]).length).toBe(0);
    });
  });

  describe('grouping and ordering', () => {
    it('evaluates each customer separately and sorts hits by amount, descending', () => {
      const hits = evaluateRule(rule('large_cash', { threshold: 10000 }), [
        tx({ customerId: 'A', customerName: 'Alpha', channel: 'cash', amount: 12000 }),
        tx({ customerId: 'B', customerName: 'Bravo', channel: 'cash', amount: 30000 }),
        tx({ customerId: 'A', customerName: 'Alpha', channel: 'cash', amount: 11000 }),
      ]);
      expect(hits.map(h => h.customerId)).toEqual(['B', 'A']);
      expect(hits[1].amount).toBe(23000);
      expect(hits[1].customerName).toBe('Alpha');
    });

    it('returns no hits for an empty transaction list', () => {
      expect(evaluateRule(rule('velocity'), [])).toEqual([]);
    });

    it('does not depend on input order', () => {
      const txns = [tx({ channel: 'cash', amount: 9500, at: T0 + 5 * DAY }), tx({ channel: 'cash', amount: 9000, at: T0 }), tx({ channel: 'cash', amount: 8500, at: T0 + 2 * DAY })];
      const r = rule('structuring', { threshold: 10000, bandPct: 20, minCount: 3, windowDays: 7 });
      expect(evaluateRule(r, txns)).toEqual(evaluateRule(r, [...txns].reverse()));
    });
  });
});
