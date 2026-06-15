# Chrome Table Fetcher — Design Spec

**Date:** 2026-06-15  
**Status:** Approved

## Overview

A Chrome extension that lets users export any HTML table on any webpage to CSV, XLSX, or clipboard (TSV for Google Sheets / Excel compatibility). Includes locale-aware number and date normalization to handle tables from German, Swiss, French, and English-language financial or data sites.

---

## Table Selection UX

Two mechanisms work together:

1. **Inline Export badge** — on page load, a small "↓ Export" badge is injected near every `<table>` element on the page. No toolbar interaction required.
2. **Hover highlight** — when the user hovers a table, it gets a green border highlight, reinforcing which table will be selected.

Clicking the badge (or the highlighted table) opens the export panel anchored to that table. Only one panel is shown at a time — clicking a different badge moves the panel to the new table.

**Dynamic tables:** A `MutationObserver` watches for tables added after page load (SPAs, lazy-loaded content, infinite scroll). New tables automatically receive badges.

---

## Export Panel

A floating popover anchored adjacent to the clicked badge. Built inside a **Shadow DOM** host element so host-page CSS cannot affect the panel and panel CSS cannot leak into the page.

The panel has three tabs:

### Tab 1 — Preview

- Renders the first 3 rows of the selected table (headers + 2 data rows)
- Shows detected input locale (`🇩🇪 German detected`) and current output locale (`→ 🌐 Intl`)
- Quick export buttons (CSV / XLSX / Copy) directly on this tab for the common case

### Tab 2 — Format

**Input format (source):**  
Auto-detected by default. Shown as a label with a small override button — the user can manually select a different input locale if auto-detection is wrong. The override applies only to the current panel session and resets to auto-detected the next time a table is opened.

**Output format (target):**  
Configurable via preset buttons that pre-fill individual controls. Each control is independently overridable:

| Control | Options |
|---|---|
| Thousands separator | none · `.` · `,` · `'` · space |
| Decimal separator | `.` · `,` |
| Date format | `YYYY-MM-DD` · `DD.MM.YYYY` · `DD/MM/YYYY` · `MM/DD/YYYY` |
| Currency symbols | Strip · Keep |

**Presets:**

| Preset | Thousands | Decimal | Date |
|---|---|---|---|
| 🌐 International (default) | none | `.` | `YYYY-MM-DD` |
| 🇩🇪 German | `.` | `,` | `DD.MM.YYYY` |
| 🇬🇧 English | `,` | `.` | `DD/MM/YYYY` |
| 🇨🇭 Swiss | `'` | `.` | `DD.MM.YYYY` |
| 🇫🇷 French | space | `,` | `DD/MM/YYYY` |

A live transformation preview shows a sample value converted with the current settings (e.g. `1.234,56 → 1234.56` · `12.06.2024 → 2024-06-12`).

**Persistence:** Output format settings are saved to `chrome.storage.sync` automatically and sync across devices. Input format always resets to auto-detected.

### Tab 3 — Export

Three export actions with brief descriptions:

- **Download CSV** — comma-separated, UTF-8 with BOM (for Excel compatibility)
- **Download XLSX** — numbers exported as numeric cells, dates as date cells (via SheetJS)
- **Copy to Clipboard** — tab-separated values (TSV), pastes cleanly into Google Sheets, Excel, and Numbers without triggering an import wizard

Each action shows a brief inline success confirmation (`✓ Copied to clipboard!`) after completion.

---

## Format Detection Algorithm

`format.js` samples up to 50 numeric-looking cells from the table and scores each locale by pattern matching.

**Number patterns:**

| Pattern | Locale |
|---|---|
| `1.234,56` | German / Austrian |
| `1,234.56` | English / US |
| `1'234.56` | Swiss |
| `1 234,56` | French |
| `1234.56` | International (no transform needed) |

**Date patterns:**

| Pattern | Format |
|---|---|
| `12.06.2024` | `DD.MM.YYYY` |
| `06/12/2024` | `MM/DD/YYYY` |
| `2024-06-12` | ISO (no transform needed) |
| `12. Juni 2024` | German long-form |

The locale with the highest score wins. If no pattern matches with confidence, the column is treated as plain text.

**Normalization pipeline:**

1. Strip currency symbols (`CHF`, `€`, `$`, `£`, `%`, etc.)
2. Parse value to internal float using detected input locale rules
3. Format float to target locale using output settings
4. Non-numeric / non-date cells pass through as plain text — never mangled

---

## Architecture

**Type:** Chrome Extension, Manifest V3  
**Build:** esbuild bundles `src/` → `dist/content.bundle.js` (single command, no config file)  
**Dependencies:** `xlsx` (SheetJS) for XLSX generation

```
table-fetcher/
├── manifest.json
├── package.json
├── src/
│   ├── content.js      ← injected into every page; badge injection, hover, MutationObserver
│   ├── panel.js        ← Shadow DOM panel UI; tab management, state
│   ├── format.js       ← locale detection + normalization pipeline
│   ├── export.js       ← CSV / XLSX / clipboard generation
│   └── panel.css       ← panel styles (injected into Shadow DOM)
└── dist/
    └── content.bundle.js   ← esbuild output; referenced by manifest.json
```

**Key decisions:**

- **Shadow DOM** — complete CSS isolation; works on any website regardless of host styles
- **MutationObserver** — catches dynamically added tables; badges applied automatically
- **TSV for clipboard** — avoids CSV import wizard in Sheets/Excel; pastes as a proper grid
- **XLSX numeric cells** — numbers and dates exported as their native types so Excel/Sheets can use them in formulas immediately
- **One panel at a time** — clicking a new badge replaces the existing panel; no z-index stacking issues
- **Click-outside to dismiss** — clicking anywhere outside the panel closes it
- **chrome.storage.sync** — output preferences sync across the user's devices

---

## Error Handling

- **No tables on page:** Badge injection is a no-op; nothing visible happens.
- **Table with no detectable headers:** Preview renders without a header row; export proceeds with generic column names (`Column 1`, `Column 2`, …).
- **Ambiguous locale (low confidence score):** Detection falls back to treating values as plain text and labels the detected format as "Unknown". The user can manually override the input locale in the Format tab to correct this.
- **XLSX generation failure:** Falls back to CSV download with an inline error note.
- **Clipboard write blocked:** Shows an inline error with instruction to allow clipboard access.

---

## Out of Scope

- Selecting partial rows/columns within a table
- Merging multiple tables into one export
- Scheduling or automated exports
- A browser popup (toolbar icon) listing all tables — interaction is entirely through inline badges
