const { detectLocale, parseNumber, formatNumber, parseDate, formatDate } = require('../src/format');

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
  test('returns null for text that merely starts with digits', () => {
    expect(parseNumber('50PLUS-Medien GmbH', 'german')).toBeNull();
    expect(parseNumber('1st Place', 'english')).toBeNull();
    expect(parseNumber('2024 Annual Report', 'international')).toBeNull();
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

describe('parseDate', () => {
  test('parses DD.MM.YYYY', () => {
    expect(parseDate('12.06.2024')).toEqual({ y: 2024, m: 6, d: 12 });
  });
  test('parses MM/DD/YYYY', () => {
    expect(parseDate('06/12/2024')).toEqual({ y: 2024, m: 6, d: 12 });
  });
  test('parses YYYY-MM-DD (ISO)', () => {
    expect(parseDate('2024-06-12')).toEqual({ y: 2024, m: 6, d: 12 });
  });
  test('parses DD/MM/YYYY', () => {
    expect(parseDate('12/06/2024')).toEqual({ y: 2024, m: 6, d: 12 });
  });
  test('parses German long-form', () => {
    expect(parseDate('12. Juni 2024')).toEqual({ y: 2024, m: 6, d: 12 });
  });
  test('returns null for non-date', () => {
    expect(parseDate('hello')).toBeNull();
    expect(parseDate('1234.56')).toBeNull();
  });
});

describe('formatDate', () => {
  const ymd = { y: 2024, m: 6, d: 12 };
  test('formats to YYYY-MM-DD', () => {
    expect(formatDate(ymd, 'YYYY-MM-DD')).toBe('2024-06-12');
  });
  test('formats to DD.MM.YYYY', () => {
    expect(formatDate(ymd, 'DD.MM.YYYY')).toBe('12.06.2024');
  });
  test('formats to DD/MM/YYYY', () => {
    expect(formatDate(ymd, 'DD/MM/YYYY')).toBe('12/06/2024');
  });
  test('formats to MM/DD/YYYY', () => {
    expect(formatDate(ymd, 'MM/DD/YYYY')).toBe('06/12/2024');
  });
  test('zero-pads single-digit day and month', () => {
    expect(formatDate({ y: 2024, m: 1, d: 5 }, 'DD.MM.YYYY')).toBe('05.01.2024');
  });
});

const { normalizeCell, DEFAULT_OUTPUT, PRESETS } = require('../src/format');

describe('DEFAULT_OUTPUT', () => {
  test('has correct international defaults', () => {
    expect(DEFAULT_OUTPUT).toEqual({
      thousandsSep: '',
      decimalSep: '.',
      dateFormat: 'YYYY-MM-DD',
      currency: 'strip',
    });
  });
});

describe('PRESETS', () => {
  test('has all five presets', () => {
    expect(Object.keys(PRESETS)).toEqual(['international', 'german', 'english', 'swiss', 'french']);
  });
  test('german preset uses dot thousands and comma decimal', () => {
    expect(PRESETS.german).toMatchObject({ thousandsSep: '.', decimalSep: ',' });
  });
  test('swiss preset uses apostrophe thousands', () => {
    expect(PRESETS.swiss).toMatchObject({ thousandsSep: "'" });
  });
});

describe('normalizeCell', () => {
  const intl = DEFAULT_OUTPUT;

  test('normalizes German number to international', () => {
    expect(normalizeCell('1.234,56', 'german', intl)).toBe('1234.56');
  });
  test('normalizes German number with currency symbol', () => {
    expect(normalizeCell('CHF 1.234,56', 'german', intl)).toBe('1234.56');
  });
  test('normalizes date DD.MM.YYYY to YYYY-MM-DD', () => {
    expect(normalizeCell('12.06.2024', 'german', intl)).toBe('2024-06-12');
  });
  test('passes through plain text unchanged', () => {
    expect(normalizeCell('Apple Inc.', 'german', intl)).toBe('Apple Inc.');
  });
  test('passes through text that starts with a number (no truncation)', () => {
    expect(normalizeCell('50PLUS-Medien GmbH', 'german', intl)).toBe('50PLUS-Medien GmbH');
  });
  test('passes through empty string', () => {
    expect(normalizeCell('', 'german', intl)).toBe('');
  });
  test('keeps currency symbol when currency=keep', () => {
    const settings = { ...intl, currency: 'keep' };
    expect(normalizeCell('CHF 1.234,56', 'german', settings)).toBe('CHF 1234.56');
  });
  test('normalizes to German output format', () => {
    const germanOut = PRESETS.german;
    expect(normalizeCell('1,234.56', 'english', germanOut)).toBe('1.234,56');
  });
  test('accepts an explicit input settings object (custom separators)', () => {
    // German digits but with a comma thousands separator (a custom variant)
    const customInput = { thousandsSep: ',', decimalSep: '.', dateFormat: 'YYYY-MM-DD' };
    expect(normalizeCell('1,234.56', customInput, intl)).toBe('1234.56');
  });
});

const { toTypedValue, localeToInputSettings } = require('../src/format');

describe('toTypedValue', () => {
  test('returns a JS number for numeric cells', () => {
    expect(toTypedValue('1.234,56', 'german')).toBeCloseTo(1234.56);
    expect(typeof toTypedValue('1.234,56', 'german')).toBe('number');
  });
  test('strips currency before producing a number', () => {
    expect(toTypedValue('10,39 €', 'german')).toBeCloseTo(10.39);
  });
  test('returns a Date for date cells', () => {
    const d = toTypedValue('12.06.2024', 'german');
    expect(d).toBeInstanceOf(Date);
    expect(d.getFullYear()).toBe(2024);
    expect(d.getMonth()).toBe(5); // June = 5
    expect(d.getDate()).toBe(12);
  });
  test('passes text through unchanged (incl. text starting with digits)', () => {
    expect(toTypedValue('50PLUS-Medien GmbH', 'german')).toBe('50PLUS-Medien GmbH');
    expect(toTypedValue('', 'german')).toBe('');
  });
});

describe('localeToInputSettings', () => {
  test('maps a locale name to its separators and date format', () => {
    expect(localeToInputSettings('german')).toEqual({ thousandsSep: '.', decimalSep: ',', dateFormat: 'DD.MM.YYYY' });
  });
  test('falls back to international for unknown locales', () => {
    expect(localeToInputSettings('unknown')).toEqual({ thousandsSep: '', decimalSep: '.', dateFormat: 'YYYY-MM-DD' });
  });
});
