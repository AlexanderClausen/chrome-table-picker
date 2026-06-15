# Table Fetcher

A Chrome extension to find any table on any website, select it, and export it as **CSV**, **XLSX**, or copy it to the **clipboard** (for pasting into Google Sheets / Excel) — with locale-aware number and date normalization (German, English, Swiss, French, International).

## How it works

- On every page, a small **↓ Export** badge is injected near each `<table>`. Hovering a table highlights it green. (Both the badge and the highlight can be turned off in **Settings** — see below.)
- You can also **right-click a table** and choose **“Export this table”** to open the panel — handy when the badge is hidden.
- Click a badge to open a floating panel (rendered in a Shadow DOM, so page styles can't interfere) with three tabs:
  - **Preview** — first rows of the table, detected input locale → chosen output format, and quick-export buttons.
  - **Format** —
    - *Input*: shows the auto-detected source locale. An **Edit** button reveals individual input controls (thousands separator, decimal separator, date format) so you can correct how source values are *parsed*. Input tuning is per-table and is not persisted.
    - *Output*: pick a preset (International / German / English / Swiss / French) or **⚙️ custom** to reveal individual controls (thousands, decimal, date, currency stripping). The individual controls stay collapsed unless you choose custom. Output settings persist across sessions via `chrome.storage.sync`.
    - A live preview shows a sample value transformed (input → output).
  - **Export** —
    - **Download CSV** (UTF-8 BOM) and **Copy to Clipboard** (TSV) apply your chosen *output* formatting.
    - **Download XLSX** ignores the output formatting and writes native typed cells — numbers as real numbers, dates as real dates — so Excel/Sheets render them in the *viewer's* own locale automatically and they're immediately usable in formulas.
    - **Open in Google Sheets** copies the table and opens a fresh blank spreadsheet (`sheets.new`) in a new tab. A green reminder banner appears in that tab telling you to press **Cmd/Ctrl+V** to paste. No setup beyond being signed into Google. (A fully automatic "create + fill via the Sheets API" version is possible but needs a one-time Google Cloud OAuth setup, so this paste-based flow is used instead.)
- Tables added dynamically (SPAs, lazy-load, infinite scroll) are picked up automatically via a `MutationObserver`.
- Tables inside `<iframe>`s are supported — the content script runs in every frame (`all_frames`), so each frame badges its own tables (including ones that load late).
- Clicking outside the panel dismisses it. Only one panel is open at a time.

## Settings

Click the **Table Fetcher toolbar icon** to pop the settings open right under the button (no extra steps). The same page also opens in a tab via `chrome://extensions` → Table Fetcher → **Details** → **Extension options**. Settings:

- **Show the “↓ Export” button on tables** — turn the inline badge off if you prefer a cleaner page; you can still export via right-click.
- **Highlight tables on hover** — turn off the green outline.
- **Preview rows** — how many data rows the panel preview shows.
- **Preview shows** — whether the preview displays the raw page values (*input*) or the formatted result (*output*).
- **Popup width (px)** — width of the export panel; widen it for many-column tables.

The badge and highlight toggles apply to open tabs immediately. The preview and width settings apply the next time you open a panel.

## Development

```bash
npm install        # install deps (esbuild, jest, xlsx)
npm test           # run the Jest test suite (88 tests)
npm run build      # bundle src/ → dist/content.bundle.js via esbuild
npm run watch      # rebuild on change
```

## Loading the extension in Chrome

1. Run `npm run build` to produce `dist/content.bundle.js`.
2. Open `chrome://extensions`.
3. Enable **Developer mode** (top-right toggle).
4. Click **Load unpacked** and select this project's root directory.
5. "Table Fetcher" should appear with no errors. Reload it here after each `npm run build`.

## Manual test checklist

**Simple English / international table** — e.g. `https://en.wikipedia.org/wiki/List_of_countries_by_GDP_(nominal)`:
- [ ] Blue "↓ Export" badges appear near each table
- [ ] Hovering a table shows a green outline
- [ ] Clicking a badge opens the floating panel (visible — not off-screen, even for wide tables)
- [ ] Preview tab shows the first rows
- [ ] Format tab: clicking a preset updates the live transform preview
- [ ] Export tab: "Download CSV" downloads a file; open it and confirm the values
- [ ] Copy → paste into Google Sheets lands values in the correct cells
- [ ] Clicking outside the panel closes it

**German / Swiss financial table** — any page with numbers like `1.234,56`:
- [ ] Input locale auto-detected as German/Swiss
- [ ] Export with International output → numbers become `1234.56`, dates `YYYY-MM-DD`
- [ ] Output format preference persists after closing and reopening the panel

## Known limitations

These are deliberate scope boundaries for this version, not bugs:

- **Merged cells (`colspan`/`rowspan`)** are not expanded — each `<td>`/`<th>` maps to one matrix cell, so rows using merged cells may not align column-wise with the header. Most data tables don't use them; financial subtotal/heading rows sometimes do.
- **Selection is via the badge only.** Clicking the table body itself does not open the panel (avoids interfering with links/buttons inside cells).
- **Headerless tables** export the first row as data (no synthesized `Column 1`, `Column 2` names).
- **Bundle size is ~1.9 MB**, dominated by the full SheetJS build. A slim SheetJS build could shrink this if needed.
- **Panel inside a small iframe** is clipped to the iframe's bounds (the panel is appended to the iframe's own document). Badges and exports still work; only the floating panel may be visually cut off in a tiny frame.
