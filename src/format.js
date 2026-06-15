'use strict';

const CURRENCY_RE = /CHF|USD|EUR|GBP|JPY|[€$£¥₹%]/gi;

function stripCurrency(str) {
  return str.replace(CURRENCY_RE, '').trim();
}

// High-confidence signatures: pattern present → add weight to that locale
const SIGNATURES = [
  { locale: 'german',        re: /\d\.\d{3}[,\d]/,    weight: 3 },
  { locale: 'english',       re: /\d,\d{3}[.\d]/,     weight: 3 },
  { locale: 'swiss',         re: /\d'\d{3}/,           weight: 3 },
  { locale: 'french',        re: /\d \d{3}[,\d]/,     weight: 3 },
  { locale: 'german',        re: /^\-?\d+,\d+$/,      weight: 1 },
  { locale: 'french',        re: /^\-?\d+,\d+$/,      weight: 1 },
  { locale: 'international', re: /^\-?\d+\.\d+$/,     weight: 1 },
  { locale: 'international', re: /^\-?\d+$/,          weight: 1 },
];

function detectLocale(cells) {
  const scores = { german: 0, english: 0, swiss: 0, french: 0, international: 0 };
  let scored = 0;

  const sample = cells.slice(0, 50);
  for (const cell of sample) {
    const clean = stripCurrency(String(cell)).trim();
    if (!clean || !/\d/.test(clean)) continue;
    let hit = false;
    for (const sig of SIGNATURES) {
      if (sig.re.test(clean)) {
        scores[sig.locale] = (scores[sig.locale] || 0) + sig.weight;
        hit = true;
      }
    }
    if (hit) scored++;
  }

  const total = Object.values(scores).reduce((a, b) => a + b, 0);
  if (total === 0) return { locale: 'unknown', confidence: 0 };

  const [locale, topScore] = Object.entries(scores).sort((a, b) => b[1] - a[1])[0];
  return { locale, confidence: topScore / total };
}

// Resolve an input spec — either a locale name ('german') or an explicit
// settings object { thousandsSep, decimalSep, dateFormat } — into settings.
function resolveInput(localeOrSettings) {
  if (localeOrSettings && typeof localeOrSettings === 'object') return localeOrSettings;
  const p = PRESETS[localeOrSettings] || PRESETS.international;
  return { thousandsSep: p.thousandsSep, decimalSep: p.decimalSep, dateFormat: p.dateFormat };
}

function parseNumber(raw, localeOrSettings) {
  const { thousandsSep, decimalSep } = resolveInput(localeOrSettings);
  let s = String(raw).trim();
  const neg = s.startsWith('-');
  if (neg) s = s.slice(1);

  // Remove the thousands separator, then normalise the decimal separator to '.'
  if (thousandsSep) s = s.split(thousandsSep).join('');
  if (decimalSep && decimalSep !== '.') s = s.split(decimalSep).join('.');

  // Only treat the cell as a number if the ENTIRE cleaned string is numeric.
  // parseFloat alone would read the leading digits of text like "50PLUS GmbH"
  // and return 50, silently corrupting text cells that happen to start with a digit.
  if (!/^\d+(\.\d+)?$/.test(s)) return null;

  const n = parseFloat(s);
  if (isNaN(n)) return null;
  return neg ? -n : n;
}

function formatNumber(n, outputSettings) {
  const { thousandsSep, decimalSep } = outputSettings;
  const abs = Math.abs(n);
  const neg = n < 0;

  // Convert to string and remove trailing zeros
  let str = String(abs);

  // If it has scientific notation, convert it
  if (str.includes('e')) {
    str = abs.toFixed(10);
  }

  // Strip trailing zeros after decimal point
  if (str.includes('.')) {
    str = str.replace(/\.?0+$/, '');
  }

  const parts = str.split('.');
  let intPart = parts[0];
  const fracPart = parts[1] || '';

  // Insert thousands separator
  if (thousandsSep) {
    intPart = intPart.replace(/\B(?=(\d{3})+(?!\d))/g, thousandsSep);
  }

  const result = fracPart ? `${intPart}${decimalSep}${fracPart}` : intPart;
  return neg ? `-${result}` : result;
}

const DE_MONTHS = ['januar','februar','märz','april','mai','juni','juli','august','september','oktober','november','dezember'];

function parseDate(raw, preferredFormat) {
  const s = String(raw).trim();

  // ISO: YYYY-MM-DD
  let m = s.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (m) return { y: +m[1], m: +m[2], d: +m[3] };

  // DD.MM.YYYY
  m = s.match(/^(\d{1,2})\.(\d{1,2})\.(\d{4})$/);
  if (m) return { y: +m[3], m: +m[2], d: +m[1] };

  // MM/DD/YYYY or DD/MM/YYYY — disambiguate when possible
  m = s.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);
  if (m) {
    const a = +m[1], b = +m[2];
    if (a > 12) return { y: +m[3], m: b, d: a };   // a can only be day → DD/MM
    if (b > 12) return { y: +m[3], m: a, d: b };   // b can only be day → MM/DD
    // Both ≤ 12 (ambiguous): honour the input format hint when given …
    if (preferredFormat && preferredFormat.indexOf('M') >= 0 && preferredFormat.indexOf('D') >= 0) {
      const monthFirst = preferredFormat.indexOf('M') < preferredFormat.indexOf('D');
      return monthFirst ? { y: +m[3], m: a, d: b } : { y: +m[3], m: b, d: a };
    }
    // … otherwise fall back to the heuristic: a > b ⇒ DD/MM, else MM/DD
    if (a > b) return { y: +m[3], m: b, d: a };    // DD/MM
    return { y: +m[3], m: a, d: b };                // MM/DD
  }

  // German long-form: "12. Juni 2024"
  m = s.match(/^(\d{1,2})\.\s+([A-Za-zä-ü]+)\s+(\d{4})$/i);
  if (m) {
    const idx = DE_MONTHS.indexOf(m[2].toLowerCase());
    if (idx !== -1) return { y: +m[3], m: idx + 1, d: +m[1] };
  }

  return null;
}

function pad(n) { return String(n).padStart(2, '0'); }

function formatDate(ymd, dateFormat) {
  const { y, m, d } = ymd;
  switch (dateFormat) {
    case 'YYYY-MM-DD': return `${y}-${pad(m)}-${pad(d)}`;
    case 'DD.MM.YYYY': return `${pad(d)}.${pad(m)}.${y}`;
    case 'DD/MM/YYYY': return `${pad(d)}/${pad(m)}/${y}`;
    case 'MM/DD/YYYY': return `${pad(m)}/${pad(d)}/${y}`;
    default:           return `${y}-${pad(m)}-${pad(d)}`;
  }
}

const DEFAULT_OUTPUT = {
  thousandsSep: '',
  decimalSep: '.',
  dateFormat: 'YYYY-MM-DD',
  currency: 'strip',
};

const PRESETS = {
  international: { thousandsSep: '',   decimalSep: '.', dateFormat: 'YYYY-MM-DD', currency: 'strip' },
  german:        { thousandsSep: '.',  decimalSep: ',', dateFormat: 'DD.MM.YYYY', currency: 'strip' },
  english:       { thousandsSep: ',',  decimalSep: '.', dateFormat: 'DD/MM/YYYY', currency: 'strip' },
  swiss:         { thousandsSep: "'",  decimalSep: '.', dateFormat: 'DD.MM.YYYY', currency: 'strip' },
  french:        { thousandsSep: ' ',  decimalSep: ',', dateFormat: 'DD/MM/YYYY', currency: 'strip' },
};

// Map a detected locale name to an input settings object {thousandsSep, decimalSep, dateFormat}.
function localeToInputSettings(locale) {
  return resolveInput(locale);
}

function normalizeCell(raw, inputLocaleOrSettings, outputSettings) {
  if (!raw && raw !== 0) return '';
  const s = String(raw);
  if (!s.trim()) return s;

  const input = resolveInput(inputLocaleOrSettings);
  const { currency } = outputSettings;

  // Try date first (before stripping currency which might not apply)
  const dateVal = parseDate(s, input.dateFormat);
  if (dateVal) return formatDate(dateVal, outputSettings.dateFormat);

  // Strip currency for number parsing
  const currencyMatch = s.match(CURRENCY_RE);
  const stripped = stripCurrency(s);

  const numVal = parseNumber(stripped, input);
  if (numVal !== null) {
    const formatted = formatNumber(numVal, outputSettings);
    if (currency === 'keep' && currencyMatch) {
      return `${currencyMatch.join('').trim()} ${formatted}`.trim();
    }
    return formatted;
  }

  // Not a number or date — pass through
  return s;
}

// Convert a raw cell to its NATIVE JS type for typed export (XLSX):
// a Date for dates, a Number for numbers, otherwise the original string.
// Output formatting is intentionally NOT applied — the consumer (Excel) renders
// numbers/dates in the viewer's own locale.
function toTypedValue(raw, inputLocaleOrSettings) {
  if (!raw && raw !== 0) return '';
  const s = String(raw);
  if (!s.trim()) return s;

  const input = resolveInput(inputLocaleOrSettings);

  const dateVal = parseDate(s, input.dateFormat);
  if (dateVal) return new Date(dateVal.y, dateVal.m - 1, dateVal.d);

  const numVal = parseNumber(stripCurrency(s), input);
  if (numVal !== null) return numVal;

  return s;
}

module.exports = {
  detectLocale, stripCurrency, parseNumber, formatNumber, parseDate, formatDate,
  normalizeCell, toTypedValue, localeToInputSettings, DEFAULT_OUTPUT, PRESETS,
};
