import { calculateRisk, countryRisk, ELEVATED_RISK_INDUSTRIES, HIGH_RISK_INDUSTRIES, RiskInput, scoreToLevel } from './risk-scoring';

const BASE: RiskInput = {
  type: 'individual',
  segment: 'retail',
  country: 'US',
  industry: 'Technology',
  pep: false,
  sanctionsHit: false,
  adverseMedia: false,
  expectedMonthlyVolume: 5000,
};

describe('risk-scoring', () => {
  describe('countryRisk', () => {
    it('rates sanctioned / FATF high-risk countries at 100', () => {
      for (const c of ['IR', 'KP', 'SY', 'RU']) expect(countryRisk(c)).toBe(100);
    });
    it('rates elevated-risk jurisdictions at 60', () => {
      for (const c of ['AE', 'PA', 'KY', 'CY']) expect(countryRisk(c)).toBe(60);
    });
    it('rates every other country at 15', () => {
      for (const c of ['US', 'GB', 'IN', 'DE', 'XX']) expect(countryRisk(c)).toBe(15);
    });
  });

  describe('scoreToLevel', () => {
    const cases: [number, string][] = [
      [0, 'low'],
      [21, 'low'],
      [22, 'medium'],
      [44, 'medium'],
      [45, 'high'],
      [69, 'high'],
      [70, 'critical'],
      [100, 'critical'],
    ];
    for (const [score, level] of cases) {
      it(`maps ${score} to ${level}`, () => expect(scoreToLevel(score)).toBe(level));
    }
  });

  describe('calculateRisk', () => {
    it('produces a low score for a domestic retail customer with no flags', () => {
      const r = calculateRisk(BASE);
      expect(r.score).toBe(7);
      expect(r.level).toBe('low');
    });

    it('returns seven factors whose weights sum to 1', () => {
      const r = calculateRisk(BASE);
      expect(r.factors.map(f => f.key)).toEqual(['geo', 'industry', 'pep', 'sanctions', 'media', 'volume', 'product']);
      expect(r.factors.reduce((s, f) => s + f.weight, 0)).toBeCloseTo(1, 10);
    });

    it('raises the score for a high-risk country', () => {
      expect(calculateRisk({ ...BASE, country: 'IR' }).score).toBe(29);
    });

    it('floors the score at 55 (high) for a PEP', () => {
      const r = calculateRisk({ ...BASE, pep: true });
      expect(r.score).toBe(55);
      expect(r.level).toBe('high');
    });

    it('floors the score at 82 (critical) for a sanctions hit', () => {
      const r = calculateRisk({ ...BASE, sanctionsHit: true });
      expect(r.score).toBe(82);
      expect(r.level).toBe('critical');
    });

    it('combines every adverse factor into a critical-adjacent score', () => {
      const r = calculateRisk({ ...BASE, industry: 'Money Services', country: 'IR', adverseMedia: true, expectedMonthlyVolume: 5_000_000, segment: 'private', cashIntensive: true });
      expect(r.score).toBe(67);
      expect(r.level).toBe('high');
    });

    it('ranks high-risk industries above elevated ones above ordinary ones', () => {
      const high = calculateRisk({ ...BASE, industry: HIGH_RISK_INDUSTRIES[0] }).score;
      const elevated = calculateRisk({ ...BASE, industry: ELEVATED_RISK_INDUSTRIES[0] }).score;
      const normal = calculateRisk(BASE).score;
      expect(high).toBeGreaterThan(elevated);
      expect(elevated).toBeGreaterThan(normal);
    });

    it('caps the volume factor at 100', () => {
      const vol = calculateRisk({ ...BASE, expectedMonthlyVolume: 50_000_000 }).factors.find(f => f.key === 'volume')!;
      expect(vol.score).toBe(100);
    });

    it('adds 30 to the product factor for cash-intensive customers', () => {
      const plain = calculateRisk(BASE).factors.find(f => f.key === 'product')!.score;
      const cash = calculateRisk({ ...BASE, cashIntensive: true }).factors.find(f => f.key === 'product')!.score;
      expect(cash - plain).toBe(30);
    });

    it('ranks segments private > corporate > sme > retail', () => {
      const s = (segment: RiskInput['segment']) => calculateRisk({ ...BASE, segment }).factors.find(f => f.key === 'product')!.score;
      expect(s('private')).toBeGreaterThan(s('corporate'));
      expect(s('corporate')).toBeGreaterThan(s('sme'));
      expect(s('sme')).toBeGreaterThan(s('retail'));
    });

    it('keeps the score within 0–100 and consistent with its level', () => {
      for (const input of [BASE, { ...BASE, pep: true, sanctionsHit: true, adverseMedia: true, country: 'KP', industry: 'Arms & Defense', expectedMonthlyVolume: 1e9 }]) {
        const r = calculateRisk(input);
        expect(r.score).toBeGreaterThanOrEqual(0);
        expect(r.score).toBeLessThanOrEqual(100);
        expect(r.level).toBe(scoreToLevel(r.score));
      }
    });
  });
});
