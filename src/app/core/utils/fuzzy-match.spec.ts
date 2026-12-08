import { jaroWinkler, nameSimilarity, normalizeName } from './fuzzy-match';

describe('fuzzy-match', () => {
  describe('normalizeName', () => {
    it('lower-cases, strips diacritics and punctuation, and collapses whitespace', () => {
      expect(normalizeName('Dr. José  Müller-Smith Ltd')).toBe('jose muller smith');
    });

    it('removes honorifics, legal suffixes and Arabic particles', () => {
      expect(normalizeName('THE Al-Noor Exchange LLC')).toBe('noor exchange');
      expect(normalizeName('Mrs Fatima bin Haddad')).toBe('fatima haddad');
    });

    it('keeps digits and returns an empty string for punctuation-only input', () => {
      expect(normalizeName('Unit 731 Holdings')).toBe('unit 731 holdings');
      expect(normalizeName(' .,- ')).toBe('');
    });
  });

  describe('jaroWinkler', () => {
    it('matches the published reference values', () => {
      expect(jaroWinkler('martha', 'marhta')).toBeCloseTo(0.9611, 4);
      expect(jaroWinkler('dwayne', 'duane')).toBeCloseTo(0.84, 4);
      expect(jaroWinkler('dixon', 'dicksonx')).toBeCloseTo(0.8133, 4);
    });

    it('returns 1 for identical strings and 0 for empty or disjoint strings', () => {
      expect(jaroWinkler('same', 'same')).toBe(1);
      expect(jaroWinkler('', 'abc')).toBe(0);
      expect(jaroWinkler('abc', '')).toBe(0);
      expect(jaroWinkler('abc', 'xyz')).toBe(0);
    });

    it('rewards a common prefix (Winkler boost)', () => {
      expect(jaroWinkler('abcdxyz', 'abcdqrs')).toBeGreaterThan(jaroWinkler('xyzabcd', 'qrsabcd'));
    });

    it('always returns a value between 0 and 1', () => {
      for (const [a, b] of [['kim jong', 'jong kim'], ['a', 'b'], ['petrov', 'petrova']]) {
        const v = jaroWinkler(a, b);
        expect(v).toBeGreaterThanOrEqual(0);
        expect(v).toBeLessThanOrEqual(1);
      }
    });
  });

  describe('nameSimilarity', () => {
    it('scores reversed names and "Last, First" formats as exact matches', () => {
      expect(nameSimilarity('John Smith', 'Smith John')).toBe(100);
      expect(nameSimilarity('Smith, John', 'John Smith')).toBe(100);
    });

    it('ignores accents, titles and legal suffixes', () => {
      expect(nameSimilarity('Mr. José Müller', 'jose muller')).toBe(100);
      expect(nameSimilarity('Kuznetsov Petroleum LLC', 'Kuznetsov Petroleum')).toBe(100);
    });

    it('tolerates single-character typos and initials', () => {
      expect(nameSimilarity('Vladimir Putin', 'Vladimir Putim')).toBeGreaterThanOrEqual(95);
      expect(nameSimilarity('Aisha Lebedev', 'A. Lebedev')).toBeGreaterThanOrEqual(85);
    });

    it('keeps unrelated names well below the screening thresholds', () => {
      expect(nameSimilarity('Alice Wong', 'Kuznetsov Petroleum')).toBeLessThan(60);
    });

    it('returns 0 when either side is empty after normalisation', () => {
      expect(nameSimilarity('', 'John')).toBe(0);
      expect(nameSimilarity('Ltd', 'John')).toBe(0);
    });

    it('returns an integer between 0 and 100', () => {
      const v = nameSimilarity('Mohammad Rezaei', 'Mohammed Rezai');
      expect(Number.isInteger(v)).toBe(true);
      expect(v).toBeGreaterThan(80);
      expect(v).toBeLessThanOrEqual(100);
    });
  });
});
