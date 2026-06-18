# Table Fetcher

A Chrome extension to find any table on any website, select it, and export it as **CSV**, **XLSX**, or copy it to the **clipboard** (for pasting into Google Sheets / Excel) — with locale-aware number and date normalization (German, English, Swiss, French, International).

## Install

Table Fetcher isn't on the Chrome Web Store yet, so it installs as an "unpacked" extension:

1. Go to the [**Releases** page](https://github.com/AlexanderClausen/chrome-table-picker/releases/latest) and download the `table-fetcher-vX.Y.Z.zip` asset.
2. Unzip it into a folder you'll **keep** — Chrome loads the extension from that location, so don't delete or move it afterward.
3. Open `chrome://extensions`.
4. Enable **Developer mode** (top-right toggle).
5. Click **Load unpacked** and select the unzipped folder.
6. "Table Fetcher" should appear, ready to use.

### Updating

Because it's installed unpacked, **Chrome will not auto-update it.** When a new release is published:

1. Download the new zip from the [Releases page](https://github.com/AlexanderClausen/chrome-table-picker/releases/latest).
2. Unzip it, replacing the old folder's contents.
3. On `chrome://extensions`, click the **↻ reload** icon on the Table Fetcher card.

(Auto-updates would require publishing to the Chrome Web Store — that may come later.)

## How it works

- Hovering a `<table>` highlights it green and shows a small **↓ Export** button at its top-right corner. The button is a single shared overlay positioned over the table — the page's own DOM is never modified (no wrapping/re-parenting), so site interactions like clicking links inside a table keep working. (Both the button and the highlight can be turned off in **Settings** — see below.)
- You can also **right-click a table** and choose **“Export this table”** to open the panel — handy when the button is hidden.
- Layout tables (`role="presentation"`/`"none"`) are ignored, so structural tables (e.g. some web-app shells) don't get an export button.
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
- Tables added dynamically (SPAs, lazy-load, infinite scroll) work automatically — the button appears on hover no matter when the table loaded (hover detection is delegated at the document level).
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
npm test           # run the Jest test suite
npm run build      # bundle src/ → dist/content.bundle.js via esbuild
npm run watch      # rebuild on change
```

### Loading from source (developers)

If you're building from source rather than a release zip:

1. Run `npm run build` to produce `dist/content.bundle.js`.
2. Open `chrome://extensions`.
3. Enable **Developer mode** (top-right toggle).
4. Click **Load unpacked** and select this project's root directory.
5. "Table Fetcher" should appear with no errors. Reload it here after each `npm run build`.

## Known limitations

These are deliberate scope boundaries for this version, not bugs:

- **Merged cells (`colspan`/`rowspan`)** are not expanded — each `<td>`/`<th>` maps to one matrix cell, so rows using merged cells may not align column-wise with the header. Most data tables don't use them; financial subtotal/heading rows sometimes do.
- **Clicking the table body does not open the panel** (avoids interfering with links/buttons inside cells) — use the badge or right-click → “Export this table”.
- **Headerless tables** export the first row as data (no synthesized `Column 1`, `Column 2` names).
- **Bundle size is ~1.9 MB**, dominated by the full SheetJS build. A slim SheetJS build could shrink this if needed.
- **Panel inside a small iframe** is clipped to the iframe's bounds (the panel is appended to the iframe's own document). Badges and exports still work; only the floating panel may be visually cut off in a tiny frame.
