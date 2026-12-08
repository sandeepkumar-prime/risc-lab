import { CustomerType, RiskFactor, RiskLevel, Segment } from '../models';

export const HIGH_RISK_COUNTRIES = ['IR', 'KP', 'MM', 'SY', 'AF', 'YE', 'VE', 'RU', 'BY', 'CU'];
export const ELEVATED_RISK_COUNTRIES = ['AE', 'PA', 'KY', 'VG', 'NG', 'PK', 'TR', 'PH', 'HT', 'ZW', 'CY', 'MT'];
export const HIGH_RISK_INDUSTRIES = ['Money Services', 'Precious Metals', 'Crypto Exchange', 'Casino & Gaming', 'Arms & Defense'];
export const ELEVATED_RISK_INDUSTRIES = ['Real Estate', 'Import / Export', 'Car Dealership', 'Art & Antiques', 'Charity / NGO'];

export interface RiskInput {
  type: CustomerType;
  segment: Segment;
  country: string;
  industry: string;
  pep: boolean;
  sanctionsHit: boolean;
  adverseMedia: boolean;
  expectedMonthlyVolume: number;
  cashIntensive?: boolean;
}

export function countryRisk(code: string): number {
  if (HIGH_RISK_COUNTRIES.includes(code)) return 100;
  if (ELEVATED_RISK_COUNTRIES.includes(code)) return 60;
  return 15;
}

export function scoreToLevel(score: number): RiskLevel {
  if (score >= 70) return 'critical';
  if (score >= 45) return 'high';
  if (score >= 22) return 'medium';
  return 'low';
}

export function calculateRisk(input: RiskInput): { score: number; level: RiskLevel; factors: RiskFactor[] } {
  const industryScore = HIGH_RISK_INDUSTRIES.includes(input.industry)
    ? 90
    : ELEVATED_RISK_INDUSTRIES.includes(input.industry)
      ? 55
      : 15;
  const volumeScore = Math.min(100, Math.round((input.expectedMonthlyVolume / 1_000_000) * 100));
  const segmentScore = { retail: 10, sme: 35, private: 60, corporate: 45 }[input.segment];

  const factors: RiskFactor[] = [
    { key: 'geo', label: 'Geography', weight: 0.25, score: countryRisk(input.country), detail: `Residence / incorporation: ${input.country}` },
    { key: 'industry', label: 'Industry / occupation', weight: 0.2, score: industryScore, detail: input.industry },
    { key: 'pep', label: 'PEP exposure', weight: 0.15, score: input.pep ? 100 : 0, detail: input.pep ? 'Politically exposed person' : 'No PEP association' },
    { key: 'sanctions', label: 'Sanctions screening', weight: 0.15, score: input.sanctionsHit ? 100 : 0, detail: input.sanctionsHit ? 'Potential watchlist match' : 'No watchlist match' },
    { key: 'media', label: 'Adverse media', weight: 0.1, score: input.adverseMedia ? 90 : 0, detail: input.adverseMedia ? 'Negative news found' : 'No adverse media' },
    { key: 'volume', label: 'Expected activity', weight: 0.1, score: volumeScore, detail: `Expected monthly volume ${Math.round(input.expectedMonthlyVolume).toLocaleString('en-US')} USD` },
    { key: 'product', label: 'Segment / product', weight: 0.05, score: segmentScore + (input.cashIntensive ? 30 : 0), detail: `${input.segment}${input.cashIntensive ? ', cash intensive' : ''}` },
  ];

  let score = Math.round(factors.reduce((s, f) => s + f.weight * Math.min(100, f.score), 0));
  // A confirmed sanctions or PEP signal floors the score regardless of other factors.
  if (input.sanctionsHit) score = Math.max(score, 82);
  if (input.pep) score = Math.max(score, 55);
  return { score, level: scoreToLevel(score), factors };
}
