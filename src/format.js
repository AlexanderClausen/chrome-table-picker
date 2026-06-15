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

function parseNumber(raw, locale) {
  let s = String(raw).trim();
  const neg = s.startsWith('-');
  if (neg) s = s.slice(1);

  // Normalise to plain float string based on locale
  switch (locale) {
    case 'german':
      s = s.replace(/\./g, '').replace(',', '.');
      break;
    case 'english':
      s = s.replace(/,/g, '');
      break;
    case 'swiss':
      s = s.replace(/'/g, '');
      break;
    case 'french':
      s = s.replace(/ /g, '').replace(',', '.');
      break;
    default: // international or unknown
      s = s.replace(/,/g, '');
  }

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

module.exports = { detectLocale, stripCurrency, parseNumber, formatNumber };
