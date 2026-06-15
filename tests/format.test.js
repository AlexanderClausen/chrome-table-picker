const { detectLocale, parseNumber, formatNumber } = require('../src/format');

describe('detectLocale', () => {
  test('detects German from dot-thousands comma-decimal', () => {
    const result = detectLocale(['1.234,56', '2.100.000', '-45,78']);
    expect(result.locale).toBe('german');
    expect(result.confidence).toBeGreaterThan(0.5);
  });

  test('detects English from comma-thousands dot-decimal', () => {
    const result = detectLocale(['1,234.56', '2,100,000', '-45.78']);
    expect(result.locale).toBe('english');
    expect(result.confidence).toBeGreaterThan(0.5);
  });

  test('detects Swiss from apostrophe-thousands', () => {
    const result = detectLocale(["1'234.56", "2'100'000"]);
    expect(result.locale).toBe('swiss');
    expect(result.confidence).toBeGreaterThan(0.5);
  });

  test('detects French from space-thousands comma-decimal', () => {
    const result = detectLocale(['1 234,56', '2 100 000']);
    expect(result.locale).toBe('french');
    expect(result.confidence).toBeGreaterThan(0.5);
  });

  test('detects international from plain decimals', () => {
    const result = detectLocale(['1234.56', '2100000', '45.78']);
    expect(result.locale).toBe('international');
  });

  test('strips currency symbols before scoring', () => {
    const result = detectLocale(['CHF 1.234,56', '€ 2.100,00']);
    expect(result.locale).toBe('german');
  });

  test('returns unknown with zero confidence for non-numeric cells', () => {
    const result = detectLocale(['Hello', 'World', 'N/A']);
    expect(result.locale).toBe('unknown');
    expect(result.confidence).toBe(0);
  });

  test('ignores empty and non-numeric cells', () => {
    const result = detectLocale(['', 'n/a', '1.234,56', 'some text']);
    expect(result.locale).toBe('german');
  });
});

describe('parseNumber', () => {
  test('parses German number to float', () => {
    expect(parseNumber('1.234.567,89', 'german')).toBeCloseTo(1234567.89);
  });
  test('parses English number to float', () => {
    expect(parseNumber('1,234,567.89', 'english')).toBeCloseTo(1234567.89);
  });
  test('parses Swiss number to float', () => {
    expect(parseNumber("1'234'567.89", 'swiss')).toBeCloseTo(1234567.89);
  });
  test('parses French number to float', () => {
    expect(parseNumber('1 234 567,89', 'french')).toBeCloseTo(1234567.89);
  });
  test('parses international number to float', () => {
    expect(parseNumber('1234567.89', 'international')).toBeCloseTo(1234567.89);
  });
  test('handles negative numbers', () => {
    expect(parseNumber('-1.234,56', 'german')).toBeCloseTo(-1234.56);
  });
  test('returns null for non-numeric input', () => {
    expect(parseNumber('hello', 'german')).toBeNull();
  });
  test('parses integer with no decimal', () => {
    expect(parseNumber('1.234', 'german')).toBeCloseTo(1234);
  });
});

describe('formatNumber', () => {
  test('formats to international (no thousands, dot decimal)', () => {
    const settings = { thousandsSep: '', decimalSep: '.', currency: 'strip' };
    expect(formatNumber(1234567.89, settings)).toBe('1234567.89');
  });
  test('formats to German', () => {
    const settings = { thousandsSep: '.', decimalSep: ',', currency: 'strip' };
    expect(formatNumber(1234567.89, settings)).toBe('1.234.567,89');
  });
  test('formats to Swiss', () => {
    const settings = { thousandsSep: "'", decimalSep: '.', currency: 'strip' };
    expect(formatNumber(1234567.89, settings)).toBe("1'234'567.89");
  });
  test('formats integer with no trailing decimal', () => {
    const settings = { thousandsSep: '', decimalSep: '.', currency: 'strip' };
    expect(formatNumber(1234, settings)).toBe('1234');
  });
});
