const { detectLocale } = require('../src/format');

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
