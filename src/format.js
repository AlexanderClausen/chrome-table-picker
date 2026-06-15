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

module.exports = { detectLocale, stripCurrency };
