import { CountryNamePipe, FileSizePipe, FlagPipe, InitialsPipe, IsPastPipe, MoneyPipe, RelativeTimePipe, StatusLabelPipe } from './pipes';

/**
 * Display-formatting contract. In a Svelte port these become plain functions;
 * keep the expected strings and swap `new XPipe().transform` for the function.
 */
describe('formatting pipes', () => {
  describe('money', () => {
    const money = new MoneyPipe();
    it('formats whole dollars with grouping', () => expect(money.transform(1234567.89)).toBe('$1,234,568'));
    it('supports other currencies', () => {
      expect(money.transform(1500, 'EUR')).toBe('€1,500');
      expect(money.transform(1500, 'GBP')).toBe('£1,500');
    });
    it('supports compact notation', () => {
      expect(money.transform(255_200, 'USD', true)).toBe('$255.2K');
      expect(money.transform(3_400_000, 'USD', true)).toBe('$3.4M');
    });
    it('renders a dash for missing values', () => {
      expect(money.transform(null)).toBe('—');
      expect(money.transform(undefined)).toBe('—');
      expect(money.transform(NaN)).toBe('—');
    });
    it('formats zero and negatives', () => {
      expect(money.transform(0)).toBe('$0');
      expect(money.transform(-250)).toBe('-$250');
    });
  });

  describe('relativeTime', () => {
    const rel = new RelativeTimePipe();
    const ago = (ms: number) => new Date(Date.now() - ms).toISOString();
    it('says "just now" under a minute', () => expect(rel.transform(ago(10_000))).toBe('just now'));
    it('uses the largest whole unit', () => {
      expect(rel.transform(ago(5 * 60_000))).toBe('5m ago');
      expect(rel.transform(ago(3 * 3_600_000))).toBe('3h ago');
      expect(rel.transform(ago(2 * 86_400_000))).toBe('2d ago');
      expect(rel.transform(ago(65 * 86_400_000))).toBe('2mo ago');
      expect(rel.transform(ago(800 * 86_400_000))).toBe('2y ago');
    });
    it('handles future dates', () => expect(rel.transform(new Date(Date.now() + 3 * 86_400_000 + 60_000).toISOString())).toBe('in 3d'));
    it('renders a dash for empty input', () => expect(rel.transform(null)).toBe('—'));
  });

  describe('statusLabel', () => {
    const label = new StatusLabelPipe();
    it('uses the domain label maps', () => {
      expect(label.transform('closed_fp', 'alert')).toBe('Closed – false positive');
      expect(label.transform('pending_review', 'case')).toBe('Pending review');
      expect(label.transform('sar_filed', 'case')).toBe('SAR filed');
      expect(label.transform('rejected', 'sar')).toBe('Returned');
      expect(label.transform('compliance_officer', 'role')).toBe('Compliance Officer');
      expect(label.transform('high_risk_geo', 'scenario')).toBe('High-risk geography');
    });
    it('humanises unknown values', () => {
      expect(label.transform('in_review')).toBe('In review');
      expect(label.transform('business')).toBe('Business');
    });
    it('upper-cases compliance acronyms', () => {
      expect(label.transform('sar')).toBe('SAR');
      expect(label.transform('kyc')).toBe('KYC');
    });
    it('renders a dash for empty input', () => expect(label.transform('')).toBe('—'));
  });

  describe('initials', () => {
    const initials = new InitialsPipe();
    it('takes the first and last initials', () => {
      expect(initials.transform('Sarah Whitfield')).toBe('SW');
      expect(initials.transform('Mary Ann de Souza')).toBe('MS');
      expect(initials.transform('madonna')).toBe('M');
      expect(initials.transform('')).toBe('?');
    });
  });

  describe('countryName / flag', () => {
    it('resolves ISO codes to names, falling back to the code', () => {
      const name = new CountryNamePipe();
      expect(name.transform('IN')).toBe('India');
      expect(name.transform('US')).toBe('United States');
      expect(name.transform('ZZ')).toBe('ZZ');
      expect(name.transform(null)).toBe('—');
    });
    it('renders regional-indicator flag emoji', () => {
      const flag = new FlagPipe();
      expect(flag.transform('in')).toBe('🇮🇳');
      expect(flag.transform('GB')).toBe('🇬🇧');
      expect(flag.transform('USA')).toBe('');
    });
  });

  describe('fileSize / isPast', () => {
    it('formats bytes using binary units', () => {
      const size = new FileSizePipe();
      expect(size.transform(0)).toBe('0 B');
      expect(size.transform(512)).toBe('512 B');
      expect(size.transform(1536)).toBe('1.5 KB');
      expect(size.transform(10 * 1024 * 1024)).toBe('10.0 MB');
    });
    it('detects past dates', () => {
      const past = new IsPastPipe();
      expect(past.transform('2000-01-01T00:00:00Z')).toBe(true);
      expect(past.transform(new Date(Date.now() + 60_000).toISOString())).toBe(false);
      expect(past.transform(null)).toBe(false);
    });
  });
});
