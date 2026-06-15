# Chrome Table Fetcher Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build a Chrome MV3 extension that injects Export badges on every HTML table, opens a floating panel with preview + locale-aware formatting + CSV/XLSX/clipboard export.

**Architecture:** A single content script (`content.js`) bundled by esbuild scans tables on page load and via MutationObserver, injecting badges and hover highlights. Clicking a badge opens a Shadow DOM panel (panel.js) with three tabs; format.js handles locale detection and normalization; export.js handles all three output formats.

**Tech Stack:** Vanilla JS, esbuild (bundler), SheetJS/xlsx (XLSX generation), Jest + jsdom (tests), Chrome MV3

---

## Shared Types

These plain objects are used across all modules. No classes, no imports needed — just agree on shape:

```js
// OutputSettings — persisted to chrome.storage.sync
// { thousandsSep: '' | '.' | ',' | "'" | ' ',
//   decimalSep: '.' | ',',
//   dateFormat: 'YYYY-MM-DD' | 'DD.MM.YYYY' | 'DD/MM/YYYY' | 'MM/DD/YYYY',
//   currency: 'strip' | 'keep' }

// DetectionResult
// { locale: 'german' | 'english' | 'swiss' | 'french' | 'international' | 'unknown',
//   confidence: number }  // 0–1
```

---

## Task 1: Project Scaffold

**Files:**
- Create: `manifest.json`
- Create: `package.json`
- Create: `jest.config.js`
- Create: `tests/setup.js`
- Create: `.gitignore`
- Create: `src/.keep`, `dist/.keep`, `tests/.keep`

- [ ] **Step 1: Create directory structure**

```bash
mkdir -p src dist tests
```

- [ ] **Step 2: Create `manifest.json`**

```json
{
  "manifest_version": 3,
  "name": "Table Fetcher",
  "version": "1.0.0",
  "description": "Export any table on any website to CSV, XLSX, or clipboard",
  "permissions": ["storage"],
  "content_scripts": [
    {
      "matches": ["<all_urls>"],
      "js": ["dist/content.bundle.js"],
      "run_at": "document_idle"
    }
  ]
}
```

- [ ] **Step 3: Create `package.json`**

```json
{
  "name": "table-fetcher",
  "version": "1.0.0",
  "private": true,
  "scripts": {
    "build": "esbuild src/content.js --bundle --outfile=dist/content.bundle.js --format=iife --target=chrome114 --loader:.css=text",
    "watch": "esbuild src/content.js --bundle --outfile=dist/content.bundle.js --format=iife --target=chrome114 --loader:.css=text --watch",
    "test": "jest"
  },
  "devDependencies": {
    "esbuild": "^0.21.0",
    "jest": "^29.0.0",
    "jest-environment-jsdom": "^29.0.0"
  },
  "dependencies": {
    "xlsx": "^0.18.5"
  }
}
```

- [ ] **Step 4: Create `jest.config.js`**

```js
module.exports = {
  testEnvironment: 'jsdom',
  setupFiles: ['./tests/setup.js'],
};
```

- [ ] **Step 5: Create `tests/setup.js`**

```js
global.chrome = {
  storage: {
    sync: {
      get: jest.fn((keys, cb) => cb({})),
      set: jest.fn((_data, cb) => cb && cb()),
    },
  },
};
```

- [ ] **Step 6: Create `.gitignore`**

```
node_modules/
dist/
```

- [ ] **Step 7: Install dependencies**

```bash
npm install
```

Expected: `node_modules/` created, no errors.

- [ ] **Step 8: Verify test runner works**

Create `tests/smoke.test.js`:
```js
test('jest is working', () => {
  expect(1 + 1).toBe(2);
});
```

Run: `npm test`
Expected: 1 test passing.

- [ ] **Step 9: Commit**

```bash
git init
git add manifest.json package.json jest.config.js tests/setup.js tests/smoke.test.js .gitignore
git commit -m "feat: project scaffold — manifest, build, test setup"
```

---

## Task 2: `format.js` — Locale Detection

**Files:**
- Create: `src/format.js`
- Create: `tests/format.test.js`

- [ ] **Step 1: Write failing tests for `detectLocale`**

Create `tests/format.test.js`:

```js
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
```

- [ ] **Step 2: Run to verify tests fail**

```bash
npm test -- tests/format.test.js
```

Expected: `Cannot find module '../src/format'`

- [ ] **Step 3: Implement `detectLocale` in `src/format.js`**

```js
'use strict';

const CURRENCY_RE = /CHF|USD|EUR|GBP|JPY|[€$£¥₹%]/gi;

function stripCurrency(str) {
  return str.replace(CURRENCY_RE, '').trim();
}

// High-confidence signatures: pattern present → add weight to that locale
const SIGNATURES = [
  { locale: 'german',        re: /\d\.\d{3}[,\d]/,  weight: 3 },
  { locale: 'english',       re: /\d,\d{3}[.\d]/,   weight: 3 },
  { locale: 'swiss',         re: /\d'\d{3}/,         weight: 3 },
  { locale: 'french',        re: /\d \d{3}[,\d]/,   weight: 3 },
  { locale: 'german',        re: /^\-?\d+,\d{1,2}$/, weight: 1 },
  { locale: 'french',        re: /^\-?\d+,\d{1,2}$/, weight: 1 },
  { locale: 'english',       re: /^\-?\d+\.\d{1,2}$/,weight: 1 },
  { locale: 'swiss',         re: /^\-?\d+\.\d{1,2}$/,weight: 1 },
  { locale: 'international', re: /^\-?\d+\.\d+$/,    weight: 1 },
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
```

- [ ] **Step 4: Run tests to verify they pass**

```bash
npm test -- tests/format.test.js
```

Expected: 8 tests passing.

- [ ] **Step 5: Commit**

```bash
git add src/format.js tests/format.test.js
git commit -m "feat: locale detection algorithm"
```

---

## Task 3: `format.js` — Number Parsing and Formatting

**Files:**
- Modify: `src/format.js`
- Modify: `tests/format.test.js`

- [ ] **Step 1: Add failing tests for `parseNumber` and `formatNumber`**

Append to `tests/format.test.js`:

```js
const { parseNumber, formatNumber } = require('../src/format');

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
```

- [ ] **Step 2: Run to verify new tests fail**

```bash
npm test -- tests/format.test.js
```

Expected: 8 passing (existing), 8+ failing (new).

- [ ] **Step 3: Implement `parseNumber` and `formatNumber`**

Add to `src/format.js` (before `module.exports`):

```js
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
  // Split into integer and fractional parts
  const abs = Math.abs(n);
  const neg = n < 0;
  const hasFrac = !Number.isInteger(abs);

  // Use up to 10 significant decimal places, strip trailing zeros
  const parts = abs.toFixed(10).replace(/\.?0+$/, '').split('.');
  let intPart = parts[0];
  const fracPart = parts[1] || '';

  // Insert thousands separator
  if (thousandsSep) {
    intPart = intPart.replace(/\B(?=(\d{3})+(?!\d))/g, thousandsSep);
  }

  const result = fracPart ? `${intPart}${decimalSep}${fracPart}` : intPart;
  return neg ? `-${result}` : result;
}
```

Update `module.exports`:
```js
module.exports = { detectLocale, stripCurrency, parseNumber, formatNumber };
```

- [ ] **Step 4: Run tests**

```bash
npm test -- tests/format.test.js
```

Expected: All tests passing.

- [ ] **Step 5: Commit**

```bash
git add src/format.js tests/format.test.js
git commit -m "feat: number parsing and formatting"
```

---

## Task 4: `format.js` — Date Parsing and Formatting

**Files:**
- Modify: `src/format.js`
- Modify: `tests/format.test.js`

- [ ] **Step 1: Add failing tests**

Append to `tests/format.test.js`:

```js
const { parseDate, formatDate } = require('../src/format');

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
```

- [ ] **Step 2: Run to verify they fail**

```bash
npm test -- tests/format.test.js
```

Expected: new tests fail.

- [ ] **Step 3: Implement `parseDate` and `formatDate`**

Add to `src/format.js`:

```js
const DE_MONTHS = ['januar','februar','märz','april','mai','juni','juli','august','september','oktober','november','dezember'];

function parseDate(raw) {
  const s = String(raw).trim();

  // ISO: YYYY-MM-DD
  let m = s.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (m) return { y: +m[1], m: +m[2], d: +m[3] };

  // DD.MM.YYYY
  m = s.match(/^(\d{1,2})\.(\d{1,2})\.(\d{4})$/);
  if (m) return { y: +m[3], m: +m[2], d: +m[1] };

  // MM/DD/YYYY — ambiguous with DD/MM/YYYY; we use MM/DD for US, DD/MM for EU
  // Both formats are handled: if day > 12 it must be day field; otherwise assume MM/DD
  m = s.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);
  if (m) {
    const a = +m[1], b = +m[2];
    if (a > 12) return { y: +m[3], m: b, d: a };  // a can only be day
    return { y: +m[3], m: a, d: b };               // default: MM/DD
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
```

Update `module.exports`:
```js
module.exports = { detectLocale, stripCurrency, parseNumber, formatNumber, parseDate, formatDate };
```

- [ ] **Step 4: Run tests**

```bash
npm test -- tests/format.test.js
```

Expected: all tests passing.

- [ ] **Step 5: Commit**

```bash
git add src/format.js tests/format.test.js
git commit -m "feat: date parsing and formatting"
```

---

## Task 5: `format.js` — `normalizeCell` and Constants

**Files:**
- Modify: `src/format.js`
- Modify: `tests/format.test.js`

- [ ] **Step 1: Add failing tests for `normalizeCell`, `DEFAULT_OUTPUT`, and `PRESETS`**

Append to `tests/format.test.js`:

```js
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
});
```

- [ ] **Step 2: Run to verify they fail**

```bash
npm test -- tests/format.test.js
```

- [ ] **Step 3: Implement `normalizeCell`, `DEFAULT_OUTPUT`, `PRESETS`**

Add to `src/format.js`:

```js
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

function normalizeCell(raw, detectedLocale, outputSettings) {
  if (!raw && raw !== 0) return '';
  const s = String(raw);
  if (!s.trim()) return s;

  const { currency } = outputSettings;

  // Try date first (before stripping currency which might not apply)
  const dateVal = parseDate(s);
  if (dateVal) return formatDate(dateVal, outputSettings.dateFormat);

  // Strip currency for number parsing
  const currencyMatch = s.match(CURRENCY_RE);
  const stripped = stripCurrency(s);

  const numVal = parseNumber(stripped, detectedLocale);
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
```

Update `module.exports`:
```js
module.exports = {
  detectLocale, stripCurrency,
  parseNumber, formatNumber,
  parseDate, formatDate,
  normalizeCell,
  DEFAULT_OUTPUT, PRESETS,
};
```

- [ ] **Step 4: Run all tests**

```bash
npm test
```

Expected: all tests passing.

- [ ] **Step 5: Commit**

```bash
git add src/format.js tests/format.test.js
git commit -m "feat: normalizeCell, DEFAULT_OUTPUT, PRESETS"
```

---

## Task 6: `export.js` — `tableToMatrix`

**Files:**
- Create: `src/export.js`
- Create: `tests/export.test.js`

- [ ] **Step 1: Write failing tests for `tableToMatrix`**

Create `tests/export.test.js`:

```js
const { tableToMatrix } = require('../src/export');

function makeTable(html) {
  const div = document.createElement('div');
  div.innerHTML = html;
  return div.querySelector('table');
}

describe('tableToMatrix', () => {
  test('extracts header and data rows', () => {
    const table = makeTable(`
      <table>
        <thead><tr><th>Name</th><th>Value</th></tr></thead>
        <tbody>
          <tr><td>Apple</td><td>1.234,56</td></tr>
          <tr><td>Banana</td><td>5.678,90</td></tr>
        </tbody>
      </table>
    `);
    expect(tableToMatrix(table)).toEqual([
      ['Name', 'Value'],
      ['Apple', '1.234,56'],
      ['Banana', '5.678,90'],
    ]);
  });

  test('handles table with no thead (all tr in tbody)', () => {
    const table = makeTable(`
      <table>
        <tr><td>A</td><td>B</td></tr>
        <tr><td>1</td><td>2</td></tr>
      </table>
    `);
    expect(tableToMatrix(table)).toEqual([['A', 'B'], ['1', '2']]);
  });

  test('trims whitespace from cell text', () => {
    const table = makeTable(`<table><tr><td>  hello  </td><td>  world  </td></tr></table>`);
    expect(tableToMatrix(table)).toEqual([['hello', 'world']]);
  });

  test('returns empty array for empty table', () => {
    const table = makeTable(`<table></table>`);
    expect(tableToMatrix(table)).toEqual([]);
  });

  test('uses generic headers for headerless table with >1 row', () => {
    const table = makeTable(`
      <table>
        <tr><td>1</td><td>2</td></tr>
        <tr><td>3</td><td>4</td></tr>
      </table>
    `);
    // First row is treated as data — no synthesized headers
    expect(tableToMatrix(table)[0]).toEqual(['1', '2']);
  });
});
```

- [ ] **Step 2: Run to verify they fail**

```bash
npm test -- tests/export.test.js
```

Expected: `Cannot find module '../src/export'`

- [ ] **Step 3: Implement `tableToMatrix`**

Create `src/export.js`:

```js
'use strict';

function tableToMatrix(tableEl) {
  const rows = Array.from(tableEl.querySelectorAll('tr'));
  if (!rows.length) return [];
  return rows.map(row =>
    Array.from(row.querySelectorAll('th, td')).map(cell => cell.textContent.trim())
  );
}

module.exports = { tableToMatrix };
```

- [ ] **Step 4: Run tests**

```bash
npm test -- tests/export.test.js
```

Expected: all 5 tests passing.

- [ ] **Step 5: Commit**

```bash
git add src/export.js tests/export.test.js
git commit -m "feat: tableToMatrix"
```

---

## Task 7: `export.js` — CSV and TSV Generation

**Files:**
- Modify: `src/export.js`
- Modify: `tests/export.test.js`

- [ ] **Step 1: Add failing tests**

Append to `tests/export.test.js`:

```js
const { matrixToCSV, matrixToTSV } = require('../src/export');

describe('matrixToCSV', () => {
  test('joins rows with commas and newlines', () => {
    const matrix = [['Name', 'Value'], ['Apple', '1234.56']];
    expect(matrixToCSV(matrix)).toBe('Name,Value\r\nApple,1234.56');
  });

  test('quotes cells containing commas', () => {
    const matrix = [['Company, Inc.', '100']];
    expect(matrixToCSV(matrix)).toBe('"Company, Inc.",100');
  });

  test('quotes cells containing double quotes and escapes them', () => {
    const matrix = [['Say "hello"', '1']];
    expect(matrixToCSV(matrix)).toBe('"Say ""hello""",1');
  });

  test('quotes cells containing newlines', () => {
    const matrix = [['line1\nline2', '1']];
    expect(matrixToCSV(matrix)).toBe('"line1\nline2",1');
  });

  test('prepends UTF-8 BOM', () => {
    const csv = matrixToCSV([['A', 'B']]);
    expect(csv.charCodeAt(0)).toBe(0xFEFF);
  });
});

describe('matrixToTSV', () => {
  test('joins cells with tabs and rows with newlines', () => {
    const matrix = [['Name', 'Value'], ['Apple', '1234.56']];
    expect(matrixToTSV(matrix)).toBe('Name\tValue\nApple\t1234.56');
  });

  test('replaces tabs in cell content with spaces', () => {
    const matrix = [['has\ttab', '1']];
    expect(matrixToTSV(matrix)).toBe('has tab\t1');
  });
});
```

- [ ] **Step 2: Run to verify they fail**

```bash
npm test -- tests/export.test.js
```

- [ ] **Step 3: Implement `matrixToCSV` and `matrixToTSV`**

Add to `src/export.js`:

```js
function csvQuote(cell) {
  const s = String(cell);
  if (s.includes(',') || s.includes('"') || s.includes('\n') || s.includes('\r')) {
    return '"' + s.replace(/"/g, '""') + '"';
  }
  return s;
}

function matrixToCSV(matrix) {
  const BOM = '﻿';
  const rows = matrix.map(row => row.map(csvQuote).join(','));
  return BOM + rows.join('\r\n');
}

function matrixToTSV(matrix) {
  return matrix
    .map(row => row.map(cell => String(cell).replace(/\t/g, ' ')).join('\t'))
    .join('\n');
}
```

Update `module.exports`:
```js
module.exports = { tableToMatrix, matrixToCSV, matrixToTSV };
```

- [ ] **Step 4: Run tests**

```bash
npm test -- tests/export.test.js
```

Expected: all tests passing.

- [ ] **Step 5: Commit**

```bash
git add src/export.js tests/export.test.js
git commit -m "feat: CSV and TSV generation"
```

---

## Task 8: `export.js` — XLSX Generation

**Files:**
- Modify: `src/export.js`
- Modify: `tests/export.test.js`

- [ ] **Step 1: Add failing tests**

Append to `tests/export.test.js`:

```js
const XLSX = require('xlsx');
const { matrixToXLSX } = require('../src/export');

describe('matrixToXLSX', () => {
  test('returns a Uint8Array', () => {
    const matrix = [['Name', 'Value'], ['Apple', '1234.56']];
    const buf = matrixToXLSX(matrix);
    expect(buf).toBeInstanceOf(Uint8Array);
    expect(buf.length).toBeGreaterThan(0);
  });

  test('produces a valid workbook with correct cell values', () => {
    const matrix = [['Name', 'Value'], ['Apple', '1234.56']];
    const buf = matrixToXLSX(matrix);
    const wb = XLSX.read(buf, { type: 'array' });
    const ws = wb.Sheets[wb.SheetNames[0]];
    expect(ws['A1'].v).toBe('Name');
    expect(ws['B2'].v).toBe('Apple');
  });

  test('exports numeric strings as numbers', () => {
    const matrix = [['Value'], ['1234.56']];
    const buf = matrixToXLSX(matrix);
    const wb = XLSX.read(buf, { type: 'array' });
    const ws = wb.Sheets[wb.SheetNames[0]];
    // SheetJS parses '1234.56' as a number when raw:false
    expect(typeof ws['A2'].v).toBe('number');
    expect(ws['A2'].v).toBeCloseTo(1234.56);
  });
});
```

- [ ] **Step 2: Run to verify they fail**

```bash
npm test -- tests/export.test.js
```

- [ ] **Step 3: Implement `matrixToXLSX`**

Add to `src/export.js`:

```js
const XLSX = require('xlsx');

function matrixToXLSX(matrix) {
  const wb = XLSX.utils.book_new();
  const ws = XLSX.utils.aoa_to_sheet(matrix);
  XLSX.utils.book_append_sheet(wb, ws, 'Sheet1');
  return XLSX.write(wb, { type: 'array', bookType: 'xlsx' });
}
```

Update `module.exports`:
```js
module.exports = { tableToMatrix, matrixToCSV, matrixToTSV, matrixToXLSX };
```

- [ ] **Step 4: Run tests**

```bash
npm test -- tests/export.test.js
```

Expected: all tests passing.

- [ ] **Step 5: Commit**

```bash
git add src/export.js tests/export.test.js
git commit -m "feat: XLSX generation via SheetJS"
```

---

## Task 9: `export.js` — File Download and Clipboard

**Files:**
- Modify: `src/export.js`
- Modify: `tests/export.test.js`

- [ ] **Step 1: Add failing tests**

Append to `tests/export.test.js`:

```js
const { downloadFile, copyToClipboard } = require('../src/export');

describe('downloadFile', () => {
  test('creates and clicks an anchor element', () => {
    const clickSpy = jest.fn();
    const anchor = { href: '', download: '', click: clickSpy, remove: jest.fn() };
    jest.spyOn(document, 'createElement').mockReturnValueOnce(anchor);
    jest.spyOn(URL, 'createObjectURL').mockReturnValue('blob:mock');
    jest.spyOn(URL, 'revokeObjectURL').mockImplementation(() => {});
    jest.spyOn(document.body, 'appendChild').mockImplementation(() => {});

    downloadFile('test.csv', 'hello,world', 'text/csv;charset=utf-8');

    expect(clickSpy).toHaveBeenCalled();
    expect(anchor.download).toBe('test.csv');
    jest.restoreAllMocks();
  });
});

describe('copyToClipboard', () => {
  test('calls navigator.clipboard.writeText with the text', async () => {
    const writeSpy = jest.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, 'clipboard', {
      value: { writeText: writeSpy },
      writable: true,
      configurable: true,
    });

    await copyToClipboard('hello\tworld');
    expect(writeSpy).toHaveBeenCalledWith('hello\tworld');
  });

  test('throws if clipboard write fails', async () => {
    Object.defineProperty(navigator, 'clipboard', {
      value: { writeText: jest.fn().mockRejectedValue(new Error('denied')) },
      writable: true,
      configurable: true,
    });
    await expect(copyToClipboard('text')).rejects.toThrow('denied');
  });
});
```

- [ ] **Step 2: Run to verify they fail**

```bash
npm test -- tests/export.test.js
```

- [ ] **Step 3: Implement `downloadFile` and `copyToClipboard`**

Add to `src/export.js`:

```js
function downloadFile(filename, data, mimeType) {
  const blob = new Blob(
    [typeof data === 'string' ? data : new Uint8Array(data)],
    { type: mimeType }
  );
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

async function copyToClipboard(text) {
  await navigator.clipboard.writeText(text);
}
```

Update `module.exports`:
```js
module.exports = { tableToMatrix, matrixToCSV, matrixToTSV, matrixToXLSX, downloadFile, copyToClipboard };
```

- [ ] **Step 4: Run all tests**

```bash
npm test
```

Expected: all tests passing.

- [ ] **Step 5: Commit**

```bash
git add src/export.js tests/export.test.js
git commit -m "feat: file download and clipboard copy"
```

---

## Task 10: `panel.css` — Panel Styles

**Files:**
- Create: `src/panel.css`

No tests for CSS. Write the styles used by the Shadow DOM panel. These class names are referenced by `panel.js`.

- [ ] **Step 1: Create `src/panel.css`**

```css
:host {
  all: initial;
  position: absolute;
  z-index: 2147483647;
  font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif;
}

.tf-panel {
  background: #16213e;
  border: 1px solid #3b82f6;
  border-radius: 10px;
  width: 260px;
  box-shadow: 0 8px 32px rgba(0, 0, 0, 0.6);
  color: #ccc;
  font-size: 12px;
  overflow: hidden;
}

.tf-header {
  display: flex;
  justify-content: space-between;
  align-items: center;
  padding: 12px 14px 0;
}

.tf-title { color: #fff; font-weight: bold; font-size: 13px; }
.tf-meta  { color: #888; font-size: 10px; margin-left: 6px; font-weight: normal; }
.tf-close { color: #888; cursor: pointer; font-size: 16px; line-height: 1; background: none; border: none; padding: 0; }
.tf-close:hover { color: #fff; }

.tf-tabs {
  display: flex;
  border-bottom: 1px solid #333;
  margin-top: 10px;
}

.tf-tab {
  flex: 1;
  text-align: center;
  padding: 7px;
  font-size: 10px;
  color: #888;
  cursor: pointer;
  border-bottom: 2px solid transparent;
  transition: color 0.15s;
}

.tf-tab:hover { color: #ccc; }
.tf-tab.active { color: #60a5fa; border-bottom-color: #3b82f6; }

.tf-body { padding: 12px; }

/* Preview table */
.tf-preview-wrap {
  background: #0d1117;
  border-radius: 5px;
  overflow: auto;
  max-height: 120px;
  border: 1px solid #333;
  margin-bottom: 8px;
}

.tf-preview-wrap table {
  width: 100%;
  border-collapse: collapse;
  font-size: 10px;
}

.tf-preview-wrap th {
  background: #1e3a5f;
  color: #60a5fa;
  padding: 4px 6px;
  text-align: left;
  white-space: nowrap;
}

.tf-preview-wrap td {
  padding: 3px 6px;
  border-top: 1px solid #1a1a2e;
  white-space: nowrap;
}

.tf-preview-wrap tr:nth-child(even) td { background: #0d1117; }
.tf-preview-wrap tr:nth-child(odd)  td { background: #111827; }

/* Locale badge */
.tf-locale-row {
  display: flex;
  align-items: center;
  gap: 6px;
  margin-bottom: 10px;
  font-size: 10px;
  color: #888;
}

.tf-locale-badge {
  background: #1e3a5f;
  border: 1px solid #3b82f6;
  border-radius: 4px;
  padding: 2px 7px;
  color: #60a5fa;
  font-size: 10px;
}

/* Format tab */
.tf-label {
  color: #888;
  font-size: 9px;
  text-transform: uppercase;
  letter-spacing: 0.5px;
  margin-bottom: 5px;
}

.tf-presets { display: flex; gap: 4px; flex-wrap: wrap; margin-bottom: 10px; }

.tf-btn {
  background: #1e1e3a;
  color: #888;
  border: 1px solid #333;
  border-radius: 4px;
  padding: 3px 8px;
  font-size: 10px;
  cursor: pointer;
}

.tf-btn.active { background: #1a2e1a; color: #4ade80; border-color: #4ade80; }
.tf-btn:hover  { border-color: #555; color: #ccc; }

.tf-controls { display: grid; grid-template-columns: 1fr 1fr; gap: 8px; margin-bottom: 8px; }
.tf-control-group {}

.tf-toggle-row { display: flex; gap: 3px; }
.tf-toggle-row .tf-btn { flex: 1; text-align: center; font-family: monospace; }

.tf-date-row { display: flex; gap: 3px; flex-wrap: wrap; }
.tf-date-row .tf-btn { font-size: 9px; font-family: monospace; padding: 3px 4px; }

.tf-transform-preview {
  background: #0d1117;
  border-radius: 4px;
  padding: 5px 8px;
  font-size: 10px;
  color: #888;
  border: 1px solid #222;
  margin-top: 4px;
}

.tf-transform-preview .from { color: #f59e0b; font-family: monospace; }
.tf-transform-preview .to   { color: #4ade80; font-family: monospace; }

/* Export tab */
.tf-export-btn {
  width: 100%;
  display: flex;
  align-items: center;
  gap: 10px;
  background: transparent;
  border: 1px solid #333;
  border-radius: 6px;
  padding: 9px 12px;
  font-size: 11px;
  color: #ccc;
  cursor: pointer;
  margin-bottom: 6px;
  text-align: left;
  transition: border-color 0.15s, background 0.15s;
}

.tf-export-btn:hover { border-color: #555; background: #1a1a2e; }
.tf-export-btn .icon { font-size: 16px; flex-shrink: 0; }
.tf-export-btn .label { font-weight: bold; color: #fff; }
.tf-export-btn .desc  { font-size: 9px; color: #888; }

.tf-export-btn.csv  { border-color: #2563eb; }
.tf-export-btn.xlsx { border-color: #6d28d9; }
.tf-export-btn.copy { border-color: #047857; }

.tf-export-btn.csv:hover  { background: #1e3a5f; }
.tf-export-btn.xlsx:hover { background: #2e1e5f; }
.tf-export-btn.copy:hover { background: #1a3a2a; }

.tf-feedback {
  text-align: center;
  padding: 7px;
  border-radius: 4px;
  font-size: 10px;
  margin-top: 4px;
  display: none;
}

.tf-feedback.success { background: #1a3a2a; color: #4ade80; border: 1px solid #4ade80; display: block; }
.tf-feedback.error   { background: #3a1a1a; color: #f87171; border: 1px solid #f87171; display: block; }

/* Quick export row on preview tab */
.tf-quick-export { display: flex; gap: 4px; margin-top: 8px; }
.tf-quick-export .tf-btn { flex: 1; text-align: center; font-size: 10px; padding: 5px; }
.tf-quick-export .tf-btn.csv  { background: #1e3a5f; color: #60a5fa; border-color: #3b82f6; }
.tf-quick-export .tf-btn.xlsx { background: #2e1e5f; color: #a78bfa; border-color: #7c3aed; }
.tf-quick-export .tf-btn.copy { background: #1a3a2a; color: #4ade80; border-color: #059669; }

/* Input override dropdown */
.tf-locale-override { display: flex; gap: 4px; flex-wrap: wrap; margin-top: 6px; }
.tf-locale-override .tf-btn { font-size: 9px; }
```

- [ ] **Step 2: Commit**

```bash
git add src/panel.css
git commit -m "feat: panel CSS for Shadow DOM"
```

---

## Task 11: `panel.js` — Shadow DOM Structure and Tab Switching

**Files:**
- Create: `src/panel.js`
- Create: `tests/panel.test.js`

- [ ] **Step 1: Write failing tests**

Create `tests/panel.test.js`:

```js
const { createPanel } = require('../src/panel');

// Minimal chrome.storage.sync mock already in tests/setup.js
// Panel requires a DOM anchor element

function makeAnchor() {
  const el = document.createElement('div');
  el.style.position = 'absolute';
  el.style.top = '100px';
  el.style.left = '200px';
  document.body.appendChild(el);
  return el;
}

const MATRIX = [['Name', 'Value'], ['Apple', '1.234,56'], ['Banana', '5.678,90']];

describe('createPanel', () => {
  let panel;

  afterEach(() => {
    if (panel) { panel.destroy(); panel = null; }
    document.body.innerHTML = '';
  });

  test('appends a host element to document.body', () => {
    panel = createPanel(makeAnchor(), MATRIX, 'german');
    expect(document.body.querySelector('#tf-host')).not.toBeNull();
  });

  test('host has a shadow root', () => {
    panel = createPanel(makeAnchor(), MATRIX, 'german');
    const host = document.body.querySelector('#tf-host');
    expect(host.shadowRoot).not.toBeNull();
  });

  test('destroy removes the host element', () => {
    panel = createPanel(makeAnchor(), MATRIX, 'german');
    panel.destroy();
    panel = null;
    expect(document.body.querySelector('#tf-host')).toBeNull();
  });

  test('renders Preview tab by default', () => {
    panel = createPanel(makeAnchor(), MATRIX, 'german');
    const shadow = document.body.querySelector('#tf-host').shadowRoot;
    const activeTab = shadow.querySelector('.tf-tab.active');
    expect(activeTab.textContent).toMatch(/Preview/i);
  });

  test('switchTab changes active tab', () => {
    panel = createPanel(makeAnchor(), MATRIX, 'german');
    panel.switchTab('format');
    const shadow = document.body.querySelector('#tf-host').shadowRoot;
    const activeTab = shadow.querySelector('.tf-tab.active');
    expect(activeTab.textContent).toMatch(/Format/i);
  });
});
```

- [ ] **Step 2: Run to verify they fail**

```bash
npm test -- tests/panel.test.js
```

Expected: `Cannot find module '../src/panel'`

- [ ] **Step 3: Implement the panel scaffold in `src/panel.js`**

```js
'use strict';

const panelCSS = require('./panel.css');
const { DEFAULT_OUTPUT, PRESETS, detectLocale, normalizeCell } = require('./format');
const { tableToMatrix, matrixToCSV, matrixToTSV, matrixToXLSX, downloadFile, copyToClipboard } = require('./export');

function createPanel(anchorEl, matrix, detectedLocale) {
  // --- State ---
  let outputSettings = { ...DEFAULT_OUTPUT };
  let inputLocale = detectedLocale;
  let currentTab = 'preview';

  // Load persisted output settings
  chrome.storage.sync.get(['tfOutputSettings'], (result) => {
    if (result.tfOutputSettings) {
      outputSettings = { ...outputSettings, ...result.tfOutputSettings };
      render();
    }
  });

  // --- Host + Shadow DOM ---
  const host = document.createElement('div');
  host.id = 'tf-host';
  const shadow = host.attachShadow({ mode: 'open' });

  const style = document.createElement('style');
  style.textContent = panelCSS;
  shadow.appendChild(style);

  const panelEl = document.createElement('div');
  panelEl.className = 'tf-panel';
  shadow.appendChild(panelEl);

  document.body.appendChild(host);
  positionPanel(host, anchorEl);

  // --- Render ---
  function render() {
    panelEl.innerHTML = '';
    panelEl.appendChild(renderHeader());
    panelEl.appendChild(renderTabs());
    const body = document.createElement('div');
    body.className = 'tf-body';
    if (currentTab === 'preview') body.appendChild(renderPreviewTab());
    else if (currentTab === 'format') body.appendChild(renderFormatTab());
    else body.appendChild(renderExportTab());
    panelEl.appendChild(body);
  }

  function renderHeader() {
    const header = document.createElement('div');
    header.className = 'tf-header';
    const cols = matrix[0] ? matrix[0].length : 0;
    const rows = Math.max(0, matrix.length - 1);
    header.innerHTML = `
      <div class="tf-title">Export Table <span class="tf-meta">${rows}×${cols}</span></div>
      <button class="tf-close" aria-label="Close">✕</button>
    `;
    header.querySelector('.tf-close').addEventListener('click', destroy);
    return header;
  }

  function renderTabs() {
    const tabBar = document.createElement('div');
    tabBar.className = 'tf-tabs';
    [['preview', 'Preview'], ['format', 'Format'], ['export', 'Export']].forEach(([key, label]) => {
      const tab = document.createElement('div');
      tab.className = 'tf-tab' + (currentTab === key ? ' active' : '');
      tab.textContent = label;
      tab.addEventListener('click', () => switchTab(key));
      tabBar.appendChild(tab);
    });
    return tabBar;
  }

  // Stub bodies — filled in Task 12 and 13
  function renderPreviewTab() {
    const div = document.createElement('div');
    div.textContent = 'Preview tab';
    return div;
  }

  function renderFormatTab() {
    const div = document.createElement('div');
    div.textContent = 'Format tab';
    return div;
  }

  function renderExportTab() {
    const div = document.createElement('div');
    div.textContent = 'Export tab';
    return div;
  }

  function switchTab(tab) {
    currentTab = tab;
    render();
  }

  function destroy() {
    host.remove();
  }

  render();

  return { destroy, switchTab };
}

function positionPanel(host, anchorEl) {
  const rect = anchorEl.getBoundingClientRect();
  host.style.position = 'fixed';
  host.style.top = `${rect.top}px`;
  host.style.left = `${rect.right + 8}px`;
  host.style.zIndex = '2147483647';
}

module.exports = { createPanel };
```

- [ ] **Step 4: Run tests**

```bash
npm test -- tests/panel.test.js
```

Expected: all 5 panel tests passing.

- [ ] **Step 5: Commit**

```bash
git add src/panel.js tests/panel.test.js
git commit -m "feat: panel Shadow DOM scaffold and tab switching"
```

---

## Task 12: `panel.js` — Preview Tab, Format Tab, Storage

**Files:**
- Modify: `src/panel.js`
- Modify: `tests/panel.test.js`

- [ ] **Step 1: Add failing tests**

Append to `tests/panel.test.js`:

```js
describe('Preview tab content', () => {
  let panel, shadow;

  beforeEach(() => {
    panel = createPanel(makeAnchor(), MATRIX, 'german');
    shadow = document.body.querySelector('#tf-host').shadowRoot;
  });

  afterEach(() => { panel.destroy(); document.body.innerHTML = ''; });

  test('shows table preview with first 3 rows', () => {
    const rows = shadow.querySelectorAll('.tf-preview-wrap tr');
    expect(rows.length).toBeGreaterThanOrEqual(2); // header + at least 1 data row
  });

  test('shows detected locale badge', () => {
    expect(shadow.querySelector('.tf-locale-badge').textContent).toMatch(/german/i);
  });

  test('shows quick export buttons', () => {
    const btns = shadow.querySelectorAll('.tf-quick-export .tf-btn');
    expect(btns.length).toBe(3);
  });
});

describe('Format tab content', () => {
  let panel, shadow;

  beforeEach(() => {
    panel = createPanel(makeAnchor(), MATRIX, 'german');
    panel.switchTab('format');
    shadow = document.body.querySelector('#tf-host').shadowRoot;
  });

  afterEach(() => { panel.destroy(); document.body.innerHTML = ''; });

  test('shows preset buttons', () => {
    const presets = shadow.querySelectorAll('.tf-presets .tf-btn');
    expect(presets.length).toBe(5);
  });

  test('shows transform preview', () => {
    expect(shadow.querySelector('.tf-transform-preview')).not.toBeNull();
  });

  test('clicking a preset updates active state', () => {
    const germanBtn = Array.from(shadow.querySelectorAll('.tf-presets .tf-btn'))
      .find(b => b.dataset.preset === 'german');
    germanBtn.click();
    expect(germanBtn.classList.contains('active')).toBe(true);
  });

  test('saves to chrome.storage.sync when preset clicked', () => {
    const btn = shadow.querySelector('[data-preset="german"]');
    btn.click();
    expect(chrome.storage.sync.set).toHaveBeenCalled();
  });
});
```

- [ ] **Step 2: Run to verify they fail**

```bash
npm test -- tests/panel.test.js
```

- [ ] **Step 3: Replace stub tab bodies in `src/panel.js`**

Replace `renderPreviewTab`, `renderFormatTab` stubs (keep `renderExportTab` stub for Task 13):

```js
  function renderPreviewTab() {
    const frag = document.createDocumentFragment();

    // Mini preview table (first 3 rows of matrix)
    const wrapDiv = document.createElement('div');
    wrapDiv.className = 'tf-preview-wrap';
    const tbl = document.createElement('table');
    const preview = matrix.slice(0, 3);
    preview.forEach((rowData, i) => {
      const tr = document.createElement('tr');
      rowData.forEach(cell => {
        const el = document.createElement(i === 0 ? 'th' : 'td');
        el.textContent = cell;
        tr.appendChild(el);
      });
      tbl.appendChild(tr);
    });
    if (matrix.length > 3) {
      const tr = document.createElement('tr');
      const td = document.createElement('td');
      td.colSpan = (matrix[0] || []).length;
      td.style.color = '#555';
      td.style.fontSize = '9px';
      td.textContent = `+ ${matrix.length - 3} more rows…`;
      tr.appendChild(td);
      tbl.appendChild(tr);
    }
    wrapDiv.appendChild(tbl);
    frag.appendChild(wrapDiv);

    // Locale row
    const localeRow = document.createElement('div');
    localeRow.className = 'tf-locale-row';
    localeRow.innerHTML = `
      <span class="tf-locale-badge">${localeFlag(inputLocale)} ${inputLocale}</span>
      <span>→</span>
      <span>${localeFlag(currentPresetName())} ${currentPresetName()}</span>
    `;
    frag.appendChild(localeRow);

    // Quick export buttons
    const quickRow = document.createElement('div');
    quickRow.className = 'tf-quick-export';
    [['csv', '⬇ CSV'], ['xlsx', '⬇ XLSX'], ['copy', '📋 Copy']].forEach(([key, label]) => {
      const btn = document.createElement('button');
      btn.className = `tf-btn ${key}`;
      btn.textContent = label;
      btn.addEventListener('click', () => doExport(key, btn));
      quickRow.appendChild(btn);
    });
    frag.appendChild(quickRow);

    return frag;
  }

  function renderFormatTab() {
    const frag = document.createDocumentFragment();

    // Input locale section
    const inputLabel = document.createElement('div');
    inputLabel.className = 'tf-label';
    inputLabel.textContent = 'Input (source page)';
    frag.appendChild(inputLabel);

    const inputBadge = document.createElement('div');
    inputBadge.className = 'tf-locale-badge';
    inputBadge.style.display = 'inline-block';
    inputBadge.style.marginBottom = '6px';
    inputBadge.textContent = `${localeFlag(inputLocale)} ${inputLocale} (auto-detected)`;
    frag.appendChild(inputBadge);

    // Input override row
    const overrideLabel = document.createElement('div');
    overrideLabel.className = 'tf-label';
    overrideLabel.style.marginTop = '4px';
    overrideLabel.textContent = 'Override:';
    frag.appendChild(overrideLabel);

    const overrideRow = document.createElement('div');
    overrideRow.className = 'tf-locale-override';
    ['german', 'english', 'swiss', 'french', 'international'].forEach(loc => {
      const btn = document.createElement('button');
      btn.className = 'tf-btn' + (inputLocale === loc ? ' active' : '');
      btn.textContent = `${localeFlag(loc)} ${loc}`;
      btn.addEventListener('click', () => { inputLocale = loc; render(); });
      overrideRow.appendChild(btn);
    });
    frag.appendChild(overrideRow);

    // Output presets
    const outLabel = document.createElement('div');
    outLabel.className = 'tf-label';
    outLabel.style.marginTop = '10px';
    outLabel.textContent = 'Output';
    frag.appendChild(outLabel);

    const presetsRow = document.createElement('div');
    presetsRow.className = 'tf-presets';
    Object.entries(PRESETS).forEach(([key, preset]) => {
      const btn = document.createElement('button');
      btn.className = 'tf-btn' + (currentPresetName() === key ? ' active' : '');
      btn.dataset.preset = key;
      btn.textContent = `${localeFlag(key)} ${key}`;
      btn.addEventListener('click', () => applyPreset(key));
      presetsRow.appendChild(btn);
    });
    frag.appendChild(presetsRow);

    // Individual controls
    const controls = document.createElement('div');
    controls.className = 'tf-controls';
    controls.appendChild(makeToggleControl('Thousands', 'thousandsSep', ['', '.', ',', "'", ' '], ['none', '.', ',', "'", 'sp']));
    controls.appendChild(makeToggleControl('Decimal',   'decimalSep',   ['.', ','],               ['.', ',']));
    frag.appendChild(controls);

    // Date format
    const dateLabel = document.createElement('div');
    dateLabel.className = 'tf-label';
    dateLabel.textContent = 'Date format';
    frag.appendChild(dateLabel);
    const dateRow = document.createElement('div');
    dateRow.className = 'date-row';
    dateRow.style.display = 'flex';
    dateRow.style.gap = '4px';
    dateRow.style.flexWrap = 'wrap';
    dateRow.style.marginBottom = '8px';
    ['YYYY-MM-DD', 'DD.MM.YYYY', 'DD/MM/YYYY', 'MM/DD/YYYY'].forEach(fmt => {
      const btn = document.createElement('button');
      btn.className = 'tf-btn' + (outputSettings.dateFormat === fmt ? ' active' : '');
      btn.style.fontFamily = 'monospace';
      btn.style.fontSize = '9px';
      btn.textContent = fmt;
      btn.addEventListener('click', () => { outputSettings.dateFormat = fmt; saveSettings(); render(); });
      dateRow.appendChild(btn);
    });
    frag.appendChild(dateRow);

    // Currency
    const currLabel = document.createElement('div');
    currLabel.className = 'tf-label';
    currLabel.textContent = 'Currency symbols';
    frag.appendChild(currLabel);
    const currRow = document.createElement('div');
    currRow.style.display = 'flex';
    currRow.style.gap = '4px';
    currRow.style.marginBottom = '8px';
    ['strip', 'keep'].forEach(val => {
      const btn = document.createElement('button');
      btn.className = 'tf-btn' + (outputSettings.currency === val ? ' active' : '');
      btn.textContent = val.charAt(0).toUpperCase() + val.slice(1);
      btn.addEventListener('click', () => { outputSettings.currency = val; saveSettings(); render(); });
      currRow.appendChild(btn);
    });
    frag.appendChild(currRow);

    // Transform preview
    const sampleRaw = (matrix[1] && matrix[1].find(c => /[\d,.]/.test(c))) || '1.234,56';
    const sampleNorm = normalizeCell(sampleRaw, inputLocale, outputSettings);
    const preview = document.createElement('div');
    preview.className = 'tf-transform-preview';
    preview.innerHTML = `<span class="from">${sampleRaw}</span> → <span class="to">${sampleNorm}</span>`;
    frag.appendChild(preview);

    return frag;
  }

  // Helpers used by renderPreviewTab / renderFormatTab

  function makeToggleControl(labelText, key, values, labels) {
    const group = document.createElement('div');
    group.className = 'tf-control-group';
    const lbl = document.createElement('div');
    lbl.className = 'tf-label';
    lbl.textContent = labelText;
    group.appendChild(lbl);
    const row = document.createElement('div');
    row.className = 'tf-toggle-row';
    values.forEach((val, i) => {
      const btn = document.createElement('button');
      btn.className = 'tf-btn' + (outputSettings[key] === val ? ' active' : '');
      btn.textContent = labels[i];
      btn.addEventListener('click', () => { outputSettings[key] = val; saveSettings(); render(); });
      row.appendChild(btn);
    });
    group.appendChild(row);
    return group;
  }

  function currentPresetName() {
    for (const [name, preset] of Object.entries(PRESETS)) {
      if (preset.thousandsSep === outputSettings.thousandsSep &&
          preset.decimalSep   === outputSettings.decimalSep   &&
          preset.dateFormat   === outputSettings.dateFormat) return name;
    }
    return 'custom';
  }

  function applyPreset(name) {
    outputSettings = { ...PRESETS[name], currency: outputSettings.currency };
    saveSettings();
    render();
  }

  function saveSettings() {
    chrome.storage.sync.set({ tfOutputSettings: outputSettings });
  }

  function localeFlag(locale) {
    const flags = { german: '🇩🇪', english: '🇬🇧', swiss: '🇨🇭', french: '🇫🇷', international: '🌐', unknown: '❓', custom: '⚙️' };
    return flags[locale] || '🌐';
  }
```

- [ ] **Step 4: Run tests**

```bash
npm test -- tests/panel.test.js
```

Expected: all tests passing.

- [ ] **Step 5: Commit**

```bash
git add src/panel.js tests/panel.test.js
git commit -m "feat: preview tab, format tab, locale override, storage persistence"
```

---

## Task 13: `panel.js` — Export Tab Actions

**Files:**
- Modify: `src/panel.js`
- Modify: `tests/panel.test.js`

- [ ] **Step 1: Add failing tests**

Append to `tests/panel.test.js`:

```js
describe('Export tab actions', () => {
  let panel, shadow;

  beforeEach(() => {
    jest.spyOn(URL, 'createObjectURL').mockReturnValue('blob:mock');
    jest.spyOn(URL, 'revokeObjectURL').mockImplementation(() => {});
    jest.spyOn(document.body, 'appendChild').mockImplementation(el => {
      if (el.tagName === 'A') el.click = jest.fn();
    });
    Object.defineProperty(navigator, 'clipboard', {
      value: { writeText: jest.fn().mockResolvedValue(undefined) },
      writable: true, configurable: true,
    });

    panel = createPanel(makeAnchor(), MATRIX, 'german');
    panel.switchTab('export');
    shadow = document.body.querySelector('#tf-host').shadowRoot;
  });

  afterEach(() => { panel.destroy(); document.body.innerHTML = ''; jest.restoreAllMocks(); });

  test('shows three export buttons', () => {
    const btns = shadow.querySelectorAll('.tf-export-btn');
    expect(btns.length).toBe(3);
  });

  test('CSV button triggers downloadFile', () => {
    const csvBtn = shadow.querySelector('.tf-export-btn.csv');
    csvBtn.click();
    expect(URL.createObjectURL).toHaveBeenCalled();
  });

  test('XLSX button triggers downloadFile', () => {
    const xlsxBtn = shadow.querySelector('.tf-export-btn.xlsx');
    xlsxBtn.click();
    expect(URL.createObjectURL).toHaveBeenCalled();
  });

  test('Copy button calls clipboard.writeText', async () => {
    const copyBtn = shadow.querySelector('.tf-export-btn.copy');
    copyBtn.click();
    await Promise.resolve(); // flush microtasks
    expect(navigator.clipboard.writeText).toHaveBeenCalled();
  });

  test('shows success feedback after copy', async () => {
    const copyBtn = shadow.querySelector('.tf-export-btn.copy');
    copyBtn.click();
    await Promise.resolve();
    const feedback = shadow.querySelector('.tf-feedback');
    expect(feedback.classList.contains('success')).toBe(true);
  });
});
```

- [ ] **Step 2: Run to verify they fail**

```bash
npm test -- tests/panel.test.js
```

- [ ] **Step 3: Replace `renderExportTab` stub and implement `doExport`**

Replace `renderExportTab` stub in `src/panel.js`:

```js
  function renderExportTab() {
    const frag = document.createDocumentFragment();

    const outInfo = document.createElement('div');
    outInfo.style.cssText = 'color:#888;font-size:10px;margin-bottom:10px;';
    outInfo.textContent = `Output: ${localeFlag(currentPresetName())} ${currentPresetName()} · ${Math.max(0, matrix.length - 1)} rows · ${(matrix[0] || []).length} cols`;
    frag.appendChild(outInfo);

    [
      { key: 'csv',  icon: '⬇', label: 'Download CSV',          desc: 'comma-separated · UTF-8' },
      { key: 'xlsx', icon: '⬇', label: 'Download XLSX',         desc: 'numbers as numbers · dates as dates' },
      { key: 'copy', icon: '📋', label: 'Copy to Clipboard',     desc: 'tab-separated · pastes into Sheets / Excel' },
    ].forEach(({ key, icon, label, desc }) => {
      const btn = document.createElement('button');
      btn.className = `tf-export-btn ${key}`;
      btn.innerHTML = `<span class="icon">${icon}</span><span><div class="label">${label}</div><div class="desc">${desc}</div></span>`;
      btn.addEventListener('click', () => doExport(key, btn));
      frag.appendChild(btn);
    });

    const feedback = document.createElement('div');
    feedback.className = 'tf-feedback';
    frag.appendChild(feedback);

    return frag;
  }

  function doExport(type, triggerEl) {
    const normalized = matrix.map(row => row.map(cell => normalizeCell(cell, inputLocale, outputSettings)));
    const feedback = panelEl.querySelector('.tf-feedback');

    function showFeedback(msg, isError) {
      if (!feedback) return;
      feedback.textContent = msg;
      feedback.className = 'tf-feedback ' + (isError ? 'error' : 'success');
      setTimeout(() => { if (feedback) feedback.className = 'tf-feedback'; }, 3000);
    }

    if (type === 'csv') {
      const csv = matrixToCSV(normalized);
      downloadFile('table.csv', csv, 'text/csv;charset=utf-8');
      showFeedback('✓ CSV downloaded!', false);
    } else if (type === 'xlsx') {
      try {
        const buf = matrixToXLSX(normalized);
        downloadFile('table.xlsx', buf, 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
        showFeedback('✓ XLSX downloaded!', false);
      } catch {
        const csv = matrixToCSV(normalized);
        downloadFile('table.csv', csv, 'text/csv;charset=utf-8');
        showFeedback('XLSX failed — downloaded as CSV instead.', true);
      }
    } else if (type === 'copy') {
      const tsv = matrixToTSV(normalized);
      copyToClipboard(tsv)
        .then(() => showFeedback('✓ Copied to clipboard!', false))
        .catch(() => showFeedback('Clipboard blocked — allow access in browser settings.', true));
    }
  }
```

- [ ] **Step 4: Run all tests**

```bash
npm test
```

Expected: all tests passing.

- [ ] **Step 5: Commit**

```bash
git add src/panel.js tests/panel.test.js
git commit -m "feat: export tab — CSV, XLSX, clipboard with feedback"
```

---

## Task 14: `content.js` — Badge Injection and Hover Highlight

**Files:**
- Create: `src/content.js`
- Create: `tests/content.test.js`

- [ ] **Step 1: Write failing tests**

Create `tests/content.test.js`:

```js
// content.js is an IIFE — test its helper functions exported for testing
const { findTables, injectBadge, BADGE_ATTR } = require('../src/content');

function makeTable(rows = 2, cols = 2) {
  const table = document.createElement('table');
  for (let r = 0; r < rows; r++) {
    const tr = document.createElement('tr');
    for (let c = 0; c < cols; c++) {
      const td = document.createElement(r === 0 ? 'th' : 'td');
      td.textContent = `r${r}c${c}`;
      tr.appendChild(td);
    }
    table.appendChild(tr);
  }
  return table;
}

describe('findTables', () => {
  afterEach(() => { document.body.innerHTML = ''; });

  test('finds all tables in the document', () => {
    document.body.appendChild(makeTable());
    document.body.appendChild(makeTable());
    expect(findTables(document).length).toBe(2);
  });

  test('returns empty array when no tables', () => {
    expect(findTables(document).length).toBe(0);
  });

  test('excludes tables with data-tf-skip attribute', () => {
    const t = makeTable();
    t.setAttribute('data-tf-skip', '');
    document.body.appendChild(t);
    document.body.appendChild(makeTable());
    expect(findTables(document).length).toBe(1);
  });
});

describe('injectBadge', () => {
  afterEach(() => { document.body.innerHTML = ''; });

  test('wraps table in a relative-position wrapper', () => {
    const table = makeTable();
    document.body.appendChild(table);
    injectBadge(table, () => {});
    expect(table.parentElement.classList.contains('tf-wrap')).toBe(true);
  });

  test('adds a badge element inside the wrapper', () => {
    const table = makeTable();
    document.body.appendChild(table);
    injectBadge(table, () => {});
    expect(table.parentElement.querySelector('.tf-badge')).not.toBeNull();
  });

  test('does not inject badge twice on same table', () => {
    const table = makeTable();
    document.body.appendChild(table);
    const cb = jest.fn();
    injectBadge(table, cb);
    injectBadge(table, cb);
    expect(table.parentElement.querySelectorAll('.tf-badge').length).toBe(1);
  });

  test('calls callback when badge is clicked', () => {
    const table = makeTable();
    document.body.appendChild(table);
    const cb = jest.fn();
    injectBadge(table, cb);
    table.parentElement.querySelector('.tf-badge').click();
    expect(cb).toHaveBeenCalledWith(table);
  });
});
```

- [ ] **Step 2: Run to verify they fail**

```bash
npm test -- tests/content.test.js
```

- [ ] **Step 3: Implement `src/content.js`**

```js
'use strict';

const { createPanel } = require('./panel');
const { detectLocale, DEFAULT_OUTPUT } = require('./format');
const { tableToMatrix } = require('./export');

const BADGE_ATTR = 'data-tf-injected';

const BADGE_STYLE = `
  .tf-wrap { position: relative; display: inline-block; width: 100%; }
  .tf-badge {
    position: absolute; top: -10px; right: 4px;
    background: #3b82f6; color: #fff;
    font-size: 11px; font-family: sans-serif;
    padding: 2px 8px; border-radius: 10px;
    cursor: pointer; z-index: 9999;
    border: none; box-shadow: 0 2px 6px rgba(0,0,0,0.3);
    transition: background 0.15s;
  }
  .tf-badge:hover { background: #2563eb; }
  .tf-highlight { outline: 2px solid #4ade80 !important; outline-offset: 1px; }
`;

function findTables(root) {
  return Array.from(root.querySelectorAll('table')).filter(t => !t.hasAttribute('data-tf-skip'));
}

function injectBadge(table, onClick) {
  if (table.hasAttribute(BADGE_ATTR)) return;
  table.setAttribute(BADGE_ATTR, '');

  // Wrap table in relative container
  const wrap = document.createElement('div');
  wrap.className = 'tf-wrap';
  table.parentNode.insertBefore(wrap, table);
  wrap.appendChild(table);

  // Inject badge
  const badge = document.createElement('button');
  badge.className = 'tf-badge';
  badge.textContent = '↓ Export';
  badge.addEventListener('click', (e) => {
    e.stopPropagation();
    onClick(table);
  });
  wrap.appendChild(badge);

  // Hover highlight
  table.addEventListener('mouseenter', () => table.classList.add('tf-highlight'));
  table.addEventListener('mouseleave', () => table.classList.remove('tf-highlight'));
}

module.exports = { findTables, injectBadge, BADGE_ATTR };
```

- [ ] **Step 4: Run tests**

```bash
npm test -- tests/content.test.js
```

Expected: all passing.

- [ ] **Step 5: Commit**

```bash
git add src/content.js tests/content.test.js
git commit -m "feat: badge injection, hover highlight"
```

---

## Task 15: `content.js` — MutationObserver and Panel Lifecycle

**Files:**
- Modify: `src/content.js`
- Modify: `tests/content.test.js`

- [ ] **Step 1: Add failing tests**

Append to `tests/content.test.js`:

```js
const { handleTableClick } = require('../src/content');

describe('handleTableClick', () => {
  beforeEach(() => { document.body.innerHTML = ''; });
  afterEach(() => { document.body.innerHTML = ''; });

  test('creates a panel in the document', () => {
    const table = makeTable(3, 3);
    document.body.appendChild(table);
    handleTableClick(table);
    expect(document.body.querySelector('#tf-host')).not.toBeNull();
  });

  test('replaces existing panel when called again', () => {
    const t1 = makeTable(2, 2);
    const t2 = makeTable(2, 2);
    document.body.appendChild(t1);
    document.body.appendChild(t2);
    handleTableClick(t1);
    handleTableClick(t2);
    expect(document.body.querySelectorAll('#tf-host').length).toBe(1);
  });
});
```

- [ ] **Step 2: Run to verify they fail**

```bash
npm test -- tests/content.test.js
```

- [ ] **Step 3: Add `handleTableClick`, main init, and MutationObserver to `src/content.js`**

Add after the existing functions in `src/content.js`, before `module.exports`:

```js
let activePanel = null;

function handleTableClick(table) {
  if (activePanel) { activePanel.destroy(); activePanel = null; }

  const matrix = tableToMatrix(table);
  const allCells = matrix.flat();
  const { locale } = detectLocale(allCells);

  activePanel = createPanel(table, matrix, locale);

  // Dismiss on outside click
  function onOutsideClick(e) {
    const host = document.getElementById('tf-host');
    if (host && !host.contains(e.target)) {
      if (activePanel) { activePanel.destroy(); activePanel = null; }
      document.removeEventListener('click', onOutsideClick, true);
    }
  }
  // Slight delay so the badge click that opened the panel doesn't immediately close it
  setTimeout(() => document.addEventListener('click', onOutsideClick, true), 50);
}

function init() {
  // Inject global badge styles
  if (!document.getElementById('tf-global-styles')) {
    const style = document.createElement('style');
    style.id = 'tf-global-styles';
    style.textContent = BADGE_STYLE;
    document.head.appendChild(style);
  }

  // Inject badges on all existing tables
  findTables(document).forEach(t => injectBadge(t, handleTableClick));

  // Watch for new tables
  const observer = new MutationObserver((mutations) => {
    for (const mutation of mutations) {
      for (const node of mutation.addedNodes) {
        if (node.nodeType !== 1) continue;
        if (node.tagName === 'TABLE' && !node.hasAttribute('data-tf-skip')) {
          injectBadge(node, handleTableClick);
        }
        node.querySelectorAll && findTables(node).forEach(t => injectBadge(t, handleTableClick));
      }
    }
  });
  observer.observe(document.body, { childList: true, subtree: true });
}

// Auto-run in browser IIFE context; skip when required by Jest (module.parent is set)
if (typeof module === 'undefined' || !module.parent) {
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
}
```

Update `module.exports`:
```js
module.exports = { findTables, injectBadge, handleTableClick, BADGE_ATTR };
```

- [ ] **Step 4: Run all tests**

```bash
npm test
```

Expected: all tests passing.

- [ ] **Step 5: Commit**

```bash
git add src/content.js tests/content.test.js
git commit -m "feat: MutationObserver, panel lifecycle, click-outside dismiss"
```

---

## Task 16: Build and Smoke Test

**Files:**
- No source changes; verify build and manual test in Chrome

- [ ] **Step 1: Run full test suite one final time**

```bash
npm test
```

Expected: all tests passing, no failures.

- [ ] **Step 2: Build the extension**

```bash
npm run build
```

Expected: `dist/content.bundle.js` created, no errors. File should be > 100KB (SheetJS is large).

- [ ] **Step 3: Load the extension in Chrome**

1. Open Chrome → go to `chrome://extensions`
2. Enable **Developer mode** (top right toggle)
3. Click **Load unpacked**
4. Select the `table-fetcher/` directory
5. Confirm "Table Fetcher" appears in the list with no errors

- [ ] **Step 4: Test on a page with a simple table**

Open `https://en.wikipedia.org/wiki/List_of_countries_by_GDP_(nominal)` in Chrome.

Verify:
- Blue "↓ Export" badges appear above each table
- Hovering a table shows a green outline
- Clicking a badge opens the floating panel
- Preview tab shows first 3 rows
- Locale is detected (should show "english" or "international")
- Format tab: click German preset, live preview updates
- Export tab: click "Download CSV" → file downloads
- Click outside panel → panel closes

- [ ] **Step 5: Test on a German/Swiss financial table**

Open `https://www.finanzen.net/aktien/apple-aktie` (or any German financial site with a table).

Verify:
- German locale detected automatically (e.g. `1.234,56`)
- Preview tab shows raw data
- Export tab → "Download CSV" → open in text editor → numbers are `1234.56` (international)
- Copy → paste into Google Sheets → values land in correct cells

- [ ] **Step 6: Final commit**

```bash
git add .
git commit -m "feat: complete Chrome Table Fetcher extension"
```
